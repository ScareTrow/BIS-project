'use client';

import { ModerationCard, useRequireModerator } from '@/components/admin/admin';
import { apiClient, type Application } from '@/lib/api';
import { useEffect, useState } from 'react';

/** The moderator lands here: urgent requests first (already public), then everything else; oldest first. */
export default function ModerationQueue() {
  const allowed = useRequireModerator();
  const [items, setItems] = useState<Application[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!allowed) return;
    apiClient.adminApplications('queue').then(data => setItems(data.items)).catch(() => setError(true));
  }, [allowed]);

  if (!allowed) return null;
  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Очередь проверки</h1>
    <p className="text-gray-600">Сначала срочные заявки — они уже опубликованы и ждут проверки. Затем обычные заявки и предложения помощи, которые появятся в ленте после одобрения.</p>
    {error && <p role="alert" className="text-danger-dark">Не удалось загрузить очередь.</p>}
    {items === null && !error && <p>Загрузка…</p>}
    {items?.length === 0 && <p className="card text-gray-600">Очередь пуста.</p>}
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {items?.map(item => <ModerationCard key={item.id} application={item} onChange={next => setItems(current =>
        (current || []).map(old => old.id === next.id ? next : old))} />)}
    </div>
  </div>;
}
