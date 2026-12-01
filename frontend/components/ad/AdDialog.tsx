'use client';

import { Sheet } from '@/components/ui/Sheet';
import { apiClient, type Application } from '@/lib/api';
import { useAdParam } from '@/lib/links';
import { useStore } from '@/lib/store';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { AdBody, AdFooter, AdHeader, useAdRunner } from './AdDetails';

/** Any page can show an ad over itself with ?ad=<id>: the feed, the map, the profile, notifications. */
export default function AdDialog() {
  return <Suspense><AdDialogInner /></Suspense>;
}

function AdDialogInner() {
  const { ad: ref, close } = useAdParam();
  if (!ref) return null;
  return <AdWindow key={ref} reference={ref} onClose={close} />;
}

function AdWindow({ reference, onClose }: { reference: string; onClose: () => void }) {
  const { user, authLoading } = useStore();
  const [ad, setAd] = useState<Application | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    apiClient.getApplication(reference).then(data => { setAd(data); setMissing(false); })
      .catch(error => { if (error?.response?.status === 404) setMissing(true); else setFailed(true); });
  }, [reference]);
  useEffect(() => { if (!authLoading) load(); }, [authLoading, load, user?.id]);
  const { run, busy, message } = useAdRunner(setAd, load);

  if (missing) return <Sheet title="Объявление" onClose={onClose} className="md:max-w-md">
    <div className="space-y-4 py-8 text-center">
      <p className="text-lg font-semibold text-gray-900">Объявление больше недоступно</p>
      <p className="text-sm text-gray-600">Его уже закрыли, забронировали или ещё не опубликовали.</p>
      <button type="button" onClick={onClose} className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white">Вернуться к объявлениям</button>
    </div>
  </Sheet>;
  if (!ad && failed) return <Sheet title="Объявление" onClose={onClose} className="md:max-w-md">
    <div className="space-y-4 py-8 text-center">
      <p className="text-lg font-semibold text-gray-900">{navigator.onLine ? 'Не удалось загрузить объявление' : 'Нет подключения к интернету'}</p>
      <button type="button" onClick={load} className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white">Повторить</button>
    </div>
  </Sheet>;
  if (!ad) return <Sheet title="Объявление" onClose={onClose}>
    <div aria-busy="true" className="space-y-4">
      <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-gray-200" />
      <div className="h-4 w-3/4 animate-pulse rounded bg-gray-200" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-gray-200" />
    </div>
  </Sheet>;
  const footer = <AdFooter ad={ad} run={run} busy={busy} />;
  return <Sheet onClose={onClose} header={<AdHeader ad={ad} />} footer={hasFooter(ad, user) ? footer : undefined}>
    <AdBody ad={ad} run={run} busy={busy} message={message} />
  </Sheet>;
}

function hasFooter(ad: Application, user: { is_authenticated?: boolean } | null) {
  if (ad.is_own) return false;
  if (!user?.is_authenticated) return ad.status === 'open' && !ad.hidden;
  return Boolean(ad.actions?.includes(ad.kind === 'need' ? 'respond' : 'reserve'));
}
