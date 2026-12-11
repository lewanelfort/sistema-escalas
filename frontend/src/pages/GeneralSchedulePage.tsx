import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, Printer, Search } from 'lucide-react';
import { api } from '../api/client';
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

function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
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
          <h1 className="text-2xl font-semibold text-slate-900">Escala Geral</h1>
          <p className="text-sm text-slate-500">Consulte as escalas por culto ou evento.</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              placeholder="Buscar voluntário..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 sm:w-64"
            />
          </div>

          <select
            value={ministryId}
            onChange={(e) => setMinistryId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            aria-label="Filtrar por ministério"
          >
            <option value="">Todos os ministérios</option>
            {ministries.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.name}
              </option>
            ))}
          </select>

          <button
            onClick={() => window.print()}
            className="flex items-center justify-center gap-2 rounded-md bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            <Printer size={16} />
            Imprimir / PDF
          </button>
        </div>
      </div>

      {loading && <p className="text-sm text-slate-500">Carregando escala...</p>}

      {error && (
        <div role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {!loading && !error && visibleEvents.length === 0 && (
        <p className="rounded-md bg-white p-6 text-center text-sm text-slate-500 shadow-sm">
          Nenhuma escala encontrada para os filtros selecionados.
        </p>
      )}

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {visibleEvents.map((event) => (
          <article key={event.id} className="print-card flex flex-col rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
            <header className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-900">{event.title}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
                <span className="flex items-center gap-1 capitalize">
                  <CalendarDays size={14} />
                  {formatDate(event.date)}
                </span>
                {event.time && (
                  <span className="flex items-center gap-1">
                    <Clock size={14} />
                    {event.time}
                  </span>
                )}
              </div>
            </header>

            <div className="space-y-4 px-5 py-4">
              {event.ministries.map((ministry) => (
                <section key={ministry.ministry_id}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-600">{ministry.ministry_name}</h3>
                  <ul className="mt-2 space-y-2">
                    {ministry.roles.map((role) => (
                      <li key={role.role} className="text-sm">
                        <span className="font-medium text-slate-700">{role.role}: </span>
                        <span className="text-slate-600">{role.volunteers.map((v) => v.name).join(', ')}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}