import type { Ministry, MinistryGroup, ProgramPart, ScheduleEvent } from '../types';

/*
 * Lógica pura da Escala Geral (calendário do mês, detalhe por dia e
 * folha mensal por ministério). Fica separada da página para poder ser
 * testada com dados fictícios sem montar a tela.
 */

export interface ScheduleItem {
  assignment_id: number;
  service_id: number;
  service_title: string;
  service_date: string;
  start_time: string;
  end_time?: string | null;
  ministry_id: number;
  ministry_name: string;
  ministry_color_hex?: string | null;
  volunteer_id: number;
  volunteer_name: string;
  role_name: string;
  points: number;
}

export interface ScheduleEventInfo {
  service_id: number;
  service_title: string;
  service_date: string;
  start_time: string;
  end_time?: string | null;
  has_assignments: boolean;
}

function timeRange(start: string, end?: string | null): string {
  const s = start.slice(0, 5);
  return end ? `${s} – ${end.slice(0, 5)}` : s;
}

/**
 * Monta os cultos do período a partir da resposta da API.
 * `eventInfos` traz todos os cultos do período (inclusive os vazios);
 * `items` traz as escalações. Sem `eventInfos` (API antiga), os cultos
 * são derivados das escalações, como antes.
 */
export function buildScheduleEvents(
  items: ScheduleItem[],
  eventInfos: ScheduleEventInfo[] = [],
  programParts: ProgramPart[] = [],
): ScheduleEvent[] {
  const eventMap = new Map<number, ScheduleEvent>();

  for (const info of eventInfos) {
    eventMap.set(info.service_id, {
      id: info.service_id,
      title: info.service_title,
      date: info.service_date,
      time: timeRange(info.start_time, info.end_time),
      ministries: [],
      program_parts: [],
    });
  }

  for (const part of programParts) {
    const event = eventMap.get(part.service_id);
    if (event) (event.program_parts ??= []).push(part);
  }

  for (const item of items) {
    let event = eventMap.get(item.service_id);
    if (!event) {
      event = {
        id: item.service_id,
        title: item.service_title,
        date: item.service_date,
        time: timeRange(item.start_time, item.end_time),
        ministries: [],
        program_parts: programParts.filter((part) => part.service_id === item.service_id),
      };
      eventMap.set(item.service_id, event);
    }

    let ministry = event.ministries.find((m) => m.ministry_id === item.ministry_id);
    if (!ministry) {
      ministry = {
        ministry_id: item.ministry_id,
        ministry_name: item.ministry_name,
        ministry_color_hex: item.ministry_color_hex ?? null,
        roles: [],
      };
      event.ministries.push(ministry);
    }

    let role = ministry.roles.find((r) => r.role === item.role_name);
    if (!role) {
      role = { role: item.role_name, volunteers: [] };
      ministry.roles.push(role);
    }

    if (!role.volunteers.some((v) => v.id === item.volunteer_id)) {
      role.volunteers.push({ id: item.volunteer_id, name: item.volunteer_name });
    }
  }

  return Array.from(eventMap.values()).sort((a, b) =>
    `${a.date}${a.time ?? ''}`.localeCompare(`${b.date}${b.time ?? ''}`),
  );
}

export function countVolunteers(event: ScheduleEvent): number {
  const ids = new Set<number>();
  for (const ministry of event.ministries) {
    for (const role of ministry.roles) {
      for (const v of role.volunteers) ids.add(v.id);
    }
  }
  return ids.size;
}

/** Culto sem ninguém escalado (buraco do mês). */
export function isEmptyEvent(event: ScheduleEvent): boolean {
  return event.ministries.length === 0;
}

/**
 * Aplica busca e filtro de ministério sobre o detalhe.
 * - Busca por nome: só cultos com alguém que combine.
 * - Filtro de ministério: cultos daquele ministério e também os
 *   totalmente vazios (o buraco continua visível para qualquer filtro).
 * - Sem filtro: tudo, inclusive cultos vazios.
 */
export function filterEvents(
  events: ScheduleEvent[],
  ministryId: string,
  search: string,
  coordinatorId?: number | null,
): ScheduleEvent[] {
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
              volunteers: term
                ? r.volunteers.filter((v) => v.name.toLowerCase().includes(term))
                : r.volunteers,
            }))
            .filter((r) => r.volunteers.length > 0),
        }))
        .filter((m) => m.roles.length > 0);
      const parts = (event.program_parts ?? []).filter((part) => {
        if (ministryId && String(part.ministry_id ?? '') !== ministryId) {
          // Filtro na Escola Sabatina (coordenador) mostra o programa inteiro.
          if (!coordinatorId || ministryId !== String(coordinatorId)) return false;
        }
        if (!term) return true;
        return (
          part.name.toLowerCase().includes(term) ||
          (part.volunteer_name ?? '').toLowerCase().includes(term) ||
          (part.ministry_name ?? '').toLowerCase().includes(term)
        );
      });
      return { ...event, ministries: filteredMinistries, program_parts: parts };
    })
    .filter((event, index) => {
      if (event.ministries.length > 0 || (event.program_parts?.length ?? 0) > 0) return true;
      // Culto vazio só aparece sem busca (busca é por pessoa).
      return !term && isEmptyEvent(events[index]);
    });
}

export function groupEventsByDate(events: ScheduleEvent[]): Map<string, ScheduleEvent[]> {
  const map = new Map<string, ScheduleEvent[]>();
  for (const event of events) {
    const list = map.get(event.date);
    if (list) list.push(event);
    else map.set(event.date, [event]);
  }
  return map;
}

