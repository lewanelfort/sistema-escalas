import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowDown, ArrowUp, Copy, ListPlus, Plus, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import {
  Banner,
  Field,
  apiErrorMessage,
  formatDateBR,
  formatTime,
  inputClass,
  primaryButton,
  secondaryButton,
} from '../components/ui';
import { MinistryBadge } from '../components/MinistryBadge';
import type { MinistryOut } from '../types/admin';
import type { ProgramPart } from '../types';
import type { CopyPreviousOut, ServiceOut, VolunteerOut } from '../types/presidency';

/*
 * Programa da Escola Sabatina: o presidente coordenador monta as
 * partes do programa de sábado e designa voluntário e/ou ministério
 * responsável por cada parte. Backend restringe a escrita a admin +
 * presidente coordenador.
 */
export function ProgramTab({
  ministries,
  coordinatorMinistryId,
}: {
  ministries: MinistryOut[];
  coordinatorMinistryId: number | null;
}) {
  const [services, setServices] = useState<ServiceOut[]>([]);
  const [serviceId, setServiceId] = useState('');
  const [parts, setParts] = useState<ProgramPart[]>([]);
  const [volunteers, setVolunteers] = useState<VolunteerOut[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [newName, setNewName] = useState('');

  const service = services.find((s) => String(s.id) === serviceId) ?? null;

  useEffect(() => {
    api
      .get<ServiceOut[]>('/api/services')
      .then((res) =>
        setServices(
          [...res.data].sort((a, b) =>
            `${a.service_date}${a.start_time}`.localeCompare(`${b.service_date}${b.start_time}`),
          ),
        ),
      )
      .catch((err) => setError(apiErrorMessage(err, 'Não foi possível carregar os cultos.')));
    api
      .get<VolunteerOut[]>('/api/volunteers')
      .then((res) => setVolunteers(res.data.filter((v) => v.is_active)))
      .catch(() => setVolunteers([]));
  }, []);

  const loadParts = useCallback(async (sid: number) => {
    setLoading(true);
    try {
      const res = await api.get<ProgramPart[]>(`/api/services/${sid}/program-parts`);
      setParts(res.data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível carregar o programa.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (service) loadParts(service.id);
    else setParts([]);
  }, [service, loadParts]);

  async function run(action: () => Promise<void>, okMessage: string) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await action();
      setSuccess(okMessage);
      if (service) await loadParts(service.id);
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível salvar o programa.'));
    } finally {
      setBusy(false);
    }
  }

  function copyPreviousProgram() {
    if (!service || coordinatorMinistryId === null) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    api
      .post<CopyPreviousOut>('/api/assignments/copy-previous', {
        service_id: service.id,
        ministry_id: coordinatorMinistryId,
        include_assignments: false,
        include_program: true,
      })
      .then(async (res) => {
        const r = res.data;
        setSuccess(
          r.program_source_service
            ? `${r.program_copied} parte(s) copiada(s) do programa de ${formatDateBR(r.program_source_service.service_date)}` +
                (r.program_skipped > 0 ? ` (${r.program_skipped} já existia(m) neste culto).` : '.')
            : 'Nenhum culto anterior com programa para copiar.',
        );
        await loadParts(service.id);
      })
      .catch((err) => setError(apiErrorMessage(err, 'Erro ao copiar o programa anterior.')))
      .finally(() => setBusy(false));
  }

  function useTemplate() {
    if (!service) return;
    run(
      async () => {
        await api.post(`/api/services/${service.id}/program-parts/default-template`);
      },
      'Programa padrão criado. Agora designe os responsáveis de cada parte.',
    );
  }

  function addPart(e: FormEvent) {
    e.preventDefault();
    if (!service || !newName.trim()) return;
    run(async () => {
      await api.post(`/api/services/${service.id}/program-parts`, { name: newName.trim() });
      setNewName('');
    }, 'Parte adicionada ao programa.');
  }

  function updatePart(part: ProgramPart, patch: Partial<ProgramPart>) {
    if (!service) return;
    run(async () => {
      await api.put(`/api/services/${service.id}/program-parts/${part.id}`, {
        name: patch.name ?? part.name,
        volunteer_id: patch.volunteer_id !== undefined ? patch.volunteer_id : part.volunteer_id,
        ministry_id: patch.ministry_id !== undefined ? patch.ministry_id : part.ministry_id,
        notes: patch.notes !== undefined ? patch.notes : part.notes,
      });
    }, 'Parte atualizada.');
  }

  function move(index: number, delta: number) {
    if (!service) return;
    const next = [...parts];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setParts(next);
    run(async () => {
      await api.post(`/api/services/${service.id}/program-parts/reorder`, {
        ordered_ids: next.map((p) => p.id),
      });
    }, 'Ordem do programa atualizada.');
  }

  function removePart(part: ProgramPart) {
    if (!service) return;
    run(async () => {
      await api.delete(`/api/services/${service.id}/program-parts/${part.id}`);
    }, `Parte "${part.name}" removida.`);
  }

  return (
    <section className="space-y-5">
      <p className="text-sm text-muted">
        Monte o programa da Escola Sabatina de cada sábado: as partes na ordem, com o voluntário e/ou
        o ministério responsável por cada uma. Aparece na Escala Geral e na folha da Escola Sabatina.
      </p>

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
      {!service && <p className="text-sm text-muted">Selecione o sábado para montar o programa.</p>}
      {loading && <p className="text-sm text-muted">Carregando programa...</p>}

      {service && !loading && parts.length === 0 && (
        <div className="rounded-2xl border border-line bg-surface p-6 text-center shadow-card">
          <p className="text-sm text-muted">Este culto ainda não tem programa montado.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button onClick={copyPreviousProgram} disabled={busy} className={primaryButton}>
              <Copy size={16} aria-hidden /> Copiar programa do sábado anterior
            </button>
            <button onClick={useTemplate} disabled={busy} className={secondaryButton}>
              <ListPlus size={16} aria-hidden /> Usar programa padrão
            </button>
          </div>
          <p className="mt-2 text-xs text-faint">
            Abertura, Louvor, Oração, Boas-vindas, Informativo/Missão, Estudo da Lição e Encerramento —
            tudo editável depois.
          </p>
        </div>
      )}

      {service && parts.length > 0 && (
        <>
          <div className="flex justify-end">
            <button onClick={copyPreviousProgram} disabled={busy} className={secondaryButton}>
              <Copy size={16} aria-hidden /> Copiar programa do sábado anterior
            </button>
          </div>
          <ol className="space-y-3">
          {parts.map((part, index) => {
            const ministry = ministries.find((m) => m.id === part.ministry_id);
            return (
              <li key={part.id} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-label font-display text-sm font-bold text-on-label">
                    {index + 1}
                  </span>
                  <input
                    defaultValue={part.name}
                    key={`${part.id}-${part.name}`}
                    aria-label={`Nome da parte ${index + 1}`}
                    className={`${inputClass} font-semibold`}
                    onBlur={(e) => {
                      const value = e.target.value.trim();
                      if (value && value !== part.name) updatePart(part, { name: value });
                    }}
                  />
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => move(index, -1)}
                      disabled={busy || index === 0}
                      aria-label={`Subir ${part.name}`}
                      className="grid min-h-[44px] min-w-[44px] place-items-center rounded-xl text-muted hover:bg-surface-2 disabled:opacity-40"
                    >
                      <ArrowUp size={16} aria-hidden />
                    </button>
                    <button
                      onClick={() => move(index, 1)}
                      disabled={busy || index === parts.length - 1}
                      aria-label={`Descer ${part.name}`}
                      className="grid min-h-[44px] min-w-[44px] place-items-center rounded-xl text-muted hover:bg-surface-2 disabled:opacity-40"
                    >
                      <ArrowDown size={16} aria-hidden />
                    </button>
                    <button
                      onClick={() => removePart(part)}
                      disabled={busy}
                      aria-label={`Remover ${part.name}`}
                      className="grid min-h-[44px] min-w-[44px] place-items-center rounded-xl text-danger-ink hover:bg-danger-soft disabled:opacity-40"
                    >
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field label="Ministério responsável">
                    <select
                      value={part.ministry_id ?? ''}
                      disabled={busy}
                      onChange={(e) =>
                        updatePart(part, { ministry_id: e.target.value ? Number(e.target.value) : null })
                      }
                      className={inputClass}
                    >
                      <option value="">Nenhum ministério</option>
                      {ministries.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Voluntário responsável">
                    <select
                      value={part.volunteer_id ?? ''}
                      disabled={busy}
                      onChange={(e) =>
                        updatePart(part, { volunteer_id: e.target.value ? Number(e.target.value) : null })
                      }
                      className={inputClass}
                    >
                      <option value="">Nenhum voluntário</option>
                      {volunteers.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.full_name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                {(ministry || part.volunteer_name) && (
                  <p className="mt-3 flex items-center gap-2 text-sm text-muted">
                    {ministry && (
                      <MinistryBadge
                        name={ministry.name}
                        slug={ministry.slug}
                        colorHex={ministry.color_hex}
                        logoDataUrl={ministry.logo_data_url}
                        size="sm"
                      />
                    )}
                    <span>
                      {part.ministry_name ?? ''}
                      {part.ministry_name && part.volunteer_name ? ' · ' : ''}
                      {part.volunteer_name ?? ''}
                    </span>
                  </p>
                )}
              </li>
            );
          })}
          </ol>
        </>
      )}

      {service && (
        <form
          onSubmit={addPart}
          className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <Field label="Nova parte do programa">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={120}
                placeholder="Ex.: Momento infantil"
                className={inputClass}
              />
            </Field>
          </div>
          <button type="submit" disabled={busy || !newName.trim()} className={secondaryButton}>
            <Plus size={16} aria-hidden /> Adicionar parte
          </button>
        </form>
      )}
    </section>
  );
}
