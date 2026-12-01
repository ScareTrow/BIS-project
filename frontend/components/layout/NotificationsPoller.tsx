'use client';

import { useToast } from '@/components/ui/Toast';
import { apiClient } from '@/lib/api';
import { useNotifications } from '@/lib/notifications';
import { useStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

/** Loads notifications every 30 s for the bell, the mobile badge and the notifications page; toasts new ones. */
export default function NotificationsPoller() {
  const user = useStore(state => state.user);
  const { set, setReload } = useNotifications();
  const showToast = useToast()?.show;
  const router = useRouter();
  const navigation = useRef(router);
  navigation.current = router;
  const seen = useRef<Set<number> | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiClient.getNotifications();
      if (seen.current) {
        for (const item of data.notifications.slice().reverse()) {
          if (!item.is_read && !seen.current.has(item.id)) {
            showToast?.({ id: `notification-${item.id}`, title: item.title, message: item.message,
              onClick: item.application_ref ? () => navigation.current.push(`/?ad=${item.application_ref}`, { scroll: false }) : undefined });
          }
          seen.current.add(item.id);
        }
      } else {
        seen.current = new Set(data.notifications.map(item => item.id));
      }
      set({ items: data.notifications, unread: data.unread_count, loaded: true });
    } catch { /* keep what is shown */ }
  }, [set, showToast]);

  useEffect(() => {
    seen.current = null;
    set({ items: [], unread: 0, loaded: false });
    if (!user?.is_authenticated) return;
    setReload(load);
    const refresh = () => { if (!document.hidden) void load(); };
    refresh();
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refresh); };
  }, [user?.is_authenticated, user?.id, load, set, setReload]);
  return null;
}
