import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays, CalendarPlus, ImagePlus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { formatPhone, maskPhoneInput } from '../phone';
import {
  Banner,
  ConfirmDialog,
  Field,
  Modal,
  SegmentedTabs,
  apiErrorMessage,
  formatDateBR,
  formatTime,
  inputClass,
  primaryButton,
  secondaryButton,
} from '../components/ui';
import { MinistryBadge, hasOfficialLogo } from '../components/MinistryBadge';
import { processLogoFile } from './pdfSheet';
import type {
  AdminRole,
  MinistryOut,
  MinistryPayload,
  MinistryVolunteerLink,
  ServiceEventBatchOut,
  ServiceEventBatchPayload,
  ServiceEventOut,
  ServiceEventPayload,
  UserCreatePayload,
  UserOut,
  UserUpdatePayload,
  VolunteerOut,
  VolunteerPayload,
} from '../types/admin';

type Tab = 'ministries' | 'users' | 'volunteers' | 'events';

const TABS: { id: Tab; label: string }[] = [
  { id: 'ministries', label: 'Ministérios' },
  { id: 'users', label: 'Usuários' },
  { id: 'volunteers', label: 'Voluntários' },
  { id: 'events', label: 'Eventos' },
];

const ROLE_BADGE: Record<AdminRole, string> = {
  ADMIN: 'bg-accent-soft text-accent-ink',
  PRESIDENT: 'bg-accent-soft text-accent-ink',
  VOLUNTEER: 'bg-surface-2 text-ink',
};


function MinistriesTab() {
  const [items, setItems] = useState<MinistryOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editing, setEditing] = useState<MinistryOut | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<MinistryOut | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<MinistryOut[]>('/api/ministries', { params: { include_inactive: true } });
      setItems(res.data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível carregar os ministérios.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(payload: MinistryPayload, id?: number) {
    setBusy(true);
    setError(null);
    try {
      if (id) await api.put(`/api/ministries/${id}`, payload);
      else await api.post('/api/ministries', payload);
      setSuccess(id ? 'Ministério atualizado com sucesso.' : 'Ministério criado com sucesso.');
      setEditing(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao salvar o ministério.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(m: MinistryOut) {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/api/ministries/${m.id}`);
      setSuccess('Ministério excluído com sucesso.');
      setToDelete(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao excluir o ministério.'));
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(m: MinistryOut) {
    setBusy(true);
    setError(null);
    try {
      await api.put(`/api/ministries/${m.id}`, { is_active: !m.is_active });
      setSuccess(m.is_active ? `${m.name} desativado.` : `${m.name} ativado.`);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao mudar o status do ministério.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">
          {items.filter((m) => m.is_active).length} ativo(s) de {items.length} no catálogo. Ative os
          ministérios que a sua igreja tem; os inativos somem das telas de escala.
        </p>
        <button
          onClick={() => setEditing('new')}
          className={primaryButton}
        >
          <Plus size={16} /> Novo ministério
        </button>
      </div>

      {success && <Banner kind="success" message={success} />}
      {error && <Banner kind="error" message={error} />}
      {loading && <p className="text-sm text-muted">Carregando ministérios...</p>}

      {!loading && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((m) => (
            <div key={m.id} className="rounded-2xl border border-line bg-surface shadow-card p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <MinistryBadge name={m.name} slug={m.slug} colorHex={m.color_hex} logoDataUrl={m.logo_data_url} size="sm" />
                  <div>
                    <h3 className="font-semibold text-ink">{m.name}</h3>
                    {m.is_coordinator && (
                      <span className="mt-0.5 inline-block rounded-full bg-label px-2 py-0.5 text-[11px] font-bold text-on-label">
                        Coordenador do programa
                      </span>
                    )}
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    m.is_active ? 'bg-success-soft text-success-ink' : 'bg-surface-3 text-muted'
                  }`}
                >
                  {m.is_active ? 'Ativo' : 'Inativo'}
                </span>
              </div>
              <p className="mt-2 line-clamp-3 text-sm text-muted">{m.description || 'Sem descrição.'}</p>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button
                  onClick={() => toggleActive(m)}
                  disabled={busy}
                  className="flex min-h-[44px] items-center gap-1 rounded-xl px-3 py-1.5 text-sm font-semibold text-ink hover:bg-surface-2 disabled:opacity-60"
                >
                  {m.is_active ? 'Desativar' : 'Ativar'}
                </button>
                <button
                  onClick={() => setEditing(m)}
                  className="flex items-center gap-1 rounded-md px-3 py-1.5 text-sm text-muted hover:bg-surface-2"
                >
                  <Pencil size={14} /> Editar
                </button>
                <button
                  onClick={() => setToDelete(m)}
                  className="flex items-center gap-1 rounded-md px-3 py-1.5 text-sm text-danger-ink hover:bg-danger-soft"
                >
                  <Trash2 size={14} /> Excluir
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <MinistryForm
          initial={editing === 'new' ? null : editing}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSubmit={(payload) => save(payload, editing === 'new' ? undefined : editing.id)}
        />
      )}

      {toDelete && (
        <ConfirmDialog
          message={`Excluir o ministério "${toDelete.name}"? Esta ação não pode ser desfeita.`}
          busy={busy}
          onCancel={() => setToDelete(null)}
          onConfirm={() => remove(toDelete)}
        />
      )}
    </section>
  );
}

