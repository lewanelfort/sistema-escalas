/*
 * Colagem arrastável da folha mensal (issue #7, fase 3).
 *
 * Lógica pura, sem React: paleta de adesivos, zonas proibidas e a
 * resolução de posição. A folha é desenhada em 1077x748px (área
 * imprimível do A4 paisagem); cada adesivo guarda o centro em
 * percentuais da folha, então a posição não depende de zoom nem do
 * tamanho da tela.
 *
 * ZONA PROIBIDA: a caixa do adesivo nunca pode invadir a tabela da
 * escala nem o bloco título/logo. Durante o arrasto ele pode passar
 * por cima visualmente, mas ao soltar (ou ao mover pelo teclado /
 * redimensionar) a posição é resolvida: desliza para a borda livre
 * mais próxima da zona invadida; se não houver lugar válido dentro
 * da folha, volta à posição anterior. Comportamento previsível:
 * nunca fica sobre os nomes.
 */

export const SHEET_WIDTH = 1077;
export const SHEET_HEIGHT = 748;

export type CollageKind = 'emoji' | 'sistema';

export interface CollageItem {
  id: string;
  kind: CollageKind;
  /** Emoji (kind=emoji) ou id do adesivo do sistema (kind=sistema). */
  value: string;
  /** Centro do adesivo em % da folha (0–100). */
  x: number;
  y: number;
  /** Tamanho base em px do desenho da folha (1077x748). */
  size: number;
  /** Rotação em graus (-45..45), efeito colagem. */
  rotation: number;
  /** Ordem de empilhamento (maior = na frente). */
  z: number;
}

export const EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  { label: 'Fé', emojis: ['🙏', '📖', '🕊️', '✨', '⛪', '🌅'] },
  { label: 'Música', emojis: ['🎵', '🎶', '🎤', '🎸', '🎹', '🎺'] },
  { label: 'Mídia', emojis: ['📸', '🎥', '🎬', '💻', '📱', '🔊'] },
  { label: 'Recepção', emojis: ['🤝', '💛', '🌻', '☀️', '🌿', '🏠'] },
  { label: 'Celebração', emojis: ['⭐', '🎉', '❤️', '🔥', '👏', '🎁'] },
];

export const SYSTEM_STICKERS: { id: string; label: string }[] = [
  { id: 'carimbo', label: 'Carimbo' },
  { id: 'etiqueta', label: 'Etiqueta amarela' },
  { id: 'fita', label: 'Fita adesiva' },
  { id: 'estrela', label: 'Estrela' },
  { id: 'coracao', label: 'Coração' },
  { id: 'microfone', label: 'Microfone' },
  { id: 'musica', label: 'Nota musical' },
  { id: 'camera', label: 'Câmera' },
  { id: 'maos', label: 'Mãos que servem' },
];

const EMOJI_SET = new Set(EMOJI_GROUPS.flatMap((g) => g.emojis));
const SYSTEM_SET = new Set(SYSTEM_STICKERS.map((s) => s.id));

export const MAX_COLLAGE_ITEMS = 40;
export const MIN_STICKER_SIZE = 28;
export const MAX_STICKER_SIZE = 84;
export const DEFAULT_STICKER_SIZE = 46;

/** Adesivos largos (carimbo/etiqueta/fita) têm caixa mais larga que alta. */
const WIDE_SYSTEM = new Set(['carimbo', 'etiqueta', 'fita']);

