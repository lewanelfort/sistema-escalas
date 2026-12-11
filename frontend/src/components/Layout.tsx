import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { CalendarDays, LogOut, Menu, Shield, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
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
    `flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
      isActive ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
    }`;

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="bg-slate-900 print:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <Link to="/escala-geral" className="text-lg font-semibold text-white">
            Gestão de Escalas
          </Link>

          {/* Navegação desktop */}
          <nav className="hidden items-center gap-2 md:flex">
            {visibleItems.map((item) => (
              <NavLink key={item.to} to={item.to} className={linkClass}>
                <item.icon size={16} />
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden items-center gap-4 md:flex">
            {user ? (
              <>
                <div className="text-right">
                  <p className="text-sm font-medium text-white">{user.name}</p>
                  <p className="text-xs text-slate-400">{ROLE_LABELS[user.role]}</p>
                </div>
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-2 rounded-md border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
                >
                  <LogOut size={16} />
                  Sair
                </button>
              </>
            ) : (
              <NavLink to="/login" className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500">
                Entrar
              </NavLink>
            )}
          </div>

          {/* Botão mobile */}
          <button
            className="rounded-md p-2 text-slate-200 hover:bg-slate-800 md:hidden"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Alternar menu"
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {/* Menu mobile */}
        {menuOpen && (
          <div className="border-t border-slate-800 px-4 pb-4 pt-2 md:hidden">
            <nav className="flex flex-col gap-1">
              {visibleItems.map((item) => (
                <NavLink key={item.to} to={item.to} className={linkClass} onClick={() => setMenuOpen(false)}>
                  <item.icon size={16} />
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3">
              {user ? (
                <>
                  <div>
                    <p className="text-sm font-medium text-white">{user.name}</p>
                    <p className="text-xs text-slate-400">{ROLE_LABELS[user.role]}</p>
                  </div>
                  <button
                    onClick={handleLogout}
                    className="flex items-center gap-2 rounded-md border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-800"
                  >
                    <LogOut size={16} />
                    Sair
                  </button>
                </>
              ) : (
                <NavLink to="/login" onClick={() => setMenuOpen(false)} className="text-sm text-indigo-300">
                  Entrar
                </NavLink>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
