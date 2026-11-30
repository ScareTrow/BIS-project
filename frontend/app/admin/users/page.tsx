'use client';

import { useRequireModerator } from '@/components/admin/admin';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { apiClient, errorText, type AdminUser } from '@/lib/api';
import { fullName } from '@/lib/categories';
import { useStore } from '@/lib/store';
import Link from 'next/link';
import { useEffect, useState } from 'react';

export default function AdminUsers() {
  const allowed = useRequireModerator();
  const viewer = useStore(state => state.user);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<AdminUser[] | null>(null);

  useEffect(() => {
    if (!allowed) return;
    const timer = window.setTimeout(() => apiClient.adminUsers(query).then(data => setItems(data.items)).catch(() => setItems([])), 250);
    return () => window.clearTimeout(timer);
  }, [allowed, query]);

  if (!allowed) return null;
  const replace = (next: AdminUser) => setItems(current => (current || []).map(old => old.id === next.id ? next : old));
  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Пользователи</h1>
    {!viewer?.is_super_admin && <p className="text-sm text-gray-600">Блокировать и назначать модераторов может только администратор.</p>}
    <label className="form-field max-w-md">Поиск по имени или email
      <input className="form-input" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    {items === null ? <p>Загрузка…</p> : <ul className="space-y-2">
      {items.map(user => <UserRow key={user.id} user={user} canManage={!!viewer?.is_super_admin && user.id !== viewer.id && !user.is_super_admin} onChange={replace} />)}
    </ul>}
  </div>;
}

function UserRow({ user, canManage, onChange }: { user: AdminUser; canManage: boolean; onChange: (user: AdminUser) => void }) {
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('7');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<AdminUser>) {
    setBusy(true); setError('');
    try { onChange(await action()); } catch (failure) { setError(errorText(failure)); } finally { setBusy(false); }
  }
  return <li className="card space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`/users/${user.id}`} className="font-semibold text-primary hover:underline">{fullName(user)}</Link>
      <span className="text-sm text-gray-600">{user.email}</span>
      {user.is_super_admin ? <Badge tone="info">Администратор</Badge> : user.isAdmin && <Badge tone="info">Модератор</Badge>}
      {user.is_blocked && <Badge tone="danger">Заблокирован{user.blocked_until ? ` до ${new Date(user.blocked_until).toLocaleDateString('ru-RU')}` : ''}</Badge>}
      <span className="text-sm text-gray-600">заявок: {user.applications} · ложных: {user.false_calls}</span>
    </div>
    {user.is_blocked && user.blocked_reason && <p className="text-sm text-red-800">Причина: {user.blocked_reason}</p>}
    {canManage && <div className="flex flex-wrap items-center gap-2">
      {user.is_blocked
        ? <Button size="sm" variant="secondary" busy={busy} onClick={() => run(() => apiClient.unblockUser(user.id))}>Разблокировать</Button>
        : <>
            <input className="form-input max-w-xs" aria-label="Причина блокировки" placeholder="Причина блокировки" value={reason} onChange={event => setReason(event.target.value)} />
            <input className="form-input w-24" aria-label="Дней (0 — бессрочно)" type="number" min={0} value={days} onChange={event => setDays(event.target.value)} />
            <Button size="sm" variant="danger" busy={busy} disabled={reason.trim().length < 3}
              onClick={() => run(() => apiClient.blockUser(user.id, reason, Number(days) || 0))}>Заблокировать</Button>
          </>}
      <Button size="sm" variant="ghost" busy={busy} onClick={() => run(() => apiClient.setModerator(user.id, !user.isAdmin))}>
        {user.isAdmin ? 'Снять модератора' : 'Сделать модератором'}
      </Button>
    </div>}
    {error && <p role="alert" className="text-sm text-danger-dark">{error}</p>}
  </li>;
}