export function stickerDims(item: Pick<CollageItem, 'kind' | 'value' | 'size'>): {
  w: number;
  h: number;
} {
  if (item.kind === 'sistema' && WIDE_SYSTEM.has(item.value)) {
    return { w: item.size * 2.1, h: item.size * 0.66 };
  }
  return { w: item.size, h: item.size };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/*
 * Zonas proibidas no desenho da folha (px). A tabela começa depois do
 * cabeçalho (logo/título) e termina antes do rodapé; os valores são
 * conservadores para valer com ou sem nome da igreja local e com a
 * faixa decorativa ligada. Sobram livres: o lado direito do
 * cabeçalho, a faixa do rodapé e as margens laterais.
 */
export const FORBIDDEN_ZONES: Rect[] = [
  // Bloco título/logo (canto superior esquerdo do cabeçalho).
  { x: 18, y: 10, w: 668, h: 128 },
  // Tabela da escala (os nomes).
  { x: 30, y: 146, w: 1017, h: 548 },
];

const EDGE = 6; // respiro mínimo da borda da folha

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Caixa do adesivo (px do desenho), com folga pela rotação. */
export function stickerBox(item: CollageItem): Rect {
  const { w, h } = stickerDims(item);
  const rad = (Math.abs(item.rotation) * Math.PI) / 180;
  const bw = w * Math.cos(rad) + h * Math.sin(rad);
  const bh = w * Math.sin(rad) + h * Math.cos(rad);
  const cx = (item.x / 100) * SHEET_WIDTH;
  const cy = (item.y / 100) * SHEET_HEIGHT;
  return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Posição válida: dentro da folha e fora das zonas proibidas. */
export function isValidPosition(item: CollageItem): boolean {
  const box = stickerBox(item);
  if (box.x < EDGE || box.y < EDGE) return false;
  if (box.x + box.w > SHEET_WIDTH - EDGE || box.y + box.h > SHEET_HEIGHT - EDGE) return false;
  return !FORBIDDEN_ZONES.some((zone) => intersects(box, zone));
}

/**
 * Resolve uma posição desejada: se já é válida, mantém; se invade uma
 * zona proibida, desliza para a borda livre mais próxima (cima, baixo,
 * esquerda ou direita da zona); se nada couber, volta ao fallback
 * (posição anterior) — ou, sem fallback válido, ao rodapé livre.
 */
export function resolvePosition(
  item: CollageItem,
  fallback?: { x: number; y: number },
): { x: number; y: number } {
  const { w, h } = stickerBox(item);
  const toPct = (cx: number, cy: number) => ({
    x: clamp((cx / SHEET_WIDTH) * 100, 0, 100),
    y: clamp((cy / SHEET_HEIGHT) * 100, 0, 100),
  });
  const tryCenter = (cx: number, cy: number): { x: number; y: number } | null => {
    const candidate = { ...item, ...toPct(cx, cy) };
    return isValidPosition(candidate) ? { x: candidate.x, y: candidate.y } : null;
  };

  const cx = clamp((item.x / 100) * SHEET_WIDTH, EDGE + w / 2, SHEET_WIDTH - EDGE - w / 2);
  const cy = clamp((item.y / 100) * SHEET_HEIGHT, EDGE + h / 2, SHEET_HEIGHT - EDGE - h / 2);
  const direct = tryCenter(cx, cy);
  if (direct) return direct;

  // Candidatos: encostar em cada borda de cada zona proibida,
  // mantendo o outro eixo onde a pessoa soltou.
  const candidates: { cx: number; cy: number; dist: number }[] = [];
  for (const zone of FORBIDDEN_ZONES) {
    // Encostar em cada borda da zona, combinando eixos: assim um
    // adesivo grande soltado no meio da tabela ainda acha o canto
    // livre do cabeçalho (à direita do título e acima da tabela).
    const xs = [cx, zone.x - w / 2 - 2, zone.x + zone.w + w / 2 + 2];
    const ys = [cy, zone.y - h / 2 - 2, zone.y + zone.h + h / 2 + 2];
    for (const px of xs) {
      for (const py of ys) {
        candidates.push({ cx: px, cy: py, dist: Math.hypot(px - cx, py - cy) });
      }
    }
  }
  candidates.sort((a, b) => a.dist - b.dist);
  for (const c of candidates) {
    const resolved = tryCenter(
      clamp(c.cx, EDGE + w / 2, SHEET_WIDTH - EDGE - w / 2),
      clamp(c.cy, EDGE + h / 2, SHEET_HEIGHT - EDGE - h / 2),
    );
    if (resolved) return resolved;
  }

  if (fallback) {
    const back = tryCenter((fallback.x / 100) * SHEET_WIDTH, (fallback.y / 100) * SHEET_HEIGHT);
    if (back) return back;
  }
  // Último recurso: centro do rodapé (sempre livre nos tamanhos da paleta).
  return toPct(SHEET_WIDTH / 2, SHEET_HEIGHT - EDGE - h / 2);
}

/** Lugares livres de nascimento do adesivo (cabeçalho direito / rodapé). */
const SPAWN_SPOTS: { x: number; y: number }[] = [
  { x: 70, y: 9 },
  { x: 88, y: 96 },
  { x: 12, y: 96 },
  { x: 30, y: 96 },
  { x: 50, y: 96 },
  { x: 70, y: 96 },
  { x: 94, y: 96 },
  { x: 70, y: 9 },
];

let idCounter = 0;
export function newCollageItem(
  kind: CollageKind,
  value: string,
  existing: CollageItem[],
): CollageItem {
  idCounter += 1;
  const spot = SPAWN_SPOTS[existing.length % SPAWN_SPOTS.length];
  const item: CollageItem = {
    id: `c${Date.now().toString(36)}-${idCounter}`,
    kind,
    value,
    x: spot.x,
    y: spot.y,
    size: DEFAULT_STICKER_SIZE,
    rotation: kind === 'sistema' && value === 'fita' ? -8 : 0,
    z: existing.reduce((max, i) => Math.max(max, i.z), 0) + 1,
  };
  return { ...item, ...resolvePosition(item) };
}

/** Valida/limpa a colagem vinda do localStorage (modelo antigo = []). */
export function sanitizeCollage(raw: unknown): CollageItem[] {
  if (!Array.isArray(raw)) return [];
  const items: CollageItem[] = [];
  for (const entry of raw.slice(0, MAX_COLLAGE_ITEMS)) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Partial<CollageItem>;
    const kind: CollageKind | null =
      e.kind === 'emoji' && typeof e.value === 'string' && EMOJI_SET.has(e.value)
        ? 'emoji'
        : e.kind === 'sistema' && typeof e.value === 'string' && SYSTEM_SET.has(e.value)
          ? 'sistema'
          : null;
    if (!kind || typeof e.value !== 'string') continue;
    const item: CollageItem = {
      id: typeof e.id === 'string' && e.id ? e.id : `c-${items.length}`,
      kind,
      value: e.value,
      x: clamp(typeof e.x === 'number' && Number.isFinite(e.x) ? e.x : 50, 0, 100),
      y: clamp(typeof e.y === 'number' && Number.isFinite(e.y) ? e.y : 95, 0, 100),
      size: clamp(
        typeof e.size === 'number' && Number.isFinite(e.size) ? e.size : DEFAULT_STICKER_SIZE,
        MIN_STICKER_SIZE,
        MAX_STICKER_SIZE,
      ),
      rotation: clamp(
        typeof e.rotation === 'number' && Number.isFinite(e.rotation) ? e.rotation : 0,
        -45,
        45,
      ),
      z: typeof e.z === 'number' && Number.isFinite(e.z) ? e.z : items.length + 1,
    };
    // Modelo salvo nunca pode reabrir com adesivo sobre a tabela
    // (ex.: folha mudou de desenho): resolve na leitura.
    items.push({ ...item, ...resolvePosition(item) });
  }
  return items;
}
