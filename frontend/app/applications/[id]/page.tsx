'use client';

import CategoryBadge from '@/components/common/CategoryBadge';
import PhotoGallery from '@/components/common/PhotoGallery';
import MapView from '@/components/home/MapView';
import { ActionFeedback, InlineConfirm } from '@/components/ui/ActionFeedback';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClassName } from '@/components/ui/Button';
import { PageContainer } from '@/components/ui/PageContainer';
import { StarRating } from '@/components/ui/StarRating';
import { SosBadge, StatusBadge } from '@/components/ui/StatusBadge';
import { apiClient, errorText, type Application, type ResponseItem } from '@/lib/api';
import { formatDate, fullName, RESPONSE_STATUS } from '@/lib/categories';
import { useStore } from '@/lib/store';
import { MapPin, Phone } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

export default function ApplicationPage() {
  const { id } = useParams<{ id: string }>();
  const { user, authLoading } = useStore();
  const [application, setApplication] = useState<Application | null>(null);
  const [missing, setMissing] = useState(false);
  const [feedback, setFeedback] = useState<{ message?: string; error?: boolean }>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => apiClient.getApplication(id).then(setApplication).catch(() => setMissing(true)), [id]);
  useEffect(() => { if (!authLoading) void load(); }, [authLoading, load, user?.id]);

  async function run(action: () => Promise<Application>, success: string) {
    setBusy(true);
    setFeedback({});
    try {
      setApplication(await action());
      setFeedback({ message: success });
    } catch (error) {
      setFeedback({ message: errorText(error), error: true });
      void load();
    } finally {
      setBusy(false);
    }
  }

  const center = useMemo<[number, number]>(() => application ? [application.latitude, application.longitude] : [43.222, 76.8512],
    [application]);

  if (missing) return <PageContainer width="content"><div className="card space-y-3">
    <h1 className="text-xl font-semibold">Заявка не найдена</h1>
    <p className="text-gray-600">Возможно, она ещё на модерации, уже закрыта или ссылка неверна.</p>
    {!user?.is_authenticated && <Link className="text-primary underline" href={`/login?next=${encodeURIComponent(`/applications/${id}`)}`}>Войти</Link>}
  </div></PageContainer>;
  if (!application) return <p className="container mx-auto p-6">Загрузка…</p>;

  const a = application;
  const actions = a.actions || [];
  const ref = a.public_id;
  const mine = a.my_response;

  return <PageContainer width="content">
    <article className="card space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <CategoryBadge category={a.category} />
        <StatusBadge status={a.status} />
        {a.is_sos && <SosBadge reviewed={a.sos_reviewed} />}
        {!a.is_sos && a.priority === 'high' && <Badge tone="danger">Высокий приоритет</Badge>}
      </div>
      <p className="whitespace-pre-line break-words text-lg text-gray-900">{a.description}</p>
      <PhotoGallery photos={a.photos.map((src, i) => ({ src, alt: `Фото заявки ${i + 1}` }))} thumbClassName="h-28 w-28 rounded border object-cover" />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
        {(a.address || a.city) && <span className="inline-flex items-center gap-1"><MapPin aria-hidden="true" className="h-4 w-4" />{a.address || a.city}</span>}
        <time dateTime={a.date}>{formatDate(a.date)}</time>
        {a.created_via === 'telegram' && <span>создана в Telegram</span>}
      </div>
      <p className="text-sm">Автор: <Link href={`/users/${a.creator.id}`} className="text-primary hover:underline">{fullName(a.creator)}</Link>
        {a.creator.average_rating != null && <span className="text-gray-600"> · ★ {a.creator.average_rating} ({a.creator.rating_count})</span>}
      </p>
      {a.author_contact && !a.is_own && <p className="inline-flex items-center gap-2 rounded-md bg-blue-50 px-3 py-2 text-sm">
        <Phone aria-hidden="true" className="h-4 w-4" />
        {a.author_contact.phone ? <a href={`tel:${a.author_contact.phone}`} className="font-semibold text-primary">{a.author_contact.phone}</a> : 'Автор не указал телефон'}
      </p>}
      {a.status === 'pending' && a.is_own && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">Заявка ждёт проверки модератором. Пока её видите только вы и модераторы.</p>}
      {a.status === 'rejected' && a.rejection_reason && <p className="rounded-md bg-red-50 p-3 text-sm text-red-900">Причина отклонения: {a.rejection_reason}</p>}
      {a.is_sos && !a.sos_reviewed && a.status === 'open' && <p className="rounded-md bg-red-50 p-3 text-sm text-red-900">
        SOS опубликован сразу и ещё не проверен модератором. При угрозе жизни звоните 112.</p>}
    </article>

    {/* Helper side */}
    {!a.is_own && a.status === 'open' && <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Помочь</h2>
      {!user?.is_authenticated
        ? <Link href={`/login?next=${encodeURIComponent(`/applications/${ref}`)}`} className={buttonClassName()}>Войти, чтобы откликнуться</Link>
        : mine
          ? <div className="space-y-2">
              <p>Ваш отклик: <strong>{RESPONSE_STATUS[mine.status]}</strong></p>
              {mine.status === 'accepted' && <p className="text-sm text-gray-600">Свяжитесь с автором по телефону выше и договоритесь о деталях.</p>}
              {(mine.status === 'pending' || mine.status === 'accepted') &&
                <InlineConfirm prompt="Отказаться от участия? Автор получит уведомление." onConfirm={() => run(() => apiClient.decide(ref, mine.id, 'withdraw'), 'Вы отказались от участия')} danger>
                  Отказаться
                </InlineConfirm>}
            </div>
          : actions.includes('respond') && <Button busy={busy} onClick={() => run(() => apiClient.respond(ref), 'Отклик отправлен. Автор получит уведомление.')}>Откликнуться</Button>}
    </section>}

    {/* Author side */}
    {a.is_own && a.responses && <section className="card space-y-4">
      <h2 className="text-lg font-semibold">Отклики ({a.responses.length})</h2>
      {!a.responses.length && <p className="text-gray-600">{a.status === 'open' ? 'Пока никто не откликнулся. Заявка видна на карте.' : 'Откликов не было.'}</p>}
      <ul className="space-y-3">
        {a.responses.map(response => <ResponseRow key={response.id} response={response} application={a} busy={busy}
          onDecide={(action, text) => run(() => apiClient.decide(ref, response.id, action), text)}
          onRate={(score, comment) => run(() => apiClient.rate(ref, response.id, score, comment), 'Спасибо за оценку!')} />)}
      </ul>
      {(actions.includes('complete') || actions.includes('cancel')) && <div className="flex flex-wrap gap-3 border-t pt-4">
        {actions.includes('complete') && <InlineConfirm prompt="Завершить заявку? Принятые отклики будут отмечены как выполненные, ожидающие — закрыты."
          onConfirm={() => run(() => apiClient.complete(ref), 'Заявка завершена. Можно оценить помощников.')}>Помощь получена — завершить</InlineConfirm>}
        {actions.includes('cancel') && <InlineConfirm danger prompt="Отменить заявку? Все отклики будут закрыты."
          onConfirm={() => run(() => apiClient.cancel(ref), 'Заявка отменена')}>Отменить заявку</InlineConfirm>}
      </div>}
    </section>}

    {user?.isAdmin && <ModeratorPanel application={a} busy={busy} run={run} />}
    <ActionFeedback {...feedback} />

    <MapView center={center} zoom={15} applications={[a]} />
  </PageContainer>;
}