function MinistryForm({
  initial,
  busy,
  onCancel,
  onSubmit,
}: {
  initial: MinistryOut | null;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (p: MinistryPayload) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [color, setColor] = useState(initial?.color_hex ?? '#4f46e5');
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  const [isCoordinator, setIsCoordinator] = useState(initial?.is_coordinator ?? false);
  const [logo, setLogo] = useState<string | null>(initial?.logo_data_url ?? null);
  const [logoError, setLogoError] = useState<string | null>(null);

  async function handleLogo(file: File | undefined) {
    if (!file) return;
    setLogoError(null);
    try {
      setLogo(await processLogoFile(file));
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Não foi possível usar essa imagem.');
    }
  }

  function handle(e: FormEvent) {
    e.preventDefault();
    onSubmit({
      name: name.trim(),
      description: description.trim() || null,
      color_hex: color,
      is_active: isActive,
      is_coordinator: isCoordinator,
      logo_data_url: logo,
    });
  }

  return (
    <Modal title={initial ? 'Editar ministério' : 'Novo ministério'} onClose={onCancel}>
      <form onSubmit={handle} className="space-y-4">
        <Field label="Nome">
          <input required maxLength={255} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Descrição">
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
        </Field>
        <div className="flex items-center gap-4">
          <Field label="Cor">
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-10 w-16 cursor-pointer rounded border border-line-strong"
            />
          </Field>
          <label className="mt-6 flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Ativo
          </label>
        </div>
        <label className="flex items-start gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={isCoordinator}
            onChange={(e) => setIsCoordinator(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Ministério coordenador (Escola Sabatina)
            <span className="block text-xs text-muted">
              O presidente pode escalar voluntários de qualquer ministério ativo e montar o programa do evento.
            </span>
          </span>
        </label>
        <div className="space-y-2">
          <span className="text-sm font-semibold text-ink">Logo oficial do ministério</span>
          <div className="flex flex-wrap items-center gap-3">
            <MinistryBadge name={name || 'Ministério'} slug={initial?.slug} colorHex={color} logoDataUrl={logo} />
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-surface-2">
              <ImagePlus size={16} aria-hidden /> Subir logo
              <input
                type="file"
                accept="image/png,image/jpeg"
                className="sr-only"
                aria-label="Subir logo oficial do ministério"
                onChange={(e) => void handleLogo(e.target.files?.[0])}
              />
            </label>
            {logo && (
              <button type="button" onClick={() => setLogo(null)} className="min-h-[44px] rounded-xl px-3 text-sm font-semibold text-muted hover:bg-surface-2">
                {hasOfficialLogo(initial?.slug) ? 'Voltar à logo oficial embutida' : 'Remover logo'}
              </button>
            )}
          </div>
          <p className="text-xs text-faint">
            {hasOfficialLogo(initial?.slug)
              ? 'Este ministério já tem a logo oficial embutida; subir outra é opcional.'
              : 'Sem logo, o ministério usa o selo do sistema (inicial + cor). PNG transparente fica melhor.'}
          </p>
          {logoError && <Banner kind="error" message={logoError} />}
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-muted hover:bg-surface-2">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className={primaryButton}
          >
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}


function UsersTab() {
  const [users, setUsers] = useState<UserOut[]>([]);
  const [ministries, setMinistries] = useState<MinistryOut[]>([]);
  const [roleFilter, setRoleFilter] = useState<AdminRole | ''>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editing, setEditing] = useState<UserOut | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<UserOut | null>(null);
  const [busy, setBusy] = useState(false);

  const ministryName = useMemo(() => new Map(ministries.map((m) => [m.id, m.name])), [ministries]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [u, m] = await Promise.all([api.get<UserOut[]>('/api/users'), api.get<MinistryOut[]>('/api/ministries', { params: { include_inactive: true } })]);
      setUsers(u.data);
      setMinistries(m.data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível carregar os usuários.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const approved = users.filter((u) => u.status === 'APPROVED');
  const pending = users.filter((u) => u.status === 'PENDING');
  const rejected = users.filter((u) => u.status === 'REJECTED');
  const visible = roleFilter ? approved.filter((u) => u.role === roleFilter) : approved;

  async function save(payload: UserCreatePayload | UserUpdatePayload, id?: number) {
    setBusy(true);
    setError(null);
    try {
      if (id) await api.put(`/api/users/${id}`, payload);
      else await api.post('/api/users', payload);
      setSuccess(id ? 'Usuário atualizado com sucesso.' : 'Usuário criado com sucesso.');
      setEditing(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao salvar o usuário.'));
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(u: UserOut) {
    setError(null);
    try {
      await api.put(`/api/users/${u.id}`, { is_active: !u.is_active });
      setSuccess(`Usuário ${u.is_active ? 'desativado' : 'ativado'} com sucesso.`);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao alterar o status do usuário.'));
    }
  }

  async function approve(u: UserOut, role: 'ADMIN' | 'PRESIDENT', ministryId: number | null) {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/users/${u.id}/approve`, { role, ministry_id: ministryId });
      setSuccess(`${u.name} aprovado(a) com sucesso. Já pode entrar com o Google.`);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao aprovar o pedido.'));
    } finally {
      setBusy(false);
    }
  }

  async function reject(u: UserOut) {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/users/${u.id}/reject`);
      setSuccess(`Pedido de ${u.name} recusado.`);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao recusar o pedido.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(u: UserOut) {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/api/users/${u.id}`);
      setSuccess('Usuário excluído com sucesso.');
      setToDelete(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao excluir o usuário.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as AdminRole | '')}
          className={`${inputClass} sm:w-48`}
          aria-label="Filtrar por perfil"
        >
          <option value="">Todos os perfis</option>
          <option value="ADMIN">Administrador</option>
          <option value="PRESIDENT">Presidente</option>
          <option value="VOLUNTEER">Voluntário</option>
        </select>
        <button
          onClick={() => setEditing('new')}
          className={primaryButton}
        >
          <Plus size={16} /> Novo usuário
        </button>
      </div>

      {success && <Banner kind="success" message={success} />}
      {error && <Banner kind="error" message={error} />}
      {loading && <p className="text-sm text-muted">Carregando usuários...</p>}

      {!loading && (pending.length > 0 || rejected.length > 0) && (
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
          <h3 className="font-display text-base font-bold text-ink">
            Pedidos de acesso{pending.length > 0 ? ` (${pending.length} aguardando)` : ''}
          </h3>
          <p className="text-sm text-muted">
            Quem entrou com o Google pela primeira vez fica aguardando aqui, sem acesso,
            até você aprovar escolhendo o papel e o ministério.
          </p>
          {[...pending, ...rejected].map((u) => (
            <AccessRequestRow
              key={u.id}
              user={u}
              ministries={ministries}
              busy={busy}
              onApprove={approve}
              onReject={reject}
            />
          ))}
        </div>
      )}

      {!loading && (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card shadow-sm">
          <table className="min-w-full divide-y divide-line text-sm">
            <thead className="bg-surface-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3">Perfil</th>
                <th className="px-4 py-3">Ministério</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium text-ink">
                    {u.name}
                    {u.has_google && (
                      <span className="ml-2 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-muted">
                        Google
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted">{u.email}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ROLE_BADGE[u.role]}`}>{u.role}</span>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {u.ministry_id ? ministryName.get(u.ministry_id) ?? `#${u.ministry_id}` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => toggleActive(u)}
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        u.is_active ? 'bg-success-soft text-success-ink hover:bg-success-soft' : 'bg-surface-3 text-muted hover:bg-surface-3'
                      }`}
                      title="Clique para alternar"
                    >
                      {u.is_active ? 'Ativo' : 'Inativo'}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => setEditing(u)} className="rounded p-1.5 text-muted hover:bg-surface-2" aria-label="Editar">
                        <Pencil size={15} />
                      </button>
                      <button onClick={() => setToDelete(u)} className="rounded p-1.5 text-danger-ink hover:bg-danger-soft" aria-label="Excluir">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-muted">
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <UserForm
          initial={editing === 'new' ? null : editing}
          ministries={ministries}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSubmit={(payload) => save(payload, editing === 'new' ? undefined : editing.id)}
        />
      )}

      {toDelete && (
        <ConfirmDialog
          message={`Excluir o usuário "${toDelete.name}"? Esta ação não pode ser desfeita.`}
          busy={busy}
          onCancel={() => setToDelete(null)}
          onConfirm={() => remove(toDelete)}
        />
      )}
    </section>
  );
}

function AccessRequestRow({
  user,
  ministries,
  busy,
  onApprove,
  onReject,
}: {
  user: UserOut;
  ministries: MinistryOut[];
  busy: boolean;
  onApprove: (u: UserOut, role: 'ADMIN' | 'PRESIDENT', ministryId: number | null) => void;
  onReject: (u: UserOut) => void;
}) {
  const [role, setRole] = useState<'ADMIN' | 'PRESIDENT'>('PRESIDENT');
  const [ministryId, setMinistryId] = useState('');
  const isRejected = user.status === 'REJECTED';
  const canApprove = role === 'ADMIN' || ministryId !== '';

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2 p-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink">
          {user.name}
          {isRejected && (
            <span className="ml-2 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger-ink">
              Recusado
            </span>
          )}
        </p>
        <p className="truncate text-sm text-muted">{user.email}</p>
      </div>
      <select
        value={role}
        onChange={(e) => setRole(e.target.value as 'ADMIN' | 'PRESIDENT')}
        className={`${inputClass} sm:w-40`}
        aria-label={`Papel para ${user.name}`}
      >
        <option value="PRESIDENT">Presidente</option>
        <option value="ADMIN">Administrador</option>
      </select>
      <select
        value={ministryId}
        onChange={(e) => setMinistryId(e.target.value)}
        disabled={role === 'ADMIN'}
        className={`${inputClass} sm:w-44`}
        aria-label={`Ministério para ${user.name}`}
      >
        <option value="">Ministério...</option>
        {ministries.map((m) => (
          <option key={m.id} value={String(m.id)}>
            {m.name}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || !canApprove}
          onClick={() => onApprove(user, role, ministryId ? Number(ministryId) : null)}
          className={primaryButton}
        >
          Aprovar
        </button>
        {!isRejected && (
          <button type="button" disabled={busy} onClick={() => onReject(user)} className={secondaryButton}>
            Recusar
          </button>
        )}
      </div>
    </div>
  );
}

function UserForm({
  initial,
  ministries,
  busy,
  onCancel,
  onSubmit,
}: {
  initial: UserOut | null;
  ministries: MinistryOut[];
  busy: boolean;
  onCancel: () => void;
  onSubmit: (p: UserCreatePayload | UserUpdatePayload) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AdminRole>(initial?.role ?? 'VOLUNTEER');
  const [ministryId, setMinistryId] = useState<string>(initial?.ministry_id ? String(initial.ministry_id) : '');
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  const [formError, setFormError] = useState<string | null>(null);

  const isPresident = role === 'PRESIDENT';

  function handle(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!initial && password.length < 6) return setFormError('A senha deve ter pelo menos 6 caracteres.');
    if (password && password.length < 6) return setFormError('A senha deve ter pelo menos 6 caracteres.');
    if (isPresident && !ministryId) return setFormError('Presidentes precisam estar vinculados a um ministério.');

    const base = {
      name: name.trim(),
      email: email.trim(),
      role,
      ministry_id: ministryId ? Number(ministryId) : null,
      is_active: isActive,
    };
    if (initial) {
      onSubmit(password ? { ...base, password } : base);
    } else {
      onSubmit({ ...base, password });
    }
  }

  return (
    <Modal title={initial ? 'Editar usuário' : 'Novo usuário'} onClose={onCancel}>
      <form onSubmit={handle} className="space-y-4">
        {formError && <Banner kind="error" message={formError} />}
        <Field label="Nome">
          <input required maxLength={255} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </Field>
        <Field label="E-mail">
          <input
            required
            type="text"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="usuario@igreja.local"
            className={inputClass}
          />
        </Field>
        <Field label={initial ? 'Nova senha (opcional)' : 'Senha'}>
          <input
            required={!initial}
            type="password"
            minLength={password ? 6 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={initial ? 'Deixe em branco para manter a atual' : 'Mínimo de 6 caracteres'}
            className={inputClass}
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Perfil">
            <select value={role} onChange={(e) => setRole(e.target.value as AdminRole)} className={inputClass}>
              <option value="ADMIN">Administrador</option>
              <option value="PRESIDENT">Presidente</option>
              <option value="VOLUNTEER">Voluntário</option>
            </select>
          </Field>
          <Field label={isPresident ? 'Ministério (obrigatório)' : 'Ministério'}>
            <select
              required={isPresident}
              value={ministryId}
              onChange={(e) => setMinistryId(e.target.value)}
              className={`${inputClass} ${isPresident && !ministryId ? 'border-warn-line ring-2 ring-ringc' : ''}`}
            >
              <option value="">Nenhum</option>
              {ministries.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Usuário ativo
        </label>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-muted hover:bg-surface-2">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className={primaryButton}
          >
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}


function VolunteersTab() {
  const [volunteers, setVolunteers] = useState<VolunteerOut[]>([]);
  const [ministries, setMinistries] = useState<MinistryOut[]>([]);
  const [linksByVolunteer, setLinksByVolunteer] = useState<Map<number, MinistryOut[]>>(() => new Map());
  const [search, setSearch] = useState('');
  const [ministryFilter, setMinistryFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editing, setEditing] = useState<VolunteerOut | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<VolunteerOut | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [vRes, mRes] = await Promise.all([
        api.get<VolunteerOut[]>('/api/volunteers'),
        api.get<MinistryOut[]>('/api/ministries', { params: { include_inactive: true } }),
      ]);
      const vList = vRes.data;
      const mList = mRes.data;
      setVolunteers(vList);
      setMinistries(mList);

      const linkResponses = await Promise.all(
        mList.map((m) =>
          api
            .get<MinistryVolunteerLink[]>(`/api/ministries/${m.id}/volunteers`)
            .then((r) => ({ ministry: m, links: r.data }))
            .catch(() => ({ ministry: m, links: [] as MinistryVolunteerLink[] })),
        ),
      );

      const map = new Map<number, MinistryOut[]>();
      for (const v of vList) {
        map.set(v.id, []);
      }
      for (const { ministry, links } of linkResponses) {
        for (const l of links) {
          const current = map.get(l.volunteer_id) ?? [];
          if (!current.some((x) => x.id === ministry.id)) {
            current.push(ministry);
          }
          map.set(l.volunteer_id, current);
        }
      }
      setLinksByVolunteer(map);
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível carregar os voluntários.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return volunteers.filter((v) => {
      const matchesText =
        !term ||
        v.full_name.toLowerCase().includes(term) ||
        (v.phone && v.phone.toLowerCase().includes(term));
      if (!matchesText) return false;
      if (!ministryFilter) return true;
      const vMin = linksByVolunteer.get(v.id) ?? [];
      return vMin.some((m) => String(m.id) === ministryFilter);
    });
  }, [volunteers, search, ministryFilter, linksByVolunteer]);

  async function saveVolunteerWithMinistries(
    payload: VolunteerPayload,
    selectedMinistryIds: number[],
    existing?: VolunteerOut,
  ) {
    setBusy(true);
    setError(null);
    try {
      let volunteerId: number;
      if (existing) {
        const res = await api.put<VolunteerOut>(`/api/volunteers/${existing.id}`, payload);
        volunteerId = res.data.id;
      } else {
        const res = await api.post<VolunteerOut>('/api/volunteers', payload);
        volunteerId = res.data.id;
      }

      const previousIds = new Set((linksByVolunteer.get(volunteerId) ?? []).map((m) => m.id));
      const nextIds = new Set(selectedMinistryIds);

      const toAdd = [...nextIds].filter((mId) => !previousIds.has(mId));
      const toRemove = [...previousIds].filter((mId) => !nextIds.has(mId));

      await Promise.all([
        ...toAdd.map((mId) => api.post(`/api/ministries/${mId}/volunteers/${volunteerId}`)),
        ...toRemove.map((mId) => api.delete(`/api/ministries/${mId}/volunteers/${volunteerId}`)),
      ]);

      setSuccess(
        existing
          ? 'Voluntário e ministérios atualizados com sucesso.'
          : 'Voluntário cadastrado e distribuído aos ministérios selecionados.',
      );
      setEditing(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao salvar o voluntário ou vincular ministérios.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(v: VolunteerOut) {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/api/volunteers/${v.id}`);
      setSuccess('Voluntário excluído com sucesso.');
      setToDelete(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao excluir o voluntário.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
            <input
              type="search"
              placeholder="Buscar por nome ou telefone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${inputClass} pl-9 sm:w-64`}
            />
          </div>
          <select
            value={ministryFilter}
            onChange={(e) => setMinistryFilter(e.target.value)}
            className={`${inputClass} sm:w-48`}
            aria-label="Filtrar por ministério"
          >
            <option value="">Todos os ministérios</option>
            {ministries.map((m) => (
              <option key={m.id} value={String(m.id)}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={() => setEditing('new')}
          className={primaryButton}
        >
          <Plus size={16} /> Novo voluntário
        </button>
      </div>

      {success && <Banner kind="success" message={success} />}
      {error && <Banner kind="error" message={error} />}
      {loading && <p className="text-sm text-muted">Carregando voluntários...</p>}

      {!loading && (
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-card shadow-sm">
          <table className="min-w-full divide-y divide-line text-sm">
            <thead className="bg-surface-2 text-left text-xs uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Telefone</th>
                <th className="px-4 py-3">Ministérios</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((v) => {
                const vMinistries = linksByVolunteer.get(v.id) ?? [];
                return (
                  <tr key={v.id}>
                    <td className="px-4 py-3 font-medium text-ink">{v.full_name}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{formatPhone(v.phone)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {vMinistries.length > 0 ? (
                          vMinistries.map((m) => (
                            <span
                              key={m.id}
                              className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-ink"
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: m.color_hex ?? '#4f46e5' }}
                              />
                              {m.name}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-faint">Nenhum ministério</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          v.is_active ? 'bg-success-soft text-success-ink' : 'bg-surface-3 text-muted'
                        }`}
                      >
                        {v.is_active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => setEditing(v)}
                          className="rounded p-1.5 text-muted hover:bg-surface-2"
                          aria-label="Editar"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => setToDelete(v)}
                          className="rounded p-1.5 text-danger-ink hover:bg-danger-soft"
                          aria-label="Excluir"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-muted">
                    Nenhum voluntário encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <VolunteerForm
          initial={editing === 'new' ? null : editing}
          ministries={ministries}
          initialMinistryIds={
            editing === 'new' ? [] : (linksByVolunteer.get(editing.id) ?? []).map((m) => m.id)
          }
          busy={busy}
          onCancel={() => setEditing(null)}
          onSubmit={(payload, selectedIds) =>
            saveVolunteerWithMinistries(payload, selectedIds, editing === 'new' ? undefined : editing)
          }
        />
      )}

      {toDelete && (
        <ConfirmDialog
          message={`Excluir o voluntário "${toDelete.full_name}"? Esta ação não pode ser desfeita.`}
          busy={busy}
          onCancel={() => setToDelete(null)}
          onConfirm={() => remove(toDelete)}
        />
      )}
    </section>
  );
}

function VolunteerForm({
  initial,
  ministries,
  initialMinistryIds,
  busy,
  onCancel,
  onSubmit,
}: {
  initial: VolunteerOut | null;
  ministries: MinistryOut[];
  initialMinistryIds: number[];
  busy: boolean;
  onCancel: () => void;
  onSubmit: (p: VolunteerPayload, selectedMinistryIds: number[]) => void;
}) {
  const [fullName, setFullName] = useState(initial?.full_name ?? '');
  const [phone, setPhone] = useState(initial?.phone ? formatPhone(initial.phone) : '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  const [selectedIds, setSelectedIds] = useState<number[]>(initialMinistryIds);

  function toggleMinistry(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function selectAllMinistries() {
    setSelectedIds(ministries.map((m) => m.id));
  }

  function clearMinistries() {
    setSelectedIds([]);
  }

  function handle(e: FormEvent) {
    e.preventDefault();
    onSubmit(
      {
        full_name: fullName.trim(),
        phone: phone.trim() || null,
        notes: notes.trim() || null,
        is_active: isActive,
      },
      selectedIds,
    );
  }

  return (
    <Modal title={initial ? 'Editar voluntário' : 'Novo voluntário'} onClose={onCancel}>
      <form onSubmit={handle} className="space-y-4">
        <Field label="Nome completo">
          <input
            required
            maxLength={255}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Telefone (WhatsApp)">
          <input
            maxLength={30}
            value={phone}
            onChange={(e) => setPhone(maskPhoneInput(e.target.value))}
            inputMode="tel"
            autoComplete="tel"
            placeholder="(96) 99999-9999"
            className={inputClass}
          />
        </Field>
        <Field label="Observações">
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>

        <div className="space-y-2 rounded-md border border-line p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-ink">Distribuir nos ministérios</span>
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={selectAllMinistries}
                className="text-accent-ink hover:underline"
              >
                Marcar todos
              </button>
              <span className="text-line-strong">|</span>
              <button
                type="button"
                onClick={clearMinistries}
                className="text-muted hover:underline"
              >
                Limpar
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ministries.map((m) => (
              <label key={m.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm text-ink hover:bg-surface-2">
                <input
                  type="checkbox"
                  checked={selectedIds.includes(m.id)}
                  onChange={() => toggleMinistry(m.id)}
                />
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: m.color_hex ?? '#4f46e5' }}
                />
                <span>{m.name}</span>
              </label>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Voluntário ativo
        </label>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-muted hover:bg-surface-2">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className={primaryButton}
          >
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}


function EventsTab() {
  const [items, setItems] = useState<ServiceEventOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editing, setEditing] = useState<ServiceEventOut | 'new' | null>(null);
  const [generating, setGenerating] = useState(false);
  const [toDelete, setToDelete] = useState<ServiceEventOut | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<ServiceEventOut[]>('/api/services');
      setItems(
        [...res.data].sort((a, b) =>
          `${a.service_date}${a.start_time}`.localeCompare(`${b.service_date}${b.start_time}`),
        ),
      );
    } catch (err) {
      setError(apiErrorMessage(err, 'Não foi possível carregar os eventos.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(payload: ServiceEventPayload, id?: number) {
    setBusy(true);
    setError(null);
    try {
      if (id) await api.put(`/api/services/${id}`, payload);
      else await api.post('/api/services', payload);
      setSuccess(id ? 'Evento atualizado com sucesso.' : 'Evento criado com sucesso.');
      setEditing(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao salvar o evento.'));
    } finally {
      setBusy(false);
    }
  }

  async function generate(payload: ServiceEventBatchPayload) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.post<ServiceEventBatchOut>('/api/services/batch', payload);
      const { created_count, skipped_count } = res.data;
      setSuccess(
        skipped_count > 0
          ? `${created_count} culto(s) criado(s); ${skipped_count} já existia(m) e foi/foram pulado(s), sem duplicar.`
          : `${created_count} culto(s) criado(s) com sucesso.`,
      );
      setGenerating(false);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao gerar os cultos do mês.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(ev: ServiceEventOut) {
    setBusy(true);
    setError(null);
    try {
      await api.delete(`/api/services/${ev.id}`);
      setSuccess('Evento excluído com sucesso.');
      setToDelete(null);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao excluir o evento.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{items.length} evento(s), por data.</p>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setGenerating(true)} className={secondaryButton}>
            <CalendarPlus size={16} /> Gerar cultos do mês
          </button>
          <button onClick={() => setEditing('new')} className={primaryButton}>
            <Plus size={16} /> Novo evento
          </button>
        </div>
      </div>

      {success && <Banner kind="success" message={success} />}
      {error && <Banner kind="error" message={error} />}
      {loading && <p className="text-sm text-muted">Carregando eventos...</p>}

      {!loading && (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface shadow-card shadow-sm">
          {items.map((ev) => (
            <li key={ev.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <CalendarDays size={16} className="text-accent-ink" />
                  <span className="font-semibold text-ink">{ev.title}</span>
                </div>
                <p className="text-sm text-muted">
                  {formatDateBR(ev.service_date)} · {formatTime(ev.start_time)}{ev.end_time ? ` – ${formatTime(ev.end_time)}` : ''}
                </p>
                {ev.notes && <p className="text-sm text-muted">{ev.notes}</p>}
              </div>
              <div className="flex gap-1">
                <button onClick={() => setEditing(ev)} className="rounded p-1.5 text-muted hover:bg-surface-2" aria-label="Editar">
                  <Pencil size={15} />
                </button>
                <button onClick={() => setToDelete(ev)} className="rounded p-1.5 text-danger-ink hover:bg-danger-soft" aria-label="Excluir">
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          ))}
          {items.length === 0 && <li className="p-6 text-center text-sm text-muted">Nenhum evento cadastrado.</li>}
        </ul>
      )}

      {editing && (
        <EventForm
          initial={editing === 'new' ? null : editing}
          busy={busy}
          onCancel={() => setEditing(null)}
          onSubmit={(payload) => save(payload, editing === 'new' ? undefined : editing.id)}
        />
      )}

      {generating && (
        <RecurringForm
          existing={items}
          busy={busy}
          onCancel={() => setGenerating(false)}
          onSubmit={generate}
        />
      )}

      {toDelete && (
        <ConfirmDialog
          message={`Excluir o evento "${toDelete.title}"? Esta ação não pode ser desfeita.`}
          busy={busy}
          onCancel={() => setToDelete(null)}
          onConfirm={() => remove(toDelete)}
        />
      )}
    </section>
  );
}

function EventForm({
  initial,
  busy,
  onCancel,
  onSubmit,
}: {
  initial: ServiceEventOut | null;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (p: ServiceEventPayload) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [date, setDate] = useState(initial?.service_date ?? '');
  const [startTime, setStartTime] = useState(initial ? formatTime(initial.start_time) : '');
  const [endTime, setEndTime] = useState(initial ? formatTime(initial.end_time) : '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [formError, setFormError] = useState<string | null>(null);

  function handle(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (endTime && endTime <= startTime)
      return setFormError('O horário de término deve ser posterior ao de início.');
    onSubmit({
      title: title.trim(),
      service_date: date,
      start_time: `${startTime}:00`,
      end_time: endTime ? `${endTime}:00` : null,
      notes: notes.trim() || null,
    });
  }

  return (
    <Modal title={initial ? 'Editar evento' : 'Novo evento'} onClose={onCancel}>
      <form onSubmit={handle} className="space-y-4">
        {formError && <Banner kind="error" message={formError} />}
        <Field label="Título">
          <input required maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Data">
          <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Início">
            <input required type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Término (opcional)">
            <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label="Observações">
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-muted hover:bg-surface-2">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className={primaryButton}
          >
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Dias da semana na convenção do backend: 0=segunda ... 6=domingo.
const WEEKDAYS: { value: number; label: string; short: string }[] = [
  { value: 6, label: 'Domingo', short: 'dom' },
  { value: 0, label: 'Segunda', short: 'seg' },
  { value: 1, label: 'Terça', short: 'ter' },
  { value: 2, label: 'Quarta', short: 'qua' },
  { value: 3, label: 'Quinta', short: 'qui' },
  { value: 4, label: 'Sexta', short: 'sex' },
  { value: 5, label: 'Sábado', short: 'sáb' },
];

function RecurringForm({
  existing,
  busy,
  onCancel,
  onSubmit,
}: {
  existing: ServiceEventOut[];
  busy: boolean;
  onCancel: () => void;
  onSubmit: (p: ServiceEventBatchPayload) => void;
}) {
  const now = new Date();
  const [title, setTitle] = useState('');
  const [weekdays, setWeekdays] = useState<number[]>([5]);
  const [month, setMonth] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
  );
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const dates = useMemo(() => {
    const [year, mon] = month.split('-').map(Number);
    if (!year || !mon) return [];
    const last = new Date(year, mon, 0).getDate();
    const out: { iso: string; weekday: number }[] = [];
    for (let day = 1; day <= last; day += 1) {
      const d = new Date(year, mon - 1, day);
      const pythonWeekday = (d.getDay() + 6) % 7;
      if (weekdays.includes(pythonWeekday)) {
        out.push({
          iso: `${year}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          weekday: pythonWeekday,
        });
      }
    }
    return out;
  }, [month, weekdays]);

  const alreadyExists = (iso: string) =>
    existing.some(
      (ev) =>
        ev.service_date === iso &&
        ev.title.trim().toLowerCase() === title.trim().toLowerCase() &&
        formatTime(ev.start_time) === startTime,
    );
  const newCount = dates.filter((d) => !alreadyExists(d.iso)).length;

  function toggleWeekday(value: number) {
    setWeekdays((current) =>
      current.includes(value) ? current.filter((v) => v !== value) : [...current, value],
    );
  }

  function handle(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) return setFormError('Informe o nome do culto.');
    if (weekdays.length === 0) return setFormError('Marque pelo menos um dia da semana.');
    if (!startTime) return setFormError('Informe o horário de início.');
    if (endTime && endTime <= startTime)
      return setFormError('O horário de término deve ser posterior ao de início.');
    const [year, mon] = month.split('-').map(Number);
    onSubmit({
      title: title.trim(),
      weekdays,
      year,
      month: mon,
      start_time: `${startTime}:00`,
      end_time: endTime ? `${endTime}:00` : null,
    });
  }

  return (
    <Modal title="Gerar cultos do mês" onClose={onCancel}>
      <form onSubmit={handle} className="space-y-4">
        {formError && <Banner kind="error" message={formError} />}
        <Field label="Nome do culto">
          <input
            required
            maxLength={255}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex.: Culto de Sábado"
            className={inputClass}
          />
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-ink">Dias da semana</legend>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map((day) => {
              const active = weekdays.includes(day.value);
              return (
                <button
                  key={day.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleWeekday(day.value)}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                    active
                      ? 'border-accent bg-accent text-on-accent'
                      : 'border-line-strong bg-surface text-ink hover:bg-surface-2'
                  }`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Mês">
            <input
              required
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Início">
            <input
              required
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Término (opcional)">
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <div className="rounded-2xl border border-line bg-surface-2 p-3">
          <p className="text-sm font-semibold text-ink">
            Pré-visualização: {dates.length} culto(s)
            {dates.length !== newCount && ` · ${newCount} novo(s), ${dates.length - newCount} já existe(m)`}
          </p>
          {dates.length === 0 ? (
            <p className="mt-1 text-sm text-muted">Nenhuma data com os dias marcados neste mês.</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {dates.map((d) => (
                <li
                  key={d.iso}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                    alreadyExists(d.iso)
                      ? 'bg-surface-3 text-muted line-through'
                      : 'bg-label text-on-label'
                  }`}
                >
                  {WEEKDAYS.find((w) => w.value === d.weekday)?.short} {formatDateBR(d.iso)}
                  {alreadyExists(d.iso) ? ' · já existe' : ''}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-faint">
            Culto com mesmo nome, data e horário não é duplicado — é pulado.
          </p>
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md px-4 py-2 text-sm text-muted hover:bg-surface-2"
          >
            Cancelar
          </button>
          <button type="submit" disabled={busy || newCount === 0} className={primaryButton}>
            <CalendarPlus size={16} /> {busy ? 'Gerando...' : `Gerar ${newCount} culto(s)`}
          </button>
        </div>
      </form>
    </Modal>
  );
}



type MonthlyStats = {
  year: number;
  month: number;
  active_ministries: number;
  volunteers: number;
  services: number;
  services_with_assignments: number;
  assignments: number;
  approved_presidents: number;
};

const MONTH_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// Mês anterior em YYYY-MM, que é o mês fechado do registro mensal.
function previousMonthValue(): string {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

function MonthlyStatsCard() {
  const [monthValue, setMonthValue] = useState(previousMonthValue);
  const [stats, setStats] = useState<MonthlyStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    const [year, month] = monthValue.split('-').map(Number);
    if (!year || !month) return;
    let cancelled = false;
    setError(null);
    setCopied(false);
    setCopyFailed(false);
    api
      .get<MonthlyStats>('/api/admin/monthly-stats', { params: { year, month } })
      .then((res) => {
        if (!cancelled) setStats(res.data);
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, 'Não foi possível carregar os números do mês.'));
      });
    return () => {
      cancelled = true;
    };
  }, [monthValue]);

  // Mesmas colunas da tabela do registro de evidências; a última
  // coluna (mudança/feedback) fica vazia para preencher à mão.
  const registryLine = stats
    ? `| ${MONTH_SHORT[stats.month - 1]}/${stats.year} | ${stats.active_ministries} | ${stats.volunteers} | ${stats.services_with_assignments} | ${stats.approved_presidents} |  |`
    : '';

  async function copyLine() {
    setCopied(false);
    setCopyFailed(false);
    try {
      await navigator.clipboard.writeText(registryLine);
      setCopied(true);
    } catch {
      // Clipboard pode faltar fora de HTTPS; a linha fica visível abaixo
      // para copiar na mão.
      setCopyFailed(true);
    }
  }

  const numbers: { label: string; value: number | undefined }[] = [
    { label: 'Ministérios ativos', value: stats?.active_ministries },
    { label: 'Voluntários cadastrados', value: stats?.volunteers },
    { label: 'Cultos no mês', value: stats?.services },
    { label: 'Cultos com escala', value: stats?.services_with_assignments },
    { label: 'Escalações no mês', value: stats?.assignments },
    { label: 'Presidentes aprovados', value: stats?.approved_presidents },
  ];

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-ink">Números do mês</h2>
          <p className="text-sm text-muted">
            Contagens para o registro mensal de uso. Só números, sem nomes.
          </p>
        </div>
        <Field label="Mês">
          <input
            type="month"
            value={monthValue}
            onChange={(e) => setMonthValue(e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>

      {error && <div className="mt-3"><Banner kind="error" message={error} /></div>}

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {numbers.map((n) => (
          <div key={n.label} className="rounded-xl bg-surface-2 p-3">
            <dd className="text-3xl font-bold text-ink">{n.value ?? '…'}</dd>
            <dt className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted">{n.label}</dt>
          </div>
        ))}
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button onClick={copyLine} disabled={!stats} className={primaryButton}>
          Copiar linha do registro
        </button>
        {copied && <span className="text-sm font-semibold text-success-ink">Linha copiada.</span>}
        {copyFailed && (
          <span className="text-sm font-semibold text-danger-ink">
            Não deu para copiar automaticamente; copie a linha abaixo.
          </span>
        )}
      </div>
      {stats && (
        <p className="mt-3 break-all rounded-xl bg-surface-2 p-3 font-mono text-xs text-muted">
          {registryLine}
        </p>
      )}
    </section>
  );
}

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>('ministries');

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-accent-ink">Arquivo de serviço</p>
        <h1 className="font-display text-3xl font-bold text-ink">Administração</h1>
        <p className="text-sm text-muted">Gerencie ministérios, usuários, voluntários e eventos.</p>
      </div>

      <MonthlyStatsCard />

      <SegmentedTabs tabs={TABS} active={tab} onChange={setTab} ariaLabel="Seções da administração" />

      {tab === 'ministries' && <MinistriesTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'volunteers' && <VolunteersTab />}
      {tab === 'events' && <EventsTab />}
    </div>
  );
}
