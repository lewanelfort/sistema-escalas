import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, Copy, MessageCircle, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { api } from '../api/client';
import {
  Banner,
  ConfirmDialog,
  Field,
  Modal,
  SegmentedTabs,
  apiErrorMessage,
  formatDateBR,
  formatTime,
  inputClass,
  primaryButton,
  secondaryButton,
} from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import {
  contactWhatsAppMessage,
  formatPhone,
  maskPhoneInput,
  scheduleWhatsAppMessage,
  whatsappLink,
} from '../phone';
import type { MinistryOut } from '../types/admin';
import { MinistryBadge } from '../components/MinistryBadge';
import { ProgramTab } from './ProgramTab';
import type {
  AssignmentConflict,
  AssignmentOut,
  AssignmentPayload,
  AssignmentPoints,
  CopyPreviousOut,
  DailyPointsOut,
  MinistryVolunteerOut,
  RoleSuggestion,
  ServiceOut,
  VolunteerOut,
  VolunteerPayload,
} from '../types/presidency';

type Tab = 'schedule' | 'team' | 'program';

function sortServices(list: ServiceOut[]): ServiceOut[] {
  return [...list].sort((a, b) => `${a.service_date}${a.start_time}`.localeCompare(`${b.service_date}${b.start_time}`));
}

// ---------- Aba 1: Montar Escala ----------

