'use client';

import { Ban } from 'lucide-react';
import type { User } from '@/lib/api';
import { useStore } from '@/lib/store';

export function blockText(blocked: NonNullable<User['blocked']>) {
  const until = blocked.until ? `до ${new Date(blocked.until).toLocaleDateString('ru-RU')}` : 'бессрочно';
  return `Ваш аккаунт заблокирован ${until}.`;
}

/** Shown to a blocked account: it can browse and close its own ads, but not post, respond, rate or complain. */
export function BlockedNotice({ compact = false }: { compact?: boolean }) {
  const blocked = useStore(state => state.user?.blocked);
  if (!blocked) return null;
  return <div role="alert" className={`flex gap-3 rounded-xl border border-red-200 bg-red-50 text-red-900 ${compact ? 'px-3 py-2 text-sm' : 'px-4 py-3'}`}>
    <Ban aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
    <div>
      <p className="font-semibold">{blockText(blocked)}</p>
      {blocked.reason && <p>Причина: {blocked.reason}</p>}
      {!compact && <p className="text-sm">Пока блокировка действует, нельзя создавать объявления, откликаться, оставлять отзывы и жалобы.</p>}
    </div>
  </div>;
}

export default function BlockedBanner() {
  const blocked = useStore(state => state.user?.blocked);
  if (!blocked) return null;
  return <div className="mx-auto max-w-6xl px-4 pt-3"><BlockedNotice /></div>;
}
