'use client';

import { ModerationCard, useRequireModerator } from '@/components/admin/admin';
import { Select } from '@/components/ui/Select';
import { apiClient, type Application } from '@/lib/api';
import { REQUEST_STATUS } from '@/lib/categories';
import { useEffect, useState } from 'react';

const STATUSES = ['all', 'pending', 'open', 'completed', 'rejected', 'cancelled'] as const;

export default function AdminApplications() {
  const allowed = useRequireModerator();
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('open');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Application[] | null>(null);

  useEffect(() => {
    if (!allowed) return;
    setItems(null);
    const timer = window.setTimeout(() => {
      apiClient.adminApplications(status, query).then(data => setItems(data.items)).catch(() => setItems([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [allowed, status, query]);

  if (!allowed) return null;
  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Все заявки</h1>
    <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
      <Select label="Статус" value={status} onChange={setStatus}
        options={STATUSES.map(value => ({ value, label: value === 'all' ? 'Все' : REQUEST_STATUS[value].label }))} />
      <label className="form-field">Поиск по описанию
        <input className="form-input" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
    </div>
    {items === null ? <p>Загрузка…</p> : !items.length ? <p className="card text-gray-600">Ничего не найдено.</p> :
      <div className="grid gap-4 lg:grid-cols-2">
        {items.map(item => <ModerationCard key={item.id} application={item}
          onChange={next => setItems(current => (current || []).map(old => old.id === next.id ? next : old))} />)}
      </div>}
  </div>;
}
