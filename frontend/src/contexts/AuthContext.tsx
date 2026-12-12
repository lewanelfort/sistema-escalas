import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, TOKEN_KEY } from '../api/client';
import type { User } from '../types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  loginWithGoogle: (accessToken: string) => Promise<{ status: 'approved'; user: User } | { status: 'pending'; detail: string }>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
  }, []);

  // Carrega o usuário autenticado ao iniciar (se houver token salvo).
  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .get<User>('/api/auth/me')
      .then((res) => {
        if (!cancelled) setUser(res.data);
      })
      .catch(() => {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const login = useCallback(async (email: string, password: string): Promise<User> => {
    const res = await api.post<{ access_token: string; token_type: string }>('/api/auth/login', {
      email,
      password,
    });
    const newToken = res.data.access_token;
    localStorage.setItem(TOKEN_KEY, newToken);
    const me = await api.get<User>('/api/auth/me', {
      headers: { Authorization: `Bearer ${newToken}` },
    });
    setUser(me.data);
    setToken(newToken);
    return me.data;
  }, []);

  const loginWithGoogle = useCallback(
    async (
      accessToken: string,
    ): Promise<{ status: 'approved'; user: User } | { status: 'pending'; detail: string }> => {
      const res = await api.post<{
        status: 'approved' | 'pending';
        detail?: string | null;
        access_token?: string | null;
        user?: User | null;
      }>('/api/auth/google', { access_token: accessToken });
      if (res.data.status === 'pending' || !res.data.access_token || !res.data.user) {
        return { status: 'pending', detail: res.data.detail ?? 'Pedido enviado! Aguarde a aprovação.' };
      }
      localStorage.setItem(TOKEN_KEY, res.data.access_token);
      setUser(res.data.user);
      setToken(res.data.access_token);
      return { status: 'approved', user: res.data.user };
    },
    [],
  );

  const value = useMemo(
    () => ({ user, token, loading, login, loginWithGoogle, logout }),
    [user, token, loading, login, loginWithGoogle, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
