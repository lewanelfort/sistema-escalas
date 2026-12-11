import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { CalendarDays, FolderOpen, KeyRound, LogOut, Menu, MonitorSmartphone, Moon, Shield, Sun, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme, type ThemePreference } from '../contexts/ThemeContext';
import type { Role } from '../types';

const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  PRESIDENT: 'Presidente',
};

interface NavItem {
  to: string;
  label: string;
  icon: typeof CalendarDays;
  roles?: Role[]; // undefined = visível para todos
}

const NAV_ITEMS: NavItem[] = [
  { to: '/escala-geral', label: 'Escala Geral', icon: CalendarDays },
  { to: '/admin', label: 'Administração', icon: Shield, roles: ['ADMIN'] },
  { to: '/presidente', label: 'Presidência', icon: Users, roles: ['PRESIDENT', 'ADMIN'] },
];

const THEME_OPTIONS: { id: ThemePreference; label: string; icon: typeof Sun }[] = [
  { id: 'auto', label: 'Automático', icon: MonitorSmartphone },
  { id: 'manila', label: 'Manila', icon: Sun },
  { id: 'noturno', label: 'Noturno', icon: Moon },
];

/** Seletor de tema no topo: Automático (aparelho) / Manila / Noturno. */
function ThemeSelector() {
  const { preference, setPreference } = useTheme();
  return (
    <div
      role="group"
      aria-label="Tema da tela"
      className="flex items-center gap-0.5 rounded-full border border-header-hover bg-header-hover/60 p-0.5"
    >
      {THEME_OPTIONS.map((opt) => (
        <button
          key={opt.id}
          type="button"
          aria-pressed={preference === opt.id}
          title={`Tema ${opt.label.toLowerCase()}`}
          onClick={() => setPreference(opt.id)}
          className={`flex min-h-[36px] items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold transition ${
            preference === opt.id
              ? 'bg-label text-on-label'
              : 'text-header-muted hover:text-header-ink'
          }`}
        >
          <opt.icon size={15} aria-hidden />
          <span className="hidden lg:inline">{opt.label}</span>
          <span className="sr-only lg:hidden">{opt.label}</span>
        </button>
      ))}
    </div>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role)));

  const handleLogout = () => {
    logout();
    setMenuOpen(false);
    navigate('/login');
  };

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[44px] items-center gap-2 rounded-full px-3.5 py-2 text-sm font-bold transition ${
      isActive ? 'bg-accent text-on-accent' : 'text-header-muted hover:bg-header-hover hover:text-header-ink'
    }`;

  return (
    <div className="min-h-screen text-ink">
      <header className="bg-header text-header-ink shadow-card print:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/escala-geral" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-label text-on-label">
              <FolderOpen size={19} aria-hidden />
            </span>
            <span className="font-display text-lg font-bold leading-tight">
              Escala Viva
              <span className="block font-sans whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.14em] text-header-muted">
                Voluntários da igreja
              </span>
            </span>
          </Link>

          {/* Navegação desktop */}
          <nav aria-label="Navegação principal" className="hidden items-center gap-1.5 md:flex">
            {visibleItems.map((item) => (
              <NavLink key={item.to} to={item.to} className={linkClass}>
                <item.icon size={16} aria-hidden />
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <ThemeSelector />

            <div className="hidden items-center gap-4 md:flex">
              {user ? (
                <>
                  <div className="text-right">
                    <p className="text-sm font-bold text-header-ink">{user.name}</p>
                    <p className="text-xs text-header-muted">{ROLE_LABELS[user.role]}</p>
                  </div>
                  <NavLink
                    to="/trocar-senha"
                    className="flex min-h-[44px] items-center gap-2 rounded-full border border-header-hover px-3.5 py-2 text-sm font-semibold text-header-ink transition hover:bg-header-hover"
                  >
                    <KeyRound size={16} aria-hidden />
                    Trocar senha
                  </NavLink>
                  <button
                    onClick={handleLogout}
                    className="flex min-h-[44px] items-center gap-2 rounded-full border border-header-hover px-3.5 py-2 text-sm font-semibold text-header-ink transition hover:bg-header-hover"
                  >
                    <LogOut size={16} aria-hidden />
                    Sair
                  </button>
                </>
              ) : (
                <NavLink
                  to="/login"
                  className="flex min-h-[44px] items-center rounded-full bg-accent px-4 py-2 text-sm font-bold text-on-accent transition hover:bg-accent-hover"
                >
                  Entrar
                </NavLink>
              )}
            </div>

            {/* Botão mobile */}
            <button
              className="rounded-full p-2.5 text-header-ink transition hover:bg-header-hover md:hidden"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Alternar menu"
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Menu mobile */}
        {menuOpen && (
          <div className="border-t border-header-hover px-4 pb-4 pt-2 md:hidden">
            <nav aria-label="Navegação principal" className="flex flex-col gap-1">
              {visibleItems.map((item) => (
                <NavLink key={item.to} to={item.to} className={linkClass} onClick={() => setMenuOpen(false)}>
                  <item.icon size={16} aria-hidden />
                  {item.label}
                </NavLink>
              ))}
              {user && (
                <NavLink to="/trocar-senha" className={linkClass} onClick={() => setMenuOpen(false)}>
                  <KeyRound size={16} aria-hidden />
                  Trocar senha
                </NavLink>
              )}
            </nav>
            <div className="mt-4 flex items-center justify-between border-t border-header-hover pt-3">
              {user ? (
                <>
                  <div>
                    <p className="text-sm font-bold text-header-ink">{user.name}</p>
                    <p className="text-xs text-header-muted">{ROLE_LABELS[user.role]}</p>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="flex min-h-[44px] items-center gap-2 rounded-full border border-header-hover px-3.5 py-2 text-sm font-semibold text-header-ink transition hover:bg-header-hover"
                  >
                    <LogOut size={16} aria-hidden />
                    Sair
                  </button>
                </>
              ) : (
                <NavLink
                  to="/login"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[44px] items-center rounded-full bg-accent px-4 py-2 text-sm font-bold text-on-accent"
                >
                  Entrar
                </NavLink>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
