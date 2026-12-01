'use client';

import { apiClient } from '@/lib/api';
import { formatDate } from '@/lib/categories';
import { useNotifications } from '@/lib/notifications';
import { Bell, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

export default function NotificationList({ onNavigate }: { onNavigate?: () => void }) {
  const { items, reload, loaded } = useNotifications();
  const [error, setError] = useState(false);
  const mark = (action: () => Promise<unknown>) => {
    setError(false);
    void action().then(reload).catch(() => setError(true));
  };
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
      <h2 className="font-semibold text-gray-900">Уведомления</h2>
      <button type="button" onClick={() => mark(apiClient.markAllNotificationsRead)} disabled={!items.some(item => !item.is_read)}
        className="inline-flex items-center gap-2 text-sm text-primary hover:underline disabled:text-gray-400 disabled:no-underline">
        <CheckCheck aria-hidden="true" className="h-4 w-4" />Прочитать все
      </button>
    </div>
    {error && <p role="alert" className="px-4 py-2 text-sm text-danger-dark">Не удалось обновить уведомления</p>}
    <ul className="divide-y overflow-y-auto">
      {loaded && !items.length && <li className="p-6 text-center text-gray-600">Уведомлений пока нет</li>}
      {!loaded && <li className="p-6 text-center text-gray-600">Загрузка…</li>}
      {items.map(item => {
        const content = <>
          <Bell aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{item.title}</span>
            <span className="mt-1 block whitespace-pre-line break-words text-sm text-gray-600">{item.message}</span>
            <time dateTime={item.created_at} className="mt-1 block text-xs text-gray-500">{formatDate(item.created_at)}</time>
          </span>
        </>;
        const classes = 'flex w-full items-start gap-3 p-4 text-left hover:bg-gray-50';
        const read = () => { if (!item.is_read) mark(() => apiClient.markNotificationRead(item.id)); };
        return <li key={item.id} className={!item.is_read ? 'bg-primary-light' : ''}>
          {item.application_ref
            ? <Link href={`/?ad=${item.application_ref}`} scroll={false} className={classes} onClick={() => { read(); onNavigate?.(); }}>{content}</Link>
            : <button type="button" className={classes} onClick={read}>{content}</button>}
        </li>;
      })}
    </ul>
  </>;
}
