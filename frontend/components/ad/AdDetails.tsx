'use client';

import { BlockedNotice } from '@/components/layout/BlockedBanner';
import { ComplaintList } from '@/components/admin/admin';
import { PhotoDialog } from '@/components/common/PhotoGallery';
import { AvatarImage } from '@/components/layout/Header';
import { StarRating } from '@/components/ui/StarRating';
import { apiClient, errorText, type Application, type AuthorAction, type ResponseItem } from '@/lib/api';
import { adStatus, formatDate, formatDistance, fullName, RESERVATION_STATUS, RESPONSE_STATUS, thumbUrl, timeAgo } from '@/lib/categories';
import { useFeed } from '@/lib/feed';
import { distanceMeters } from '@/lib/geo';
import { loginHref } from '@/lib/links';
import { useNearby } from '@/lib/nearby';
import { useStore } from '@/lib/store';
import { ChevronLeft, ChevronRight, Clock, Flag, MapPin, Minus, Phone, Plus, Star, Users } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { CategoryLabel, KindBadge, UrgentBadge } from './AdBadges';

type Run = (action: () => Promise<Application>, success?: string) => Promise<boolean>;

export function AdHeader({ ad }: { ad: Application }) {
  return <div className="flex min-w-0 flex-wrap items-center gap-2">
    <KindBadge kind={ad.kind} />
    {ad.urgent && <UrgentBadge />}
    <CategoryLabel category={ad.category} />
  </div>;
}

/** Everything about one ad, with the one main action at the bottom. */
export function AdBody({ ad, run, busy, message }: { ad: Application; run: Run; busy: boolean; message: { text: string; error?: boolean } | null }) {
  const user = useStore(state => state.user);
  const position = useNearby(state => state.position);
  const signedIn = Boolean(user?.is_authenticated);
  const distance = signedIn && position ? distanceMeters(position, [ad.latitude, ad.longitude]) : null;
  const author = ad.creator;
  const here = `/?ad=${ad.public_id}`;
  const need = ad.kind === 'need';

  return <div className="space-y-5">
    <Gallery photos={ad.photos} />
    <p className="whitespace-pre-line break-words text-base text-gray-900">{ad.description}</p>

    <dl className="space-y-2 text-sm text-gray-700">
      {ad.destination && <div className="flex items-start gap-2">
        <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-gray-500 text-[10px] font-bold text-white">А</span>
        <dd><span className="text-gray-500">Откуда: </span>{ad.address || ad.city || 'Место указано на карте'}
          {distance != null && <span className="text-gray-500"> · {formatDistance(distance)} от вас</span>}</dd>
      </div>}
      {ad.destination && <div className="flex items-start gap-2">
        <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-gray-500 text-[10px] font-bold text-white">Б</span>
        <dd><span className="text-gray-500">Куда: </span>{ad.destination.address || 'Место указано на карте'}
          {!signedIn && <span className="block text-xs text-gray-500">Точные адреса видны после входа</span>}</dd>
      </div>}
      {!ad.destination && <div className="flex items-start gap-2">
        <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
        <dd>
          {ad.address || ad.city || 'Место указано на карте'}
          {!signedIn && <span className="block text-xs text-gray-500">{ad.category === 'delivery' ? 'Откуда и куда доставить, видно после входа' : 'Точное место видно после входа'}</span>}
          {distance != null && <span className="text-gray-500"> · {formatDistance(distance)} от вас</span>}
        </dd>
      </div>}
      <div className="flex items-center gap-2">
        <Clock aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-500" />
        <dd><time dateTime={ad.date} title={formatDate(ad.date)}>{timeAgo(ad.date)}</time></dd>
      </div>
      {need && <div className="flex items-center gap-2">
        <Users aria-hidden="true" className="h-4 w-4 shrink-0 text-gray-500" />
        <dd>Принято {ad.accepted_count} из {ad.helpers_needed} {plural(ad.helpers_needed, 'помощника', 'помощников', 'помощников')}</dd>
      </div>}
    </dl>

    <AuthorRow ad={ad} signedIn={signedIn} here={here} />

    {ad.author_contact && <a href={ad.author_contact.phone ? `tel:${ad.author_contact.phone}` : undefined}
      className="flex items-center gap-2 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-900">
      <Phone aria-hidden="true" className="h-4 w-4" />
      {ad.author_contact.phone ? <>Телефон автора: <strong>{ad.author_contact.phone}</strong></> : 'Автор не указал телефон'}
    </a>}

    {ad.is_own && <OwnerPanel ad={ad} run={run} busy={busy} />}
    {!ad.is_own && ad.my_response && <ParticipantPanel ad={ad} run={run} busy={busy} />}
    {user?.isAdmin && <ModeratorPanel ad={ad} run={run} busy={busy} />}
    {user?.isAdmin && <ComplaintList reports={ad.reports} />}
    {message && <p role={message.error ? 'alert' : 'status'} className={`rounded-lg px-3 py-2 text-sm ${message.error ? 'bg-red-50 text-red-900' : 'bg-green-50 text-green-900'}`}>{message.text}</p>}
    {!ad.is_own && signedIn && ad.actions?.includes('report') && <ReportForm ad={ad} />}
  </div>;
}

