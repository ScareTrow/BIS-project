'use client';

import { CITIES } from '@/lib/categories';
import { useFeed } from '@/lib/feed';
import { ChevronDown, MapPin } from 'lucide-react';

/** One city for the feed and the map. */
export default function CitySelect({ className = '' }: { className?: string }) {
  const { city, setCity } = useFeed();
  return <label className={`relative inline-flex min-w-0 items-center gap-1 rounded-full border border-gray-200 bg-white py-1.5 pl-2.5 pr-7 text-sm font-medium text-gray-800 hover:border-gray-300 focus-within:ring-2 focus-within:ring-primary ${className}`}>
    <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
    <span className="sr-only">Город</span>
    <select value={city} onChange={event => setCity(event.target.value)}
      className="min-w-0 max-w-[9.5rem] cursor-pointer appearance-none truncate bg-transparent outline-none sm:max-w-[12rem]">
      <option value="all">Все города</option>
      {CITIES.map(name => <option key={name} value={name}>{name}</option>)}
    </select>
    <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 h-4 w-4 text-gray-500" />
  </label>;
}
