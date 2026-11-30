'use client';

import { useRequireModerator } from '@/components/admin/admin';
import CategoryBadge from '@/components/common/CategoryBadge';
import ResourceDetails from '@/components/home/ResourceDetails';
import { Button } from '@/components/ui/Button';
import { apiClient, errorText, type Resource } from '@/lib/api';
import { useEffect, useState } from 'react';

/** Resources are published without review; a moderator only takes down rule-breaking ads. */
export default function AdminResources() {
  const allowed = useRequireModerator();
  const [items, setItems] = useState<Resource[] | null>(null);
  useEffect(() => {
    if (allowed) apiClient.adminResources().then(data => setItems(data.items)).catch(() => setItems([]));
  }, [allowed]);
  if (!allowed) return null;
  return <div className="space-y-4">
    <h1 className="text-2xl font-bold">Ресурсы</h1>
    <p className="text-gray-600">Объявления публикуются сразу. Снимите те, что нарушают правила; владелец получит причину.</p>
    {items === null ? <p>Загрузка…</p> : !items.length ? <p className="card text-gray-600">Активных объявлений нет.</p> :
      <div className="grid gap-4 lg:grid-cols-2">{items.map(item => <TakeDown key={item.id} resource={item}
        onDone={() => setItems(current => (current || []).filter(old => old.id !== item.id))} />)}</div>}
  </div>;
}

function TakeDown({ resource, onDone }: { resource: Resource; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <article className="card space-y-3">
    <CategoryBadge category={resource.category} />
    <ResourceDetails resource={resource} />
    <div className="flex flex-col gap-2 sm:flex-row">
      <input className="form-input" aria-label="Причина" placeholder="Причина снятия" value={reason} maxLength={1000} onChange={event => setReason(event.target.value)} />
      <Button size="sm" variant="danger" busy={busy} disabled={reason.trim().length < 3} onClick={async () => {
        setBusy(true); setError('');
        try { await apiClient.takeDownResource(resource.id, reason); onDone(); }
        catch (failure) { setError(errorText(failure)); setBusy(false); }
      }}>Снять</Button>
    </div>
    {error && <p role="alert" className="text-sm text-danger-dark">{error}</p>}
  </article>;
}
