'use client';

import CategoryBadge from '@/components/common/CategoryBadge';
import PhotoGallery from '@/components/common/PhotoGallery';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SosBadge, StatusBadge } from '@/components/ui/StatusBadge';
import { apiClient, errorText, type Application } from '@/lib/api';
import { formatDate, fullName } from '@/lib/categories';
import { useStore } from '@/lib/store';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

export const ADMIN_COUNTS_EVENT = 'admin:refresh-counts';
export const refreshAdminCounts = () => window.dispatchEvent(new Event(ADMIN_COUNTS_EVENT));

/** Waits for the session, then sends guests to login and regular users home. */
export function useRequireModerator(): boolean {
  const router = useRouter();
  const { user, authLoading } = useStore();
  useEffect(() => {
    if (authLoading) return;
    if (!user) router.push('/login?next=%2Fadmin');
    else if (!user.isAdmin) router.push('/');
  }, [user, authLoading, router]);
  return !authLoading && !!user?.isAdmin;
}

/** One request with every moderator decision inline: approve, reject with reason, priority, SOS check. */
export function ModerationCard({ application, onChange }: { application: Application; onChange: (next: Application) => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const a = application;
  const actions = a.actions || [];

  async function run(action: Parameters<typeof apiClient.moderate>[1], body?: object) {
    setBusy(true);
    setError('');
    try {
      onChange(await apiClient.moderate(a.public_id, action, body));
      refreshAdminCounts();
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  return <article className={`card space-y-3 ${a.is_sos ? 'border-red-300' : ''}`}>
    <div className="flex flex-wrap items-center gap-2">
      <CategoryBadge category={a.category} />
      <StatusBadge status={a.status} />
      {a.is_sos && <SosBadge reviewed={a.sos_reviewed} />}
      {a.priority === 'high' && <Badge tone="danger">Высокий приоритет</Badge>}
      {a.is_false_call && <Badge tone="danger">Ложная</Badge>}
    </div>
    <p className="whitespace-pre-line break-words">{a.description}</p>
    <PhotoGallery photos={a.photos.map((src, i) => ({ src, alt: `Фото ${i + 1}` }))} />
    <p className="text-sm text-gray-600">
      <Link href={`/users/${a.creator.id}`} className="text-primary hover:underline">{fullName(a.creator)}</Link>
      {' · '}{formatDate(a.date)}{(a.address || a.city) && <> · {a.address || a.city}</>}
      {' · '}<Link href={`/applications/${a.public_id}`} className="text-primary hover:underline">открыть</Link>
    </p>
    {a.rejection_reason && <p className="text-sm text-red-800">Причина: {a.rejection_reason}</p>}
    <div className="flex flex-wrap gap-2">
      {actions.includes('approve') && <Button size="sm" busy={busy} onClick={() => run('approve')}>Одобрить</Button>}
      {actions.includes('confirm_sos') && <Button size="sm" busy={busy} onClick={() => run('confirm-sos')}>SOS проверен</Button>}
      {actions.includes('set_priority') && <Button size="sm" variant="secondary" busy={busy}
        onClick={() => run('priority', { priority: a.priority === 'high' ? 'normal' : 'high' })}>
        {a.priority === 'high' ? 'Обычный приоритет' : 'Высокий приоритет'}
      </Button>}
    </div>
    {actions.includes('reject') && <div className="flex flex-col gap-2 sm:flex-row">
      <input className="form-input" aria-label="Причина отклонения" placeholder="Причина отклонения (увидит автор)" maxLength={1000}
        value={reason} onChange={event => setReason(event.target.value)} />
      <Button size="sm" variant="danger" busy={busy} disabled={reason.trim().length < 3} onClick={() => run('reject', { reason })}>Отклонить</Button>
      {actions.includes('mark_false') && <Button size="sm" variant="ghost" busy={busy}
        onClick={() => run('mark-false', { reason: reason.trim() || 'Ложная заявка' })}>Ложная</Button>}
    </div>}
    {error && <p role="alert" className="text-sm text-danger-dark">{error}</p>}
  </article>;
}
