import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { FolderOpen, Hourglass, LoaderCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api/client';
import { apiErrorMessage, inputClass, primaryButton, secondaryButton } from '../components/ui';
import type { User } from '../types';

interface LocationState {
  from?: string;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (options?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: GoogleTokenResponse) => void;
            error_callback?: (error: { type?: string }) => void;
          }) => GoogleTokenClient;
        };
      };
    };
  }
}

/** "G" colorido do Google, desenhado em SVG (botão é nosso, sem iframe). */
function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden focusable="false">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.7-.4-3.9z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.7-.4-3.9z" />
    </svg>
  );
}

const GIS_SRC = 'https://accounts.google.com/gsi/client';

export default function LoginPage() {
  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const from = (location.state as LocationState | null)?.from;

  const goAfterLogin = useCallback(
    (user: User) => {
      const fallback =
        user.role === 'ADMIN' ? '/admin' : user.role === 'PRESIDENT' ? '/presidente' : '/escala-geral';
      navigate(from && from !== '/login' ? from : fallback, { replace: true });
    },
    [from, navigate],
  );

  // O botão Google só aparece se o backend tiver GOOGLE_CLIENT_ID.
  useEffect(() => {
    let cancelled = false;
    api
      .get<{ google_client_id: string | null }>('/api/auth/config')
      .then((res) => {
        if (!cancelled) setGoogleClientId(res.data.google_client_id);
      })
      .catch(() => {
        if (!cancelled) setGoogleClientId(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleGoogleAccessToken = useCallback(
    async (accessToken: string) => {
      setError(null);
      setSubmitting(true);
      try {
        const result = await loginWithGoogle(accessToken);
        if (result.status === 'pending') {
          setPending(result.detail);
        } else {
          goAfterLogin(result.user);
        }
      } catch (err) {
        setError(apiErrorMessage(err, 'Não foi possível entrar com o Google. Tente de novo.'));
      } finally {
        setSubmitting(false);
      }
    },
    [goAfterLogin, loginWithGoogle],
  );

  // Carrega o script do Google (GIS) quando há client_id configurado.
  useEffect(() => {
    if (!googleClientId || window.google) return;
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`);
    const script = existing ?? document.createElement('script');
    if (!existing) {
      script.src = GIS_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

  }, [googleClientId]);

  const handleGoogleClick = () => {
    if (!googleClientId || googleLoading || submitting) return;
    if (!window.google) {
      setError('O login com Google ainda está carregando. Tente de novo em instantes.');
      return;
    }
    setError(null);
    setGoogleLoading(true);
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: googleClientId,
      scope: 'openid email profile',
      callback: (response) => {
        if (response.access_token) {
          void handleGoogleAccessToken(response.access_token).finally(() =>
            setGoogleLoading(false),
          );
        } else {
          setGoogleLoading(false);
          setError('Não foi possível entrar com o Google. Tente de novo.');
        }
      },
      error_callback: (err) => {
        setGoogleLoading(false);
        // Popup fechado pela pessoa não é erro grave: só avisa com calma.
        setError(
          err.type === 'popup_closed'
            ? 'A janela do Google foi fechada antes de concluir. Toque de novo quando quiser.'
            : 'Não foi possível abrir o login do Google. Tente de novo ou entre com e-mail e senha.',
        );
      },
    });
    client.requestAccessToken({ prompt: 'select_account' });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      goAfterLogin(user);
    } catch (err) {
      if (axios.isAxiosError(err) && !err.response) {
        setError('Não foi possível conectar ao servidor. Tente novamente mais tarde.');
      } else {
        setError(apiErrorMessage(err, 'E-mail ou senha inválidos.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex items-start justify-center px-2 pt-8 sm:pt-14">
      <div className="ficha relative w-full max-w-sm rounded-3xl p-8">
        <span className="etiqueta absolute -top-3 left-6">Acesso restrito</span>
        <span className="carimbo absolute right-5 top-5 text-accent-ink">Escalas</span>

        <div className="mt-2 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-label text-on-label">
            <FolderOpen size={22} aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-2xl font-bold leading-tight text-ink">Entrar</h1>
            <p className="text-sm text-muted">Acesse o sistema de escalas</p>
          </div>
        </div>

        {pending ? (
          <div className="mt-7 space-y-4 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-label text-on-label">
              <Hourglass size={22} aria-hidden />
            </span>
            <p role="status" className="text-sm font-medium leading-relaxed text-ink">
              {pending}
            </p>
            <p className="text-sm text-muted">
              Assim que o administrador aprovar, é só voltar aqui e tocar em
              Continuar com Google de novo — sem senha nova.
            </p>
            <button type="button" onClick={() => setPending(null)} className={`${secondaryButton} w-full`}>
              Voltar
            </button>
          </div>
        ) : (
          <>
            {googleClientId && (
              <div className="mt-7 space-y-4">
                <button
                  type="button"
                  onClick={handleGoogleClick}
                  disabled={googleLoading || submitting}
                  className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-full border border-line-strong bg-surface px-4 py-3 text-base font-semibold text-ink shadow-card transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {googleLoading ? (
                    <LoaderCircle size={20} className="animate-spin" aria-hidden />
                  ) : (
                    <GoogleLogo />
                  )}
                  {googleLoading ? 'Abrindo o Google...' : 'Continuar com Google'}
                </button>
                <div className="flex items-center gap-3" aria-hidden>
                  <span className="h-px flex-1 bg-line" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted">ou com e-mail</span>
                  <span className="h-px flex-1 bg-line" />
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
              <div>
                <label htmlFor="email" className="block text-sm font-semibold text-ink">
                  E-mail
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`${inputClass} mt-1`}
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-semibold text-ink">
                  Senha
                </label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} mt-1`}
                />
              </div>

              {error && (
                <div role="alert" className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm font-medium text-danger-ink">
                  {error}
                </div>
              )}

              <button type="submit" disabled={submitting} className={`${primaryButton} w-full py-3 text-base`}>
                {submitting ? 'Entrando...' : 'Entrar'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
