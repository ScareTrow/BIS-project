'use client';

import { ADMIN_COUNTS_EVENT } from '@/components/admin/admin';
import { apiClient } from '@/lib/api';
import { useStore } from '@/lib/store';
import { ClipboardCheck, ClipboardList, Shield, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';

const NAV = [
  { href: '/admin', label: 'Очередь проверки', icon: ClipboardCheck, exact: true },
  { href: '/admin/applications', label: 'Все объявления', icon: ClipboardList },
  { href: '/admin/users', label: 'Пользователи', icon: Users },
];

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '';
  const { user } = useStore();
  const [queue, setQueue] = useState(0);
  const [reported, setReported] = useState(0);

  useEffect(() => {
    if (!user?.isAdmin) return;
    let active = true;
    const load = () => apiClient.adminCounts().then(data => { if (active) { setQueue(data.pending + data.unreviewed_urgent); setReported(data.reported || 0); } }).catch(() => {});
    void load();
    window.addEventListener(ADMIN_COUNTS_EVENT, load);
    return () => { active = false; window.removeEventListener(ADMIN_COUNTS_EVENT, load); };
  }, [user?.isAdmin]);

  if (!user?.isAdmin) return <>{children}</>;
  return <div className="min-h-screen bg-gray-50">
    <div className="sticky top-0 z-30 border-b border-gray-200 bg-white">
      <div className="container mx-auto px-4">
        <div className="flex items-center gap-2 pt-3 text-sm text-gray-500">
          <Shield className="h-4 w-4 text-purple-600" />{user.is_super_admin ? 'Администратор' : 'Модератор'}
        </div>
        <nav aria-label="Разделы модерации" className="-mb-px flex gap-1 overflow-x-auto">
          {NAV.map(({ href, label, icon: Icon, exact }) => {
            const active = exact ? pathname === href : pathname.startsWith(href);
            return <Link key={href} href={href} aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium ${active ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-600 hover:text-gray-900'}`}>
              <Icon className="h-4 w-4" />{label}
              {exact && queue > 0 && <span className="rounded-full bg-yellow-500 px-2 py-0.5 text-xs font-bold text-white">{queue}</span>}
              {href === '/admin/applications' && reported > 0 && <span title="Объявления с жалобами" className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">{reported}</span>}
            </Link>;
          })}
        </nav>
      </div>
    </div>
    <div className="container mx-auto px-4 py-6">{children}</div>
  </div>;
}
