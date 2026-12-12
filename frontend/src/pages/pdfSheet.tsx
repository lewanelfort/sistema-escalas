import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  HeartHandshake,
  ImagePlus,
  Mic,
  Music4,
  RotateCcw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ghostButton, inputClass, primaryButton, secondaryButton } from '../components/ui';
import type { MinistrySheet } from './scheduleUtils';
import { logoIasdManila, logoIasdNoturno } from '../assets/logoIasd';
import { ministryLogos } from '../assets/ministryLogos';

/*
 * Fase 1 da issue #7 — PDF mensal personalizável.
 *
 * A folha é desenhada na área imprimível do A4 paisagem com margem de
 * 6mm (1077x748px ≈ 285x198mm a 96dpi), preenchendo a página inteira:
 * cabeçalho no topo, tabela esticando no meio e rodapé no pé. A
 * pré-visualização só escala esse desenho, então o que a
 * pessoa vê no editor é o que sai na impressão (mesmo componente nos
 * dois lugares). Fundo/adesivos são CSS/SVG, sem imagem externa.
 *
 * Persistência nesta fase é só neste aparelho (localStorage):
 * - identidade (nome da igreja + logo) compartilhada entre ministérios;
 * - visual (fundo + adesivos) salvo por ministério e reaplicado no mês
 *   seguinte. Em "Todos", cada folha usa o modelo do seu ministério.
 */

export type PdfBackground = 'manila' | 'pautado' | 'noturno' | 'ceu' | 'louvor' | 'natureza';

export interface PdfStickers {
  carimbo: boolean;
  etiqueta: boolean;
  selo: boolean;
  icones: boolean;
  faixa: boolean;
  emojis: boolean;
}

export interface PdfMinistryModel {
  background: PdfBackground;
  stickers: PdfStickers;
}

export interface PdfIdentity {
  /** Complemento opcional (igreja local); a logo já traz o nome da IASD. */
  localName: string;
  /** Logo enviada pelo presidente; null = logo padrão da IASD. */
  logoDataUrl: string | null;
}

export const DEFAULT_CHURCH_NAME = 'Igreja Adventista do Sétimo Dia';

export const DEFAULT_MODEL: PdfMinistryModel = {
  background: 'manila',
  stickers: { carimbo: true, etiqueta: true, selo: true, icones: true, faixa: true, emojis: false },
};

export const DEFAULT_IDENTITY: PdfIdentity = { localName: '', logoDataUrl: null };

export const PDF_BACKGROUNDS: { id: PdfBackground; label: string; hint: string }[] = [
  { id: 'manila', label: 'Manila clássico', hint: 'Papel de dossiê, etiqueta amarela' },
  { id: 'pautado', label: 'Papel pautado', hint: 'Linhas de caderno e margem' },
  { id: 'noturno', label: 'Noturno suave', hint: 'Azul-marinho nas bordas, tabela clara' },
  { id: 'ceu', label: 'Céu / Advento', hint: 'Azul suave com luz' },
  { id: 'louvor', label: 'Música', hint: 'Violeta suave' },
  { id: 'natureza', label: 'Natureza', hint: 'Verde suave' },
];

const STICKER_OPTIONS: { id: keyof PdfStickers; label: string; hint: string }[] = [
  { id: 'carimbo', label: 'Carimbo “Escala do mês”', hint: 'No canto do cabeçalho' },
  { id: 'etiqueta', label: 'Etiqueta com mês e ano', hint: 'Amarela, como nas fichas' },
  { id: 'selo', label: 'Selo do ministério', hint: 'Círculo na cor do ministério' },
  { id: 'icones', label: 'Ícones de serviço', hint: 'Microfone, música, câmera e mãos no rodapé' },
  { id: 'faixa', label: 'Faixa decorativa', hint: 'Listras no topo da folha' },
  { id: 'emojis', label: 'Emojis no rodapé', hint: '🙏 🎵 ✨ 📖' },
];

const IDENTITY_KEY = 'escala-viva:pdf-identidade:v1';
const modelKey = (ministryId: number) => `escala-viva:pdf-modelo:v1:${ministryId}`;
/** Teto do logo guardado (data URL). Acima disso, localStorage estoura fácil. */
const MAX_LOGO_CHARS = 420_000;

