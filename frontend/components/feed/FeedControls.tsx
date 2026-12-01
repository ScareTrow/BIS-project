'use client';

import type { AdKind, ApplicationCategory } from '@/lib/api';
import { ALL_CATEGORIES, CATEGORY_META } from '@/lib/categories';
import { DEFAULT_FILTERS, useFeed, type View } from '@/lib/feed';
import { LayoutGrid, LayoutList, Map as MapIcon, SlidersHorizontal } from 'lucide-react';

/** One category at a time; «Все категории» resets. Scrolls sideways on phones. */
export function CategoryBar() {
  const { category, setCategory } = useFeed();
  const chip = (active: boolean) => `flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50'}`;
  const items: { value: ApplicationCategory | 'all'; label: string; Icon: typeof LayoutGrid; color?: string }[] = [
    { value: 'all', label: 'Все категории', Icon: LayoutGrid },
    ...ALL_CATEGORIES.map(value => ({ value, label: CATEGORY_META[value].label, Icon: CATEGORY_META[value].Icon, color: CATEGORY_META[value].color })),
  ];
  return <div role="radiogroup" aria-label="Категория" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    {items.map(({ value, label, Icon, color }) => {
      const active = category === value;
      return <button key={value} type="button" role="radio" aria-checked={active} className={chip(active)} onClick={() => setCategory(value)}>
        <Icon aria-hidden="true" className="h-4 w-4" style={!active && color ? { color } : undefined} />{label}
      </button>;
    })}
  </div>;
}

export function KindSwitch() {
  const { kind, setKind } = useFeed();
  const options: [AdKind | 'all', string, string][] = [
    ['all', 'Все', 'text-gray-900'], ['need', 'Нужна помощь', 'text-blue-700'], ['offer', 'Предлагают помощь', 'text-green-700'],
  ];
  return <div role="radiogroup" aria-label="Тип объявлений" className="inline-flex min-w-0 rounded-full bg-gray-100 p-1">
    {options.map(([value, label, tone]) => <button key={value} type="button" role="radio" aria-checked={kind === value}
      onClick={() => setKind(value)}
      className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-semibold transition-colors sm:px-3 sm:text-sm ${kind === value ? `bg-white shadow-sm ${tone}` : 'text-gray-600 hover:text-gray-900'}`}>
      {value === 'offer' ? <><span className="sm:hidden">Предлагают</span><span className="max-sm:hidden">{label}</span></> : label}
    </button>)}
  </div>;
}

export function FiltersButton({ onClick, expanded }: { onClick: () => void; expanded: boolean }) {
  const filters = useFeed(state => state.filters);
  const changed = (Object.keys(DEFAULT_FILTERS) as (keyof typeof DEFAULT_FILTERS)[]).filter(key => filters[key] !== DEFAULT_FILTERS[key]).length;
  return <button type="button" onClick={onClick} aria-expanded={expanded} aria-haspopup="dialog"
    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 sm:px-3.5 text-sm font-semibold ${changed ? 'border-primary bg-blue-50 text-primary' : 'border-gray-200 bg-white text-gray-800 hover:bg-gray-50'}`}>
    <SlidersHorizontal aria-hidden="true" className="h-4 w-4" /><span className="max-sm:sr-only">Фильтры</span>{changed ? <span className="rounded-full bg-primary px-1.5 text-xs text-white">{changed}</span> : null}
  </button>;
}

/** Desktop only: on phones the bottom navigation switches between the feed and the map. */
export function ViewToggle() {
  const { view, setView } = useFeed();
  const options: [View, string, typeof MapIcon][] = [['list', 'Список', LayoutList], ['map', 'Карта', MapIcon]];
  return <div className="hidden rounded-full bg-gray-100 p-1 md:inline-flex" role="radiogroup" aria-label="Вид">
    {options.map(([value, label, Icon]) => <button key={value} type="button" role="radio" aria-checked={view === value} onClick={() => setView(value)}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${view === value ? 'bg-white text-primary shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
      <Icon aria-hidden="true" className="h-4 w-4" />{label}
    </button>)}
  </div>;
}