/** The main button: «Откликнуться» for a request, «Получить помощь» for an offer. */
export function AdFooter({ ad, run, busy }: { ad: Application; run: Run; busy: boolean }) {
  const user = useStore(state => state.user);
  const [confirming, setConfirming] = useState(false);
  const need = ad.kind === 'need';
  const label = need ? 'Откликнуться' : 'Получить помощь';
  const main = 'w-full rounded-xl px-5 py-3 text-base font-semibold text-white disabled:opacity-60 ' + (need ? 'bg-primary hover:bg-primary-dark' : 'bg-green-600 hover:bg-green-700');
  if (ad.is_own) return null;
  if (!user?.is_authenticated) {
    if (ad.status !== 'open' || ad.hidden) return null;
    return <Link href={loginHref(`/?ad=${ad.public_id}`)} className={`${main} block text-center`}>{label}</Link>;
  }
  if (user.blocked && ad.status === 'open' && !ad.hidden && !ad.my_response) return <BlockedNotice compact />;
  const action = need ? 'respond' : 'reserve';
  if (!ad.actions?.includes(action)) return null;
  if (!need && confirming) return <div className="space-y-2">
    <p className="text-sm text-gray-700">Предложение закрепится за вами, и автор увидит ваш телефон. Подтверждаете?</p>
    <div className="flex gap-2">
      <button type="button" className="flex-1 rounded-xl border px-4 py-3 font-semibold" disabled={busy} onClick={() => setConfirming(false)}>Отмена</button>
      <button type="button" className={main + ' flex-1'} disabled={busy}
        onClick={() => run(() => apiClient.reserve(ad.public_id), 'Готово! Предложение забронировано за вами. Свяжитесь с автором.').then(() => setConfirming(false))}>
        {busy ? 'Бронируем…' : 'Подтверждаю'}
      </button>
    </div>
  </div>;
  return <button type="button" className={main} disabled={busy}
    onClick={() => need ? run(() => apiClient.respond(ad.public_id), 'Отклик отправлен. Автор получит уведомление.') : setConfirming(true)}>
    {busy ? 'Отправляем…' : label}
  </button>;
}

function AuthorRow({ ad, signedIn, here }: { ad: Application; signedIn: boolean; here: string }) {
  const author = ad.creator;
  const content = <>
    <AvatarImage src={author.avatar} name={fullName(author)} className="h-11 w-11 text-base" />
    <span className="min-w-0">
      <span className="block truncate font-semibold text-gray-900">{fullName(author)}</span>
      <span className="flex items-center gap-1 text-sm text-gray-600">
        {author.average_rating != null
          ? <><Star aria-hidden="true" className="h-4 w-4 fill-amber-400 text-amber-400" />{author.average_rating} · {author.rating_count} {plural(author.rating_count, 'отзыв', 'отзыва', 'отзывов')}</>
          : 'Отзывов пока нет'}
      </span>
    </span>
  </>;
  const classes = 'flex items-center gap-3 rounded-xl border border-gray-200 p-3 hover:bg-gray-50';
  if (ad.is_own) return <div className={classes.replace(' hover:bg-gray-50', '')}>{content}</div>;
  return signedIn
    ? <Link href={`/users/${author.id}`} className={classes}>{content}</Link>
    : <Link href={loginHref(here)} className={classes} title="Войдите, чтобы открыть профиль">{content}</Link>;
}

