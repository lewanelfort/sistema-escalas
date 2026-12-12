import { useEffect, useRef, type ReactNode } from 'react';
import axios from 'axios';
import { X } from 'lucide-react';

/*
 * Componentes e helpers compartilhados entre Admin e Presidência
 * (antes duplicados no topo das duas páginas). Todos usam os tokens
 * semânticos dos temas manila/noturno — nada de cor hardcoded aqui.
 */

// ---------- Helpers ----------

/** Extrai a mensagem `detail` retornada pela FastAPI (string ou lista de erros). */
export function apiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const detail = err.response?.data?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) return detail.map((d) => String(d.msg).replace(/^Value error,\s*/, '')).join(' · ');
  }
  return fallback;
}

export function formatDateBR(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

export function formatTime(t: string | null | undefined): string {
  return t ? t.slice(0, 5) : '';
}

// ---------- Classes reutilizáveis ----------

export const inputClass =
  'w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-ringc';

export const primaryButton =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-on-accent transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60';

export const secondaryButton =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60';

export const dangerButton =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-danger px-4 py-2.5 text-sm font-bold text-white transition hover:bg-danger-hover disabled:cursor-not-allowed disabled:opacity-60';

export const ghostButton =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-60';

// ---------- Modal ----------

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="ficha max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-2 text-faint transition hover:bg-surface-2 hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------- Formulário ----------

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-semibold text-ink">{label}</span>
      {children}
    </label>
  );
}

export function Banner({ kind, message }: { kind: 'success' | 'error'; message: string }) {
  const cls = kind === 'success' ? 'bg-success-soft text-success-ink' : 'bg-danger-soft text-danger-ink';
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-xl px-4 py-3 text-sm font-medium ${cls}`}>
      {message}
    </div>
  );
}

export function ConfirmDialog({
  title = 'Confirmar exclusão',
  message,
  confirmLabel = 'Excluir',
  busyLabel = 'Excluindo...',
  onCancel,
  onConfirm,
  busy,
}: {
  title?: string;
  message: string;
  confirmLabel?: string;
  busyLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p className="mb-6 text-sm text-muted">{message}</p>
      <div className="flex flex-wrap justify-end gap-3">
        <button onClick={onCancel} className={ghostButton}>
          Cancelar
        </button>
        <button onClick={onConfirm} disabled={busy} className={dangerButton}>
          {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

// ---------- Abas segmentadas (padrão Treineiros) ----------

export function SegmentedTabs<T extends string>({
  tabs,
  active,
  onChange,
  ariaLabel,
}: {
  tabs: { id: T; label: string }[];
  active: T;
  onChange: (id: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex gap-1 overflow-x-auto rounded-full border border-line bg-surface-2 p-1"
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={active === t.id}
          onClick={() => onChange(t.id)}
          className={`min-h-[40px] flex-1 whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold transition ${
            active === t.id
              ? 'bg-accent text-on-accent shadow-sm'
              : 'text-muted hover:bg-surface-3 hover:text-ink'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
