import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Download, Search, Users } from 'lucide-react';
import { api } from '../api/client';
import {
  Field,
  Modal,
  SegmentedTabs,
  ghostButton,
  inputClass,
  primaryButton,
  secondaryButton,
} from '../components/ui';
import type { Ministry, ScheduleEvent } from '../types';
import {
  DEFAULT_MODEL,
  PdfEditor,
  PdfEmptySheet,
  PdfSheet,
  loadPdfIdentity,
  loadPdfModel,
  savePdfIdentity,
  savePdfModel,
  type PdfIdentity,
  type PdfMinistryModel,
} from './pdfSheet';
import {
  addMonths,
  buildMinistrySheets,
  buildScheduleEvents,
  calendarCells,
  countVolunteers,
  filterEvents,
  groupEventsByDate,
  isEmptyEvent,
  ministryColors,
  monthLabel,
  monthRange,
  todayISO,
  type ScheduleEventInfo,
  type ScheduleItem,
} from './scheduleUtils';

interface ScheduleResponse {
  items: ScheduleItem[];
  events?: ScheduleEventInfo[];
  program_parts?: import('../types').ProgramPart[];
}

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const WEEKDAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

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

function EventCard({ event }: { event: ScheduleEvent }) {
  const total = countVolunteers(event);
  const empty = isEmptyEvent(event);
  return (
    <article className="ficha relative flex flex-col rounded-3xl">
      <header className="border-b border-dashed border-line px-5 pb-4 pt-6">
        <span className="etiqueta absolute -top-3 left-5">
          {formatDateLabel(event.date)}
          {event.time ? ` · ${event.time.split(' – ')[0]}` : ''}
        </span>
        <span className={`carimbo absolute right-4 top-4 ${empty ? 'text-danger-ink' : 'text-accent-ink'}`}>
          {empty ? 'sem escalados' : `${total} ${total === 1 ? 'escalado' : 'escalados'}`}
        </span>
        <h3 className="pr-28 font-display text-xl font-bold leading-tight text-ink">{event.title}</h3>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted first-letter:uppercase">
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
        {(event.program_parts?.length ?? 0) > 0 && (
          <section aria-label="Programa da Escola Sabatina">
            <h4 className="inline-flex items-center gap-2 rounded-full bg-label px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-on-label">
              Programa da Escola Sabatina
            </h4>
            <ol className="mt-2.5 space-y-1.5">
              {event.program_parts!.map((part, index) => (
                <li key={part.id} className="flex items-start gap-2 rounded-xl bg-surface-2/60 px-3 py-2 text-sm">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-label text-[11px] font-bold text-on-label">
                    {index + 1}
                  </span>
                  <span>
                    <span className="font-bold text-ink">{part.name}</span>
                    {(part.ministry_name || part.volunteer_name) && (
                      <span className="text-muted">
                        {' — '}
                        {[part.ministry_name, part.volunteer_name].filter(Boolean).join(' · ')}
                      </span>
                    )}
                    {part.notes && <span className="block text-xs text-faint">{part.notes}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
        {empty && (event.program_parts?.length ?? 0) === 0 ? (
          <p className="rounded-xl bg-warn-soft px-3 py-2.5 text-sm font-medium text-warn-ink">
            Ninguém escalado ainda neste culto.
          </p>
        ) : (
          event.ministries.map((ministry) => (
            <section key={ministry.ministry_id}>
              <h4 className="inline-flex items-center gap-2 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-ink">
                <span
                  aria-hidden
                  className="h-2.5 w-2.5 rounded-full border border-line-strong"
                  style={{ backgroundColor: ministry.ministry_color_hex || 'var(--accent)' }}
                />
                {ministry.ministry_name}
              </h4>
              <ul className="mt-2.5 space-y-1.5">
                {ministry.roles.map((role) => (
                  <li key={role.role} className="flex items-start gap-2 rounded-xl bg-surface-2/60 px-3 py-2 text-sm">
                    <Users size={15} aria-hidden className="mt-0.5 shrink-0 text-faint" />
                    <span>
                      <span className="font-bold text-ink">{role.role}: </span>
                      <span className="text-muted">{role.volunteers.map((v) => v.name).join(', ')}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </article>
  );
}

export default function GeneralSchedulePage() {
  const now = new Date();
  const today = todayISO(now);
  const [month, setMonth] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selectedDate, setSelectedDate] = useState(today);
  const [detailMode, setDetailMode] = useState<'dia' | 'mes'>('dia');
  const [events, setEvents] = useState<ScheduleEvent[]>([]);
  const [ministries, setMinistries] = useState<Ministry[]>([]);
  const [ministryId, setMinistryId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfChoice, setPdfChoice] = useState<string>('all');
  const [pdfEditorOpen, setPdfEditorOpen] = useState(false);
  // Personalização da folha (issue #7, fase 1): identidade compartilhada
  // e visual por ministério, guardados neste aparelho (localStorage).
  const [pdfIdentity, setPdfIdentity] = useState<PdfIdentity>(() => loadPdfIdentity());
  const [pdfModels, setPdfModels] = useState<Record<number, PdfMinistryModel>>({});
  // O que a impressão (botão ou Ctrl+P) gera. Padrão: todos os ministérios.
  const [printSelection, setPrintSelection] = useState<'all' | number>('all');
  // Mês para o qual a seleção automática de dia já foi feita.
  const autoSelectedMonth = useRef<string>('');

  useEffect(() => {
    api
      .get<Ministry[]>('/api/ministries')
      .then((res) => setMinistries(Array.isArray(res.data) ? res.data : []))
      .catch(() => setMinistries([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const { start, end } = monthRange(month.year, month.month);
    api
      .get<ScheduleResponse>('/api/schedule/general', {
        params: { start_date: start, end_date: end },
      })
      .then((res) => {
        if (cancelled) return;
        const items = Array.isArray(res.data?.items) ? res.data.items : [];
        const infos = Array.isArray(res.data?.events) ? res.data.events : [];
        const loaded = buildScheduleEvents(items, infos, Array.isArray(res.data?.program_parts) ? res.data.program_parts : []);
        setEvents(loaded);

        // Dia padrão ao abrir/trocar de mês: hoje, se estiver no mês;
        // senão o primeiro dia com culto; senão o dia 1.
        const monthKey = `${month.year}-${month.month}`;
        if (autoSelectedMonth.current !== monthKey) {
          autoSelectedMonth.current = monthKey;
          const todayInMonth = today >= start && today <= end;
          if (todayInMonth) setSelectedDate(today);
          else if (loaded.length > 0) setSelectedDate(loaded[0].date);
          else setSelectedDate(start);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEvents([]);
          setError('Não foi possível carregar a escala deste mês. Tente novamente.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // `today` é estável durante a visita à página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month, reloadKey]);

  // Se a lista de ministérios falhar, deriva dos dados do mês para o
  // filtro e para as folhas do PDF continuarem funcionando.
  const knownMinistries = useMemo<Ministry[]>(() => {
    if (ministries.length > 0) return ministries;
    const map = new Map<number, Ministry>();
    for (const event of events) {
      for (const m of event.ministries) {
        if (!map.has(m.ministry_id)) {
          map.set(m.ministry_id, { id: m.ministry_id, name: m.ministry_name, color_hex: m.ministry_color_hex });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [ministries, events]);

  useEffect(() => {
    setPdfModels((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const m of knownMinistries) {
        if (!(m.id in next)) {
          next[m.id] = loadPdfModel(m.id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [knownMinistries]);

  const eventsByDate = useMemo(() => groupEventsByDate(events), [events]);
  const cells = useMemo(() => calendarCells(month.year, month.month), [month]);
  const monthText = monthLabel(month.year, month.month);

  const detailEvents = useMemo(() => {
    const filtered = filterEvents(events, ministryId, search, knownMinistries.find((m) => m.is_coordinator)?.id ?? null);
    return detailMode === 'dia' ? filtered.filter((e) => e.date === selectedDate) : filtered;
  }, [events, ministryId, search, detailMode, selectedDate]);

  const sheets = useMemo(
    () => buildMinistrySheets(events, knownMinistries, printSelection),
    [events, knownMinistries, printSelection],
  );

  function goToMonth(year: number, monthIndex: number) {
    const { start, end } = monthRange(year, monthIndex);
    setMonth({ year, month: monthIndex });
    // Seleção provisória até os dados chegarem (a automática refina).
    setSelectedDate(today >= start && today <= end ? today : start);
  }

  function goToDate(iso: string) {
    const [y, m] = iso.split('-').map(Number);
    // Marca o mês como já selecionado para a seleção automática não
    // sobrescrever o dia que a pessoa acabou de clicar.
    autoSelectedMonth.current = `${y}-${m - 1}`;
    setMonth({ year: y, month: m - 1 });
    setSelectedDate(iso);
    setDetailMode('dia');
  }

  const editorSelection: 'all' | number = pdfChoice === 'all' ? 'all' : Number(pdfChoice);
  const editorSheets = useMemo(
    () => buildMinistrySheets(events, knownMinistries, editorSelection),
    [events, knownMinistries, editorSelection],
  );

  function handleOpenPdfEditor() {
    setPrintSelection(editorSelection);
    setPdfOpen(false);
    setPdfEditorOpen(true);
  }

  function handlePrintPdf() {
    setPrintSelection(editorSelection);
    // Espera a área de impressão renderizar com a escolha nova.
    window.setTimeout(() => window.print(), 80);
  }

  function handlePdfIdentityChange(identity: PdfIdentity): boolean {
    setPdfIdentity(identity);
    return savePdfIdentity(identity);
  }

  function handlePdfModelChange(ministryId: number, model: PdfMinistryModel): boolean {
    setPdfModels((prev) => ({ ...prev, [ministryId]: model }));
    return savePdfModel(ministryId, model);
  }

  const isCurrentMonth = month.year === now.getFullYear() && month.month === now.getMonth();

  return (
    <>
      <div className="space-y-6 print:hidden">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-accent-ink">Arquivo de serviço</p>
            <h1 className="font-display text-3xl font-bold text-ink">Escala Geral</h1>
            <p className="mt-1 text-sm text-muted">Calendário do mês e detalhe de quem serve em cada culto.</p>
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
              {knownMinistries.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name}
                </option>
              ))}
            </select>

            <button onClick={() => setPdfOpen(true)} disabled={loading} className={secondaryButton}>
              <Download size={16} aria-hidden />
              Baixar PDF do mês
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger-ink"
          >
            <span>{error}</span>
            <button onClick={() => setReloadKey((k) => k + 1)} className={ghostButton}>
              Tentar novamente
            </button>
          </div>
        )}

        {/* ---------- Calendário do mês ---------- */}
        <section aria-label={`Calendário de ${monthText}`} className="ficha rounded-3xl p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold text-ink first-letter:uppercase">{monthText}</h2>
            <div className="flex items-center gap-2">
              <span aria-live="polite" className="text-xs font-medium text-faint">
                {loading ? 'Carregando...' : ''}
              </span>
              <button
                onClick={() => {
                  const prev = addMonths(month.year, month.month, -1);
                  goToMonth(prev.year, prev.month);
                }}
                aria-label="Mês anterior"
                className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2"
              >
                <ChevronLeft size={18} aria-hidden />
              </button>
              <button
                onClick={() => goToDate(today)}
                disabled={isCurrentMonth && selectedDate === today}
                className="min-h-[44px] rounded-full border border-line-strong bg-surface px-4 text-sm font-bold text-ink transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Hoje
              </button>
              <button
                onClick={() => {
                  const next = addMonths(month.year, month.month, 1);
                  goToMonth(next.year, next.month);
                }}
                aria-label="Próximo mês"
                className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2"
              >
                <ChevronRight size={18} aria-hidden />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="grid" aria-label="Dias do mês">
            {WEEKDAYS.map((label, i) => (
              <div
                key={i}
                aria-hidden
                className="pb-1 text-center text-[11px] font-bold uppercase tracking-widest text-faint"
              >
                {label}
                <span className="sr-only">{WEEKDAY_NAMES[i]}</span>
              </div>
            ))}

            {cells.map((cell) => {
              const dayEvents = eventsByDate.get(cell.iso) ?? [];
              const total = dayEvents.reduce((sum, e) => sum + countVolunteers(e), 0);
              const hasEmpty = dayEvents.some(isEmptyEvent);
              const colors = ministryColors(dayEvents);
              const isSelected = cell.iso === selectedDate;
              const isToday = cell.iso === today;

              const ariaLabel = [
                formatDateLong(cell.iso),
                dayEvents.length === 0
                  ? 'sem cultos'
                  : `${dayEvents.length} ${dayEvents.length === 1 ? 'culto' : 'cultos'}, ${total} ${total === 1 ? 'escalado' : 'escalados'}`,
                hasEmpty ? 'culto sem ninguém escalado' : '',
                isToday ? 'hoje' : '',
              ]
                .filter(Boolean)
                .join(', ');

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => goToDate(cell.iso)}
                  aria-label={ariaLabel}
                  aria-pressed={isSelected}
                  aria-current={isToday ? 'date' : undefined}
                  className={`flex min-h-[56px] flex-col items-stretch gap-1 rounded-xl border p-1.5 text-left transition sm:min-h-[104px] sm:p-2 ${
                    isSelected
                      ? 'border-accent bg-accent-soft ring-2 ring-ringc'
                      : 'border-line bg-surface hover:bg-surface-2'
                  } ${cell.inMonth ? '' : 'opacity-45'}`}
                >
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center self-start rounded-full text-sm font-bold ${
                      isToday ? 'bg-label text-on-label' : 'text-ink'
                    }`}
                  >
                    {cell.day}
                  </span>

                  {/* Celular: só pontinhos coloridos por ministério. */}
                  <span aria-hidden className="flex flex-wrap items-center gap-1 px-0.5 sm:hidden">
                    {colors.slice(0, 5).map((color) => (
                      <span
                        key={color}
                        className="h-2 w-2 rounded-full border border-line-strong"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                    {hasEmpty && <span className="h-2 w-2 rounded-full border-2 border-danger" />}
                  </span>

                  {/* Desktop: culto, horário e quantos estão escalados. */}
                  <span aria-hidden className="hidden space-y-1 sm:block">
                    {dayEvents.slice(0, 2).map((event) => {
                      const eventTotal = countVolunteers(event);
                      const empty = isEmptyEvent(event);
                      return (
                        <span
                          key={event.id}
                          className="block rounded-lg bg-surface-2 px-1.5 py-1 text-[11px] leading-tight"
                        >
                          <span className="flex items-center gap-1 font-bold text-ink">
                            {empty && <span className="h-2 w-2 shrink-0 rounded-full border-2 border-danger" />}
                            <span className="truncate">
                              {event.time ? `${event.time.split(' – ')[0]} ` : ''}
                              {event.title}
                            </span>
                          </span>
                          <span className={empty ? 'font-semibold text-danger-ink' : 'text-muted'}>
                            {empty
                              ? 'sem escalados'
                              : `${eventTotal} ${eventTotal === 1 ? 'escalado' : 'escalados'}`}
                          </span>
                        </span>
                      );
                    })}
                    {dayEvents.length > 2 && (
                      <span className="block px-1 text-[11px] font-semibold text-muted">
                        +{dayEvents.length - 2} {dayEvents.length - 2 === 1 ? 'culto' : 'cultos'}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="h-2 w-2 rounded-full bg-accent" />
              Pontinho colorido: ministério com escala no dia
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="h-2 w-2 rounded-full border-2 border-danger" />
              Pontinho vazado: culto sem ninguém escalado
            </span>
          </p>
        </section>

        {/* ---------- Detalhe ---------- */}
        <section aria-label="Detalhe da escala" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-display text-xl font-bold text-ink first-letter:uppercase">
              {detailMode === 'dia' ? formatDateLong(selectedDate) : monthText}
            </h2>
            <div className="sm:w-72">
              <SegmentedTabs
                ariaLabel="Mostrar detalhe do dia ou do mês inteiro"
                active={detailMode}
                onChange={setDetailMode}
                tabs={[
                  { id: 'dia', label: 'Dia selecionado' },
                  { id: 'mes', label: 'Mês inteiro' },
                ]}
              />
            </div>
          </div>

          {loading && events.length === 0 && <p className="text-sm text-muted">Carregando escala...</p>}

          {!loading && !error && detailEvents.length === 0 && (
            <p className="ficha rounded-2xl p-8 text-center text-sm text-muted">
              {search.trim() || ministryId
                ? 'Nenhuma escala encontrada para os filtros selecionados.'
                : detailMode === 'dia'
                  ? 'Nenhum culto neste dia.'
                  : 'Nenhum culto neste mês.'}
            </p>
          )}

          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {detailEvents.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        </section>
      </div>

      {/* ---------- Modal do PDF ---------- */}
      {pdfOpen && (
        <Modal title="Baixar PDF do mês" onClose={() => setPdfOpen(false)}>
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Folha mensal de <strong className="text-ink">{monthText}</strong>, em paisagem, uma
              página por ministério. Culto sem ninguém daquele ministério aparece com traço nas células.
            </p>
            <Field label="Ministério">
              <select
                value={pdfChoice}
                onChange={(e) => setPdfChoice(e.target.value)}
                className={inputClass}
                aria-label="Ministério da folha mensal"
              >
                <option value="all">Todos os ministérios</option>
                {knownMinistries.map((m) => (
                  <option key={m.id} value={String(m.id)}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
            <p className="text-xs text-faint">
              Em “Todos os ministérios”, ministério sem nenhuma escala no mês é pulado. A impressão abre na
              janela do navegador: escolha “Salvar como PDF”. Antes disso dá para escolher fundo, colagens e a logo da igreja, vendo a folha como ela vai sair.
            </p>
            <div className="flex flex-wrap justify-end gap-3">
              <button onClick={() => setPdfOpen(false)} className={ghostButton}>
                Cancelar
              </button>
              <button onClick={handleOpenPdfEditor} className={primaryButton}>
                <Download size={16} aria-hidden />
                Personalizar e pré-visualizar
              </button>
            </div>
          </div>
        </Modal>
      )}

      {pdfEditorOpen && (
        <PdfEditor
          sheets={editorSheets}
          monthText={monthText}
          identity={pdfIdentity}
          models={pdfModels}
          onIdentityChange={handlePdfIdentityChange}
          onModelChange={handlePdfModelChange}
          onBack={() => {
            setPdfEditorOpen(false);
            setPdfOpen(true);
          }}
          onClose={() => setPdfEditorOpen(false)}
          onPrint={handlePrintPdf}
        />
      )}

      {/* ---------- Área de impressão (só no PDF) ---------- */}
      <div className="hidden print:block" aria-hidden>
        {sheets.length === 0 ? (
          <PdfEmptySheet monthText={monthText} identity={pdfIdentity} />
        ) : (
          sheets.map((sheet) => (
            <PdfSheet
              key={sheet.ministryId}
              sheet={sheet}
              monthText={monthText}
              model={pdfModels[sheet.ministryId] ?? DEFAULT_MODEL}
              identity={pdfIdentity}
            />
          ))
        )}
      </div>
    </>
  );
}
