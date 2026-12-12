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
 * Nome curto do ministério para a célula do programa na folha:
 * "Ministério da Música" -> "Música", "Ministério da Criança" ->
 * "Criança", "Escola Sabatina" -> "Esc. Sabatina", "ASA — Ação
 * Solidária Adventista" -> "ASA". Fora desses padrões, fica como
 * está. O voluntário continua com o nome completo; a abreviação é
 * só para a célula de 9 colunas não quebrar em 3–4 linhas.
 */
export function abbreviateMinistryName(name: string): string {
  const trimmed = name.trim();
  if (/^escola sabatina$/i.test(trimmed)) return 'Esc. Sabatina';
  const dash = trimmed.match(/^([A-ZÀ-Ú]{2,6})\s*[—–-]\s*.+$/);
  if (dash) return dash[1];
  const ministerio = trimmed.match(/^minist[ée]rio\s+(?:d[aeo]s?\s+)?(.+)$/i);
  if (ministerio) return ministerio[1].trim();
  return trimmed;
}

/** Linhas estimadas de um texto numa coluna com `charsPerLine` caracteres. */
function wrapLines(text: string, charsPerLine: number): number {
  const limit = Math.max(4, charsPerLine);
  let lines = 1;
  let current = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    // Palavra maior que a coluna quebra no meio (overflow-wrap: anywhere).
    let rest = word.length;
    while (rest > limit) {
      if (current > 0) lines += 1;
      lines += 1;
      rest -= limit;
      current = 0;
    }
    if (current === 0) current = rest;
    else if (current + 1 + rest <= limit) current += 1 + rest;
    else {
      lines += 1;
      current = rest;
    }
  }
  return lines;
}

/**
 * Fonte (rem) da tabela da folha: parte da escala por nº de cultos e
 * colunas e, se o conteúdo estimado (linhas que cada célula quebra
 * na largura da coluna) estourar a altura útil da folha, reduz em
 * degraus até caber — piso de 0.5rem, nunca corta linha em silêncio
 * antes de tentar o piso. Folha que já cabia mantém a fonte atual.
 */
export function sheetTableFontRem(sheet: MinistrySheet): number {
  const rowCount = sheet.rows.length;
  const colCount = 2 + sheet.roles.length;
  let base =
    rowCount <= 3 ? 1.45 : rowCount <= 5 ? 1.3 : rowCount <= 8 ? 1.12 : rowCount <= 11 ? 0.95 : rowCount <= 14 ? 0.82 : rowCount <= 18 ? 0.72 : rowCount <= 24 ? 0.64 : 0.58;
  if (colCount >= 9) base *= 0.85;
  else if (colCount >= 7) base *= 0.92;
  // Folha comum (poucas colunas) já cabia na escala por cultos;
  // o encolhimento pelo conteúdo é para folha larga, onde a célula
  // estreita quebra em 3–4 linhas e estoura a altura.
  if (rowCount === 0 || sheet.roles.length < 6) return base;

  // Largura útil da tabela: folha 1077px − padding da folha (68px)
  // − padding da caixa da tabela (20px). Colunas nas larguras fixas
  // do colgroup da folha (muitas colunas: data 11% + culto 12%;
  // folha comum: 14% + 14% para data/hora e título caberem).
  const innerWidth = 989;
  const manyCols = sheet.roles.length >= 6;
  const datePct = manyCols ? 0.11 : 0.14;
  const cultoPct = manyCols ? 0.12 : 0.14;
  const roleWidth =
    (innerWidth * (1 - datePct - cultoPct)) / Math.max(1, sheet.roles.length);
  const colWidths = [
    innerWidth * datePct,
    innerWidth * cultoPct,
    ...sheet.roles.map(() => roleWidth),
  ];
  // Altura útil da tabela: folha 748px − paddings/cabeçalho/rodapé,
  // com folga para bordas e arredondamentos do navegador.
  const availableHeight = 495;

  const estimatedHeight = (fontRem: number): number => {
    const fontPx = fontRem * 16;
    const cellPaddingPx = (manyCols ? 0.9 : 1.2) * fontPx; // laterais da célula
    const chars = (col: number, factor: number) =>
      Math.floor((colWidths[col] - cellPaddingPx) / (fontPx * factor));
    // Cabeçalho: Courier maiúsculo a 0.9em (0.76em com muitas colunas).
    const headerTexts = ['Data', 'Culto', ...sheet.roles];
    const headerLines = Math.max(
      ...headerTexts.map((text, col) =>
        wrapLines(text.toUpperCase(), chars(col, manyCols ? 0.47 : 0.56)),
      ),
    );
    let heightEm = headerLines * (manyCols ? 0.99 : 1.17) + 0.68;
    for (const { event, cells } of sheet.rows) {
      const dateLines = rowCount > 11 ? 1 : 2; // data + hora embaixo
      const lines = Math.max(
        dateLines,
        wrapLines(event.title, chars(1, 0.52)),
        ...cells.map((names, i) =>
          wrapLines(names.length > 0 ? names.join(', ') : '—', chars(i + 2, 0.52)),
        ),
      );
      heightEm += lines * 1.3 + 0.68;
    }
    return heightEm * fontPx;
  };

  let fontRem = base;
  while (fontRem > 0.5 && estimatedHeight(fontRem) > availableHeight) {
    fontRem = Math.round((fontRem - 0.02) * 100) / 100;
  }
  return Math.max(0.5, fontRem);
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
              // Ministério abreviado na célula; se o responsável é a
              // própria Escola Sabatina e há voluntário, o nome dela
              // sai (a folha já é dela) e fica só a pessoa.
              const ministryLabel =
                part.ministry_name &&
                !(part.ministry_name === ministry.name && part.volunteer_name)
                  ? abbreviateMinistryName(part.ministry_name)
                  : null;
              const who = [ministryLabel, part.volunteer_name].filter(Boolean).join(' · ');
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
