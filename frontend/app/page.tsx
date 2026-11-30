'use client';

import MapView from '@/components/home/MapView';
import ListView from '@/components/home/ListView';
import ResourceDetails from '@/components/home/ResourceDetails';
import SOSDialog from '@/components/home/SOSDialog';
import CategoryBadge from '@/components/common/CategoryBadge';
import { useCurrentLocation } from '@/components/common/CurrentLocationControl';
import { Button, buttonClassName } from '@/components/ui/Button';
import { PageContainer } from '@/components/ui/PageContainer';
import { Select } from '@/components/ui/Select';
import { apiClient, Application, ApplicationCategory, Resource } from '@/lib/api';
import { ALL_CATEGORIES, CATEGORY_META, CITIES } from '@/lib/categories';
import { getCityByName, nearestCity } from '@/lib/kazakhstanCities';
import { useGeo } from '@/lib/geo';
import { useStore } from '@/lib/store';
import { AlertCircle, HandHeart, List, Map as MapIcon, PackageOpen } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';

type Tab = 'requests' | 'resources';
type View = 'map' | 'list';
const KAZAKHSTAN: [number, number] = [48.0, 67.0];

export default function HomePage() {
  return <Suspense><Home /></Suspense>;
}

function Home() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, authLoading } = useStore();
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'resources' ? 'resources' : 'requests');
  const [view, setView] = useState<View>('map');
  const [city, setCity] = useState<string>('all');
  const [category, setCategory] = useState<ApplicationCategory | 'all'>('all');
  const [applications, setApplications] = useState<Application[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [showSOS, setShowSOS] = useState(false);
  const [focus, setFocus] = useState<[number, number] | null>(null);
  const location = useCurrentLocation();

  // Open on a whole city: the profile city, else the city the user is in (shared geolocation).
  // Any city can be chosen afterwards and is then kept.
  const chosen = useRef(false);
  const here = useGeo(state => state.position);
  useEffect(() => {
    if (authLoading || chosen.current) return;
    if (user?.city && CITIES.includes(user.city)) { setCity(user.city); return; }
    const nearby = here && nearestCity(here[0], here[1]);
    if (nearby && CITIES.includes(nearby.name)) setCity(nearby.name);
  }, [authLoading, user?.city, here]);

  useEffect(() => {
    if (params.get('sos') === '1' && user?.is_authenticated) {
      setShowSOS(true);
      router.replace('/', { scroll: false });
    }
  }, [params, router, user?.is_authenticated]);

  useEffect(() => {
    if (authLoading) return;
    const controller = new AbortController();
    const filters = { city: city === 'all' ? undefined : city, category: category === 'all' ? undefined : category, limit: 500 };
    setLoading(true);
    setError(false);
    const load = tab === 'requests'
      ? apiClient.getApplications(filters, controller.signal).then(data => setApplications(data.items))
      : apiClient.getResources(filters, controller.signal).then(data => setResources(data.items));
    load.catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [authLoading, tab, city, category, revision]);

  const cityPoint = city === 'all' ? null : getCityByName(city);
  const center = useMemo<[number, number]>(() => focus || (cityPoint ? [cityPoint.lat, cityPoint.lng] : KAZAKHSTAN),
    [focus, cityPoint]);
  const count = tab === 'requests' ? applications.length : resources.length;
  const loginFirst = (next: string) => `/login?next=${encodeURIComponent(next)}`;

  return <PageContainer>
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">Взаимопомощь рядом</h1>
        <p className="mt-1 text-gray-600">Попросите о помощи или помогите тем, кто рядом. Один аккаунт для всего.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href={user?.is_authenticated ? '/applications/new' : loginFirst('/applications/new')} className={buttonClassName()}>
          <HandHeart aria-hidden="true" className="h-4 w-4" />Создать заявку
        </Link>
        <Link href={user?.is_authenticated ? '/resources/new' : loginFirst('/resources/new')} className={buttonClassName({ variant: 'secondary' })}>
          <PackageOpen aria-hidden="true" className="h-4 w-4" />Предложить ресурс
        </Link>
        {user?.is_authenticated
          ? <Button variant="danger" onClick={() => setShowSOS(true)}><AlertCircle aria-hidden="true" className="h-4 w-4" />SOS</Button>
          : <Link href={loginFirst('/?sos=1')} className={buttonClassName({ variant: 'danger' })}><AlertCircle aria-hidden="true" className="h-4 w-4" />SOS</Link>}
      </div>
    </section>

    {showSOS && <SOSDialog onClose={() => setShowSOS(false)} onCreated={point => {
      setShowSOS(false);
      setTab('requests');
      setCategory('all');
      setFocus(point);
      setRevision(value => value + 1);
    }} />}

    <section className="card space-y-4" aria-label="Заявки и ресурсы">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Что показать" className="inline-flex rounded-lg border bg-gray-50 p-1">
          {([['requests', 'Заявки'], ['resources', 'Ресурсы']] as const).map(([value, label]) =>
            <button key={value} role="tab" type="button" aria-selected={tab === value}
              onClick={() => { setTab(value); setFocus(null); }}
              className={`rounded-md px-4 py-2 text-sm font-semibold ${tab === value ? 'bg-white text-primary shadow-sm' : 'text-gray-600'}`}>
              {label}
            </button>)}
        </div>
        <div className="inline-flex rounded-lg border bg-gray-50 p-1" aria-label="Вид">
          {([['map', 'Карта', MapIcon], ['list', 'Список', List]] as const).map(([value, label, Icon]) =>
            <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-semibold ${view === value ? 'bg-white text-primary shadow-sm' : 'text-gray-600'}`}>
              <Icon aria-hidden="true" className="h-4 w-4" />{label}
            </button>)}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
        <Select label="Город" value={city} onChange={value => { chosen.current = true; setFocus(null); setCity(value); }}
          options={[{ value: 'all', label: 'Все города' }, ...CITIES.map(name => ({ value: name, label: name }))]} />
        <Select label="Категория" value={category} onChange={setCategory}
          options={[{ value: 'all' as const, label: 'Все категории' }, ...ALL_CATEGORIES.map(value => ({ value, label: CATEGORY_META[value].label }))]} />
      </div>

      {tab === 'requests' && <p className="text-sm text-gray-600">
        Точка заявки видна всем. Красным отмечены SOS и срочные заявки. Откликнуться можно на странице заявки.
      </p>}
      {tab === 'resources' && <p className="text-sm text-gray-600">
        Ресурсы — бесплатные предложения помощи и вещей. Свяжитесь с владельцем напрямую.
      </p>}
      {error && <p role="alert" className="text-danger-dark">Не удалось загрузить данные.{' '}
        <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>Повторить</button></p>}
      {loading && <p role="status" className="text-gray-600">Загрузка…</p>}
      {!loading && !error && count === 0 && <p className="text-gray-600">
        {tab === 'requests' ? 'Открытых заявок по этим фильтрам нет.' : 'Ресурсов по этим фильтрам нет.'}
        {city !== 'all' && <> <button type="button" className="text-primary underline" onClick={() => { chosen.current = true; setCity('all'); }}>Показать все города</button></>}
      </p>}

      {view === 'map'
        ? <MapView center={center} zoom={city === 'all' && !focus ? 5 : 12} location={location}
            applications={tab === 'requests' ? applications : []} resources={tab === 'resources' ? resources : []} />
        : tab === 'requests'
          ? <ListView applications={applications} />
          : <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {resources.map(resource => <li key={resource.id} className="card space-y-2">
                <CategoryBadge category={resource.category} />
                <ResourceDetails resource={resource} />
              </li>)}
            </ul>}
    </section>
  </PageContainer>;
}
