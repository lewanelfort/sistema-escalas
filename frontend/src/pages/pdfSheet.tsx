import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Camera,
  Download,
  HeartHandshake,
  ImagePlus,
  Mic,
  Minus,
  Music4,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  EMOJI_GROUPS,
  MAX_COLLAGE_ITEMS,
  MAX_STICKER_SIZE,
  MIN_STICKER_SIZE,
  SHEET_HEIGHT,
  SHEET_WIDTH,
  SYSTEM_STICKERS,
  newCollageItem,
  resolvePosition,
  sanitizeCollage,
  stickerDims,
  type CollageItem,
  type CollageKind,
} from './collage';
import { ghostButton, inputClass, primaryButton, secondaryButton } from '../components/ui';
import { sheetTableFontRem, type MinistrySheet } from './scheduleUtils';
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

export interface PdfPhotoBackground {
  /** Foto reduzida/comprimida no aparelho (data URL JPEG). */
  dataUrl: string;
  /** Véu claro sobre a foto, 0–90 (%). Padrão mantém a tabela legível. */
  veil: number;
  /** Desfoque da foto, 0–12px. */
  blur: number;
}

export interface PdfMinistryModel {
  background: PdfBackground;
  stickers: PdfStickers;
  /** Colagem arrastável (emojis/adesivos nas margens), por ministério. */
  collage: CollageItem[];
  /** Foto própria de fundo (#7 fase 2); null = fundo pronto acima. */
  photo: PdfPhotoBackground | null;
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
  collage: [],
  photo: null,
};

