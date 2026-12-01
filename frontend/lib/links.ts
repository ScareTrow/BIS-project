'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

/** Where to send a guest: login, then back to the ad or action they started from. */
export function loginHref(next: string) {
  return `/login?next=${encodeURIComponent(next)}`;
}

/** Open and close an ad over the current page (?ad=…); the page itself, its filters and scroll stay. */
export function useAdParam() {
  const router = useRouter();
  const pathname = usePathname() || '/';
  const params = useSearchParams();
  const ad = params?.get('ad') || null;
  const withAd = useCallback((ref: string | null) => {
    const next = new URLSearchParams(params?.toString() || '');
    if (ref) next.set('ad', ref); else next.delete('ad');
    const query = next.toString();
    return pathname + (query ? `?${query}` : '');
  }, [params, pathname]);
  const open = useCallback((ref: string) => router.push(withAd(ref), { scroll: false }), [router, withAd]);
  const close = useCallback(() => router.replace(withAd(null), { scroll: false }), [router, withAd]);
  return { ad, open, close, href: withAd };
}