function Gallery({ photos }: { photos: string[] }) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  const touch = useRef<number | null>(null);
  if (!photos.length) return null;
  const many = photos.length > 1;
  const step = (delta: number) => setIndex(current => (current + delta + photos.length) % photos.length);
  return <div className="space-y-2">
    <div className="relative overflow-hidden rounded-xl bg-gray-100"
      onTouchStart={event => { touch.current = event.touches[0].clientX; }}
      onTouchEnd={event => {
        if (touch.current === null || !many) return;
        const delta = event.changedTouches[0].clientX - touch.current;
        if (Math.abs(delta) > 40) step(delta < 0 ? 1 : -1);
        touch.current = null;
      }}>
      <button type="button" className="block w-full cursor-zoom-in" onClick={() => setZoom(index)} aria-label="Увеличить фото">
        <img src={photos[index]} alt={`Фото ${index + 1} из ${photos.length}`} decoding="async" fetchPriority="high"
          style={{ backgroundImage: `url(${thumbUrl(photos[index])})`, backgroundSize: 'contain', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }}
          className="mx-auto aspect-[4/3] max-h-[45dvh] w-full object-contain" />
      </button>
      {many && <>
        <button type="button" onClick={() => step(-1)} aria-label="Предыдущее фото" className="absolute left-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow"><ChevronLeft aria-hidden="true" className="h-5 w-5" /></button>
        <button type="button" onClick={() => step(1)} aria-label="Следующее фото" className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow"><ChevronRight aria-hidden="true" className="h-5 w-5" /></button>
        <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">{index + 1} / {photos.length}</span>
      </>}
    </div>
    {many && <div className="flex gap-2">{photos.map((src, i) => <button key={src} type="button" onClick={() => setIndex(i)} aria-label={`Фото ${i + 1}`}
      className={`h-14 w-14 overflow-hidden rounded-lg border-2 ${i === index ? 'border-primary' : 'border-transparent'}`}>
      <img src={thumbUrl(src)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
    </button>)}</div>}
    {/* Warm up the neighbours so swiping is instant. */}
    {many && <div hidden>{[photos[(index + 1) % photos.length], photos[(index + photos.length - 1) % photos.length]].map(src => <img key={src} src={src} alt="" decoding="async" />)}</div>}
    {zoom !== null && <PhotoDialog photos={photos.map((src, i) => ({ src, alt: `Фото ${i + 1}` }))} index={zoom} onIndexChange={setZoom} onClose={() => setZoom(null)} />}
  </div>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3 rounded-xl border border-gray-200 p-4">
    <h3 className="font-semibold text-gray-900">{title}</h3>
    {children}
  </section>;
}