/** Cores dos ministérios com escala num conjunto de cultos (pontinhos do celular). */
export function ministryColors(events: ScheduleEvent[]): string[] {
  const colors: string[] = [];
  for (const event of events) {
    for (const ministry of event.ministries) {
      const color = ministry.ministry_color_hex || 'var(--accent)';
      if (!colors.includes(color)) colors.push(color);
    }
  }
  return colors;
}

// ---------- Datas (sem fuso: tudo em YYYY-MM-DD local) ----------

export function toISODate(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export function todayISO(now = new Date()): string {
  return toISODate(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Primeiro e último dia do mês exibido (month é 0–11). */
export function monthRange(year: number, month: number): { start: string; end: string } {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return { start: toISODate(year, month, 1), end: toISODate(year, month, lastDay) };
}

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export interface CalendarCell {
  iso: string;
  day: number;
  inMonth: boolean;
}

/** Grade do calendário: semanas começando no domingo, com dias vizinhos. */
export function calendarCells(year: number, month: number): CalendarCell[] {
  const firstWeekday = new Date(year, month, 1).getDay(); // 0 = domingo
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const total = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
  const cells: CalendarCell[] = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(year, month, 1 - firstWeekday + i);
    cells.push({
      iso: toISODate(d.getFullYear(), d.getMonth(), d.getDate()),
      day: d.getDate(),
      inMonth: d.getMonth() === month,
    });
  }
  return cells;
}

/** "dezembro de 2026" */
export function monthLabel(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

// ---------- Folha mensal por ministério (PDF) ----------

export interface MinistrySheetRow {
  event: ScheduleEvent;
  /** Nomes por função, na mesma ordem de `roles`. Vazio = ninguém naquela função. */
  cells: string[][];
}

export interface MinistrySheet {
  ministryId: number;
  ministryName: string;
  ministrySlug?: string | null;
  ministryLogoDataUrl?: string | null;
  ministryColorHex: string | null;
  roles: string[];
  rows: MinistrySheetRow[];
  hasAssignments: boolean;
}

/**
 * Monta as folhas do PDF do mês: uma por ministério, cultos nas linhas
 * e funções nas colunas. Só entram cultos em que o ministério escalou
 * alguém — dia sem ninguém daquele ministério fica fora da folha, sem
 * linha vazia (a Escola Sabatina, por exemplo, só tem sábados; os
 * outros dias do mês não aparecem). Na tela da Escala Geral o culto
 * vazio continua visível como buraco; o corte é só na folha baixada.
 *
 * - Escola Sabatina (coordenador): só cultos com programa montado
 *   (partes) ou com escalados dela.
 * - Ministério específico: a folha dele sai mesmo sem nenhuma escala
 *   no mês (com aviso, em vez de página em branco confusa).
 * - "Todos": ministérios sem nenhuma escala no mês são pulados, para
 *   não imprimir folha vazia atrás de folha vazia.
 */
export function buildMinistrySheets(
  events: ScheduleEvent[],
  ministries: Ministry[],
  selection: 'all' | number,
): MinistrySheet[] {
  const chosen =
    selection === 'all' ? ministries : ministries.filter((m) => m.id === selection);

  const sheets: MinistrySheet[] = [];
  for (const ministry of chosen) {
    // Folha da Escola Sabatina (coordenador): as partes do programa
    // viram as colunas, com ministério/voluntário responsável na célula.
    if (ministry.is_coordinator) {
      const partNames: string[] = [];
      let hasProgram = false;
      for (const event of events) {
        for (const part of event.program_parts ?? []) {
          hasProgram = true;
          if (!partNames.includes(part.name)) partNames.push(part.name);
        }
      }
      if (hasProgram) {
        const rows = events
          .filter(
            (event) =>
              (event.program_parts?.length ?? 0) > 0 ||
              event.ministries.some(
                (m) => m.ministry_id === ministry.id && m.roles.some((r) => r.volunteers.length > 0),
              ),
          )
          .map((event) => {
            const cells = partNames.map((partName) => {
              const part = (event.program_parts ?? []).find((x) => x.name === partName);
              if (!part) return [];
              const who = [part.ministry_name, part.volunteer_name].filter(Boolean).join(' · ');
              return who ? [who] : [];
            });
            return { event, cells };
          });
        sheets.push({
          ministryId: ministry.id,
          ministryName: ministry.name,
          ministrySlug: ministry.slug ?? null,
          ministryLogoDataUrl: ministry.logo_data_url ?? null,
          ministryColorHex: ministry.color_hex ?? null,
          roles: partNames,
          rows,
          hasAssignments: true,
        });
        continue;
      }
    }
    const roles: string[] = [];
    let hasAssignments = false;
    for (const event of events) {
      const group = event.ministries.find((m) => m.ministry_id === ministry.id);
      if (!group) continue;
      for (const role of group.roles) {
        if (role.volunteers.length > 0) hasAssignments = true;
        if (!roles.includes(role.role)) roles.push(role.role);
      }
    }

    if (selection === 'all' && !hasAssignments) continue;

    const rows = events
      .filter((event) =>
        event.ministries.some(
          (m) => m.ministry_id === ministry.id && m.roles.some((r) => r.volunteers.length > 0),
        ),
      )
      .map((event) => {
        const group = event.ministries.find((m) => m.ministry_id === ministry.id);
        const cells = roles.map((roleName) => {
          const role = group?.roles.find((r) => r.role === roleName);
          return role ? role.volunteers.map((v) => v.name) : [];
        });
        return { event, cells };
      });

    sheets.push({
      ministryId: ministry.id,
      ministryName: ministry.name,
      ministrySlug: ministry.slug ?? null,
      ministryLogoDataUrl: ministry.logo_data_url ?? null,
      ministryColorHex: ministry.color_hex ?? null,
      roles,
      rows,
      hasAssignments,
    });
  }
  return sheets;
}
