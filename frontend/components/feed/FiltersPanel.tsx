'use client';

import { DEFAULT_FILTERS, useFeed, type Radius, type Sort } from '@/lib/feed';
import { loginHref } from '@/lib/links';
import { useNearby } from '@/lib/nearby';
import { useStore } from '@/lib/store';
import { X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

const SORTS: [Sort, string][] = [['new', 'Сначала новые'], ['old', 'Сначала старые'], ['near', 'Сначала ближайшие']];
const RADII: [Radius, string][] = [[0, 'Любое'], [1, 'До 1 км'], [5, 'До 5 км'], [10, 'До 10 км']];

/** Desktop: a small popover under the button. Phones: a panel from the bottom. Neither moves the page. */
export default function FiltersPanel({ onClose }: { onClose: () => void }) {
  const { filters, setFilters } = useFeed();
  const signedIn = Boolean(useStore(state => state.user?.is_authenticated));
  const { position, permission, request } = useNearby();
  const geo = signedIn && Boolean(position);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (box.current && !box.current.contains(target) && !target.closest('[aria-haspopup="dialog"]')) onClose();
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape); };
  }, [onClose]);

  // Without a position the distance settings cannot apply.
  useEffect(() => {
    if (!geo && (filters.sort === 'near' || filters.radius)) setFilters({ sort: filters.sort === 'near' ? 'new' : filters.sort, radius: 0 });
  }, [geo, filters.sort, filters.radius, setFilters]);

  const chip = (active: boolean, disabled = false) => `rounded-full border px-3 py-1.5 text-sm font-medium ${disabled ? 'cursor-not-allowed border-gray-100 text-gray-400' : active ? 'border-primary bg-blue-50 text-primary' : 'border-gray-200 text-gray-700 hover:bg-gray-50'}`;

  return <>
    <div className="fixed inset-0 z-[1090] bg-black/40 md:hidden" aria-hidden="true" onClick={onClose} />
    <div ref={box} role="dialog" aria-label="Фильтры"
      className="fixed inset-x-0 bottom-0 z-[1100] max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:top-full md:mt-2 md:w-[22rem] md:rounded-2xl md:border md:pb-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Фильтры</h2>
        <button type="button" onClick={onClose} aria-label="Закрыть фильтры" className="-mr-2 grid h-9 w-9 place-items-center rounded-full text-gray-500 hover:bg-gray-100">
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      {!signedIn && <p className="mb-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
        <Link href={loginHref('/')} className="font-semibold text-primary underline">Войдите</Link>, чтобы видеть объявления рядом.
      </p>}
      {signedIn && !position && permission !== 'denied' && permission !== 'unsupported' && <p className="mb-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
        Включите <button type="button" onClick={request} className="font-semibold text-primary underline">геолокацию</button>, чтобы видеть заявки рядом.
      </p>}
      {signedIn && permission === 'denied' && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        Доступ к геолокации заблокирован в браузере. Нажмите на значок замка или настроек слева от адреса сайта,
        разрешите «Геолокацию» и обновите страницу.
      </p>}
      {signedIn && permission === 'unsupported' && <p className="mb-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
        Этот браузер не умеет определять местоположение.
      </p>}

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold text-gray-900">Сортировка</legend>
        <div className="flex flex-wrap gap-2">
          {SORTS.map(([value, label]) => {
            const disabled = value === 'near' && !geo;
            return <button key={value} type="button" disabled={disabled} aria-pressed={filters.sort === value}
              className={chip(filters.sort === value, disabled)} onClick={() => setFilters({ sort: value })}>{label}</button>;
          })}
        </div>
      </fieldset>
      <fieldset className="mt-5 space-y-2">
        <legend className="mb-2 text-sm font-semibold text-gray-900">Расстояние</legend>
        <div className="flex flex-wrap gap-2">
          {RADII.map(([value, label]) => {
            const disabled = value !== 0 && !geo;
            return <button key={value} type="button" disabled={disabled} aria-pressed={filters.radius === value}
              className={chip(filters.radius === value, disabled)} onClick={() => setFilters({ radius: value })}>{label}</button>;
          })}
        </div>
      </fieldset>
      <label className="mt-5 flex cursor-pointer items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-semibold text-gray-900">Только срочные</span>
          <span className="block text-xs text-gray-500">Срочные просьбы о помощи</span>
        </span>
        <input type="checkbox" role="switch" checked={filters.urgentOnly} onChange={event => setFilters({ urgentOnly: event.target.checked })}
          className="peer sr-only" />
        <span aria-hidden="true" className="relative h-6 w-11 shrink-0 rounded-full bg-gray-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-red-600 peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary" />
      </label>
      <div className="mt-6 flex gap-2">
        <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)} className="flex-1 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50">Сбросить</button>
        <button type="button" onClick={onClose} className="flex-1 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark md:hidden">Показать</button>
      </div>
    </div>
  </>;
}