function Confirm({ label, prompt, onConfirm, busy, danger = false, primary = false }: {
  label: string; prompt: string; onConfirm: () => void; busy: boolean; danger?: boolean; primary?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const base = 'rounded-lg px-3.5 py-2 text-sm font-semibold disabled:opacity-60';
  const tone = danger ? 'border border-red-200 text-red-700 hover:bg-red-50' : primary ? 'bg-primary text-white hover:bg-primary-dark' : 'border border-gray-300 text-gray-800 hover:bg-gray-50';
  if (!asking) return <button type="button" className={`${base} ${tone}`} disabled={busy} onClick={() => setAsking(true)}>{label}</button>;
  return <div className="w-full space-y-2 rounded-lg bg-gray-50 p-3">
    <p className="text-sm text-gray-800">{prompt}</p>
    <div className="flex gap-2">
      <button type="button" className={`${base} ${danger ? 'bg-red-600 text-white' : 'bg-primary text-white'}`} disabled={busy} onClick={() => { onConfirm(); setAsking(false); }}>Да</button>
      <button type="button" className={`${base} border border-gray-300`} disabled={busy} onClick={() => setAsking(false)}>Нет</button>
    </div>
  </div>;
}

function OwnerPanel({ ad, run, busy }: { ad: Application; run: Run; busy: boolean }) {
  const actions = ad.actions || [];
  const ref = ad.public_id;
  const act = (action: AuthorAction, text: string) => run(() => apiClient.authorAction(ref, action), text);
  const status = adStatus(ad);
  const accepted = (ad.responses || []).filter(r => r.status === 'accepted');
  const need = ad.kind === 'need';

  return <Section title={need ? 'Ваша заявка' : 'Ваше предложение'}>
    <p className="text-sm"><span className="font-medium text-gray-900">{status.label}</span>
      {ad.status === 'pending' && <span className="text-gray-600"> — появится в ленте после проверки модератором.</span>}
    </p>
    {ad.status === 'rejected' && ad.rejection_reason && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-900">Причина отклонения: {ad.rejection_reason}</p>}
    {ad.hidden && ad.status === 'open' && <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
      <p>Срок публикации истёк: объявление скрыто из ленты и с карты. Отклики сохранены.</p>
      <p>Активировать его можно в <Link href="/profile" className="font-semibold underline">Профиль → Мои объявления → Неактивные</Link>.</p>
    </div>}

    {need && actions.includes('set_helpers') && <HelpersStepper ad={ad} run={run} busy={busy}
      close={actions.includes('close_recruitment') && <CloseRecruitment busy={busy} onConfirm={() => act('close-recruitment', 'Набор закрыт. Свяжитесь с помощниками.')} />} />}

    {need && !!ad.responses?.length && <ul className="divide-y rounded-lg border">
      {ad.responses.map(response => <ResponseRow key={response.id} ad={ad} response={response} run={run} busy={busy} />)}
    </ul>}
    {need && !ad.responses?.length && ad.status === 'open' && !ad.hidden && <p className="text-sm text-gray-600">Пока никто не откликнулся.</p>}

    {!need && ad.status === 'open' && !ad.hidden && <p className="text-sm text-gray-600">Ждём, кто первым нажмёт «Получить помощь».</p>}
    {!need && accepted.map(response => <div key={response.id} className="space-y-2 rounded-lg bg-green-50 p-3 text-sm text-green-900">
      <p>Забронировал(а): <Link className="font-semibold underline" href={`/users/${response.responder.id}`}>{fullName(response.responder)}</Link>
        {response.responder.average_rating != null && <> · ★ {response.responder.average_rating}</>}</p>
      {response.responder.phone ? <a href={`tel:${response.responder.phone}`} className="inline-flex items-center gap-1 font-semibold"><Phone aria-hidden="true" className="h-4 w-4" />{response.responder.phone}</a>
        : <p>Получатель не указал телефон.</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        <Confirm label="Отменить бронь" prompt="Отменить бронь? Предложение снова станет доступно всем." busy={busy}
          onConfirm={() => run(() => apiClient.decide(ref, response.id, 'exclude'), 'Бронь отменена, предложение снова в ленте')} />
      </div>
    </div>)}

    <div className="flex flex-wrap gap-2">
      {actions.includes('close_recruitment') && !actions.includes('set_helpers') && <CloseRecruitment busy={busy}
        onConfirm={() => act('close-recruitment', 'Набор закрыт. Свяжитесь с помощниками.')} />}
      {actions.includes('reopen') && <button type="button" disabled={busy} className="rounded-lg border border-gray-300 px-3.5 py-2 text-sm font-semibold hover:bg-gray-50"
        onClick={() => act('reopen', 'Набор возобновлён, заявка снова в ленте')}>Возобновить набор</button>}
      {actions.includes('complete') && <Confirm primary label={need ? 'Отметить помощь полученной' : 'Закрыть объявление'} busy={busy}
        prompt={need ? 'Отметить помощь полученной? Заявка завершится, принятые помощники будут отмечены как оказавшие помощь. Если помогли вне ASAR, тоже нажмите «Да».' : 'Закрыть объявление? Вы договорились о передаче.'}
        onConfirm={() => act('complete', need ? 'Заявка завершена. Можно оценить помощников.' : 'Объявление закрыто')} />}
      {actions.includes('confirm') && <button type="button" disabled={busy} className="rounded-lg px-3.5 py-2 text-sm font-semibold text-primary hover:bg-blue-50"
        onClick={() => act('confirm', 'Отметили: ещё в работе')}>Ещё в работе</button>}
      {actions.includes('cancel') && <Confirm danger label="Отменить объявление" busy={busy}
        prompt="Отменить объявление? Оно скроется из ленты, участники получат уведомление. Это нельзя отменить."
        onConfirm={() => act('cancel', 'Объявление отменено')} />}
    </div>
  </Section>;
}

function CloseRecruitment({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  return <Confirm label="Закрыть набор помощников" busy={busy} onConfirm={onConfirm}
    prompt="Закрыть набор помощников? Заявка скроется из ленты, новые отклики будут недоступны. Набор можно возобновить." />;
}

function HelpersStepper({ ad, run, busy, close }: { ad: Application; run: Run; busy: boolean; close?: ReactNode }) {
  const min = Math.max(1, ad.accepted_count);
  const change = (value: number) => run(() => apiClient.setHelpers(ad.public_id, value));
  return <div className="space-y-1">
    <p className="text-sm font-medium text-gray-900">Сколько нужно помощников</p>
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" aria-label="Меньше" disabled={busy || ad.helpers_needed <= min} onClick={() => change(ad.helpers_needed - 1)}
        className="grid h-9 w-9 place-items-center rounded-full border disabled:opacity-40"><Minus aria-hidden="true" className="h-4 w-4" /></button>
      <span className="min-w-[2ch] text-center text-lg font-semibold" aria-live="polite">{ad.helpers_needed}</span>
      <button type="button" aria-label="Больше" disabled={busy || ad.helpers_needed >= 50} onClick={() => change(ad.helpers_needed + 1)}
        className="grid h-9 w-9 place-items-center rounded-full border disabled:opacity-40"><Plus aria-hidden="true" className="h-4 w-4" /></button>
      {close && <div className="ml-auto">{close}</div>}
    </div>
  </div>;
}

function ResponseRow({ ad, response, run, busy }: { ad: Application; response: ResponseItem; run: Run; busy: boolean }) {
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const helper = response.responder;
  const ref = ad.public_id;
  return <li className="space-y-2 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <Link href={`/users/${helper.id}`} className="font-semibold text-gray-900 hover:underline">{fullName(helper)}</Link>
        {helper.average_rating != null && <span className="text-sm text-gray-600"> · ★ {helper.average_rating} ({helper.rating_count})</span>}
        <p className="text-xs text-gray-500">{RESPONSE_STATUS[response.status]}</p>
        {helper.phone && <a href={`tel:${helper.phone}`} className="text-sm font-semibold text-primary">{helper.phone}</a>}
      </div>
      {response.status === 'pending' && ad.status === 'open' && <div className="flex gap-2">
        <button type="button" disabled={busy || ad.accepted_count >= ad.helpers_needed} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
          onClick={() => run(() => apiClient.decide(ref, response.id, 'accept'), 'Помощник принят. Его телефон теперь виден вам.')}>Принять</button>
        <button type="button" disabled={busy} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-700 hover:bg-gray-100"
          onClick={() => run(() => apiClient.decide(ref, response.id, 'decline'), 'Отклик отклонён')}>Отклонить</button>
      </div>}
      {response.status === 'accepted' && (ad.status === 'open' || ad.status === 'in_progress') && <Confirm danger label="Исключить" busy={busy}
        prompt="Исключить помощника? Он получит уведомление."
        onConfirm={() => run(() => apiClient.decide(ref, response.id, 'exclude'), 'Помощник исключён')} />}
    </div>
    {response.can_rate && <div className="space-y-2 border-t pt-2">
      <p className="text-sm font-medium">Оцените помощь (необязательно)</p>
      <StarRating value={score} label="Оценка" onChange={setScore} />
      <input className="form-input" maxLength={1000} placeholder="Отзыв (необязательно)" value={comment} onChange={event => setComment(event.target.value)} />
      <button type="button" disabled={!score || busy} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
        onClick={() => run(() => apiClient.rate(ref, response.id, score, comment), 'Спасибо за оценку!')}>Сохранить оценку</button>
    </div>}
    {response.rated && <p className="text-sm text-green-700">Оценка сохранена</p>}
  </li>;
}

function ParticipantPanel({ ad, run, busy }: { ad: Application; run: Run; busy: boolean }) {
  const mine = ad.my_response!;
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const need = ad.kind === 'need';
  const live = ad.status === 'open' || ad.status === 'in_progress';
  return <Section title={need ? 'Ваш отклик' : 'Ваша бронь'}>
    <p className="text-sm text-gray-800">{need ? RESPONSE_STATUS[mine.status] : RESERVATION_STATUS[mine.status]}</p>
    {need && mine.status === 'pending' && <p className="text-sm text-gray-600">Автор рассмотрит отклик и получит ваш телефон, если примет помощь.</p>}
    {mine.status === 'accepted' && <p className="text-sm text-gray-600">Свяжитесь с автором по телефону выше и договоритесь о деталях.</p>}
    {live && (mine.status === 'pending' || mine.status === 'accepted') && <Confirm danger busy={busy}
      label={need ? 'Отказаться от участия' : 'Отменить бронь'}
      prompt={need ? 'Отказаться от участия? Автор получит уведомление.' : 'Отменить бронь? Предложение снова станет доступно всем.'}
      onConfirm={() => run(() => apiClient.decide(ad.public_id, mine.id, 'withdraw'), need ? 'Вы отказались от участия' : 'Бронь отменена')} />}
    {mine.can_rate && <div className="space-y-2 border-t pt-2">
      <p className="text-sm font-medium">Оцените автора (необязательно)</p>
      <StarRating value={score} label="Оценка" onChange={setScore} />
      <input className="form-input" maxLength={1000} placeholder="Отзыв (необязательно)" value={comment} onChange={event => setComment(event.target.value)} />
      <button type="button" disabled={!score || busy} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
        onClick={() => run(() => apiClient.rate(ad.public_id, mine.id, score, comment), 'Спасибо за оценку!')}>Сохранить оценку</button>
    </div>}
  </Section>;
}

function ModeratorPanel({ ad, run, busy }: { ad: Application; run: Run; busy: boolean }) {
  const [reason, setReason] = useState('');
  const actions = ad.actions || [];
  if (!actions.some(action => ['approve', 'reject', 'mark_false'].includes(action))) return null;
  const ref = ad.public_id;
  const published = ad.status !== 'pending';
  const need = ad.kind === 'need';
  return <Section title="Модерация">
    <p className="text-sm text-gray-700">{published ? 'Опубликовано' : 'Ожидает публикации'}</p>
    {actions.includes('approve') && <button type="button" disabled={busy} className="rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-white"
      onClick={() => run(() => apiClient.moderate(ref, 'approve'), 'Опубликовано')}>Одобрить</button>}
    {actions.includes('reject') && <div className="flex flex-col gap-2 sm:flex-row">
      <input className="form-input" placeholder="Причина отклонения (увидит автор)" maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} />
      <button type="button" disabled={busy || reason.trim().length < 3} className="rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
        onClick={() => run(() => apiClient.moderate(ref, 'reject', { reason }), 'Отклонено')}>Отклонить</button>
    </div>}
    {actions.includes('mark_false') && <Confirm danger busy={busy} label={need ? 'Пометить как ложную' : 'Пометить как ложное'}
      prompt={`Пометить ${need ? 'заявку как ложную' : 'предложение как ложное'}? Объявление снимут с публикации и закроют, отклики отменятся. Автор увидит причину, а в его профиле засчитается ложное объявление.`}
      onConfirm={() => run(() => apiClient.moderate(ref, 'mark-false', { reason: reason.trim() || 'Ложное объявление' }), 'Помечено как ложное и снято с публикации')} />}
  </Section>;
}

function ReportForm({ ad }: { ad: Application }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [state, setState] = useState<{ busy?: boolean; done?: boolean; error?: string }>({});
  if (state.done) return <p className="text-sm text-gray-600">Жалоба отправлена модераторам. Спасибо!</p>;
  if (ad.reported) return <button type="button" disabled title="Вы уже отправили жалобу на это объявление"
    className="inline-flex cursor-not-allowed items-center gap-1.5 text-sm text-gray-300">
    <Flag aria-hidden="true" className="h-4 w-4" />Жалоба отправлена
  </button>;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800">
    <Flag aria-hidden="true" className="h-4 w-4" />Пожаловаться
  </button>;
  return <div className="space-y-2 rounded-xl border border-gray-200 p-3">
    <label className="form-field" htmlFor="report-reason">Что не так с объявлением?</label>
    <textarea id="report-reason" className="form-textarea min-h-[70px]" maxLength={500} value={reason} onChange={event => setReason(event.target.value)} />
    {state.error && <p role="alert" className="text-sm text-danger-dark">{state.error}</p>}
    <div className="flex gap-2">
      <button type="button" disabled={state.busy || reason.trim().length < 3} className="rounded-lg bg-gray-900 px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
        onClick={async () => {
          setState({ busy: true });
          try { await apiClient.report(ad.public_id, reason.trim()); setState({ done: true }); }
          catch (error) { setState({ error: errorText(error) }); }
        }}>Отправить</button>
      <button type="button" className="rounded-lg px-3.5 py-2 text-sm font-semibold text-gray-700" onClick={() => setOpen(false)}>Отмена</button>
    </div>
  </div>;
}

export function plural(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10, mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function useAdRunner(setAd: (ad: Application) => void, reload: () => void) {
  const refresh = useFeed(state => state.refresh);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const lock = useRef(false);
  const run: Run = async (action, success) => {
    if (lock.current) return false;   // a second tap while the first is in flight does nothing
    lock.current = true;
    setBusy(true);
    setMessage(null);
    try {
      setAd(await action());
      if (success) setMessage({ text: success });
      refresh();
      return true;
    } catch (error) {
      setMessage({ text: errorText(error), error: true });
      reload();
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { run, busy, message };
}
