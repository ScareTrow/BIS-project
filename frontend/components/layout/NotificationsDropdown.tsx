'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck } from 'lucide-react';
import type { Notification } from '@/lib/api';
import { formatDate } from '@/lib/categories';

export default function NotificationsDropdown({ notifications, onClose, onMarkRead, onMarkAllRead }: {
  notifications: Notification[];
  onClose: () => void;
  onMarkRead: (id: number) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}) {
  const [error, setError] = useState(false);
  const mark = (action: () => Promise<void>) => { setError(false); void action().catch(() => setError(true)); };
  return <section aria-label="Уведомления" className="absolute -right-12 z-50 mt-2 flex max-h-96 w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border bg-white shadow-sm sm:right-0">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
      <h3 className="font-semibold text-gray-900">Уведомления</h3>
      <button type="button" onClick={() => mark(onMarkAllRead)} disabled={!notifications.some(item => !item.is_read)}
        className="inline-flex items-center gap-2 text-sm text-primary hover:underline disabled:text-gray-500">
        <CheckCheck aria-hidden="true" className="h-4 w-4" />Прочитать все
      </button>
    </div>
    {error && <p role="alert" className="px-4 py-2 text-sm text-danger-dark">Не удалось обновить уведомления</p>}
    <ul className="divide-y overflow-y-auto">
      {!notifications.length && <li className="p-6 text-center text-gray-600">Уведомлений пока нет</li>}
      {notifications.map(item => {
        const content = <>
          <Bell aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{item.title}</span>
            <span className="mt-1 block whitespace-pre-line break-words text-sm text-gray-600">{item.message}</span>
            <time dateTime={item.created_at} className="mt-1 block text-xs text-gray-600">{formatDate(item.created_at)}</time>
          </span>
        </>;
        const classes = 'flex w-full items-start gap-3 p-4 text-left hover:bg-gray-50';
        const read = () => { if (!item.is_read) mark(() => onMarkRead(item.id)); };
        return <li key={item.id} className={!item.is_read ? 'bg-primary-light' : ''}>
          {item.application_ref
            ? <Link href={`/applications/${item.application_ref}`} className={classes} onClick={() => { read(); onClose(); }}>{content}</Link>
            : <button type="button" className={classes} onClick={read}>{content}</button>}
        </li>;
      })}
    </ul>
  </section>;
}
