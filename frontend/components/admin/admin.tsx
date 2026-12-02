'use client';

import CategoryBadge from '@/components/common/CategoryBadge';
import PhotoGallery from '@/components/common/PhotoGallery';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { KindBadge, UrgentBadge } from '@/components/ad/AdBadges';
import { apiClient, errorText, type Application, type Complaint } from '@/lib/api';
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

/** Complaints users sent about an ad: who, when and why. */
export function ComplaintList({ reports }: { reports?: Complaint[] }) {
  if (!reports?.length) return null;
  return <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3">
    <p className="text-sm font-semibold text-red-900">Жалобы ({reports.length})</p>
    <ul className="space-y-2">
      {reports.map((item, index) => <li key={index} className="text-sm text-gray-800">
        <p className="whitespace-pre-line break-words">«{item.reason}»</p>
        <p className="text-xs text-gray-600">
          {item.reporter ? <Link href={`/users/${item.reporter.id}`} className="text-primary hover:underline">{fullName(item.reporter)}</Link> : 'Пользователь удалён'}
          {' · '}{formatDate(item.created_at)}
        </p>
      </li>)}
    </ul>
  </div>;
}

/** One ad with every moderator decision inline. Publication state and moderation state are shown apart. */
export function ModerationCard({ application, onChange }: { application: Application; onChange: (next: Application) => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmFalse, setConfirmFalse] = useState(false);
  const [error, setError] = useState('');
  const a = application;
  const actions = a.actions || [];
  const published = a.status === 'open' || a.status === 'in_progress';

  async function run(action: Parameters<typeof apiClient.moderate>[1], body?: object) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      onChange(await apiClient.moderate(a.public_id, action, body));
      refreshAdminCounts();
    } catch (failure) { setError(errorText(failure)); }
    finally { setBusy(false); }
  }

  return <article className={`card flex min-w-0 flex-col gap-3 overflow-hidden p-4 sm:p-6 ${a.urgent ? 'border-red-300' : ''}`}>
    <div className="flex flex-wrap items-center gap-2">
      <KindBadge kind={a.kind} />
      {a.urgent && <UrgentBadge />}
      <CategoryBadge category={a.category} />
      {a.status === 'pending'
        ? <Badge tone="warning">Ожидает публикации</Badge>
        : published && !a.hidden ? <Badge tone="info">Опубликовано</Badge> : <StatusBadge status={a.status} />}
      {a.hidden && <Badge tone="neutral">Срок публикации истёк</Badge>}
      {a.is_false_call && <Badge tone="danger">Ложное</Badge>}
      {!!a.reports?.length && <Badge tone="danger">Жалобы: {a.reports.length}</Badge>}
    </div>
    <p className="whitespace-pre-line break-words">{a.description}</p>
    <PhotoGallery photos={a.photos.map((src, i) => ({ src, alt: `Фото ${i + 1}` }))}
      thumbClassName="h-28 w-auto max-w-full rounded border bg-gray-50 object-contain" />
    <p className="break-words text-sm text-gray-600">
      <Link href={`/users/${a.creator.id}`} className="text-primary hover:underline">{fullName(a.creator)}</Link>
      {' · '}{formatDate(a.created_at || a.date)}{(a.address || a.city) && <> · {a.address || a.city}</>}
      {a.kind === 'need' && <> · помощников: {a.accepted_count}/{a.helpers_needed}</>}
      {' · '}<Link href={`?ad=${a.public_id}`} scroll={false} className="text-primary hover:underline">открыть</Link>
    </p>
    {a.rejection_reason && <p className="text-sm text-red-800">Причина: {a.rejection_reason}</p>}
    <ComplaintList reports={a.reports} />
    {/* Decisions stick to the bottom, so cards in one row keep them on the same line. */}
    {(actions.some(action => ['approve', 'reject', 'mark_false'].includes(action)) || error) && <div className="mt-auto space-y-2 border-t border-gray-100 pt-3">
    {actions.includes('reject') && <input className="form-input w-full min-w-0" aria-label="Причина отклонения" placeholder="Причина отклонения (увидит автор)" maxLength={1000}
      value={reason} onChange={event => setReason(event.target.value)} />}
    <div className="flex flex-wrap gap-2 [&>button]:whitespace-nowrap">
      {actions.includes('approve') && <Button size="sm" busy={busy} onClick={() => run('approve')}>Одобрить и опубликовать</Button>}
      {actions.includes('reject') && <Button size="sm" variant="danger" busy={busy} disabled={reason.trim().length < 3} onClick={() => run('reject', { reason })}>Отклонить</Button>}
      {actions.includes('mark_false') && !confirmFalse && <Button size="sm" variant="secondary" busy={busy} onClick={() => setConfirmFalse(true)}>{a.kind === 'need' ? 'Пометить как ложную' : 'Пометить как ложное'}</Button>}
    </div>
    {actions.includes('mark_false') && confirmFalse && <div className="space-y-2 rounded-lg bg-red-50 p-3 text-sm text-red-900">
        <p>Пометить {a.kind === 'need' ? 'заявку как ложную' : 'предложение как ложное'}? Объявление снимут с публикации и закроют, отклики отменятся. Автор увидит причину, а в его профиле засчитается ложное объявление.</p>
        <div className="flex gap-2">
          <Button size="sm" variant="danger" busy={busy} onClick={() => { setConfirmFalse(false); void run('mark-false', { reason: reason.trim() || 'Ложное объявление' }); }}>Да, пометить</Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => setConfirmFalse(false)}>Нет</Button>
        </div>
      </div>}
    {error && <p role="alert" className="text-sm text-danger-dark">{error}</p>}
    </div>}
  </article>;
}
