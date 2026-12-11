import { useState, type FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { FolderOpen } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { inputClass, primaryButton } from '../components/ui';

interface LocationState {
  from?: string;
}

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const from = (location.state as LocationState | null)?.from;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      const fallback = user.role === 'ADMIN' ? '/admin' : user.role === 'PRESIDENT' ? '/presidente' : '/escala-geral';
      navigate(from && from !== '/login' ? from : fallback, { replace: true });
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 401) {
        setError('E-mail ou senha inválidos.');
      } else if (axios.isAxiosError(err) && !err.response) {
        setError('Não foi possível conectar ao servidor. Tente novamente mais tarde.');
      } else {
        setError('Ocorreu um erro ao entrar. Tente novamente.');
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

        <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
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
      </div>
    </div>
  );
}
