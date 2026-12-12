import { ministryLogos } from '../assets/ministryLogos';

/**
 * Selo do ministério: logo oficial embutida (catálogo IASD) ou logo
 * subida pelo admin; sem logo, selo do sistema com inicial + cor.
 * Logo oficial vai sobre fundo claro para continuar legível nos dois temas.
 */
export function MinistryBadge({
  name,
  slug,
  colorHex,
  logoDataUrl,
  size = 'md',
}: {
  name: string;
  slug?: string | null;
  colorHex?: string | null;
  logoDataUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const logo = logoDataUrl ?? (slug ? ministryLogos[slug] : undefined);
  const dims =
    size === 'sm'
      ? 'h-9 w-14'
      : size === 'lg'
        ? 'h-20 w-32'
        : 'h-14 w-24';
  if (logo) {
    return (
      <span
        className={`inline-flex ${dims} shrink-0 items-center justify-center rounded-xl border border-line bg-white p-1.5`}
      >
        <img src={logo} alt={`Logo de ${name}`} className="max-h-full max-w-full object-contain" />
      </span>
    );
  }
  const initial = name.trim().charAt(0).toUpperCase() || '•';
  const sealDims = size === 'sm' ? 'h-9 w-9 text-sm' : size === 'lg' ? 'h-16 w-16 text-2xl' : 'h-12 w-12 text-lg';
  return (
    <span
      aria-hidden
      className={`inline-flex ${sealDims} shrink-0 items-center justify-center rounded-full border-2 border-dashed border-white/70 font-display font-bold text-white shadow-card`}
      style={{ backgroundColor: colorHex ?? 'var(--accent)' }}
    >
      {initial}
    </span>
  );
}

export function hasOfficialLogo(slug?: string | null): boolean {
  return Boolean(slug && ministryLogos[slug]);
}
