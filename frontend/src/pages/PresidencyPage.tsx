import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import axios from 'axios';
import { CalendarDays, Plus, Trash2, UserPlus, Users, X } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../contexts/AuthContext';
import type { MinistryOut } from '../types/admin';
import type {
  AssignmentOut,
  AssignmentPayload,
  AssignmentPoints,
  DailyPointsOut,
  MinistryVolunteerOut,
  ServiceOut,
  VolunteerOut,
  VolunteerPayload,
} from '../types/presidency';

type Tab = 'schedule' | 'team';

const TABS: { id: Tab; label: string }[] = [
  { id: 'schedule', label: 'Montar Escala' },
  { id: 'team', label: 'Equipa do Ministério' },
];

// Extrai a mensagem `detail` retornada pela FastAPI (string ou lista de erros de validação).
function apiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const detail = err.response?.data?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) return detail.map((d) => d.msg).join(' · ');
  }
  return fallback;
}

function formatDateBR(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function formatTime(t: string): string {
  return t.slice(0, 5);
}

function sortServices(list: ServiceOut[]): ServiceOut[] {
  return [...list].sort((a, b) => `${a.service_date}${a.start_time}`.localeCompare(`${b.service_date}${b.start_time}`));
}

// ---------- Componentes compartilhados ----------

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} aria-label="Fechar" className="text-slate-400 hover:text-slate-600">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

const inputClass =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200';

const primaryButton =
  'flex items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60';

function Banner({ kind, message }: { kind: 'success' | 'error'; message: string }) {
  const cls = kind === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700';
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-md px-4 py-3 text-sm ${cls}`}>
      {message}
    </div>
  );
}

function ConfirmDialog({
  message,
  onCancel,
  onConfirm,
  busy,
}: {
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  return (
    <Modal title="Confirmar remoção" onClose={onCancel}>
      <p className="mb-6 text-sm text-slate-600">{message}</p>
      <div className="flex justify-end gap-3">
        <button onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
          Cancelar
        </button>
        <button
          onClick={onConfirm}
          disabled={busy}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-60"
        >
          {busy ? 'Removendo...' : 'Remover'}
        </button>
      </div>
    </Modal>
  );
}

// ---------- Aba 1: Montar Escala ----------

function ScheduleTab({ ministryId }: { ministryId: number }) {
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
      .catch((err) => setError(apiErrorMessage(err, 'Não foi possível carregar a equipa.')));
  }, [ministryId]);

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

  async function addAssignment(volunteerId: number, roleName: string, pts: AssignmentPoints) {
    if (serviceIdNum === null || serviceDate === null) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const payload: AssignmentPayload = {
        service_id: serviceIdNum,
        ministry_id: ministryId,
        volunteer_id: volunteerId,
        role_name: roleName.trim(),
        points: pts,
      };
      await api.post('/api/assignments', payload);
      setSuccess('Voluntário escalado com sucesso.');
      await loadAssignments(serviceIdNum, serviceDate);
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao adicionar à escala.'));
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

  if (loadingServices) return <p className="text-sm text-slate-500">Carregando cultos...</p>;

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

      {!service && <p className="text-sm text-slate-500">Selecione um culto para ver e montar a escala.</p>}

      {service && (
        <>
          <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="font-semibold text-slate-900">Escalados neste culto</h2>
            </div>
            {loadingAssignments ? (
              <p className="p-4 text-sm text-slate-500">Carregando escala...</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {assignments.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <p className="font-medium text-slate-900">{a.volunteer.full_name}</p>
                      <p className="text-sm text-slate-500">
                        {a.role_name} · {a.points} {a.points === 1 ? 'ponto' : 'pontos'}
                      </p>
                    </div>
                    <button
                      onClick={() => setToRemove(a)}
                      className="rounded p-1.5 text-red-600 hover:bg-red-50"
                      aria-label={`Remover ${a.volunteer.full_name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
                {assignments.length === 0 && (
                  <li className="p-6 text-center text-sm text-slate-500">Ninguém escalado para este culto.</li>
                )}
              </ul>
            )}
          </div>

          <AssignForm members={members} points={points} busy={busy} onSubmit={addAssignment} />
        </>
      )}

      {toRemove && (
        <ConfirmDialog
          message={`Remover ${toRemove.volunteer.full_name} da função "${toRemove.role_name}"?`}
          busy={busy}
          onCancel={() => setToRemove(null)}
          onConfirm={() => removeAssignment(toRemove)}
        />
      )}
    </section>
  );
}