export const DEFAULT_PHOTO_VEIL = 58;
export const DEFAULT_PHOTO_BLUR = 4;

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
const MAX_LOGO_CHARS = 420_000;
/** Teto da foto de fundo guardada (data URL JPEG já comprimida). */
const MAX_PHOTO_CHARS = 900_000;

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
    const rawPhoto = (parsed as { photo?: Partial<PdfPhotoBackground> | null }).photo;
    const photo: PdfPhotoBackground | null =
      rawPhoto &&
      typeof rawPhoto.dataUrl === 'string' &&
      rawPhoto.dataUrl.startsWith('data:image/') &&
      rawPhoto.dataUrl.length <= MAX_PHOTO_CHARS
        ? {
            dataUrl: rawPhoto.dataUrl,
            veil: Math.min(90, Math.max(0, Number(rawPhoto.veil) || DEFAULT_PHOTO_VEIL)),
            blur: Math.min(12, Math.max(0, Number(rawPhoto.blur) || 0)),
          }
        : null;
    return {
      background,
      stickers: { ...DEFAULT_MODEL.stickers, ...(parsed.stickers ?? {}) },
      // Modelo antigo (sem colagem/foto) abre vazio — migração compatível.
      collage: sanitizeCollage((parsed as { collage?: unknown }).collage),
      photo,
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

/**
 * Reduz/comprime a foto de fundo no navegador: maior lado ~1600px,
 * JPEG; se ainda ficar grande para o localStorage, reduz qualidade e
 * tamanho em degraus. Rejeita com mensagem pronta para a tela.
 */
export function processPhotoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      reject(new Error('Escolha uma foto PNG, JPG ou WebP.'));
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      reject(new Error('Foto muito grande. Escolha uma imagem de até 20 MB.'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const steps: { side: number; quality: number }[] = [
          { side: 1600, quality: 0.82 },
          { side: 1280, quality: 0.78 },
          { side: 1024, quality: 0.72 },
          { side: 800, quality: 0.65 },
        ];
        for (const step of steps) {
          const scale = Math.min(1, step.side / Math.max(img.naturalWidth, img.naturalHeight));
          const w = Math.max(1, Math.round(img.naturalWidth * scale));
          const h = Math.max(1, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('sem canvas');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', step.quality);
          if (dataUrl.length <= MAX_PHOTO_CHARS) {
            resolve(dataUrl);
            return;
          }
        }
        reject(
          new Error(
            'A foto continuou grande demais para guardar neste aparelho. Tente uma imagem menor ou mais simples.',
          ),
        );
      } catch {
        reject(new Error('Não foi possível ler essa foto. Tente outro arquivo PNG, JPG ou WebP.'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Não foi possível ler essa foto. Tente outro arquivo PNG, JPG ou WebP.'));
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


/** Desenho de um adesivo da colagem (emoji ou adesivo do sistema). */
export function StickerArt({ item }: { item: Pick<CollageItem, 'kind' | 'value' | 'size'> }) {
  const { size } = item;
  if (item.kind === 'emoji') {
    return (
      <span
        aria-hidden
        className="folha-adesivo-emoji"
        style={{ fontSize: Math.round(size * 0.86), lineHeight: 1 }}
      >
        {item.value}
      </span>
    );
  }
  switch (item.value) {
    case 'carimbo':
      return (
        <span aria-hidden className="folha-adesivo-carimbo" style={{ fontSize: Math.max(9, size * 0.26) }}>
          Servindo
        </span>
      );
    case 'etiqueta':
      return <span aria-hidden className="folha-adesivo-etiqueta" />;
    case 'fita':
      return <span aria-hidden className="folha-adesivo-fita" />;
    case 'estrela':
      return (
        <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} className="folha-adesivo-svg">
          <path
            d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"
            fill="#f2c230"
            stroke="#2b2118"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'coracao':
      return (
        <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} className="folha-adesivo-svg">
          <path
            d="M12 20.7C6.4 16.9 3 13.6 3 9.9 3 7.2 5 5 7.6 5c1.7 0 3.4 1 4.4 2.5C13 6 14.7 5 16.4 5 19 5 21 7.2 21 9.9c0 3.7-3.4 7-9 10.8z"
            fill="#c93a2e"
            stroke="#2b2118"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'microfone':
      return <Mic aria-hidden size={size} strokeWidth={1.7} className="folha-adesivo-icone" />;
    case 'musica':
      return <Music4 aria-hidden size={size} strokeWidth={1.7} className="folha-adesivo-icone" />;
    case 'camera':
      return <Camera aria-hidden size={size} strokeWidth={1.7} className="folha-adesivo-icone" />;
    case 'maos':
      return <HeartHandshake aria-hidden size={size} strokeWidth={1.7} className="folha-adesivo-icone" />;
    default:
      return null;
  }
}

export interface CollageEdit {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (collage: CollageItem[]) => void;
}

/**
 * Camada da colagem sobre a folha. Sem `edit` (impressão/PNG) é só
 * desenho; com `edit`, cada adesivo arrasta (mouse/toque) e aceita
 * teclado. Ao soltar, a posição é resolvida para fora da tabela e do
 * título/logo — adesivo nunca fica sobre os nomes.
 */
function CollageLayer({ items, edit }: { items: CollageItem[]; edit?: CollageEdit }) {
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    fromX: number;
    fromY: number;
    scale: number;
  } | null>(null);

  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => a.z - b.z);

  function replace(item: CollageItem) {
    edit?.onChange(items.map((i) => (i.id === item.id ? item : i)));
  }

  return (
    <div aria-hidden={!edit} className="folha-colagem">
      {sorted.map((item) => {
        const dims = stickerDims(item);
        const selected = edit?.selectedId === item.id;
        return (
          <div
            key={item.id}
            data-collage-item={item.id}
            {...(selected ? { 'data-collage-selected': 'true' } : {})}
            {...(edit
              ? {
                  role: 'button' as const,
                  tabIndex: 0,
                  'aria-label': `Adesivo ${item.kind === 'emoji' ? item.value : item.value}. Arraste ou use as setas do teclado para mover; Delete apaga.`,
                }
              : {})}
            className={`folha-adesivo${edit ? ' folha-adesivo-editavel' : ''}${selected ? ' folha-adesivo-selecionado' : ''}`}
            style={{
              left: `${item.x}%`,
              top: `${item.y}%`,
              width: dims.w,
              height: dims.h,
              zIndex: item.z,
              transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
            }}
            onPointerDown={
              edit
                ? (e) => {
                    e.preventDefault();
                    edit.onSelect(item.id);
                    const sheetEl = (e.currentTarget as HTMLElement).closest('[data-pdf-sheet]');
                    const rect = sheetEl?.getBoundingClientRect();
                    dragRef.current = {
                      id: item.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      fromX: item.x,
                      fromY: item.y,
                      scale: rect ? rect.width / SHEET_WIDTH : 1,
                    };
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  }
                : undefined
            }
            onPointerMove={
              edit
                ? (e) => {
                    const drag = dragRef.current;
                    if (!drag || drag.id !== item.id) return;
                    const dx = ((e.clientX - drag.startX) / drag.scale / SHEET_WIDTH) * 100;
                    const dy = ((e.clientY - drag.startY) / drag.scale / SHEET_HEIGHT) * 100;
                    replace({
                      ...item,
                      x: Math.min(100, Math.max(0, drag.fromX + dx)),
                      y: Math.min(100, Math.max(0, drag.fromY + dy)),
                    });
                  }
                : undefined
            }
            onPointerUp={
              edit
                ? () => {
                    const drag = dragRef.current;
                    dragRef.current = null;
                    if (!drag || drag.id !== item.id) return;
                    // Soltou: se invadiu a tabela/título, desliza para
                    // a borda livre mais próxima (ou volta, se não couber).
                    replace({
                      ...item,
                      ...resolvePosition(item, { x: drag.fromX, y: drag.fromY }),
                    });
                  }
                : undefined
            }
            onPointerCancel={
              edit
                ? () => {
                    const drag = dragRef.current;
                    dragRef.current = null;
                    if (drag?.id === item.id) replace({ ...item, x: drag.fromX, y: drag.fromY });
                  }
                : undefined
            }
            onKeyDown={
              edit
                ? (e) => {
                    const step = e.shiftKey ? 3 : 1;
                    const moves: Record<string, { x: number; y: number }> = {
                      ArrowLeft: { x: -step, y: 0 },
                      ArrowRight: { x: step, y: 0 },
                      ArrowUp: { x: 0, y: -step },
                      ArrowDown: { x: 0, y: step },
                    };
                    if (e.key === 'Delete' || e.key === 'Backspace') {
                      e.preventDefault();
                      edit.onChange(items.filter((i) => i.id !== item.id));
                      edit.onSelect(null);
                      return;
                    }
                    const move = moves[e.key];
                    if (!move) return;
                    e.preventDefault();
                    const moved = { ...item, x: item.x + move.x, y: item.y + move.y };
                    replace({ ...moved, ...resolvePosition(moved, { x: item.x, y: item.y }) });
                  }
                : undefined
            }
          >
            <StickerArt item={item} />
          </div>
        );
      })}
    </div>
  );
}

/** Folha mensal personalizada — usada na pré-visualização e na impressão. */
export function PdfSheet({
  sheet,
  monthText,
  model,
  identity,
  collageEdit,
}: {
  sheet: MinistrySheet;
  monthText: string;
  model: PdfMinistryModel;
  identity: PdfIdentity;
  /** Só no editor: torna a colagem arrastável. Impressão/PNG sem isto. */
  collageEdit?: CollageEdit;
}) {
  const color = sheet.ministryColorHex || '#9c2b1e';
  const { stickers } = model;
  // Fonte da tabela proporcional ao nº de cultos/colunas e ao
  // comprimento do conteúdo: com poucos cultos as linhas esticam e
  // a letra cresce, preenchendo a folha; se as células quebrarem em
  // muitas linhas (ex.: programa da Escola Sabatina, 9 colunas), a
  // fonte encolhe em degraus até caber numa página sem cortar linha.
  const rowCount = sheet.rows.length;
  const fontRem = sheetTableFontRem(sheet);
  return (
    <section
      data-pdf-sheet
      className={`folha-mensal folha-bg-${model.background}${model.photo ? ' folha-com-foto' : ''}${rowCount > 11 ? ' folha-densa' : ''}${sheet.roles.length >= 6 ? ' folha-muitas-colunas' : ''}`}
      style={{ '--folha-font': `${fontRem.toFixed(3)}rem` } as React.CSSProperties}
    >
      {model.photo && (
        <>
          <img
            aria-hidden
            src={model.photo.dataUrl}
            alt=""
            className="folha-foto-fundo"
            style={{ filter: model.photo.blur > 0 ? `blur(${model.photo.blur}px)` : undefined }}
          />
          <div
            aria-hidden
            className="folha-foto-veu"
            style={{ background: `rgba(255, 252, 240, ${(model.photo.veil / 100).toFixed(2)})` }}
          />
        </>
      )}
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
              (!model.photo && model.background === 'noturno' ? logoIasdNoturno : logoIasdManila)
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
            <colgroup>
              {(() => {
                const manyCols = sheet.roles.length >= 6;
                const datePct = manyCols ? 11 : 14;
                const cultoPct = manyCols ? 12 : 14;
                const rolePct = (100 - datePct - cultoPct) / Math.max(1, sheet.roles.length);
                return (
                  <>
                    <col style={{ width: `${datePct}%` }} />
                    <col style={{ width: `${cultoPct}%` }} />
                    {sheet.roles.map((role) => (
                      <col key={role} style={{ width: `${rolePct}%` }} />
                    ))}
                  </>
                );
              })()}
            </colgroup>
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

      <CollageLayer items={model.collage ?? []} edit={collageEdit} />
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
function ScaledPreview({ children, label, interactive }: { children: React.ReactNode; label: string; interactive?: boolean }) {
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
        {...(interactive ? { role: 'group' as const } : { role: 'img' as const })}
        aria-label={label}
        className="overflow-auto rounded-2xl border border-line bg-surface-2 p-2 sm:p-3"
      >
        <div
          className="relative mx-auto"
          style={{ width: DESIGN_WIDTH * scale, height: sheetHeight * scale }}
        >
          <div
            ref={sheetRef}
            {...(interactive ? {} : { 'aria-hidden': true })}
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
  // A marca de seleção do editor nunca sai na imagem.
  clone.querySelectorAll('[data-collage-selected]').forEach((el) => {
    el.removeAttribute('data-collage-selected');
    (el as HTMLElement).classList.remove('folha-adesivo-selecionado');
  });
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
  /** Retorna false se não coube guardar neste aparelho (quota). */
  onModelChange: (ministryId: number, model: PdfMinistryModel) => boolean;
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
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [pngBusy, setPngBusy] = useState(false);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const [pngError, setPngError] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoFileRef = useRef<HTMLInputElement>(null);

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

  function updateModel(patch: Partial<PdfMinistryModel>): boolean {
    if (!activeSheet) return false;
    return onModelChange(activeSheet.ministryId, { ...activeModel, ...patch });
  }

  const collage = activeModel.collage ?? [];
  const selectedSticker = collage.find((i) => i.id === selectedStickerId) ?? null;

  function addSticker(kind: CollageKind, value: string) {
    if (!activeSheet || collage.length >= MAX_COLLAGE_ITEMS) return;
    const item = newCollageItem(kind, value, collage);
    updateModel({ collage: [...collage, item] });
    setSelectedStickerId(item.id);
  }

  function patchSticker(patch: Partial<CollageItem>) {
    if (!selectedSticker) return;
    const next = { ...selectedSticker, ...patch };
    // Tamanho/rotação novos também respeitam a zona proibida.
    const resolved = { ...next, ...resolvePosition(next, { x: selectedSticker.x, y: selectedSticker.y }) };
    updateModel({ collage: collage.map((i) => (i.id === resolved.id ? resolved : i)) });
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

  async function handlePhoto(file: File | undefined) {
    if (!file || !activeSheet) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const dataUrl = await processPhotoFile(file);
      const saved = updateModel({
        photo: {
          dataUrl,
          veil: activeModel.photo?.veil ?? DEFAULT_PHOTO_VEIL,
          blur: activeModel.photo?.blur ?? DEFAULT_PHOTO_BLUR,
        },
      });
      if (!saved) {
        setPhotoError(
          'Não coube guardar a foto neste aparelho (armazenamento cheio). Ela vale só para esta impressão; apague fotos de outros ministérios para liberar espaço.',
        );
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Não foi possível usar essa foto.');
    } finally {
      setPhotoBusy(false);
      if (photoFileRef.current) photoFileRef.current.value = '';
    }
  }

  async function handlePng() {
    setSelectedStickerId(null);
    await new Promise((resolve) => requestAnimationFrame(resolve));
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
                    onClick={() => {
                      setActiveId(sheet.ministryId);
                      setSelectedStickerId(null);
                    }}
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
              <ScaledPreview
                interactive
                label={`Pré-visualização da folha de ${activeSheet.ministryName} de ${monthText}`}
              >
                <PdfSheet
                  sheet={activeSheet}
                  monthText={monthText}
                  model={activeModel}
                  identity={identity}
                  collageEdit={{
                    selectedId: selectedStickerId,
                    onSelect: setSelectedStickerId,
                    onChange: (next) => updateModel({ collage: next }),
                  }}
                />
              </ScaledPreview>
            ) : (
              <ScaledPreview label={`Pré-visualização da folha de ${monthText}, sem escalas`}>
                <PdfEmptySheet monthText={monthText} identity={identity} />
              </ScaledPreview>
            )}
            <p className="mt-2 text-xs text-faint">
              {sheets.length > 1
                ? 'Cada ministério tem seu próprio fundo, adesivos e colagem. Toque no nome para editar a folha dele; a impressão sai com todas.'
                : 'É assim que a folha sai no PDF. Use o zoom para conferir os nomes de perto.'}
              {' '}Adesivos da colagem arrastam com o dedo ou o mouse, mas nunca ficam sobre a tabela.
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
                  className="h-14 w-auto max-w-[110px] object-contain"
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

            <section aria-labelledby="pdf-colagem">
              <h3 id="pdf-colagem" className="mb-2 text-sm font-bold uppercase tracking-wide text-ink">
                Colagem arrastável
              </h3>
              <p className="mb-3 text-xs text-faint">
                Toque para colocar na folha e arraste para onde quiser — cabeçalho, margens e rodapé.
                Sobre a tabela e o título ela não fica: ao soltar, desliza para a borda livre.
              </p>
              {EMOJI_GROUPS.map((group) => (
                <div key={group.label} className="mb-2">
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-faint">{group.label}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {group.emojis.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        disabled={!activeSheet || collage.length >= MAX_COLLAGE_ITEMS}
                        aria-label={`Adicionar emoji ${emoji} à folha`}
                        onClick={() => addSticker('emoji', emoji)}
                        className="grid min-h-[44px] min-w-[44px] place-items-center rounded-xl border border-line-strong bg-surface text-[22px] leading-none transition hover:bg-surface-2 disabled:opacity-50"
                      >
                        <span aria-hidden>{emoji}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="mb-2">
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-faint">Adesivos do sistema</p>
                <div className="flex flex-wrap gap-1.5">
                  {SYSTEM_STICKERS.map((sticker) => (
                    <button
                      key={sticker.id}
                      type="button"
                      disabled={!activeSheet || collage.length >= MAX_COLLAGE_ITEMS}
                      aria-label={`Adicionar adesivo ${sticker.label} à folha`}
                      title={sticker.label}
                      onClick={() => addSticker('sistema', sticker.id)}
                      className="grid min-h-[44px] min-w-[52px] place-items-center overflow-hidden rounded-xl border border-line-strong bg-surface px-1.5 text-ink transition hover:bg-surface-2 disabled:opacity-50"
                    >
                      <StickerArt item={{ kind: 'sistema', value: sticker.id, size: 26 }} />
                    </button>
                  ))}
                </div>
              </div>

              {selectedSticker ? (
                <div className="rounded-2xl border border-line bg-surface p-3">
                  <p className="mb-2 text-sm font-semibold text-ink">
                    Adesivo selecionado{' '}
                    <span aria-hidden>
                      {selectedSticker.kind === 'emoji' ? selectedSticker.value : ''}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      aria-label="Diminuir adesivo"
                      disabled={selectedSticker.size <= MIN_STICKER_SIZE}
                      onClick={() => patchSticker({ size: Math.max(MIN_STICKER_SIZE, selectedSticker.size - 6) })}
                      className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2 disabled:opacity-50"
                    >
                      <Minus size={17} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label="Aumentar adesivo"
                      disabled={selectedSticker.size >= MAX_STICKER_SIZE}
                      onClick={() => patchSticker({ size: Math.min(MAX_STICKER_SIZE, selectedSticker.size + 6) })}
                      className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2 disabled:opacity-50"
                    >
                      <Plus size={17} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label="Girar adesivo para a esquerda"
                      onClick={() => patchSticker({ rotation: Math.max(-45, selectedSticker.rotation - 8) })}
                      className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2"
                    >
                      <RotateCcw size={17} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label="Girar adesivo para a direita"
                      onClick={() => patchSticker({ rotation: Math.min(45, selectedSticker.rotation + 8) })}
                      className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2"
                    >
                      <RotateCw size={17} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label="Trazer adesivo para a frente"
                      onClick={() =>
                        patchSticker({ z: collage.reduce((max, i) => Math.max(max, i.z), 0) + 1 })
                      }
                      className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-line-strong bg-surface text-ink transition hover:bg-surface-2"
                    >
                      <ArrowUp size={17} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label="Apagar adesivo"
                      onClick={() => {
                        updateModel({ collage: collage.filter((i) => i.id !== selectedSticker.id) });
                        setSelectedStickerId(null);
                      }}
                      className="grid min-h-[44px] min-w-[44px] place-items-center rounded-full border border-line-strong bg-surface text-danger-ink transition hover:bg-danger-soft"
                    >
                      <Trash2 size={17} aria-hidden />
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-faint">
                    No teclado: setas movem o adesivo focado (Shift = passo maior) e Delete apaga.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-faint">
                  {collage.length === 0
                    ? 'Nenhum adesivo ainda nesta folha.'
                    : `${collage.length} adesivo(s) na folha. Toque num deles para ajustar tamanho, giro e ordem.`}
                </p>
              )}
              {collage.length >= MAX_COLLAGE_ITEMS && (
                <p role="alert" className="mt-2 rounded-xl bg-warn-soft px-3 py-2 text-sm font-medium text-warn-ink">
                  Limite de {MAX_COLLAGE_ITEMS} adesivos por folha atingido. Apague um para colocar outro.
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
                    aria-pressed={!activeModel.photo && activeModel.background === bg.id}
                    disabled={!activeSheet}
                    onClick={() => updateModel({ background: bg.id, photo: null })}
                    className={`min-h-[44px] rounded-2xl border p-2 text-left transition disabled:opacity-50 ${
                      !activeModel.photo && activeModel.background === bg.id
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

              <div className="mt-3 rounded-2xl border border-line bg-surface p-3">
                <p className="text-sm font-semibold text-ink">Foto própria de fundo</p>
                <p className="mt-0.5 text-xs text-faint">
                  Uma foto do seu aparelho atrás da folha deste ministério, com véu claro e
                  desfoque para a escala continuar legível. Guardada só neste aparelho.
                </p>
                <input
                  ref={photoFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  aria-label="Enviar foto de fundo da folha"
                  onChange={(e) => void handlePhoto(e.target.files?.[0])}
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={photoBusy || !activeSheet}
                    onClick={() => photoFileRef.current?.click()}
                    className={`${secondaryButton} disabled:opacity-50`}
                  >
                    <ImagePlus size={16} aria-hidden />
                    {photoBusy ? 'Preparando foto...' : activeModel.photo ? 'Trocar foto' : 'Usar foto do aparelho'}
                  </button>
                  {activeModel.photo && (
                    <button
                      type="button"
                      onClick={() => updateModel({ photo: null })}
                      className={ghostButton}
                    >
                      <Trash2 size={16} aria-hidden />
                      Remover foto
                    </button>
                  )}
                </div>
                {activeModel.photo && (
                  <div className="mt-3 space-y-3">
                    <label className="block">
                      <span className="flex items-center justify-between text-sm font-semibold text-ink">
                        Véu claro
                        <span className="text-xs font-bold text-muted">{activeModel.photo.veil}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={90}
                        step={2}
                        value={activeModel.photo.veil}
                        aria-label="Intensidade do véu claro sobre a foto"
                        onChange={(e) =>
                          updateModel({
                            photo: { ...activeModel.photo!, veil: Number(e.target.value) },
                          })
                        }
                        className="mt-1 w-full accent-[var(--accent)]"
                      />
                      <span className="text-xs text-faint">Mais véu = foto mais apagada e texto mais legível.</span>
                    </label>
                    <label className="block">
                      <span className="flex items-center justify-between text-sm font-semibold text-ink">
                        Desfoque
                        <span className="text-xs font-bold text-muted">{activeModel.photo.blur}px</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={1}
                        value={activeModel.photo.blur}
                        aria-label="Desfoque da foto de fundo"
                        onChange={(e) =>
                          updateModel({
                            photo: { ...activeModel.photo!, blur: Number(e.target.value) },
                          })
                        }
                        className="mt-1 w-full accent-[var(--accent)]"
                      />
                    </label>
                  </div>
                )}
                {photoError && (
                  <p role="alert" className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-danger-ink">
                    {photoError}
                  </p>
                )}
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
              onClick={() => {
                if (!activeSheet) return;
                onModelChange(activeSheet.ministryId, DEFAULT_MODEL);
                setSelectedStickerId(null);
              }}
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