function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Retorna false se não coube / armazenamento indisponível. */
function storageSet(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function loadPdfIdentity(): PdfIdentity {
  try {
    const raw = storageGet(IDENTITY_KEY);
    if (!raw) return DEFAULT_IDENTITY;
    const parsed = JSON.parse(raw) as Partial<PdfIdentity> & { churchName?: string };
    return {
      localName:
        typeof parsed.localName === 'string'
          ? parsed.localName
          : typeof parsed.churchName === 'string' && parsed.churchName.trim() !== DEFAULT_CHURCH_NAME
            ? parsed.churchName
            : '',
      logoDataUrl:
        typeof parsed.logoDataUrl === 'string' && parsed.logoDataUrl.startsWith('data:image/')
          ? parsed.logoDataUrl
          : null,
    };
  } catch {
    return DEFAULT_IDENTITY;
  }
}

export function savePdfIdentity(identity: PdfIdentity): boolean {
  return storageSet(IDENTITY_KEY, JSON.stringify(identity));
}

export function loadPdfModel(ministryId: number): PdfMinistryModel {
  try {
    const raw = storageGet(modelKey(ministryId));
    if (!raw) return DEFAULT_MODEL;
    const parsed = JSON.parse(raw) as Partial<PdfMinistryModel>;
    const background = PDF_BACKGROUNDS.some((b) => b.id === parsed.background)
      ? (parsed.background as PdfBackground)
      : DEFAULT_MODEL.background;
    return {
      background,
      stickers: { ...DEFAULT_MODEL.stickers, ...(parsed.stickers ?? {}) },
    };
  } catch {
    return DEFAULT_MODEL;
  }
}

export function savePdfModel(ministryId: number, model: PdfMinistryModel): boolean {
  return storageSet(modelKey(ministryId), JSON.stringify(model));
}

/**
 * Reduz/comprime a logo no navegador (máx. 512px no maior lado).
 * PNG com transparência é preservado; se ficar grande demais, achata
 * sobre branco e vira JPEG. Rejeita com mensagem pronta para a tela.
 */
export function processLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      reject(new Error('Escolha uma imagem PNG ou JPG.'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('Imagem muito grande. Escolha uma logo de até 12 MB.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const scale = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('sem canvas');
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9);
        if (dataUrl.length > MAX_LOGO_CHARS) {
          const flat = document.createElement('canvas');
          flat.width = w;
          flat.height = h;
          const fctx = flat.getContext('2d');
          if (!fctx) throw new Error('sem canvas');
          fctx.fillStyle = '#ffffff';
          fctx.fillRect(0, 0, w, h);
          fctx.drawImage(img, 0, 0, w, h);
          dataUrl = flat.toDataURL('image/jpeg', 0.85);
        }
        if (dataUrl.length > MAX_LOGO_CHARS) {
          reject(new Error('A logo continuou grande demais para guardar neste aparelho. Tente uma imagem menor ou mais simples.'));
          return;
        }
        resolve(dataUrl);
      } catch {
        reject(new Error('Não foi possível ler essa imagem. Tente outro arquivo PNG ou JPG.'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível ler essa imagem. Tente outro arquivo PNG ou JPG.'));
    };
    img.src = url;
  });
}

function formatDateSheet(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const weekday = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const [, m, day] = iso.split('-');
  return `${weekday} ${day}/${m}`;
}

/** Folha mensal personalizada — usada na pré-visualização e na impressão. */
export function PdfSheet({
  sheet,
  monthText,
  model,
  identity,
}: {
  sheet: MinistrySheet;
  monthText: string;
  model: PdfMinistryModel;
  identity: PdfIdentity;
}) {
  const color = sheet.ministryColorHex || '#9c2b1e';
  const { stickers } = model;
  // Fonte da tabela proporcional ao nº de cultos (e de colunas): com
  // poucos cultos as linhas esticam e a letra cresce, preenchendo a
  // folha; com muitos, encolhe para continuar cabendo numa página.
  const rowCount = sheet.rows.length;
  const colCount = 2 + sheet.roles.length;
  let fontRem =
    rowCount <= 3 ? 1.45 : rowCount <= 5 ? 1.3 : rowCount <= 8 ? 1.12 : rowCount <= 11 ? 0.95 : rowCount <= 14 ? 0.82 : rowCount <= 18 ? 0.72 : rowCount <= 24 ? 0.64 : 0.58;
  if (colCount >= 9) fontRem *= 0.85;
  else if (colCount >= 7) fontRem *= 0.92;
  return (
    <section
      data-pdf-sheet
      className={`folha-mensal folha-bg-${model.background}${rowCount > 11 ? ' folha-densa' : ''}`}
      style={{ '--folha-font': `${fontRem.toFixed(3)}rem` } as React.CSSProperties}
    >
      {stickers.faixa && (
        <div
          aria-hidden
          className="folha-faixa"
          style={{
            backgroundImage: `repeating-linear-gradient(-45deg, ${color} 0 18px, #f2c230 18px 36px, #2b2118 36px 42px)`,
          }}
        />
      )}

      <header className="folha-cabecalho">
        <div className="folha-identidade">
          <img
            src={
              identity.logoDataUrl ??
              (model.background === 'noturno' ? logoIasdNoturno : logoIasdManila)
            }
            alt={DEFAULT_CHURCH_NAME}
            className="folha-logo"
          />
          <div className="folha-titulos">
            {identity.localName.trim() && <p className="folha-igreja">{identity.localName.trim()}</p>}
            <h1>
              {stickers.selo &&
                (() => {
                  const ministryLogo =
                    sheet.ministryLogoDataUrl ??
                    (sheet.ministrySlug ? ministryLogos[sheet.ministrySlug] : undefined);
                  return ministryLogo ? (
                    <span aria-hidden className="folha-selo-logo">
                      <img src={ministryLogo} alt="" />
                    </span>
                  ) : (
                    <span aria-hidden className="folha-selo" style={{ backgroundColor: color }}>
                      {sheet.ministryName.trim().charAt(0).toUpperCase() || '•'}
                    </span>
                  );
                })()}
              {sheet.ministryName}
            </h1>
            <p className="folha-subtitulo">Escala mensal — {monthText}</p>
          </div>
        </div>

        {(stickers.etiqueta || stickers.carimbo) && (
          <div aria-hidden className="folha-adesivos-topo">
            {stickers.etiqueta && <span className="folha-etiqueta">{monthText}</span>}
            {stickers.carimbo && <span className="folha-carimbo">Escala do mês</span>}
          </div>
        )}
      </header>

      {!sheet.hasAssignments ? (
        <p className="folha-vazia">
          Nenhuma escala de {sheet.ministryName} em {monthText}.
        </p>
      ) : (
        <div className="folha-tabela-wrap">
          <table className="folha-tabela">
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Culto</th>
                {sheet.roles.map((role) => (
                  <th key={role} scope="col">
                    {role}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map(({ event, cells }) => (
                <tr key={event.id}>
                  <th scope="row">
                    {formatDateSheet(event.date)}
                    {event.time ? <span className="folha-hora">{event.time.split(' – ')[0]}</span> : null}
                  </th>
                  <td>{event.title}</td>
                  {cells.map((names, i) => (
                    <td key={sheet.roles[i]}>{names.length > 0 ? names.join(', ') : '—'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <footer className="folha-rodape">
        <span aria-hidden className="folha-icones">
          {stickers.icones && (
            <>
              <Mic size={20} />
              <Music4 size={20} />
              <Camera size={20} />
              <HeartHandshake size={20} />
            </>
          )}
        </span>
        <span className="folha-rodape-texto">
          {identity.localName.trim() ? `${identity.localName.trim()} · ` : ''}
          {sheet.ministryName} · {monthText}
        </span>
        <span aria-hidden className="folha-emojis">
          {stickers.emojis ? '🙏 🎵 ✨ 📖' : ''}
        </span>
      </footer>
    </section>
  );
}

/** Folha genérica quando não há nenhuma escala no mês (regra atual mantida). */
export function PdfEmptySheet({
  monthText,
  identity,
}: {
  monthText: string;
  identity: PdfIdentity;
}) {
  const sheet: MinistrySheet = {
    ministryId: 0,
    ministryName: 'Escala mensal',
    ministryColorHex: '#9c2b1e',
    roles: [],
    rows: [],
    hasAssignments: false,
  };
  return <PdfSheet sheet={sheet} monthText={monthText} model={DEFAULT_MODEL} identity={identity} />;
}

const DESIGN_WIDTH = 1077; // área imprimível do A4 paisagem c/ margem de 6mm (285mm) a 96dpi
const DESIGN_HEIGHT = 748; // 198mm a 96dpi

/** Pré-visualização escalada da folha, com zoom opcional. */
function ScaledPreview({ children, label }: { children: React.ReactNode; label: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [fitWidth, setFitWidth] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(DESIGN_HEIGHT);
  const [zoom, setZoom] = useState(1);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const sheet = sheetRef.current;
    if (!container || !sheet) return;
    const update = () => {
      setFitWidth(container.clientWidth);
      setSheetHeight(sheet.offsetHeight);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(container);
    ro.observe(sheet);
    return () => ro.disconnect();
  }, []);

  const fit = fitWidth > 0 ? Math.min(1, fitWidth / DESIGN_WIDTH) : 0.3;
  const scale = fit * zoom;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-faint">Pré-visualização</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Diminuir zoom da pré-visualização"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2)))}
            className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2"
          >
            <ZoomOut size={17} aria-hidden />
          </button>
          <span aria-live="polite" className="min-w-[3.2rem] text-center text-xs font-bold text-muted">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Aumentar zoom da pré-visualização"
            onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))}
            className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2"
          >
            <ZoomIn size={17} aria-hidden />
          </button>
        </div>
      </div>
      <div
        ref={containerRef}
        role="img"
        aria-label={label}
        className="overflow-auto rounded-2xl border border-line bg-surface-2 p-2 sm:p-3"
      >
        <div
          className="relative mx-auto"
          style={{ width: DESIGN_WIDTH * scale, height: sheetHeight * scale }}
        >
          <div
            ref={sheetRef}
            aria-hidden
            className="absolute left-0 top-0 origin-top-left shadow-card"
            style={{ width: DESIGN_WIDTH, transform: `scale(${scale})` }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Gera PNG recortado certinho da folha (para mandar no WhatsApp):
 * clona o nó da pré-visualização, embute o CSS da página num SVG
 * foreignObject e rasteriza em canvas 2x. Sem dependência nova;
 * a logo já é data URL, então o canvas não fica "sujo".
 */
async function downloadSheetPng(sheetEl: HTMLElement, filename: string): Promise<void> {
  let css = '';
  for (const sheet of Array.from(document.styleSheets)) {
  try {
    for (const rule of Array.from(sheet.cssRules)) css += `${rule.cssText}\n`;
  } catch {
    // folha de estilo de outra origem: ignora
  }
  }
  const clone = sheetEl.cloneNode(true) as HTMLElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  clone.style.width = `${DESIGN_WIDTH}px`;
  clone.style.height = `${DESIGN_HEIGHT}px`;
  clone.style.margin = '0';
  clone.style.transform = 'none';
  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  clone.insertBefore(styleEl, clone.firstChild);
  const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" width="${DESIGN_WIDTH}" height="${DESIGN_HEIGHT}">` +
  `<foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(clone)}</foreignObject></svg>`;
  // Data URL (não blob): SVG foreignObject via blob "suja" o canvas
  // no Chrome e bloqueia a exportação do PNG.
  const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('png'));
    img.src = svgUrl;
  });
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = DESIGN_WIDTH * scale;
  canvas.height = DESIGN_HEIGHT * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('png');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('png');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface PdfEditorProps {
  sheets: MinistrySheet[];
  monthText: string;
  identity: PdfIdentity;
  models: Record<number, PdfMinistryModel>;
  onIdentityChange: (identity: PdfIdentity) => boolean;
  onModelChange: (ministryId: number, model: PdfMinistryModel) => void;
  onBack: () => void;
  onClose: () => void;
  onPrint: () => void;
}

/** Editor da folha: pré-visualização ao vivo + controles. */
export function PdfEditor({
  sheets,
  monthText,
  identity,
  models,
  onIdentityChange,
  onModelChange,
  onBack,
  onClose,
  onPrint,
}: PdfEditorProps) {
  const [activeId, setActiveId] = useState<number | null>(sheets[0]?.ministryId ?? null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [pngBusy, setPngBusy] = useState(false);
  const [pngError, setPngError] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // Só na abertura: se rodar a cada render, rouba o foco do campo
    // "Nome da igreja" a cada letra e o teclado do celular fecha.
  }, []);

  const activeSheet = sheets.find((s) => s.ministryId === activeId) ?? sheets[0] ?? null;
  const activeModel = activeSheet ? (models[activeSheet.ministryId] ?? DEFAULT_MODEL) : DEFAULT_MODEL;

  function updateModel(patch: Partial<PdfMinistryModel>) {
    if (!activeSheet) return;
    onModelChange(activeSheet.ministryId, { ...activeModel, ...patch });
  }

  async function handleLogo(file: File | undefined) {
    if (!file) return;
    setLogoError(null);
    setLogoBusy(true);
    try {
      const logoDataUrl = await processLogoFile(file);
      const saved = onIdentityChange({ ...identity, logoDataUrl });
      if (!saved) {
        setLogoError('Não coube guardar a logo neste aparelho (armazenamento cheio). Ela vale só para esta impressão.');
      }
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Não foi possível usar essa imagem.');
    } finally {
      setLogoBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function handlePng() {
    const sheetEl = editorRef.current?.querySelector<HTMLElement>('[data-pdf-sheet]');
    if (!sheetEl || !activeSheet) return;
    setPngError(null);
    setPngBusy(true);
    try {
      await downloadSheetPng(
        sheetEl,
        `escala-${slugify(activeSheet.ministryName)}-${slugify(monthText)}.png`,
      );
    } catch {
      setPngError('Não foi possível gerar a imagem neste aparelho. Use "Baixar / imprimir" e salve como PDF.');
    } finally {
      setPngBusy(false);
    }
  }

  return (
    <div
      ref={editorRef}
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-overlay p-0 print:hidden sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Personalizar folha do PDF"
        className="ficha flex max-h-[100dvh] w-full max-w-6xl flex-col overflow-hidden sm:max-h-[94vh] sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">Personalizar folha</h2>
            <p className="text-xs text-muted first-letter:uppercase">
              {monthText} · uma folha por ministério, em paisagem
            </p>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Fechar editor"
            className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full text-faint transition hover:bg-surface-2 hover:text-ink"
          >
            <X size={19} aria-hidden />
          </button>
        </div>

        <div className="grid flex-1 gap-5 overflow-y-auto px-4 py-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_330px] lg:overflow-hidden">
          <div className="min-w-0 lg:overflow-y-auto lg:pr-1">
            {sheets.length > 1 && (
              <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Folha em edição">
                {sheets.map((sheet) => (
                  <button
                    key={sheet.ministryId}
                    type="button"
                    aria-pressed={activeSheet?.ministryId === sheet.ministryId}
                    onClick={() => setActiveId(sheet.ministryId)}
                    className={`min-h-[44px] rounded-full border px-4 text-sm font-bold transition ${
                      activeSheet?.ministryId === sheet.ministryId
                        ? 'border-accent bg-accent text-on-accent'
                        : 'border-line-strong bg-surface text-ink hover:bg-surface-2'
                    }`}
                  >
                    {sheet.ministryName}
                  </button>
                ))}
              </div>
            )}

            {activeSheet ? (
              <ScaledPreview label={`Pré-visualização da folha de ${activeSheet.ministryName} de ${monthText}`}>
                <PdfSheet sheet={activeSheet} monthText={monthText} model={activeModel} identity={identity} />
              </ScaledPreview>
            ) : (
              <ScaledPreview label={`Pré-visualização da folha de ${monthText}, sem escalas`}>
                <PdfEmptySheet monthText={monthText} identity={identity} />
              </ScaledPreview>
            )}
            <p className="mt-2 text-xs text-faint">
              {sheets.length > 1
                ? 'Cada ministério tem seu próprio fundo e adesivos. Toque no nome para editar a folha dele; a impressão sai com todas.'
                : 'É assim que a folha sai no PDF. Use o zoom para conferir os nomes de perto.'}
            </p>
          </div>

          <div className="space-y-6 lg:overflow-y-auto lg:pr-1">
            <section aria-labelledby="pdf-identidade">
              <h3 id="pdf-identidade" className="mb-2 text-sm font-bold uppercase tracking-wide text-ink">
                Identidade da igreja
              </h3>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-ink">Nome da igreja local (opcional)</span>
                <input
                  value={identity.localName}
                  onChange={(e) => onIdentityChange({ ...identity, localName: e.target.value })}
                  placeholder="Ex.: IASD Central"
                  className={inputClass}
                />
              </label>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  className="sr-only"
                  aria-label="Enviar logo da igreja"
                  onChange={(e) => void handleLogo(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={logoBusy}
                  onClick={() => fileRef.current?.click()}
                  className={secondaryButton}
                >
                  <ImagePlus size={16} aria-hidden />
                  {logoBusy ? 'Preparando logo...' : 'Trocar logo'}
                </button>
                <img
                  src={identity.logoDataUrl ?? logoIasdManila}
                  alt={identity.logoDataUrl ? 'Logo enviada por você' : 'Logo padrão da Igreja Adventista do Sétimo Dia'}
                  className="h-14 w-auto max-w-[110px] rounded-lg border border-line bg-white object-contain p-1"
                />
                {identity.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => onIdentityChange({ ...identity, logoDataUrl: null })}
                    className={ghostButton}
                  >
                    <Trash2 size={16} aria-hidden />
                    Usar logo padrão
                  </button>
                )}
              </div>
              <p className="mt-2 text-xs text-faint">
                A folha já sai com a logo da Igreja Adventista do Sétimo Dia (versão clara no fundo noturno).
                Trocar é opcional: PNG ou JPG do seu aparelho, reduzida e guardada só neste aparelho.
              </p>
              {logoError && (
                <p role="alert" className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-danger-ink">
                  {logoError}
                </p>
              )}
            </section>

            <section aria-labelledby="pdf-fundo">
              <h3 id="pdf-fundo" className="mb-2 text-sm font-bold uppercase tracking-wide text-ink">
                Fundo da folha{activeSheet ? ` · ${activeSheet.ministryName}` : ''}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {PDF_BACKGROUNDS.map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    aria-pressed={activeModel.background === bg.id}
                    disabled={!activeSheet}
                    onClick={() => updateModel({ background: bg.id })}
                    className={`min-h-[44px] rounded-2xl border p-2 text-left transition disabled:opacity-50 ${
                      activeModel.background === bg.id
                        ? 'border-accent ring-2 ring-ringc'
                        : 'border-line-strong hover:bg-surface-2'
                    } bg-surface`}
                  >
                    <span aria-hidden className={`folha-bg-${bg.id} block h-10 rounded-lg border border-line`} />
                    <span className="mt-1.5 block text-sm font-bold text-ink">{bg.label}</span>
                    <span className="block text-[11px] leading-tight text-faint">{bg.hint}</span>
                  </button>
                ))}
              </div>
            </section>

            <section aria-labelledby="pdf-adesivos">
              <h3 id="pdf-adesivos" className="mb-2 text-sm font-bold uppercase tracking-wide text-ink">
                Colagens e adesivos
              </h3>
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                {STICKER_OPTIONS.map((option) => (
                  <li key={option.id}>
                    <label className="flex min-h-[52px] cursor-pointer items-center justify-between gap-3 px-3 py-2">
                      <span>
                        <span className="block text-sm font-semibold text-ink">{option.label}</span>
                        <span className="block text-xs text-faint">{option.hint}</span>
                      </span>
                      <input
                        type="checkbox"
                        disabled={!activeSheet}
                        checked={activeModel.stickers[option.id]}
                        onChange={(e) =>
                          updateModel({
                            stickers: { ...activeModel.stickers, [option.id]: e.target.checked },
                          })
                        }
                        className="h-6 w-6 shrink-0 accent-[var(--accent)]"
                      />
                    </label>
                  </li>
                ))}
              </ul>
            </section>

            <button
              type="button"
              disabled={!activeSheet}
              onClick={() => activeSheet && onModelChange(activeSheet.ministryId, DEFAULT_MODEL)}
              className={`${ghostButton} disabled:opacity-50`}
            >
              <RotateCcw size={16} aria-hidden />
              Restaurar padrão{activeSheet ? ` de ${activeSheet.ministryName}` : ''}
            </button>
            <p className="-mt-3 text-xs text-faint">
              O visual fica salvo neste aparelho por ministério e volta no mês seguinte.
            </p>
          </div>
        </div>

        {pngError && (
          <p role="alert" className="mx-4 mb-0 rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-danger-ink sm:mx-6">
            {pngError}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-6">
          <button type="button" onClick={onBack} className={ghostButton}>
            Voltar
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handlePng()}
              disabled={pngBusy || !activeSheet}
              className={`${secondaryButton} disabled:opacity-50`}
            >
              <ImagePlus size={16} aria-hidden />
              {pngBusy ? 'Gerando imagem...' : 'Baixar imagem (PNG)'}
            </button>
            <button type="button" onClick={onPrint} className={primaryButton}>
              <Download size={16} aria-hidden />
              Baixar / imprimir
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
