'use client';

import { ModerationCard, useRequireModerator } from '@/components/admin/admin';
import { Select } from '@/components/ui/Select';
import { apiClient, type Application } from '@/lib/api';
import { REQUEST_STATUS } from '@/lib/categories';
import { useEffect, useState } from 'react';

const STATUSES = ['all', 'reported', 'pending', 'open', 'in_progress', 'hidden', 'completed', 'rejected', 'cancelled'] as const;
const KINDS = [['', 'Все типы'], ['need', 'Нужна помощь'], ['offer', 'Предлагаю помощь']] as const;

export default function AdminApplications() {
  const allowed = useRequireModerator();
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('open');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'' | 'need' | 'offer'>('');
  const [items, setItems] = useState<Application[] | null>(null);

  useEffect(() => {
    if (!allowed) return;
    setItems(null);
    const timer = window.setTimeout(() => {
      apiClient.adminApplications(status, query, kind).then(data => setItems(data.items)).catch(() => setItems([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [allowed, status, query, kind]);

  if (!allowed) return null;
  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Все объявления</h1>
    <div className="grid gap-3 sm:grid-cols-3 lg:max-w-3xl">
      <Select label="Статус" value={status} onChange={setStatus}
        options={STATUSES.map(value => ({ value, label: value === 'all' ? 'Все' : value === 'reported' ? 'С жалобами' : value === 'hidden' ? 'Скрытые как неактуальные' : REQUEST_STATUS[value].label }))} />
      <Select label="Тип" value={kind} onChange={setKind} options={KINDS.map(([value, label]) => ({ value, label }))} />
      <label className="form-field">Поиск по описанию
        <input className="form-input" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
    </div>
    {items === null ? <p>Загрузка…</p> : !items.length ? <p className="card text-gray-600">Ничего не найдено.</p> :
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {items.map(item => <ModerationCard key={item.id} application={item}
          onChange={next => setItems(current => (current || []).map(old => old.id === next.id ? next : old))} />)}
      </div>}
  </div>;
}
