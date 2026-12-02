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
  const remove = (id: number) => setItems(current => (current || []).filter(old => old.id !== id));
  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Пользователи</h1>
    {!viewer?.is_super_admin && <p className="text-sm text-gray-600">Блокировать, удалять и назначать модераторов может только администратор.</p>}
    <label className="form-field max-w-md">Поиск по имени или email
      <input className="form-input" value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    {items === null ? <p>Загрузка…</p> : <ul className="space-y-2">
      {items.map(user => <UserRow key={user.id} user={user} canManage={!!viewer?.is_super_admin && user.id !== viewer.id && !user.is_super_admin} onChange={replace} onDelete={remove} />)}
    </ul>}
  </div>;
}

const TERMS = [
  { days: 1, label: '1 день' }, { days: 3, label: '3 дня' }, { days: 7, label: '7 дней' },
  { days: 30, label: '30 дней' }, { days: 0, label: 'Бессрочно' },
];

function UserRow({ user, canManage, onChange, onDelete }: {
  user: AdminUser; canManage: boolean; onChange: (user: AdminUser) => void; onDelete: (id: number) => void;
}) {
  const [mode, setMode] = useState<'idle' | 'block' | 'delete'>('idle');
  const [reason, setReason] = useState('');
  const [days, setDays] = useState(7);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); setMode('idle'); } catch (failure) { setError(errorText(failure)); } finally { setBusy(false); }
  }
  const block = () => run(async () => { onChange(await apiClient.blockUser(user.id, reason.trim(), days)); setReason(''); });
  const remove = () => run(async () => { await apiClient.deleteUser(user.id, confirm.trim()); onDelete(user.id); });
  return <li className="card space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`/users/${user.id}`} className="font-semibold text-primary hover:underline">{fullName(user)}</Link>
      <span className="text-sm text-gray-600">{user.email}</span>
      {user.is_super_admin ? <Badge tone="info">Администратор</Badge> : user.isAdmin && <Badge tone="info">Модератор</Badge>}
      {user.is_blocked && <Badge tone="danger">Заблокирован {user.blocked_until ? `до ${new Date(user.blocked_until).toLocaleDateString('ru-RU')}` : 'бессрочно'}</Badge>}
      <span className="text-sm text-gray-600">объявлений: {user.applications} · ложных: {user.false_calls}</span>
    </div>
    {user.is_blocked && user.blocked_reason && <p className="text-sm text-red-800">Причина: {user.blocked_reason}</p>}

    {canManage && mode === 'idle' && <div className="flex flex-wrap items-center gap-2">
      {user.is_blocked
        ? <Button size="sm" variant="secondary" busy={busy} onClick={() => run(async () => onChange(await apiClient.unblockUser(user.id)))}>Разблокировать</Button>
        : <Button size="sm" variant="secondary" onClick={() => setMode('block')}>Заблокировать…</Button>}
      <Button size="sm" variant="ghost" busy={busy} onClick={() => run(async () => onChange(await apiClient.setModerator(user.id, !user.isAdmin)))}>
        {user.isAdmin ? 'Снять модератора' : 'Сделать модератором'}
      </Button>
      <Button size="sm" variant="danger" onClick={() => setMode('delete')}>Удалить…</Button>
    </div>}

    {canManage && mode === 'block' && <div className="space-y-3 rounded-lg border border-gray-200 p-3">
      <p className="text-sm text-gray-700">Заблокированный пользователь может смотреть объявления и закрыть свои, но не может создавать объявления, откликаться, оставлять отзывы и жалобы.</p>
      <label className="form-field">Причина (её увидит пользователь)
        <input className="form-input" maxLength={500} placeholder="Например: спам, ложные заявки" value={reason} onChange={event => setReason(event.target.value)} />
      </label>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-gray-800">Срок блокировки</legend>
        <div className="flex flex-wrap gap-2">
          {TERMS.map(term => <button key={term.days} type="button" aria-pressed={days === term.days} onClick={() => setDays(term.days)}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium ${days === term.days ? 'border-red-600 bg-red-50 text-red-800' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}>
            {term.label}
          </button>)}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="danger" busy={busy} disabled={reason.trim().length < 3} onClick={block}>
          Заблокировать {days ? `на ${TERMS.find(term => term.days === days)?.label}` : 'бессрочно'}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode('idle')}>Отмена</Button>
      </div>
      {reason.trim().length > 0 && reason.trim().length < 3 && <p className="text-sm text-gray-600">Причина: минимум 3 символа</p>}
    </div>}

    {canManage && mode === 'delete' && <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
      <p className="text-sm font-semibold">Удалить аккаунт навсегда?</p>
      <p className="text-sm">Вместе с ним удалятся его объявления ({user.applications}) с фото и откликами, его отклики на чужие объявления, отзывы, жалобы и уведомления. Отменить нельзя.</p>
      <label className="form-field text-gray-900">Для подтверждения введите email: <strong>{user.email}</strong>
        <input className="form-input" autoComplete="off" value={confirm} onChange={event => setConfirm(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="danger" busy={busy} disabled={confirm.trim().toLowerCase() !== user.email.toLowerCase()} onClick={remove}>Удалить навсегда</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setMode('idle'); setConfirm(''); }}>Отмена</Button>
      </div>
    </div>}
    {error && <p role="alert" className="text-sm text-danger-dark">{error}</p>}
  </li>;
}