function AssignForm({
  members,
  points,
  busy,
  onSubmit,
}: {
  members: MinistryVolunteerOut[];
  points: Map<number, number>;
  busy: boolean;
  onSubmit: (volunteerId: number, roleName: string, pts: AssignmentPoints) => void;
}) {
  const [volunteerId, setVolunteerId] = useState('');
  const [roleName, setRoleName] = useState('');
  const [pts, setPts] = useState<AssignmentPoints>(1);
  const [formError, setFormError] = useState<string | null>(null);

  function handle(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!volunteerId) return setFormError('Selecione um voluntário.');
    if (!roleName.trim()) return setFormError('Informe a função (ex.: Violão, Câmera 1).');
    onSubmit(Number(volunteerId), roleName, pts);
    setRoleName('');
    setVolunteerId('');
    setPts(1);
  }

  return (
    <form onSubmit={handle} className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="font-semibold text-slate-900">Adicionar à escala</h2>
      {formError && <Banner kind="error" message={formError} />}
      {members.length === 0 && (
        <p className="text-sm text-slate-500">A equipa deste ministério está vazia. Vincule voluntários na aba "Equipa do Ministério".</p>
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
          <input
            value={roleName}
            onChange={(e) => setRoleName(e.target.value)}
            maxLength={255}
            placeholder="Ex.: Violão, Câmera 1"
            className={inputClass}
          />
        </Field>
        <Field label="Peso (pontos)">
          <select value={pts} onChange={(e) => setPts(Number(e.target.value) as AssignmentPoints)} className={inputClass}>
            <option value={1}>1</option>
            <option value={2}>2</option>
            <option value={3}>3</option>
          </select>
        </Field>
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={busy || members.length === 0} className={primaryButton}>
          <Plus size={16} /> {busy ? 'Adicionando...' : 'Adicionar'}
        </button>
      </div>
    </form>
  );
}

// ---------- Aba 2: Equipa do Ministério ----------

function TeamTab({ ministryId }: { ministryId: number }) {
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
      setError(apiErrorMessage(err, 'Não foi possível carregar a equipa.'));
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
        <p className="text-sm text-slate-500">{members.length} voluntário(s) na equipa.</p>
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
      {loading && <p className="text-sm text-slate-500">Carregando equipa...</p>}

      {!loading && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Telefone</th>
                <th className="px-4 py-3">Observações</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">{m.volunteer.full_name}</td>
                  <td className="px-4 py-3 text-slate-600">{m.volunteer.phone || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{m.volunteer.notes || '—'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        m.volunteer.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {m.volunteer.is_active ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end">
                      <button
                        onClick={() => setToUnlink(m)}
                        className="flex items-center gap-1 rounded-md px-2 py-1 text-sm text-red-600 hover:bg-red-50"
                      >
                        <Trash2 size={14} /> Desvincular
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {members.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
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
        <Field label="Telefone">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Observações">
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Voluntário ativo
        </label>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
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
          <p className="text-sm text-slate-500">Carregando voluntários...</p>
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
          <p className="text-sm text-slate-500">Todos os voluntários já estão nesta equipa.</p>
        )}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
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
  const [adminSelectedId, setAdminSelectedId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>('schedule');

  useEffect(() => {
    api
      .get<MinistryOut[]>('/api/ministries')
      .then((res) => {
        setMinistries(res.data);
        setAdminSelectedId((current) => current ?? res.data[0]?.id ?? null);
      })
      .catch((err) => setError(apiErrorMessage(err, 'Não foi possível carregar os ministérios.')))
      .finally(() => setLoadingMinistries(false));
  }, []);

  if (!user) return null;

  // PRESIDENT: fixo no próprio ministério. ADMIN: escolhe via seletor.
  const ministryId = user.role === 'PRESIDENT' ? user.ministry_id : adminSelectedId;
  const ministry = ministries.find((m) => m.id === ministryId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Presidência</h1>
          {user.role === 'PRESIDENT' && ministry && (
            <div className="mt-2 flex items-center gap-2">
              <span
                className="h-4 w-4 rounded-full border border-slate-200"
                style={{ backgroundColor: ministry.color_hex ?? '#e2e8f0' }}
                aria-hidden
              />
              <span className="text-sm font-medium text-slate-700">{ministry.name}</span>
            </div>
          )}
          {user.role === 'ADMIN' && <p className="text-sm text-slate-500">Gerencie a escala e a equipa de um ministério.</p>}
        </div>

        {user.role === 'ADMIN' && (
          <div className="sm:w-72">
            <Field label="Ministério">
              <select
                value={adminSelectedId ?? ''}
                onChange={(e) => setAdminSelectedId(e.target.value ? Number(e.target.value) : null)}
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
      {loadingMinistries && <p className="text-sm text-slate-500">Carregando ministérios...</p>}

      {!loadingMinistries && ministryId === null && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          <CalendarDays className="mx-auto mb-2 text-slate-400" size={20} />
          Nenhum ministério disponível para gerenciar. Verifique o vínculo do seu usuário com um ministério.
        </div>
      )}

      {ministryId !== null && (
        <>
          <nav className="flex gap-1 border-b border-slate-200" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
                  tab === t.id ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          {tab === 'schedule' && <ScheduleTab key={`s-${ministryId}`} ministryId={ministryId} />}
          {tab === 'team' && <TeamTab key={`t-${ministryId}`} ministryId={ministryId} />}
        </>
      )}
    </div>
  );
}
