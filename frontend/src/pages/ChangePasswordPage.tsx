import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { api } from '../api/client';
import { Banner, Field, apiErrorMessage, inputClass, primaryButton } from '../components/ui';

export default function ChangePasswordPage() {
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (newPassword.length < 6) {
      setError('A nova senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('A confirmação não confere com a nova senha.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/api/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setSuccess('Senha alterada com sucesso. Use a nova senha no próximo acesso.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível trocar a senha. Tente novamente.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex items-start justify-center px-2 pt-8 sm:pt-14">
      <div className="ficha relative w-full max-w-sm rounded-3xl p-8">
        <span className="etiqueta absolute -top-3 left-6">Sua conta</span>

        <div className="mt-2 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-label text-on-label">
            <KeyRound size={22} aria-hidden />
          </span>
          <div>
            <h1 className="font-display text-2xl font-bold leading-tight text-ink">Trocar senha</h1>
            <p className="text-sm text-muted">Se recebeu uma senha temporária, troque agora</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error && <Banner kind="error" message={error} />}
          {success && <Banner kind="success" message={success} />}

          <Field label="Senha atual">
            <input
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Nova senha (mínimo 6 caracteres)">
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Repita a nova senha">
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={inputClass}
            />
          </Field>

          <button type="submit" disabled={submitting} className={`${primaryButton} w-full justify-center`}>
            {submitting ? 'Trocando...' : 'Trocar senha'}
          </button>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-full text-center text-sm font-semibold text-muted hover:text-ink"
          >
            Voltar
          </button>
        </form>
      </div>
    </div>
  );
}
