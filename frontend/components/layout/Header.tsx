'use client';

import { apiClient } from '@/lib/api';
import { fullName } from '@/lib/categories';
import { useCreate } from '@/lib/create';
import { useFeed } from '@/lib/feed';
import { loginHref } from '@/lib/links';
import { useNotifications } from '@/lib/notifications';
import { useStore } from '@/lib/store';
import { Bell, Info, LogOut, Plus, Shield, UserCircle } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import AboutPanel from './AboutPanel';
import CitySelect from './CitySelect';
import NotificationsDropdown from './NotificationsDropdown';

/** Desktop: logo, city, «+ Создать», «О проекте», notifications, avatar. Mobile: logo, city, «О проекте». */
export default function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, setUser } = useStore();
  const notifications = useNotifications();
  const startCreate = useCreate(state => state.start);
  const setView = useFeed(state => state.setView);
  const [open, setOpen] = useState<'notifications' | 'menu' | null>(null);
  const [about, setAbout] = useState(false);
  const closeAbout = useCallback(() => setAbout(false), []);
  const [logoutFailed, setLogoutFailed] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const signedIn = Boolean(user?.is_authenticated);

  useEffect(() => { setOpen(null); setAbout(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => { if (!panel.current?.contains(event.target as Node)) setOpen(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(null); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  async function logout() {
    setLogoutFailed(false);
    try { await apiClient.logout(); setUser(null); setOpen(null); router.push('/'); }
    catch { setLogoutFailed(true); }
  }

  function create() {
    if (!signedIn) { router.push(loginHref('/?create=1')); return; }
    startCreate();
  }

  const icon = 'grid h-10 w-10 place-items-center rounded-full text-gray-700 hover:bg-gray-100';
  return <>
  <header className="sticky top-0 z-[900] border-b border-gray-200 bg-white/95 backdrop-blur">
    <nav className="container mx-auto flex h-14 items-center gap-2 px-4 sm:gap-3 md:h-16" aria-label="Основная навигация">
      <Link href="/" aria-label="ASAR — главная" className="shrink-0" onClick={() => { if (pathname === '/') setView(useFeed.getState().view); }}>
        <span className="block h-9 w-[5.5rem] overflow-hidden md:h-10 md:w-24">
          <img src="/ASARlogoo.png" alt="ASAR" className="relative -left-2 -top-[1.85rem] h-[6.5rem] w-[6.5rem] max-w-none md:-top-8 md:h-28 md:w-28" />
        </span>
      </Link>
      <CitySelect className="min-w-0" />
      <button type="button" onClick={create}
        className="ml-1 hidden items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 md:inline-flex">
        <Plus aria-hidden="true" className="h-4 w-4" />Создать
      </button>
      <div className="ml-auto flex shrink-0 items-center gap-1" ref={panel}>
        {user?.isAdmin && <Link href="/admin" aria-label="Модерация" title="Модерация" className={`${icon} ${pathname?.startsWith('/admin') ? 'bg-blue-50 text-blue-700' : ''}`}>
          <Shield aria-hidden="true" className="h-5 w-5" />
        </Link>}
        <button type="button" aria-label="О проекте" title="О проекте" aria-expanded={about} aria-haspopup="dialog"
          onClick={() => { setOpen(null); setAbout(value => !value); }}
          className={`${icon} transition-colors ${about || pathname === '/about' ? 'bg-blue-50 text-blue-700' : ''}`}>
          <Info aria-hidden="true" className="h-5 w-5" />
        </button>
        {signedIn && <div className="relative hidden md:block">
          <button type="button" aria-label="Уведомления" title="Уведомления" aria-expanded={open === 'notifications'}
            onClick={() => setOpen(open === 'notifications' ? null : 'notifications')} className={`${icon} relative`}>
            <Bell aria-hidden="true" className="h-5 w-5" />
            {notifications.unread > 0 && <span className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-xs font-semibold text-white">
              {notifications.unread > 9 ? '9+' : notifications.unread}</span>}
          </button>
          {open === 'notifications' && <NotificationsDropdown onClose={() => setOpen(null)} />}
        </div>}
        {signedIn && user ? <div className="relative hidden md:block">
          <button type="button" aria-label="Меню профиля" aria-expanded={open === 'menu'} onClick={() => setOpen(open === 'menu' ? null : 'menu')}
            className="ml-1 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <AvatarImage src={user.avatar} name={fullName(user) || user.first_name} />
          </button>
          {open === 'menu' && <div className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-xl border bg-white py-1 shadow-lg">
            <p className="truncate px-4 py-2 text-sm font-semibold text-gray-900">{fullName(user) || user.first_name}</p>
            <Link href="/profile" className="flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
              <UserCircle aria-hidden="true" className="h-4 w-4" />Профиль
            </Link>
            {user.isAdmin && <Link href="/admin" className="flex items-center gap-2 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50">
              <Shield aria-hidden="true" className="h-4 w-4" />Модерация
            </Link>}
            <button type="button" onClick={logout} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-50">
              <LogOut aria-hidden="true" className="h-4 w-4" />Выйти
            </button>
            {logoutFailed && <p role="alert" className="px-4 pb-2 text-sm text-red-700">Не удалось выйти. Попробуйте ещё раз.</p>}
          </div>}
        </div> : <Link href={loginHref(pathname || '/')} className="ml-1 hidden rounded-full border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50 md:inline-flex">Войти</Link>}
      </div>
    </nav>
  </header>
  <AboutPanel open={about} onClose={closeAbout} />
  </>;
}

/** The avatar picture without the enlarge-on-click behaviour of the profile avatar. */
export function AvatarImage({ src, name, className = 'h-9 w-9 text-sm' }: { src?: string | null; name: string; className?: string }) {
  if (!src) return <span className={`grid shrink-0 place-items-center rounded-full bg-blue-100 font-bold text-blue-700 ${className}`}>{(name || '?')[0]}</span>;
  return <img src={`/api/uploads/${src}`} alt="" className={`shrink-0 rounded-full border object-cover ${className}`} />;
}

