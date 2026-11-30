'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import ResourceDetails from '@/components/home/ResourceDetails';
import { InlineConfirm } from '@/components/ui/ActionFeedback';
import { buttonClassName } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import type { Application, RequestStatus, Resource, ResponseStatus } from '@/lib/api';
import { CATEGORY_META, formatDate, REQUEST_STATUS, RESPONSE_STATUS } from '@/lib/categories';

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
  pending: 'warning', open: 'neutral', completed: 'success', rejected: 'danger', cancelled: 'neutral',
};
const RESPONSE_TONE: Record<ResponseStatus, Tone> = {
  pending: 'warning', accepted: 'info', completed: 'success', declined: 'neutral', withdrawn: 'neutral', cancelled: 'neutral',
};

const isCurrentRequest = (status: RequestStatus) => status === 'pending' || status === 'open';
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

function ApplicationRow({ application, status }: { application: Application; status: ReactNode }) {
  const current = isCurrentRequest(application.status);
  const urgent = current ? (application.is_sos ? 'SOS' : application.priority === 'high' ? 'Срочно' : '') : '';
  return <Link href={`/applications/${application.public_id}`} className={`${ROW} hover:bg-gray-50`}>
    <Row title={application.description} urgent={urgent} status={status}
      detail={[CATEGORY_META[application.category]?.label, shortAddress(application.address, application.city)].filter(Boolean).join(' · ')}
      meta={[formatDate(application.date), application.accepted_count > 0 && `помогают: ${application.accepted_count}`]}>
      <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
    </Row>
  </Link>;
}

function PeriodTabs({ period, onChange, counts }: { period: Period; onChange: (period: Period) => void; counts: [number, number] }) {
  return <div role="tablist" aria-label="Период" className="inline-flex rounded-md bg-gray-100 p-1 text-sm">
    {([['current', 'Текущие', counts[0]], ['history', 'История', counts[1]]] as const).map(([value, label, count]) =>
      <button key={value} type="button" role="tab" aria-selected={period === value} onClick={() => onChange(value)}
        className={`rounded px-3 py-1.5 font-medium ${period === value ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
        {label} <span className="text-gray-500">{count}</span>
      </button>)}
  </div>;
}

/** Shared frame of the three profile tabs: Current / History switch, optional action, compact list. */
function Section<T>({ items, isCurrent, action, empty, render }: {
  items: T[] | null;
  isCurrent: (item: T) => boolean;
  action?: ReactNode;
  empty?: ReactNode;
  render: (item: T) => ReactNode;
}) {
  const [period, setPeriod] = useState<Period>('current');
  if (items === null) return <p className="text-gray-600">Загрузка…</p>;
  const current = items.filter(isCurrent);
  const history = items.filter(item => !isCurrent(item));
  const shown = period === 'current' ? current : history;
  // An empty "current" list already links to the same action in its text.
  const showAction = !(period === 'current' && !shown.length && empty);
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <PeriodTabs period={period} onChange={setPeriod} counts={[current.length, history.length]} />
      {showAction && action}
    </div>
    {shown.length
      ? <ul className="divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200">{shown.map(render)}</ul>
      : period === 'current' ? empty : <p className="text-sm text-gray-600">История пока пуста.</p>}
  </div>;
}

export function MyRequests({ items }: { items: Application[] | null }) {
  return <Section items={items} isCurrent={app => isCurrentRequest(app.status)}
    action={<Link href="/applications/new" className={buttonClassName({ size: 'sm' })}>Создать заявку</Link>}
    empty={<p className="text-gray-600">Заявок пока нет. <Link href="/applications/new" className="text-primary underline">Создать заявку</Link></p>}
    render={app => <li key={app.id}>
      <ApplicationRow application={app} status={<Status label={REQUEST_STATUS[app.status]?.label || app.status} tone={REQUEST_TONE[app.status] || 'neutral'} />} />
    </li>} />;
}

export function MyResponses({ items }: { items: ResponseEntry[] | null }) {
  return <Section items={items} isCurrent={isCurrentResponse}
    empty={<p className="text-gray-600">Вы ещё не откликались. <Link href="/" className="text-primary underline">Найти заявки рядом</Link></p>}
    render={({ response, application }) => <li key={response.id}>
      <ApplicationRow application={application} status={<Status label={RESPONSE_STATUS[response.status]} tone={RESPONSE_TONE[response.status] || 'neutral'} />} />
    </li>} />;
}

export function MyResources({ items, action, onRemove }: { items: Resource[] | null; action: ReactNode; onRemove: (id: number) => Promise<unknown> }) {
  const [open, setOpen] = useState<Resource | null>(null);
  const status = (resource: Resource) => resource.status === 'active'
    ? <Status label="На карте" tone="neutral" />
    : resource.status === 'taken_down' ? <Status label="Снято модератором" tone="danger" /> : <Status label="Снято вами" tone="neutral" />;
  return <>
    <Section items={items} isCurrent={resource => resource.status === 'active'} action={action}
      render={resource => <li key={resource.id}>
        <button type="button" onClick={() => setOpen(resource)} className={`${ROW} w-full text-left hover:bg-gray-50`}>
          <Row title={resource.name} status={status(resource)}
            detail={[CATEGORY_META[resource.category]?.label, shortAddress(resource.address, resource.city)].filter(Boolean).join(' · ')}
            meta={[formatDate(resource.created_at)]}>
            <ChevronRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
          </Row>
        </button>
      </li>} />
    {open && <Modal title="Ресурс" onClose={() => setOpen(null)}>
      <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
        {CATEGORY_META[open.category]?.label} · {status(open)}
      </div>
      {open.status === 'taken_down' && open.removal_reason && <p className="text-sm text-red-800">Причина: {open.removal_reason}</p>}
      <ResourceDetails resource={open} />
      {open.status === 'active' && <InlineConfirm prompt="Снять объявление с карты?"
        onConfirm={() => onRemove(open.id).then(() => setOpen(null))}>Снять с карты</InlineConfirm>}
    </Modal>}
  </>;
}
