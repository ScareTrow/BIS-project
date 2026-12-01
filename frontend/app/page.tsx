'use client';

import AdCard, { AdCardSkeleton } from '@/components/ad/AdCard';
import { CategoryBar, FiltersButton, KindSwitch, ViewToggle } from '@/components/feed/FeedControls';
import FiltersPanel from '@/components/feed/FiltersPanel';
import MapPane from '@/components/feed/MapPane';
import { apiClient, type Application } from '@/lib/api';
import { CITIES } from '@/lib/categories';
import { useCreate } from '@/lib/create';
import { DEFAULT_FILTERS, useFeed } from '@/lib/feed';
import { distanceMeters } from '@/lib/geo';
import { getCityByName, nearestCity } from '@/lib/kazakhstanCities';
import { loginHref, useAdParam } from '@/lib/links';
import { useNearby } from '@/lib/nearby';
import { useStore } from '@/lib/store';
import { SearchX, WifiOff } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';

const PAGE = 24;

export default function HomePage() {
  return <Suspense><Home /></Suspense>;
}

type Load = 'loading' | 'ready' | 'error';

function Home() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, authLoading } = useStore();
  const feed = useFeed();
  const { city, category, kind, filters, view, revision, hydrated } = feed;
  const { position } = useNearby();
  const picking = useCreate(state => state.picking);
  const startCreate = useCreate(state => state.start);
  const { href, open } = useAdParam();
  const [items, setItems] = useState<Application[]>([]);
  const [load, setLoad] = useState<Load>('loading');
  const [offline, setOffline] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => { feed.hydrate(); }, [feed]);

  // The first visit opens on the profile city, else the city the user is in. A chosen city is kept.
  useEffect(() => {
    if (authLoading || !hydrated || useFeed.getState().cityChosen) return;
    if (user?.city && CITIES.includes(user.city)) { feed.setCity(user.city, false); return; }
    const near = position && nearestCity(position[0], position[1]);
    if (near && CITIES.includes(near.name)) feed.setCity(near.name, false);
  }, [authLoading, hydrated, user?.city, position, feed]);

  // Links: ?create=1|need|offer opens the form (after login for guests); ?tab=resources is the old offers tab.
  useEffect(() => {
    const create = params.get('create');
    const tab = params.get('tab');
    if (tab === 'resources') { feed.setKind('offer'); router.replace('/', { scroll: false }); }
    if (!create || authLoading) return;
    if (!user?.is_authenticated) { router.replace(loginHref('/?create=1')); return; }
    startCreate(create === 'need' || create === 'offer' ? create : null);
    router.replace('/', { scroll: false });
  }, [params, authLoading, user?.is_authenticated, startCreate, router, feed]);

  // One list for the feed and the map: it does not depend on the map position or the sort order.
  useEffect(() => {
    if (authLoading || !hydrated) return;
    const controller = new AbortController();
    setLoad(current => current === 'ready' && items.length ? 'ready' : 'loading');
    apiClient.getApplications({
      city: city === 'all' ? undefined : city, category: category === 'all' ? undefined : category,
      kind: kind === 'all' ? undefined : kind, urgent: filters.urgentOnly, limit: 1000,
    }, controller.signal).then(data => {
      setItems(data.items);
      setLoad('ready');
      setShown(PAGE);
    }).catch(() => { if (!controller.signal.aborted) setLoad('error'); });
    return () => controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, hydrated, city, category, kind, filters.urgentOnly, revision, reloadKey, user?.id]);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    const online = () => { setOffline(false); setReloadKey(value => value + 1); };
    update();
    window.addEventListener('offline', update);
    window.addEventListener('online', online);
    return () => { window.removeEventListener('offline', update); window.removeEventListener('online', online); };
  }, []);

  const distances = useMemo(() => {
    const result = new Map<number, number>();
    if (position && user?.is_authenticated) for (const ad of items) result.set(ad.id, distanceMeters(position, [ad.latitude, ad.longitude]));
    return result;
  }, [items, position, user?.is_authenticated]);

  // Distance filter: map and list. Sort: list only.
  const visible = useMemo(() => filters.radius && distances.size
    ? items.filter(ad => (distances.get(ad.id) ?? Infinity) <= filters.radius * 1000) : items, [items, distances, filters.radius]);
  const sorted = useMemo(() => {
    const list = visible.slice();
    if (filters.sort === 'near' && distances.size) list.sort((a, b) => (distances.get(a.id) ?? 0) - (distances.get(b.id) ?? 0));
    else if (filters.sort === 'old') list.sort((a, b) => a.date.localeCompare(b.date));
    else list.sort((a, b) => b.date.localeCompare(a.date));
    return list;
  }, [visible, filters.sort, distances]);

  const filtered = category !== 'all' || kind !== 'all' || (Object.keys(DEFAULT_FILTERS) as (keyof typeof DEFAULT_FILTERS)[]).some(key => filters[key] !== DEFAULT_FILTERS[key]);
  const resetFilters = () => { feed.setCategory('all'); feed.setKind('all'); feed.setFilters(DEFAULT_FILTERS); };
  const create = () => user?.is_authenticated ? startCreate() : router.push(loginHref('/?create=1'));
  const mapMode = picking || view === 'map';

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = sentinel.current;
    if (!element || mapMode || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting) setShown(current => current + PAGE);
    }, { rootMargin: '600px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [mapMode, sorted.length]);

  const cityPoint = city === 'all' ? null : getCityByName(city);
  const openAd = useCallback((ad: Application) => open(ad.public_id), [open]);

  return <div className="container mx-auto px-4 pt-3 md:pt-5">
    {!picking && <div className="space-y-3">
      <CategoryBar />
      <div className="flex items-center gap-2">
        <div className="-mx-1 min-w-0 flex-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"><KindSwitch /></div>
        <div className="relative shrink-0">
          <FiltersButton expanded={showFilters} onClick={() => setShowFilters(value => !value)} />
          {showFilters && <FiltersPanel onClose={() => setShowFilters(false)} />}
        </div>
        <ViewToggle />
      </div>
    </div>}

    {offline && <p role="status" className="mt-3 flex items-center gap-2 rounded-lg bg-gray-900 px-3 py-2 text-sm text-white">
      <WifiOff aria-hidden="true" className="h-4 w-4" />Нет подключения к интернету. Показываем то, что уже загружено.
    </p>}
    {load === 'error' && !offline && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">
      Не удалось обновить объявления.{' '}
      <button type="button" className="font-semibold underline" onClick={() => setReloadKey(value => value + 1)}>Повторить</button>
    </p>}

    {mapMode
      ? <div className="mt-3 h-[calc(100dvh-14.5rem)] min-h-[320px] md:h-[calc(100dvh-12.5rem)]" style={picking ? { height: 'calc(100dvh - 9rem)' } : undefined}>
          <MapPane items={visible} onOpen={openAd} cityPoint={cityPoint ? [cityPoint.lat, cityPoint.lng] : null} city={city}
            onShowList={() => feed.setView('list')} />
        </div>
      : <section aria-label="Объявления" className="mt-4 pb-6">
          {load === 'loading' && !items.length
            ? <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true">
                {Array.from({ length: 8 }, (_, i) => <li key={i}><AdCardSkeleton /></li>)}
              </ul>
            : sorted.length
              ? <>
                  <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
                    {sorted.slice(0, shown).map((ad, position) => <li key={ad.id} className="min-w-0">
                      <AdCard ad={ad} href={href(ad.public_id)} distance={distances.get(ad.id)} eager={position < 4} />
                    </li>)}
                  </ul>
                  {shown < sorted.length && <div ref={sentinel} className="py-6 text-center">
                    <button type="button" className="text-sm font-semibold text-primary" onClick={() => setShown(current => current + PAGE)}>Показать ещё</button>
                  </div>}
                </>
              : load === 'ready' && (filtered
                  ? <Empty icon title="Ничего не найдено" text="Попробуйте изменить или сбросить фильтры."
                      action={<button type="button" onClick={resetFilters} className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark">Сбросить фильтры</button>} />
                  : <Empty title="Пока нет объявлений" text={city === 'all' ? 'Станьте первым, кто попросит или предложит помощь.' : `В городе ${city} пока нет объявлений. Создайте первое.`}
                      action={<button type="button" onClick={create} className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark">Создать объявление</button>} />)}
        </section>}
  </div>;
}

function Empty({ title, text, action, icon }: { title: string; text: string; action: React.ReactNode; icon?: boolean }) {
  return <div className="mx-auto flex max-w-sm flex-col items-center gap-3 py-16 text-center">
    {icon && <SearchX aria-hidden="true" className="h-10 w-10 text-gray-300" />}
    <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
    <p className="text-sm text-gray-600">{text}</p>
    {action}
  </div>;
}
