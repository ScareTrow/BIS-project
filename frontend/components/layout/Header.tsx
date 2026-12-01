'use client';

import { apiClient, Notification } from '@/lib/api';
import { useStore } from '@/lib/store';
import { Bell, Home, Info, LogIn, LogOut, Menu, Shield, UserCircle, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import NotificationsDropdown from './NotificationsDropdown';
import { useToast } from '@/components/ui/Toast';

export default function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, setUser } = useStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const showToast = useToast()?.show;
  const seen = useRef<Set<number> | null>(null);
  const navigation = useRef(router);
  navigation.current = router;

  const loadNotifications = useCallback(async () => {
    try {
      const data = await apiClient.getNotifications();
      if (seen.current) {
        for (const item of data.notifications.slice().reverse()) {
          if (!item.is_read && !seen.current.has(item.id)) {
            showToast?.({ id: `notification-${item.id}`, title: item.title, message: item.message,
              onClick: item.application_ref ? () => navigation.current.push(`/applications/${item.application_ref}`) : undefined });
          }
          seen.current.add(item.id);
        }
      } else {
        seen.current = new Set(data.notifications.map(item => item.id));
      }
      setNotifications(data.notifications);
      setUnreadCount(data.unread_count);
    } catch { /* the bell simply stays as it was */ }
  }, [showToast]);

  useEffect(() => {
    seen.current = null;
    setNotifications([]);
    setUnreadCount(0);
    if (!user?.is_authenticated) return;
    const refresh = () => { if (!document.hidden) void loadNotifications(); };
    refresh();
    const interval = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refresh); };
  }, [user?.is_authenticated, user?.id, loadNotifications]);

  useEffect(() => { setMenuOpen(false); setShowNotifications(false); }, [pathname]);
  useEffect(() => {
    if (!showNotifications) return;
    const outside = (event: MouseEvent) => {
      if (!notificationsRef.current?.contains(event.target as Node)) setShowNotifications(false);
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [showNotifications]);

  const links = [
    { href: '/', label: 'Карта и заявки', icon: Home },
    user?.is_authenticated
      ? { href: '/profile', label: 'Профиль', icon: UserCircle }
      : { href: '/login', label: 'Войти', icon: LogIn },
    ...(user?.isAdmin ? [{ href: '/admin', label: 'Модерация', icon: Shield }] : []),
  ];
  const active = (href: string) => pathname === href || (href !== '/' && pathname?.startsWith(href + '/'));

  async function logout() {
    setLogoutFailed(false);
    try { await apiClient.logout(); setUser(null); router.push('/'); }
    catch { setLogoutFailed(true); }
  }

  const nav = <>
    {links.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-current={active(href) ? 'page' : undefined}
      className={'flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2.5 text-sm hover:bg-blue-50 hover:text-blue-700 ' +
        (active(href) ? 'bg-blue-50 font-semibold text-blue-700' : 'text-gray-700')}>
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />{label}
    </Link>)}
    {user?.is_authenticated && <button type="button" onClick={logout}
      className="flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-2.5 text-left text-sm text-gray-700 hover:bg-blue-50">
      <LogOut aria-hidden="true" className="h-4 w-4 shrink-0" />Выйти
    </button>}
  </>;

  return <header className="relative z-50 border-b border-gray-200 bg-white shadow-sm">
    <nav className="container mx-auto px-4" aria-label="Основная навигация">
      <div className="flex min-w-0 items-center justify-between gap-3 py-3">
        <Link href="/" aria-label="ASAR — главная" className="shrink-0">
          <span className="block h-10 w-24 overflow-hidden">
            <img src="/ASARlogoo.png" alt="ASAR" className="relative -left-2 -top-8 h-28 w-28 max-w-none" />
          </span>
        </Link>
        <div className="hidden items-center gap-1 md:flex">{nav}</div>
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/about" aria-label="О проекте" title="О проекте" aria-current={active('/about') ? 'page' : undefined}
            className={`rounded-md p-2 hover:bg-blue-50 ${active('/about') ? 'bg-blue-50 text-blue-700' : 'text-gray-700'}`}>
            <Info className="h-5 w-5" aria-hidden="true" />
          </Link>
          {user?.is_authenticated && <div className="relative" ref={notificationsRef}>
            <button type="button" aria-label="Уведомления" aria-expanded={showNotifications}
              onClick={() => setShowNotifications(!showNotifications)} className="relative rounded-md p-2 text-gray-700 hover:bg-blue-50">
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-xs text-white">{unreadCount > 9 ? '9+' : unreadCount}</span>}
            </button>
            {showNotifications && <NotificationsDropdown notifications={notifications} onClose={() => setShowNotifications(false)}
              onMarkRead={async id => { await apiClient.markNotificationRead(id); await loadNotifications(); }}
              onMarkAllRead={async () => { await apiClient.markAllNotificationsRead(); await loadNotifications(); }} />}
          </div>}
          <button type="button" aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'} aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)} className="rounded-md p-2 text-gray-700 hover:bg-blue-50 md:hidden">
            {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>
      {menuOpen && <div className="grid gap-1 border-t border-gray-100 py-3 md:hidden">{nav}</div>}
      {logoutFailed && <p role="alert" className="pb-3 text-sm text-red-700">Не удалось выйти. Попробуйте ещё раз.</p>}
    </nav>
  </header>;
}
