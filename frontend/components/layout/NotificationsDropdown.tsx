'use client';

import NotificationList from './NotificationList';

export default function NotificationsDropdown({ onClose }: { onClose: () => void }) {
  return <section aria-label="Уведомления" className="absolute right-0 z-50 mt-2 flex max-h-[28rem] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border bg-white shadow-lg">
    <NotificationList onNavigate={onClose} />
  </section>;
}
