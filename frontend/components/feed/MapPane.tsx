'use client';

import { apiClient, type Application } from '@/lib/api';
import { useCreate } from '@/lib/create';
import { loadDraft } from '@/lib/draft';
import { useFeed } from '@/lib/feed';
import { useNearby } from '@/lib/nearby';
import { useStore } from '@/lib/store';
import { MapPin, Search } from 'lucide-react';
import dynamic from 'next/dynamic';
import { Component, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MapState } from './FeedMap.client';

const FeedMap = dynamic(() => import('./FeedMap.client'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-xl bg-gray-100" />,
});

const KAZAKHSTAN: [number, number] = [48.0, 67.0];

class MapBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** The main map. While the create form picks a point, the same map shows a centre pin and a confirm bar. */
export default function MapPane({ items, onOpen, cityPoint, city, onShowList }: {
  items: Application[];
  onOpen: (ad: Application) => void;
  cityPoint: [number, number] | null;
  city: string;
  onShowList: () => void;
}) {
  const { mapView, setMapView } = useFeed();
  const signedIn = Boolean(useStore(state => state.user?.is_authenticated));
  const nearby = useNearby();
  const { picking, finishPick, pickHint } = useCreate();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [request, setRequest] = useState(0);
  const [ownPoint, setOwnPoint] = useState<[number, number] | null>(null);
  const [locateError, setLocateError] = useState('');
  const centerReader = useRef<(() => [number, number]) | null>(null);

  // Keep the last position and zoom while switching to the list; a new city recentres the map.
  const view = useMemo(() => {
    if (picking) {
      const draft = loadDraft();
      const point = draft?.location ? [draft.location.latitude, draft.location.longitude] as [number, number]
        : nearby.position || ownPoint || cityPoint;
      if (point) return { center: point, zoom: 16, key: `pick:${point.join(',')}` };
    }
    if (mapView && mapView.city === city) return { ...mapView, key: `kept:${city}` };
    return cityPoint ? { center: cityPoint, zoom: 12, key: `city:${city}` } : { center: KAZAKHSTAN, zoom: 5, key: 'all' };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, cityPoint, picking]);

  const onView = useCallback((state: MapState) => { if (!picking) setMapView({ ...state, city }); }, [setMapView, city, picking]);
  const me = signedIn ? nearby.position || ownPoint : ownPoint;

  function locate() {
    setLocateError('');
    if (me) { setRequest(value => value + 1); return; }
    if (!navigator.geolocation) { setLocateError('Браузер не умеет определять местоположение'); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setOwnPoint([coords.latitude, coords.longitude]);
      setRequest(value => value + 1);
    }, error => setLocateError(error.code === error.PERMISSION_DENIED
      ? 'Доступ к геолокации запрещён в настройках браузера' : 'Не удалось определить местоположение'),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  const fallback = <div className="grid h-full place-items-center rounded-xl border bg-gray-50 p-6 text-center">
    <div className="space-y-3">
      <p className="font-semibold text-gray-900">Не удалось загрузить карту</p>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Повторить</button>
        {!picking && <button type="button" className="rounded-full border px-4 py-2 text-sm font-semibold" onClick={onShowList}>Перейти к списку</button>}
      </div>
    </div>
  </div>;

  return <div className="relative isolate h-full overflow-hidden rounded-xl border border-gray-200 bg-white">
    {failed ? fallback : <MapBoundary key={attempt} fallback={fallback}>
      <FeedMap items={items} view={view} onOpen={onOpen} onView={onView} me={me} picking={picking}
        centerReader={centerReader} onTileFail={() => setFailed(true)}
        locate={{ request, run: locate, point: me }} />
    </MapBoundary>}
    {locateError && <p role="status" className="absolute bottom-6 left-3 right-20 z-[1000] w-fit rounded-lg bg-white px-3 py-2 text-sm text-gray-900 shadow-md">{locateError}</p>}
    {picking && <PickOverlay centerReader={centerReader} onDone={finishPick} city={city} hint={pickHint} />}
  </div>;
}

function PickOverlay({ centerReader, onDone, city, hint }: {
  centerReader: React.MutableRefObject<(() => [number, number]) | null>;
  onDone: (point: { latitude: number; longitude: number; address: string } | null) => void;
  city: string;
  hint?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ latitude: number; longitude: number; address: string }[]>([]);
  const [message, setMessage] = useState('');

  async function confirm() {
    const center = centerReader.current?.();
    if (!center) return;
    setBusy(true);
    let address = '';
    try { address = (await apiClient.reverseLocation(center[0], center[1])).address || ''; } catch { /* the point works without an address */ }
    onDone({ latitude: center[0], longitude: center[1], address });
  }

  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (query.trim().length < 3) { setMessage('Введите не меньше 3 символов'); return; }
    setMessage('');
    try {
      const points = await apiClient.searchLocations(query.trim(), city === 'all' ? '' : city);
      setResults(points);
      if (!points.length) setMessage('Ничего не нашли. Передвиньте карту к нужному месту.');
    } catch { setMessage('Поиск временно недоступен. Передвиньте карту к нужному месту.'); }
  }

  return <>
    {/* The point is the centre of the map: move the map under the pin. */}
    <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-[1000] -translate-x-1/2 -translate-y-full">
      <MapPin className="h-11 w-11 fill-primary text-white drop-shadow-lg" strokeWidth={1.5} />
    </div>
    <div className="absolute inset-x-3 top-3 z-[1000] space-y-2">
      <form onSubmit={search} className="flex gap-2 rounded-xl bg-white p-2 shadow-lg">
        <label className="sr-only" htmlFor="pick-search">Найти адрес</label>
        <input id="pick-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Найти адрес"
          className="min-w-0 flex-1 rounded-lg px-2 text-base outline-none" />
        <button type="submit" aria-label="Найти" className="grid h-10 w-10 place-items-center rounded-lg bg-gray-100 text-gray-700"><Search aria-hidden="true" className="h-5 w-5" /></button>
      </form>
      {message && <p role="status" className="rounded-lg bg-white px-3 py-2 text-sm text-gray-700 shadow">{message}</p>}
      {!!results.length && <ul className="max-h-48 divide-y overflow-y-auto rounded-xl bg-white shadow-lg">
        {results.map((point, index) => <li key={index}><button type="button" className="w-full p-3 text-left text-sm hover:bg-gray-50"
          onClick={() => { window.dispatchEvent(new CustomEvent('asar:map-jump', { detail: [point.latitude, point.longitude] })); setResults([]); }}>{point.address}</button></li>)}
      </ul>}
    </div>
    <div className="absolute inset-x-3 bottom-6 z-[1000] mr-16 flex flex-col gap-2 rounded-xl bg-white p-3 shadow-lg sm:mr-20 sm:flex-row sm:items-center">
      <p className="flex-1 text-sm text-gray-700">{hint && <span className="block font-semibold text-gray-900">{hint}</span>}Передвиньте карту, чтобы метка указывала на нужное место.</p>
      <div className="flex gap-2">
        <button type="button" onClick={() => onDone(null)} className="flex-1 rounded-lg border px-4 py-2.5 text-sm font-semibold sm:flex-none">Назад</button>
        <button type="button" onClick={confirm} disabled={busy} className="flex-1 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60 sm:flex-none">
          {busy ? 'Сохраняем…' : 'Подтвердить точку'}
        </button>
      </div>
    </div>
  </>;
}