function ResponseRow({ response, application, busy, onDecide, onRate }: {
  response: ResponseItem; application: Application; busy: boolean;
  onDecide: (action: 'accept' | 'decline', text: string) => void;
  onRate: (score: number, comment: string) => void;
}) {
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const helper = response.responder;
  return <li className="space-y-2 rounded-lg border p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <Link href={`/users/${helper.id}`} className="font-semibold text-primary hover:underline">{fullName(helper)}</Link>
        {helper.average_rating != null && <span className="text-sm text-gray-600"> · ★ {helper.average_rating} ({helper.rating_count})</span>}
        <p className="text-sm text-gray-600">{RESPONSE_STATUS[response.status]}</p>
        {helper.phone && <a href={`tel:${helper.phone}`} className="text-sm font-semibold text-primary">{helper.phone}</a>}
      </div>
      {response.status === 'pending' && application.status === 'open' && <div className="flex gap-2">
        <Button size="sm" busy={busy} onClick={() => onDecide('accept', 'Помощник принят. Его телефон теперь виден вам.')}>Принять</Button>
        <Button size="sm" variant="ghost" busy={busy} onClick={() => onDecide('decline', 'Отклик отклонён')}>Отклонить</Button>
      </div>}
    </div>
    {response.can_rate && <div className="space-y-2 border-t pt-2">
      <p className="text-sm font-medium">Оцените помощь (необязательно)</p>
      <StarRating value={score} label="Оценка" onChange={setScore} />
      <input className="form-input" maxLength={1000} placeholder="Отзыв (необязательно)" value={comment} onChange={event => setComment(event.target.value)} />
      <Button size="sm" disabled={!score} busy={busy} onClick={() => onRate(score, comment)}>Сохранить оценку</Button>
    </div>}
    {response.rated && <p className="text-sm text-success">Оценка сохранена</p>}
  </li>;
}

function ModeratorPanel({ application, busy, run }: {
  application: Application; busy: boolean;
  run: (action: () => Promise<Application>, success: string) => Promise<void>;
}) {
  const [reason, setReason] = useState('');
  const actions = application.actions || [];
  const ref = application.public_id;
  if (!actions.some(action => ['approve', 'reject', 'confirm_sos', 'set_priority'].includes(action))) return null;
  return <section className="card space-y-3 border-amber-300">
    <h2 className="text-lg font-semibold">Модерация</h2>
    <div className="flex flex-wrap gap-2">
      {actions.includes('approve') && <Button busy={busy} onClick={() => run(() => apiClient.moderate(ref, 'approve'), 'Заявка опубликована')}>Одобрить</Button>}
      {actions.includes('confirm_sos') && <Button busy={busy} onClick={() => run(() => apiClient.moderate(ref, 'confirm-sos'), 'SOS отмечен как проверенный')}>Подтвердить SOS</Button>}
      {actions.includes('set_priority') && <Button variant="secondary" busy={busy}
        onClick={() => run(() => apiClient.moderate(ref, 'priority', { priority: application.priority === 'high' ? 'normal' : 'high' }), 'Приоритет изменён')}>
        {application.priority === 'high' ? 'Сделать обычной' : 'Высокий приоритет'}
      </Button>}
    </div>
    {actions.includes('reject') && <div className="flex flex-col gap-2 sm:flex-row">
      <input className="form-input" placeholder="Причина отклонения" maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} />
      <Button variant="danger" busy={busy} disabled={reason.trim().length < 3}
        onClick={() => run(() => apiClient.moderate(ref, 'reject', { reason }), 'Заявка отклонена')}>Отклонить</Button>
      {actions.includes('mark_false') && <Button variant="ghost" busy={busy}
        onClick={() => run(() => apiClient.moderate(ref, 'mark-false', { reason: reason || 'Ложная заявка' }), 'Отмечено как ложная заявка')}>Ложная</Button>}
    </div>}
  </section>;
}
