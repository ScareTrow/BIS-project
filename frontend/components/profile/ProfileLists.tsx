'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { buttonClassName } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { apiClient, errorText, type Application, type RequestStatus, type ResponseStatus } from '@/lib/api';
import { adStatus, CATEGORY_META, formatDate, KIND_META, RESERVATION_STATUS, RESPONSE_STATUS } from '@/lib/categories';
import { useFeed } from '@/lib/feed';
import { useAdParam } from '@/lib/links';

export type ResponseEntry = { response: { id: number; status: ResponseStatus }; application: Application };
type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
type Period = 'current' | 'history';

const TONE: Record<Tone, string> = {
  neutral: 'text-gray-600',
  info: 'bg-blue-50 text-blue-800',
  success: 'bg-green-50 text-green-800',
  warning: 'bg-amber-50 text-amber-900',
  danger: 'bg-red-50 text-red-800',
};

/** Only statuses that ask for attention get a colour; the rest stay plain grey text. */
const REQUEST_TONE: Record<RequestStatus, Tone> = {
  pending: 'warning', open: 'neutral', in_progress: 'info', completed: 'success', rejected: 'danger', cancelled: 'neutral',
};
const RESPONSE_TONE: Record<ResponseStatus, Tone> = {
  pending: 'warning', accepted: 'info', completed: 'success', declined: 'neutral', withdrawn: 'neutral', cancelled: 'neutral', excluded: 'neutral',
};

const isCurrentRequest = (status: RequestStatus) => status === 'pending' || status === 'open' || status === 'in_progress';
/** An open ad whose publication ran out lives under «Неактивные» until the author activates it again. */
const expired = (app: Application) => app.status === 'open' && app.hidden;
const isCurrentAd = (app: Application) => isCurrentRequest(app.status) && !expired(app);
const EXTEND_WINDOW_MS = 24 * 3600 * 1000;
/** Hours left when a published ad is in its last day, otherwise null. */
function hoursLeft(app: Application, moment = Date.now()) {
  if (!app.renewable || !app.expires_at || expired(app)) return null;
  const left = new Date(app.expires_at).getTime() - moment;
  return left <= EXTEND_WINDOW_MS ? Math.max(0, Math.ceil(left / 3600000)) : null;
}
const isCurrentResponse = ({ response, application }: ResponseEntry) =>
  (response.status === 'pending' || response.status === 'accepted') && isCurrentRequest(application.status);

/** "ул. Абая, 10, Алматы, Казахстан" → "ул. Абая, 10". */
export function shortAddress(address?: string | null, city?: string | null) {
  const parts = (address || '').split(',').map(part => part.trim()).filter(Boolean);
  return parts.length ? parts.slice(0, 2).join(', ') : city || '';
}

function Status({ label, tone }: { label: string; tone: Tone }) {
  return <span className={`shrink-0 whitespace-nowrap rounded-full text-xs font-medium ${tone === 'neutral' ? '' : 'px-2 py-0.5'} ${TONE[tone]}`}>{label}</span>;
}

function Row({ title, urgent, status, meta, detail, children }: {
  title: string; urgent?: string; status: ReactNode; meta: (string | false | null | undefined)[]; detail?: string; children?: ReactNode;
}) {
  return <>
    <div className="min-w-0 flex-1 space-y-0.5">
      <div className="flex items-start justify-between gap-3">
        <p className="line-clamp-2 min-w-0 break-words font-medium text-gray-900">
          {urgent && <span className="mr-1.5 text-xs font-semibold uppercase text-red-700">{urgent}</span>}{title}
        </p>
        <span className="hidden sm:inline">{status}</span>
      </div>
      {detail && <p className="truncate text-sm text-gray-600">{detail}</p>}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-xs text-gray-500">{meta.filter(Boolean).join(' · ')}</p>
        <span className="sm:hidden">{status}</span>
      </div>
    </div>
    {children}
  </>;
}

const ROW = 'flex items-center gap-3 px-3 py-3 sm:px-4';

function ApplicationRow({ application, status, note }: { application: Application; status: ReactNode; note?: string | false | null }) {
  const { href } = useAdParam();
  const current = isCurrentRequest(application.status) && !expired(application);
  const urgent = current && application.urgent ? 'Срочно' : '';
  const need = application.kind === 'need';
  return <Link href={href(application.public_id)} scroll={false} className={`${ROW} hover:bg-gray-50`}>
    <span aria-hidden="true" className="h-10 w-1 shrink-0 rounded-full" style={{ background: KIND_META[application.kind]?.color }} />
    <Row title={application.description} urgent={urgent} status={status}
      detail={[KIND_META[application.kind]?.label, CATEGORY_META[application.category]?.label, shortAddress(application.address, application.city)].filter(Boolean).join(' · ')}
      meta={[formatDate(application.created_at || application.date),
        need && current && `принято ${application.accepted_count} из ${application.helpers_needed}`,
        need && current && (application.new_responses ?? 0) > 0 && `новых откликов: ${application.new_responses}`, note]}>
      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
    </Row>
  </Link>;
}

