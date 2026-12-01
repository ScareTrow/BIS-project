'use client';

import { useCreate } from '@/lib/create';
import { useFeed } from '@/lib/feed';
import { loginHref } from '@/lib/links';
import { useNotifications } from '@/lib/notifications';
import { useStore } from '@/lib/store';
import { Bell, LayoutList, LogIn, Map as MapIcon, Plus, UserCircle } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

/** Mobile navigation: Лента, Уведомления, Создать, Карта, Профиль. */
export default function BottomNav() {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const { user } = useStore();
  const unread = useNotifications(state => state.unread);
  const { view, setView } = useFeed();
  const startCreate = useCreate(state => state.start);
  const signedIn = Boolean(user?.is_authenticated);
  const home = pathname === '/';

  const item = (active: boolean) =>
    `relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium ${active ? 'text-primary' : 'text-gray-500'}`;
  const go = (next: 'list' | 'map') => { setView(next); if (!home) router.push('/'); };

  return <nav aria-label="Нижняя навигация" className="fixed inset-x-0 bottom-0 z-[950] border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
    <div className="mx-auto flex h-16 max-w-lg items-stretch">
      <button type="button" className={item(home && view === 'list')} aria-current={home && view === 'list' ? 'page' : undefined} onClick={() => go('list')}>
        <LayoutList aria-hidden="true" className="h-6 w-6" />Лента
      </button>
      {signedIn
        ? <Link href="/notifications" className={item(pathname === '/notifications')} aria-current={pathname === '/notifications' ? 'page' : undefined}>
            <span className="relative">
              <Bell aria-hidden="true" className="h-6 w-6" />
              {unread > 0 && <span className="absolute -right-2 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
            </span>
            Уведомления
          </Link>
        : <Link href={loginHref('/notifications')} className={item(false)}><Bell aria-hidden="true" className="h-6 w-6" />Уведомления</Link>}
      <div className="flex flex-1 items-center justify-center">
        <button type="button" aria-label="Создать объявление" onClick={() => signedIn ? startCreate() : router.push(loginHref('/?create=1'))}
          className="-mt-5 grid h-14 w-14 place-items-center rounded-full bg-primary text-white shadow-lg ring-4 ring-white hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-primary">
          <Plus aria-hidden="true" className="h-7 w-7" strokeWidth={2.5} />
        </button>
      </div>
      <button type="button" className={item(home && view === 'map')} aria-current={home && view === 'map' ? 'page' : undefined} onClick={() => go('map')}>
        <MapIcon aria-hidden="true" className="h-6 w-6" />Карта
      </button>
      {signedIn
        ? <Link href="/profile" className={item(pathname.startsWith('/profile'))} aria-current={pathname.startsWith('/profile') ? 'page' : undefined}>
            <UserCircle aria-hidden="true" className="h-6 w-6" />Профиль
          </Link>
        : <Link href={loginHref(pathname)} className={item(pathname === '/login')}><LogIn aria-hidden="true" className="h-6 w-6" />Войти</Link>}
    </div>
  </nav>;
}
