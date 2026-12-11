import { useEffect, useMemo, useState } from 'react';
import { Clock, Printer, Search, Users } from 'lucide-react';
import { api } from '../api/client';
import { inputClass, secondaryButton } from '../components/ui';
import type { Ministry, MinistryGroup, ScheduleEvent } from '../types';

interface ScheduleItem {
  assignment_id: number;
  service_id: number;
  service_title: string;
  service_date: string;
  start_time: string;
  end_time: string;
  ministry_id: number;
  ministry_name: string;
  ministry_color_hex?: string | null;
  volunteer_id: number;
  volunteer_name: string;
  role_name: string;
  points: number;
}

interface ScheduleResponse {
  items: ScheduleItem[];
}

function buildScheduleEvents(items: ScheduleItem[]): ScheduleEvent[] {
  const eventMap = new Map<number, ScheduleEvent>();

  for (const item of items) {
    let event = eventMap.get(item.service_id);
    if (!event) {
      const start = item.start_time.slice(0, 5);
      const end = item.end_time.slice(0, 5);
      event = {
        id: item.service_id,
        title: item.service_title,
        date: item.service_date,
        time: `${start} – ${end}`,
        ministries: [],
      };
      eventMap.set(item.service_id, event);
    }

    let ministry = event.ministries.find((m) => m.ministry_id === item.ministry_id);
    if (!ministry) {
      ministry = {
        ministry_id: item.ministry_id,
        ministry_name: item.ministry_name,
        // Cor do ministério que a API já manda (antes era descartada aqui).
        ministry_color_hex: item.ministry_color_hex ?? null,
        roles: [],
      };
      event.ministries.push(ministry);
    }

    let role = ministry.roles.find((r) => r.role === item.role_name);
    if (!role) {
      role = {
        role: item.role_name,
        volunteers: [],
      };
      ministry.roles.push(role);
    }

    if (!role.volunteers.some((v) => v.id === item.volunteer_id)) {
      role.volunteers.push({
        id: item.volunteer_id,
        name: item.volunteer_name,
      });
    }
  }

  return Array.from(eventMap.values()).sort((a, b) =>
    `${a.date}${a.time ?? ''}`.localeCompare(`${b.date}${b.time ?? ''}`),
  );
}

function formatDateLong(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
}

/** Data curta para a etiqueta da ficha, ex.: "DOM · 14 DEZ". */
function formatDateLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const weekday = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const day = d.toLocaleDateString('pt-BR', { day: '2-digit' });
  const month = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  return `${weekday} · ${day} ${month}`;
}

function countVolunteers(event: ScheduleEvent): number {
  const ids = new Set<number>();
  for (const ministry of event.ministries) {
    for (const role of ministry.roles) {
      for (const v of role.volunteers) ids.add(v.id);
    }
  }
  return ids.size;
}

export default function GeneralSchedulePage() {
  const [events, setEvents] = useState<ScheduleEvent[]>([]);
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [ministryId, setMinistryId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Ministry[]>('/api/ministries')
      .then((res) => setMinistries(res.data))
      .catch(() => setMinistries([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get<ScheduleResponse>('/api/schedule/general', {
        params: ministryId ? { ministry_id: ministryId } : undefined,
      })
      .then((res) => {
        if (!cancelled) {
          const items = Array.isArray(res.data?.items) ? res.data.items : [];
          setEvents(buildScheduleEvents(items));
        }
      })
      .catch(() => {
        if (!cancelled) setError('Não foi possível carregar a escala. Tente novamente.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ministryId]);

  const visibleEvents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return events
      .map((event) => {
        const filteredMinistries: MinistryGroup[] = event.ministries
          .filter((m) => !ministryId || String(m.ministry_id) === ministryId)
          .map((m) => ({
            ...m,
            roles: m.roles
              .map((r) => ({
                ...r,
                volunteers: term ? r.volunteers.filter((v) => v.name.toLowerCase().includes(term)) : r.volunteers,
              }))
              .filter((r) => r.volunteers.length > 0),
          }))
          .filter((m) => m.roles.length > 0);
        return { ...event, ministries: filteredMinistries };
      })
      .filter((event) => event.ministries.length > 0);
  }, [events, ministryId, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 print:hidden md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-accent-ink">Arquivo de serviço</p>
          <h1 className="font-display text-3xl font-bold text-ink">Escala Geral</h1>
          <p className="mt-1 text-sm text-muted">Consulte as escalas por culto ou evento.</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative">
            <label htmlFor="busca-voluntario" className="sr-only">
              Buscar voluntário
            </label>
            <Search
              size={16}
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
            />
            <input
              id="busca-voluntario"
              type="search"
              placeholder="Buscar voluntário..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${inputClass} pl-9 sm:w-64`}
            />
          </div>

          <select
            value={ministryId}
            onChange={(e) => setMinistryId(e.target.value)}
            className={`${inputClass} sm:w-auto`}
            aria-label="Filtrar por ministério"
          >
            <option value="">Todos os ministérios</option>
            {ministries.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.name}
              </option>
            ))}
          </select>

          <button onClick={() => window.print()} className={secondaryButton}>
            <Printer size={16} aria-hidden />
            Imprimir / PDF
          </button>
        </div>
      </div>

      {loading && <p className="text-sm text-muted">Carregando escala...</p>}

      {error && (
        <div role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-ink">
          {error}
        </div>
      )}

      {!loading && !error && visibleEvents.length === 0 && (
        <p className="ficha rounded-2xl p-8 text-center text-sm text-muted">
          Nenhuma escala encontrada para os filtros selecionados.
        </p>
      )}

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {visibleEvents.map((event) => {
          const total = countVolunteers(event);
          return (
            <article key={event.id} className="print-card ficha relative flex flex-col rounded-3xl">
              <header className="border-b border-dashed border-line px-5 pb-4 pt-6">
                <span className="etiqueta absolute -top-3 left-5">
                  {formatDateLabel(event.date)}
                  {event.time ? ` · ${event.time.split(' – ')[0]}` : ''}
                </span>
                <span className="carimbo absolute right-4 top-4 text-accent-ink">
                  {total} {total === 1 ? 'escalado' : 'escalados'}
                </span>
                <h2 className="pr-28 font-display text-xl font-bold leading-tight text-ink">{event.title}</h2>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm capitalize text-muted">
                  {formatDateLong(event.date)}
                  {event.time && (
                    <span className="inline-flex items-center gap-1 normal-case">
                      <Clock size={14} aria-hidden />
                      {event.time}
                    </span>
                  )}
                </p>
              </header>

              <div className="space-y-4 px-5 py-4">
                {event.ministries.map((ministry) => (
                  <section key={ministry.ministry_id}>
                    <h3 className="inline-flex items-center gap-2 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-ink">
                      <span
                        aria-hidden
                        className="h-2.5 w-2.5 rounded-full border border-line-strong"
                        style={{ backgroundColor: ministry.ministry_color_hex || 'var(--accent)' }}
                      />
                      {ministry.ministry_name}
                    </h3>
                    <ul className="mt-2.5 space-y-1.5">
                      {ministry.roles.map((role) => (
                        <li
                          key={role.role}
                          className="flex items-start gap-2 rounded-xl bg-surface-2/60 px-3 py-2 text-sm"
                        >
                          <Users size={15} aria-hidden className="mt-0.5 shrink-0 text-faint" />
                          <span>
                            <span className="font-bold text-ink">{role.role}: </span>
                            <span className="text-muted">{role.volunteers.map((v) => v.name).join(', ')}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
