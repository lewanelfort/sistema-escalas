import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import axios from 'axios';
import { CalendarDays, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import type {
  AdminRole,
  MinistryOut,
  MinistryPayload,
  MinistryVolunteerLink,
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
  ADMIN: 'bg-purple-100 text-purple-700',
  PRESIDENT: 'bg-indigo-100 text-indigo-700',
  VOLUNTEER: 'bg-slate-100 text-slate-700',
};

function apiErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const detail = err.response?.data?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) return detail.map((d) => d.msg).join(' · ');
  }
  return fallback;
}

function formatDateBR(iso: string): string {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function formatTime(t: string): string {
  return t.slice(0, 5);
}

// ---------- Componentes compartilhados ----------

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} aria-label="Fechar" className="text-slate-400 hover:text-slate-600">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

const inputClass =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200';

function Banner({ kind, message }: { kind: 'success' | 'error'; message: string }) {
  const cls = kind === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700';
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-md px-4 py-3 text-sm ${cls}`}>
      {message}
    </div>
  );
}

function ConfirmDialog({
  message,
  onCancel,
  onConfirm,
  busy,
}: {
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  return (
    <Modal title="Confirmar exclusão" onClose={onCancel}>
      <p className="mb-6 text-sm text-slate-600">{message}</p>
      <div className="flex justify-end gap-3">
        <button onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
          Cancelar
        </button>
        <button
          onClick={onConfirm}
          disabled={busy}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-60"
        >
          {busy ? 'Excluindo...' : 'Excluir'}
        </button>
      </div>
    </Modal>
  );
}

// ---------- Aba: Ministérios ----------

function MinistriesTab({ onChanged }: { onChanged: () => void }) {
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
      const res = await api.get<MinistryOut[]>('/api/ministries');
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
      onChanged();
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
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao excluir o ministério.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{items.length} ministério(s) cadastrado(s).</p>
        <button
          onClick={() => setEditing('new')}
          className="flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          <Plus size={16} /> Novo ministério
        </button>
      </div>

      {success && <Banner kind="success" message={success} />}
      {error && <Banner kind="error" message={error} />}
      {loading && <p className="text-sm text-slate-500">Carregando ministérios...</p>}

      {!loading && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((m) => (
            <div key={m.id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    className="h-4 w-4 rounded-full border border-slate-200"
                    style={{ backgroundColor: m.color_hex ?? '#e2e8f0' }}
                    aria-hidden
                  />
                  <h3 className="font-semibold text-slate-900">{m.name}</h3>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                    m.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {m.is_active ? 'Ativo' : 'Inativo'}
                </span>
              </div>
              <p className="mt-2 line-clamp-3 text-sm text-slate-500">{m.description || 'Sem descrição.'}</p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  onClick={() => setEditing(m)}
                  className="flex items-center gap-1 rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
                >
                  <Pencil size={14} /> Editar
                </button>
                <button
                  onClick={() => setToDelete(m)}
                  className="flex items-center gap-1 rounded-md px-3 py-1.5 text-sm text-red-600 hover:bg-red-50"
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

  function handle(e: FormEvent) {
    e.preventDefault();
    onSubmit({
      name: name.trim(),
      description: description.trim() || null,
      color_hex: color,
      is_active: isActive,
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
              className="h-10 w-16 cursor-pointer rounded border border-slate-300"
            />
          </Field>
          <label className="mt-6 flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            Ativo
          </label>
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Aba: Usuários ----------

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
      const [u, m] = await Promise.all([api.get<UserOut[]>('/api/users'), api.get<MinistryOut[]>('/api/ministries')]);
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

  const visible = roleFilter ? users.filter((u) => u.role === roleFilter) : users;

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
          className="flex items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          <Plus size={16} /> Novo usuário
        </button>
      </div>

      {success && <Banner kind="success" message={success} />}
      {error && <Banner kind="error" message={error} />}
      {loading && <p className="text-sm text-slate-500">Carregando usuários...</p>}

      {!loading && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">E-mail</th>
                <th className="px-4 py-3">Perfil</th>
                <th className="px-4 py-3">Ministério</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">{u.name}</td>
                  <td className="px-4 py-3 text-slate-600">{u.email}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ROLE_BADGE[u.role]}`}>{u.role}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {u.ministry_id ? ministryName.get(u.ministry_id) ?? `#${u.ministry_id}` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => toggleActive(u)}
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        u.is_active ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                      }`}
                      title="Clique para alternar"
                    >
                      {u.is_active ? 'Ativo' : 'Inativo'}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => setEditing(u)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Editar">
                        <Pencil size={15} />
                      </button>
                      <button onClick={() => setToDelete(u)} className="rounded p-1.5 text-red-600 hover:bg-red-50" aria-label="Excluir">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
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
              className={`${inputClass} ${isPresident && !ministryId ? 'border-amber-400 ring-2 ring-amber-200' : ''}`}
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
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Usuário ativo
        </label>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Aba: Voluntários e Distribuição por Ministérios ----------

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
        api.get<MinistryOut[]>('/api/ministries'),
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
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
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
          className="flex items-center justify-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          <Plus size={16} /> Novo voluntário
        </button>
      </div>

      {success && <Banner kind="success" message={success} />}
      {error && <Banner kind="error" message={error} />}
      {loading && <p className="text-sm text-slate-500">Carregando voluntários...</p>}

      {!loading && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">Telefone</th>
                <th className="px-4 py-3">Ministérios</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((v) => {
                const vMinistries = linksByVolunteer.get(v.id) ?? [];
                return (
                  <tr key={v.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{v.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{v.phone || '—'}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {vMinistries.length > 0 ? (
                          vMinistries.map((m) => (
                            <span
                              key={m.id}
                              className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700"
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: m.color_hex ?? '#4f46e5' }}
                              />
                              {m.name}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-400">Nenhum ministério</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                          v.is_active ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {v.is_active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => setEditing(v)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                          aria-label="Editar"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => setToDelete(v)}
                          className="rounded p-1.5 text-red-600 hover:bg-red-50"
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
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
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
  const [phone, setPhone] = useState(initial?.phone ?? '');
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
        <Field label="Telefone">
          <input
            maxLength={30}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(00) 00000-0000"
            className={inputClass}
          />
        </Field>
        <Field label="Observações">
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>

        <div className="space-y-2 rounded-md border border-slate-200 p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">Distribuir nos ministérios</span>
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={selectAllMinistries}
                className="text-indigo-600 hover:underline"
              >
                Marcar todos
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={clearMinistries}
                className="text-slate-500 hover:underline"
              >
                Limpar
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ministries.map((m) => (
              <label key={m.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm text-slate-700 hover:bg-slate-50">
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

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Voluntário ativo
        </label>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Aba: Eventos (API: /api/services) ----------

function EventsTab({ onChanged }: { onChanged: () => void }) {
  const [items, setItems] = useState<ServiceEventOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editing, setEditing] = useState<ServiceEventOut | 'new' | null>(null);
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
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao salvar o evento.'));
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
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err, 'Erro ao excluir o evento.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{items.length} evento(s), por data.</p>
        <button
          onClick={() => setEditing('new')}
          className="flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          <Plus size={16} /> Novo evento
        </button>
      </div>

      {success && <Banner kind="success" message={success} />}
      {error && <Banner kind="error" message={error} />}
      {loading && <p className="text-sm text-slate-500">Carregando eventos...</p>}

      {!loading && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white shadow-sm">
          {items.map((ev) => (
            <li key={ev.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <CalendarDays size={16} className="text-indigo-500" />
                  <span className="font-semibold text-slate-900">{ev.title}</span>
                </div>
                <p className="text-sm text-slate-600">
                  {formatDateBR(ev.service_date)} · {formatTime(ev.start_time)} – {formatTime(ev.end_time)}
                </p>
                {ev.notes && <p className="text-sm text-slate-500">{ev.notes}</p>}
              </div>
              <div className="flex gap-1">
                <button onClick={() => setEditing(ev)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Editar">
                  <Pencil size={15} />
                </button>
                <button onClick={() => setToDelete(ev)} className="rounded p-1.5 text-red-600 hover:bg-red-50" aria-label="Excluir">
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          ))}
          {items.length === 0 && <li className="p-6 text-center text-sm text-slate-500">Nenhum evento cadastrado.</li>}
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
    if (endTime <= startTime) return setFormError('O horário de término deve ser posterior ao de início.');
    onSubmit({
      title: title.trim(),
      service_date: date,
      start_time: `${startTime}:00`,
      end_time: `${endTime}:00`,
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
          <Field label="Término">
            <input required type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={inputClass} />
          </Field>
        </div>
        <Field label="Observações">
          <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {busy ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Página ----------

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>('ministries');
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Administração</h1>
        <p className="text-sm text-slate-500">Gerencie ministérios, usuários, voluntários e eventos.</p>
      </div>

      <nav className="flex gap-1 border-b border-slate-200" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
              tab === t.id ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'ministries' && <MinistriesTab onChanged={bump} />}
      {tab === 'users' && <UsersTab />}
      {tab === 'volunteers' && <VolunteersTab />}
      {tab === 'events' && <EventsTab onChanged={bump} />}
    </div>
  );
}
