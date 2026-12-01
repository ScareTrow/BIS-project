'use client';

import NotificationList from '@/components/layout/NotificationList';
import { useStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function NotificationsPage() {
  const router = useRouter();
  const { user, authLoading } = useStore();
  useEffect(() => {
    if (!authLoading && !user?.is_authenticated) router.replace('/login?next=%2Fnotifications');
  }, [authLoading, user?.is_authenticated, router]);
  if (authLoading || !user?.is_authenticated) return <p className="container mx-auto p-6">Загрузка…</p>;
  return <div className="mx-auto max-w-2xl px-0 sm:px-4 sm:py-6">
    <section className="flex flex-col overflow-hidden bg-white sm:rounded-xl sm:border">
      <NotificationList />
    </section>
  </div>;
}