function ScheduleTab({ ministryId, ministryName }: { ministryId: number; ministryName: string }) {
  const [services, setServices] = useState<ServiceOut[]>([]);
  const [serviceId, setServiceId] = useState<string>('');
  const [members, setMembers] = useState<MinistryVolunteerOut[]>([]);
  const [assignments, setAssignments] = useState<AssignmentOut[]>([]);
  const [points, setPoints] = useState<Map<number, number>>(new Map());
  const [loadingServices, setLoadingServices] = useState(true);
  const [loadingAssignments, setLoadingAssignments] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toRemove, setToRemove] = useState<AssignmentOut | null>(null);
  const [confirmCopy, setConfirmCopy] = useState(false);
  const [roleSuggestions, setRoleSuggestions] = useState<RoleSuggestion[]>([]);
  const [pendingConflict, setPendingConflict] = useState<{
    volunteerId: number;
    volunteerName: string;
    roleName: string;
    pts: AssignmentPoints;
    conflicts: AssignmentConflict[];
  } | null>(null);

  const service = services.find((s) => String(s.id) === serviceId) ?? null;
  const serviceIdNum = service?.id ?? null;
  const serviceDate = service?.service_date ?? null;

  // Cultos e membros do ministério.
  useEffect(() => {
    api
      .get<ServiceOut[]>('/api/services')
      .then((res) => setServices(sortServices(res.data)))
      .catch((err) => setError(apiErrorMessage(err, 'Não foi possível carregar os cultos.')))
      .finally(() => setLoadingServices(false));
  }, []);

  useEffect(() => {
    api
      .get<MinistryVolunteerOut[]>(`/api/ministries/${ministryId}/volunteers`)
      .then((res) => setMembers(res.data))
      .catch((err) => setError(apiErrorMessage(err, 'Não foi possível carregar a equipe.')));
  }, [ministryId]);

  const loadRoleSuggestions = useCallback(() => {
    api
      .get<RoleSuggestion[]>('/api/assignments/roles', { params: { ministry_id: ministryId } })
      .then((res) => setRoleSuggestions(res.data))
      .catch(() => setRoleSuggestions([]));
  }, [ministryId]);

  useEffect(loadRoleSuggestions, [loadRoleSuggestions]);

  const loadAssignments = useCallback(
    async (sid: number, date: string) => {
      setLoadingAssignments(true);
      try {
        const [a, p] = await Promise.all([
          api.get<AssignmentOut[]>('/api/assignments', { params: { service_id: sid, ministry_id: ministryId } }),
          api.get<DailyPointsOut[]>('/api/volunteers/daily-points', { params: { date } }),
        ]);
        setAssignments(a.data);
        setPoints(new Map(p.data.map((x) => [x.volunteer_id, x.total_points])));
      } catch (err) {
        setError(apiErrorMessage(err, 'Não foi possível carregar a escala do culto.'));
      } finally {
        setLoadingAssignments(false);
      }
    },
    [ministryId],
  );

  useEffect(() => {
    if (serviceIdNum === null || serviceDate === null) {
      setAssignments([]);
      setPoints(new Map());
      return;
    }
    loadAssignments(serviceIdNum, serviceDate);
  }, [serviceIdNum, serviceDate, loadAssignments]);

  async function addAssignment(
    volunteerId: number,
    roleName: string,
    pts: AssignmentPoints,
    force = false,
  ): Promise<boolean> {
    if (serviceIdNum === null || serviceDate === null) return false;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      if (!force) {
        // Aviso de conflito (não bloqueia): já serve em outro
        // ministério neste culto? Presidente confirma e escala mesmo.
        const res = await api.get<AssignmentConflict[]>('/api/assignments/conflicts', {
          params: { service_id: serviceIdNum, volunteer_id: volunteerId, ministry_id: ministryId },
        });
        if (res.data.length > 0) {
          const member = members.find((m) => m.volunteer_id === volunteerId);
          setPendingConflict({
            volunteerId,
            volunteerName: member?.volunteer.full_name ?? 'Este voluntário',
            roleName,
            pts,
            conflicts: res.data,
          });
          return false;
        }
      }
      const payload: AssignmentPayload = {
        service_id: serviceIdNum,
        ministry_id: ministryId,
        volunteer_id: volunteerId,
        role_name: roleName.trim(),
        points: pts,
      };
      const created = await api.post<AssignmentOut>('/api/assignments', payload);
      const conflicts = created.data.conflicts ?? [];
      setSuccess(
        conflicts.length > 0
          ? `Voluntário escalado. Atenção: também está em ${conflicts
              .map((c) => `${c.ministry_name} (${c.role_name})`)
              .join(', ')} neste culto.`
          : 'Voluntário escalado com sucesso.',
      );
      await loadAssignments(serviceIdNum, serviceDate);
      loadRoleSuggestions();
      return true;
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao adicionar à escala.'));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function copyPrevious() {
    if (serviceIdNum === null || serviceDate === null) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.post<CopyPreviousOut>('/api/assignments/copy-previous', {
        service_id: serviceIdNum,
        ministry_id: ministryId,
      });
      const r = res.data;
      setConfirmCopy(false);
      if (!r.source_service && !r.program_source_service) {
        setSuccess('Nenhum culto anterior com escala deste ministério para copiar.');
      } else {
        const parts: string[] = [];
        if (r.source_service) {
          parts.push(
            `${r.copied} escalado(s) copiado(s) de ${formatDateBR(r.source_service.service_date)}` +
              (r.skipped > 0 ? ` (${r.skipped} pulado(s), já escalado(s) ou fora da equipe)` : ''),
          );
        }
        if (r.program_source_service) {
          parts.push(
            `${r.program_copied} parte(s) do programa copiada(s)` +
              (r.program_skipped > 0 ? ` (${r.program_skipped} já existia(m))` : ''),
          );
        }
        setSuccess(parts.join(' · ') + '.');
      }
      await loadAssignments(serviceIdNum, serviceDate);
      loadRoleSuggestions();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao copiar a escala anterior.'));
    } finally {
      setBusy(false);
    }
  }

  async function removeAssignment(a: AssignmentOut) {
    if (serviceIdNum === null || serviceDate === null) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await api.delete(`/api/assignments/${a.id}`);
      setToRemove(null);
      setSuccess('Alocação removida.');
      await loadAssignments(serviceIdNum, serviceDate);
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao remover a alocação.'));
    } finally {
      setBusy(false);
    }
  }

  if (loadingServices) return <p className="text-sm text-muted">Carregando cultos...</p>;

  return (
    <section className="space-y-6">
      <Field label="Culto / Evento">
        <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={inputClass}>
          <option value="">Selecione um culto...</option>
          {services.map((s) => (
            <option key={s.id} value={String(s.id)}>
              {formatDateBR(s.service_date)} · {formatTime(s.start_time)} · {s.title}
            </option>
          ))}
        </select>
      </Field>

      {success && <Banner kind="success" message={success} />}
      {error && <Banner kind="error" message={error} />}

      {!service && <p className="text-sm text-muted">Selecione um culto para ver e montar a escala.</p>}

      {service && (
        <>
          <div className="rounded-2xl border border-line bg-surface shadow-card shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <h2 className="font-semibold text-ink">Escalados neste culto</h2>
              <button onClick={() => setConfirmCopy(true)} disabled={busy} className={secondaryButton}>
                <Copy size={16} aria-hidden /> Copiar do culto anterior
              </button>
            </div>
            {loadingAssignments ? (
              <p className="p-4 text-sm text-muted">Carregando escala...</p>
            ) : (
              <ul className="divide-y divide-line">
                {assignments.map((a) => {
                  const link = whatsappLink(
                    a.volunteer.phone,
                    scheduleWhatsAppMessage({
                      volunteerName: a.volunteer.full_name,
                      ministryName,
                      serviceTitle: service.title,
                      serviceDate: service.service_date,
                      startTime: service.start_time,
                      roleName: a.role_name,
                      scheduleUrl: `${window.location.origin}/escala-geral`,
                    }),
                  );
                  return (
                    <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-medium text-ink">{a.volunteer.full_name}</p>
                        <p className="text-sm text-muted">
                          {a.role_name} · {a.points} {a.points === 1 ? 'ponto' : 'pontos'}
                        </p>
                        {(a.conflicts?.length ?? 0) > 0 && (
                          <p
                            className="mt-1 inline-block rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-bold text-warn-ink"
                            title={`Também escalado neste culto em: ${a.conflicts!
                              .map((c) => `${c.ministry_name} (${c.role_name})`)
                              .join(', ')}`}
                          >
                            Também em {a.conflicts!.map((c) => c.ministry_name).join(', ')}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {link ? (
                          <a
                            href={link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-success-soft px-3 py-2 text-sm font-bold text-success-ink transition hover:opacity-80"
                            aria-label={`Avisar ${a.volunteer.full_name} pelo WhatsApp`}
                          >
                            <MessageCircle size={16} aria-hidden /> Avisar
                          </a>
                        ) : (
                          <span className="px-2 text-xs text-faint" title="Cadastre um telefone válido para avisar pelo WhatsApp">
                            sem telefone
                          </span>
                        )}
                        <button
                          onClick={() => setToRemove(a)}
                          className="grid min-h-[44px] min-w-[44px] place-items-center rounded-xl text-danger-ink hover:bg-danger-soft"
                          aria-label={`Remover ${a.volunteer.full_name}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </li>
                  );
                })}
                {assignments.length === 0 && (
                  <li className="p-6 text-center text-sm text-muted">Ninguém escalado para este culto.</li>
                )}
              </ul>
            )}
          </div>

          <AssignForm members={members} points={points} busy={busy} roleSuggestions={roleSuggestions} onSubmit={addAssignment} />
        </>
      )}

      {confirmCopy && service && (
        <ConfirmDialog
          title="Copiar do culto anterior"
          confirmLabel="Copiar escala"
          busyLabel="Copiando..."
          message={`Trazer os escalados de ${ministryName} do culto anterior mais recente para "${service.title}" (${formatDateBR(service.service_date)})? Quem já estiver escalado neste culto não é duplicado.`}
          busy={busy}
          onCancel={() => setConfirmCopy(false)}
          onConfirm={copyPrevious}
        />
      )}

      {pendingConflict && (
        <ConfirmDialog
          title="Já escalado em outro ministério"
          confirmLabel="Escalar mesmo assim"
          busyLabel="Escalando..."
          message={`${pendingConflict.volunteerName} já está escalado em ${pendingConflict.conflicts
            .map((c) => `${c.ministry_name} (${c.role_name})`)
            .join(', ')} neste culto. Escalar também em ${ministryName} como "${pendingConflict.roleName}"?`}
          busy={busy}
          onCancel={() => setPendingConflict(null)}
          onConfirm={async () => {
            const pending = pendingConflict;
            setPendingConflict(null);
            await addAssignment(pending.volunteerId, pending.roleName, pending.pts, true);
          }}
        />
      )}

      {toRemove && (
        <ConfirmDialog
          title="Confirmar remoção"
          confirmLabel="Remover"
          busyLabel="Removendo..."
          message={`Remover ${toRemove.volunteer.full_name} da função "${toRemove.role_name}"?`}
          busy={busy}
          onCancel={() => setToRemove(null)}
          onConfirm={() => removeAssignment(toRemove)}
        />
      )}
    </section>
  );
}

function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Campo de função com sugestões do histórico do ministério.
 * Escolher uma sugestão usa a grafia já existente (não duplica
 * coluna na folha); digitar função nova continua permitido.
 */
function RoleField({
  value,
  onChange,
  suggestions,
}: {
  value: string;
  onChange: (value: string) => void;
  suggestions: RoleSuggestion[];
}) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const listId = useRef(`funcoes-${Math.random().toString(36).slice(2, 8)}`).current;
  const query = normalizeText(value);
  const filtered = suggestions
    .filter((s) => !query || normalizeText(s.role_name).includes(query))
    .slice(0, 8);
  const showList = open && filtered.length > 0;

  function choose(role: string) {
    onChange(role);
    setOpen(false);
    setHighlight(-1);
  }

  return (
    <div className="relative">
      <input
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setHighlight(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && filtered.length > 0) {
            e.preventDefault();
            setOpen(true);
            setHighlight((h) => Math.min(filtered.length - 1, h + 1));
          } else if (e.key === 'ArrowUp' && filtered.length > 0) {
            e.preventDefault();
            setHighlight((h) => Math.max(-1, h - 1));
          } else if (e.key === 'Enter' && showList && highlight >= 0) {
            e.preventDefault();
            choose(filtered[highlight].role_name);
          } else if (e.key === 'Escape') {
            setOpen(false);
            setHighlight(-1);
          }
        }}
        maxLength={255}
        placeholder="Ex.: Violão, Câmera 1"
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={highlight >= 0 ? `${listId}-${highlight}` : undefined}
        aria-label="Função"
        className={inputClass}
      />
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Funções já usadas neste ministério"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-2xl border border-line bg-surface p-1 shadow-card"
        >
          {filtered.map((suggestion, i) => (
            <li key={suggestion.role_name} id={`${listId}-${i}`} role="option" aria-selected={i === highlight}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(suggestion.role_name)}
                onMouseEnter={() => setHighlight(i)}
                className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition ${
                  i === highlight ? 'bg-surface-2 text-ink' : 'text-ink hover:bg-surface-2'
                }`}
              >
                <span className="font-semibold">{suggestion.role_name}</span>
                <span className="text-xs text-faint">
                  {suggestion.uses} {suggestion.uses === 1 ? 'vez' : 'vezes'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AssignForm({
  members,
  points,
  busy,
  roleSuggestions,
  onSubmit,
}: {
  members: MinistryVolunteerOut[];
  points: Map<number, number>;
  busy: boolean;
  roleSuggestions: RoleSuggestion[];
  onSubmit: (volunteerId: number, roleName: string, pts: AssignmentPoints) => Promise<boolean>;
}) {
  const [volunteerId, setVolunteerId] = useState('');
  const [roleName, setRoleName] = useState('');
  const [pts, setPts] = useState<AssignmentPoints>(1);
  const [formError, setFormError] = useState<string | null>(null);

  async function handle(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!volunteerId) return setFormError('Selecione um voluntário.');
    if (!roleName.trim()) return setFormError('Informe a função (ex.: Violão, Câmera 1).');
    // Só limpa se escalou de verdade (aviso de conflito mantém o formulário).
    const added = await onSubmit(Number(volunteerId), roleName, pts);
    if (!added) return;
    setRoleName('');
    setVolunteerId('');
    setPts(1);
  }

  return (
    <form onSubmit={handle} className="space-y-4 rounded-2xl border border-line bg-surface shadow-card p-4 shadow-sm">
      <h2 className="font-semibold text-ink">Adicionar à escala</h2>
      {formError && <Banner kind="error" message={formError} />}
      {members.length === 0 && (
        <p className="text-sm text-muted">A equipe deste ministério está vazia. Vincule voluntários na aba "Equipe do Ministério".</p>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-1">
          <Field label="Voluntário">
            <select value={volunteerId} onChange={(e) => setVolunteerId(e.target.value)} className={inputClass}>
              <option value="">Selecione...</option>
              {members.map((m) => (
                <option key={m.volunteer_id} value={String(m.volunteer_id)}>
                  {m.volunteer.full_name} — {points.get(m.volunteer_id) ?? 0} pts neste dia
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Função">
          <RoleField value={roleName} onChange={setRoleName} suggestions={roleSuggestions} />
        </Field>
        <Field label="Peso (pontos)">
          <select value={pts} onChange={(e) => setPts(Number(e.target.value) as AssignmentPoints)} className={inputClass}>
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
          </select>
        </Field>
      </div>
      {roleSuggestions.length > 0 && (
        <p className="-mt-2 text-xs text-faint">
          Toque no campo de função para reutilizar uma função já usada neste ministério.
        </p>
      )}
      <div className="flex justify-end">
        <button type="submit" disabled={busy || members.length === 0} className={primaryButton}>
          <Plus size={16} /> {busy ? 'Adicionando...' : 'Adicionar'}
        </button>
      </div>
    </form>
  );
}

// ---------- Aba 2: Equipe do Ministério ----------

function TeamTab({ ministryId, ministryName }: { ministryId: number; ministryName: string }) {
  const [members, setMembers] = useState<MinistryVolunteerOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [modal, setModal] = useState<'new' | 'link' | null>(null);
  const [toUnlink, setToUnlink] = useState<MinistryVolunteerOut | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<MinistryVolunteerOut[]>(`/api/ministries/${ministryId}/volunteers`);
      setMembers(res.data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível carregar a equipe.'));
    } finally {
      setLoading(false);
    }
  }, [ministryId]);

  useEffect(() => {
    load();
  }, [load]);

  async function unlink(m: MinistryVolunteerOut) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await api.delete(`/api/ministries/${ministryId}/volunteers/${m.volunteer_id}`);
      setToUnlink(null);
      setSuccess(`${m.volunteer.full_name} foi desvinculado do ministério.`);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao desvincular o voluntário.'));
    } finally {
      setBusy(false);
    }
  }

  function done(message: string) {
    setModal(null);
    setSuccess(message);
    load();
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">{members.length} voluntário(s) na equipe.</p>
        <div className="flex gap-2">
          <button onClick={() => setModal('link')} className={primaryButton}>
            <Users size={16} /> Vincular existente
          </button>
          <button onClick={() => setModal('new')} className={primaryButton}>
            <UserPlus size={16} /> Cadastrar novo
          </button>
        </div>
      </div>

      {success && <Banner kind="success" message={success} />}
      {error && <Banner kind="error" message={error} />}
      {loading && <p className="text-sm text-muted">Carregando equipe...</p>}

      {!loading && (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card shadow-sm">
          <table className="min-w-full divide-y divide-line text-sm">
            <thead className="bg-surface-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Telefone</th>
                <th className="px-4 py-3">Observações</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {members.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-medium text-ink">{m.volunteer.full_name}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{formatPhone(m.volunteer.phone)}</td>
                  <td className="px-4 py-3 text-muted">{m.volunteer.notes || '—'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        m.volunteer.is_active ? 'bg-success-soft text-success-ink' : 'bg-surface-3 text-muted'
                      }`}
                    >
                      {m.volunteer.is_active ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1.5">
                      {(() => {
                        const link = whatsappLink(
                          m.volunteer.phone,
                          contactWhatsAppMessage(m.volunteer.full_name, ministryName),
                        );
                        return link ? (
                          <a
                            href={link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-success-soft px-3 py-2 text-sm font-bold text-success-ink transition hover:opacity-80"
                            aria-label={`Falar com ${m.volunteer.full_name} pelo WhatsApp`}
                          >
                            <MessageCircle size={16} aria-hidden /> WhatsApp
                          </a>
                        ) : (
                          <span className="px-2 text-xs text-faint">sem telefone</span>
                        );
                      })()}
                      <button
                        onClick={() => setToUnlink(m)}
                        className="flex min-h-[44px] items-center gap-1 rounded-xl px-2 py-1 text-sm text-danger-ink hover:bg-danger-soft"
                      >
                        <Trash2 size={14} /> Desvincular
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {members.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted">
                    Nenhum voluntário vinculado a este ministério.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {modal === 'new' && (
        <NewVolunteerModal ministryId={ministryId} onCancel={() => setModal(null)} onDone={done} />
      )}
      {modal === 'link' && (
        <LinkVolunteerModal
          ministryId={ministryId}
          memberIds={new Set(members.map((m) => m.volunteer_id))}
          onCancel={() => setModal(null)}
          onDone={done}
        />
      )}

      {toUnlink && (
        <ConfirmDialog
          title="Confirmar remoção"
          confirmLabel="Remover"
          busyLabel="Removendo..."
          message={`Desvincular "${toUnlink.volunteer.full_name}" deste ministério? O cadastro do voluntário será mantido.`}
          busy={busy}
          onCancel={() => setToUnlink(null)}
          onConfirm={() => unlink(toUnlink)}
        />
      )}
    </section>
  );
}

function NewVolunteerModal({
  ministryId,
  onCancel,
  onDone,
}: {
  ministryId: number;
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handle(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const payload: VolunteerPayload = {
      full_name: fullName.trim(),
      phone: phone.trim() || null,
      notes: notes.trim() || null,
      is_active: isActive,
    };
    try {
      const created = await api.post<VolunteerOut>('/api/volunteers', payload);
      try {
        await api.post(`/api/ministries/${ministryId}/volunteers/${created.data.id}`);
      } catch (err) {
        setError(
          `Voluntário criado, mas não foi possível vinculá-lo ao ministério. ${apiErrorMessage(err, '')}`.trim(),
        );
        return;
      }
      onDone(`${created.data.full_name} cadastrado e vinculado ao ministério.`);
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao cadastrar o voluntário.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Cadastrar novo voluntário" onClose={onCancel}>
      <form onSubmit={handle} className="space-y-4">
        {error && <Banner kind="error" message={error} />}
        <Field label="Nome completo">
          <input required maxLength={255} value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Telefone (WhatsApp)">
          <input
            value={phone}
            onChange={(e) => setPhone(maskPhoneInput(e.target.value))}
            inputMode="tel"
            autoComplete="tel"
            placeholder="(96) 99999-9999"
            className={inputClass}
          />
        </Field>
        <Field label="Observações">
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Voluntário ativo
        </label>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-muted hover:bg-surface-2">
            Cancelar
          </button>
          <button type="submit" disabled={busy} className={primaryButton}>
            {busy ? 'Salvando...' : 'Cadastrar e vincular'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function LinkVolunteerModal({
  ministryId,
  memberIds,
  onCancel,
  onDone,
}: {
  ministryId: number;
  memberIds: Set<number>;
  onCancel: () => void;
  onDone: (message: string) => void;
}) {
  const [volunteers, setVolunteers] = useState<VolunteerOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [volunteerId, setVolunteerId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<VolunteerOut[]>('/api/volunteers')
      .then((res) => setVolunteers(res.data))
      .catch((err) => setError(apiErrorMessage(err, 'Não foi possível carregar os voluntários.')))
      .finally(() => setLoading(false));
  }, []);

  const available = volunteers.filter((v) => !memberIds.has(v.id));

  async function handle(e: FormEvent) {
    e.preventDefault();
    if (!volunteerId) return setError('Selecione um voluntário.');
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/ministries/${ministryId}/volunteers/${Number(volunteerId)}`);
      const v = volunteers.find((x) => String(x.id) === volunteerId);
      onDone(`${v?.full_name ?? 'Voluntário'} vinculado ao ministério.`);
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao vincular o voluntário.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Vincular voluntário existente" onClose={onCancel}>
      <form onSubmit={handle} className="space-y-4">
        {error && <Banner kind="error" message={error} />}
        {loading ? (
          <p className="text-sm text-muted">Carregando voluntários...</p>
        ) : (
          <Field label="Voluntário da igreja">
            <select value={volunteerId} onChange={(e) => setVolunteerId(e.target.value)} className={inputClass}>
              <option value="">Selecione...</option>
              {available.map((v) => (
                <option key={v.id} value={String(v.id)}>
                  {v.full_name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {!loading && available.length === 0 && (
          <p className="text-sm text-muted">Todos os voluntários já estão nesta equipe.</p>
        )}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-muted hover:bg-surface-2">
            Cancelar
          </button>
          <button type="submit" disabled={busy || loading || available.length === 0} className={primaryButton}>
            {busy ? 'Vinculando...' : 'Vincular'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Página ----------

export default function PresidencyPage() {
  const { user } = useAuth();
  const [ministries, setMinistries] = useState<MinistryOut[]>([]);
  const [loadingMinistries, setLoadingMinistries] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>('schedule');

  useEffect(() => {
    api
      .get<MinistryOut[]>('/api/ministries')
      .then((res) => {
        setMinistries(res.data);
        setSelectedId((current) => current ?? user?.ministry_id ?? res.data[0]?.id ?? null);
      })
      .catch((err) => setError(apiErrorMessage(err, 'Não foi possível carregar os ministérios.')))
      .finally(() => setLoadingMinistries(false));
  }, []);

  if (!user) return null;

  // Presidente comum: fixo no próprio ministério. Admin e presidente
  // coordenador (Escola Sabatina): escolhem o ministério-alvo.
  const ownMinistry = ministries.find((m) => m.id === user.ministry_id) ?? null;
  const isCoordinator = Boolean(user.ministry_is_coordinator || ownMinistry?.is_coordinator);
  const canChoose = user.role === 'ADMIN' || isCoordinator;
  const ministryId = canChoose ? (selectedId ?? user.ministry_id) : user.ministry_id;
  const ministry = ministries.find((m) => m.id === ministryId) ?? null;
  const tabs: { id: Tab; label: string }[] = [
    { id: 'schedule', label: 'Montar Escala' },
    { id: 'team', label: 'Equipe do Ministério' },
    ...(user.role === 'ADMIN' || isCoordinator
      ? [{ id: 'program' as Tab, label: 'Programa da Escola Sabatina' }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-accent-ink">Arquivo de serviço</p>
          <h1 className="font-display text-3xl font-bold text-ink">Presidência</h1>
          {user.role === 'PRESIDENT' && ownMinistry && (
            <div className="mt-2 flex items-center gap-2">
              <MinistryBadge
                name={ownMinistry.name}
                slug={ownMinistry.slug}
                colorHex={ownMinistry.color_hex}
                logoDataUrl={ownMinistry.logo_data_url}
                size="sm"
              />
              <span className="text-sm font-medium text-ink">{ownMinistry.name}</span>
              {isCoordinator && (
                <span className="rounded-full bg-label px-2 py-0.5 text-[11px] font-bold text-on-label">
                  Coordenador do programa
                </span>
              )}
            </div>
          )}
          {user.role === 'ADMIN' && <p className="text-sm text-muted">Gerencie a escala e a equipe de um ministério.</p>}
          {isCoordinator && (
            <p className="mt-1 text-sm text-muted">
              Como coordenador, você escala voluntários de qualquer ministério ativo e monta o programa
              da Escola Sabatina.
            </p>
          )}
        </div>

        {canChoose && (
          <div className="sm:w-72">
            <Field label="Ministério">
              <select
                value={ministryId ?? ''}
                onChange={(e) => setSelectedId(e.target.value ? Number(e.target.value) : null)}
                className={inputClass}
                disabled={loadingMinistries || ministries.length === 0}
              >
                {ministries.length === 0 && <option value="">Nenhum ministério cadastrado</option>}
                {ministries.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </div>

      {error && <Banner kind="error" message={error} />}
      {loadingMinistries && <p className="text-sm text-muted">Carregando ministérios...</p>}

      {!loadingMinistries && ministryId === null && (
        <div className="rounded-2xl border border-line bg-surface shadow-card p-6 text-center text-sm text-muted">
          <CalendarDays className="mx-auto mb-2 text-faint" size={20} />
          Nenhum ministério disponível para gerenciar. Verifique o vínculo do seu usuário com um ministério.
        </div>
      )}

      {ministryId !== null && (
        <>
          <SegmentedTabs tabs={tabs} active={tab} onChange={setTab} ariaLabel="Seções da presidência" />

          {tab === 'schedule' && (
            <ScheduleTab key={`s-${ministryId}`} ministryId={ministryId} ministryName={ministry?.name ?? 'ministério'} />
          )}
          {tab === 'team' && (
            <TeamTab key={`t-${ministryId}`} ministryId={ministryId} ministryName={ministry?.name ?? 'ministério'} />
          )}
          {tab === 'program' && (
            <ProgramTab
              ministries={ministries}
              coordinatorMinistryId={ministries.find((m) => m.is_coordinator)?.id ?? null}
            />
          )}
        </>
      )}
    </div>
  );
}