function PeriodTabs({ period, onChange, counts }: { period: Period; onChange: (period: Period) => void; counts: [number, number] }) {
  return <div role="tablist" aria-label="Период" className="inline-flex rounded-md bg-gray-100 p-1 text-sm">
    {([['current', 'Активные', counts[0]], ['history', 'Неактивные', counts[1]]] as const).map(([value, label, count]) =>
      <button key={value} type="button" role="tab" aria-selected={period === value} onClick={() => onChange(value)}
        className={`rounded px-3 py-1.5 font-medium ${period === value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
        {label} <span className="text-gray-500">{count}</span>
      </button>)}
  </div>;
}

/** Shared frame of the three profile tabs: action button first; the Current / History list only once there is anything. */
function Section<T>({ items, isCurrent, action, render }: {
  items: T[] | null;
  isCurrent: (item: T) => boolean;
  action: ReactNode;
  render: (item: T) => ReactNode;
}) {
  const [period, setPeriod] = useState<Period>('current');
  if (items === null) return <p className="text-gray-600">Загрузка…</p>;
  const current = items.filter(isCurrent);
  const history = items.filter(item => !isCurrent(item));
  const shown = period === 'current' ? current : history;
  return <div className="space-y-3">
    <div>{action}</div>
    {items.length > 0 && <>
      <PeriodTabs period={period} onChange={setPeriod} counts={[current.length, history.length]} />
      {shown.length
        ? <ul className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200">{shown.map(render)}</ul>
        : <p className="text-sm text-gray-600">{period === 'current' ? 'Сейчас ничего нет.' : 'Неактивных пока нет.'}</p>}
    </>}
  </div>;
}

/** «Продлить» for a published ad in its last day, «Активировать» for one whose publication ran out. */
function RenewButton({ app }: { app: Application }) {
  const toast = useToast();
  const refresh = useFeed(state => state.refresh);
  const [busy, setBusy] = useState(false);
  const action = expired(app) ? 'restore' : 'extend';
  const run = async () => {
    setBusy(true);
    try {
      await apiClient.authorAction(app.public_id, action);
      toast?.show({ title: action === 'restore' ? 'Объявление снова в ленте на 72 часа' : 'Срок публикации продлён на 72 часа' });
      refresh();
    } catch (error) {
      toast?.show({ title: errorText(error), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return <div className="px-3 pb-3 pl-7 sm:px-4 sm:pl-8">
    <button type="button" disabled={busy} onClick={run}
      className={buttonClassName({ size: 'sm', variant: action === 'restore' ? 'primary' : 'secondary' })}>
      {action === 'restore' ? 'Активировать' : 'Продлить'}
    </button>
  </div>;
}

export function MyAds({ items }: { items: Application[] | null }) {
  return <Section items={items} isCurrent={isCurrentAd}
    action={<Link href="/?create=1" className={buttonClassName({ size: 'sm' })}>Создать объявление</Link>}
    render={app => {
      const status = adStatus(app);
      const left = hoursLeft(app);
      const note = expired(app)
        ? (app.renewable ? 'отклики сохранены' : 'активировать можно после проверки модератором')
        : left !== null && `срок публикации истекает через ${left} ч`;
      return <li key={app.id}>
        <ApplicationRow application={app} note={note}
          status={<Status label={status.label} tone={expired(app) ? 'warning' : REQUEST_TONE[app.status] || 'neutral'} />} />
        {((expired(app) && app.renewable) || left !== null) && <RenewButton app={app} />}
      </li>;
    }} />;
}

export function MyResponses({ items }: { items: ResponseEntry[] | null }) {
  return <Section items={items} isCurrent={isCurrentResponse}
    action={<Link href="/" className={buttonClassName({ size: 'sm' })}>Найти объявления рядом</Link>}
    render={({ response, application }) => <li key={response.id}>
      <ApplicationRow application={application} status={<Status
        label={application.kind === 'offer' ? RESERVATION_STATUS[response.status] : RESPONSE_STATUS[response.status]}
        tone={RESPONSE_TONE[response.status] || 'neutral'} />} />
    </li>} />;
}
