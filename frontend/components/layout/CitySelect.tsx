'use client';

import { CITIES } from '@/lib/categories';
import { useFeed } from '@/lib/feed';
import { Check, ChevronDown, MapPin } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

const OPTIONS: [string, string][] = [['all', 'Все города'], ...CITIES.map(name => [name, name] as [string, string])];

/** One city for the feed and the map: a styled list instead of the browser's native select. */
export default function CitySelect({ className = '' }: { className?: string }) {
  const { city, setCity } = useFeed();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const current = OPTIONS.find(([value]) => value === city)?.[1] || 'Все города';

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active]);

  function show() {
    setActive(Math.max(0, OPTIONS.findIndex(([value]) => value === city)));
    setOpen(true);
  }
  function choose(value: string) {
    setCity(value);
    setOpen(false);
  }
  function onKey(event: KeyboardEvent) {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) { event.preventDefault(); show(); }
      return;
    }
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); setActive(i => Math.min(OPTIONS.length - 1, i + 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(i => Math.max(0, i - 1)); }
    else if (event.key === 'Home') { event.preventDefault(); setActive(0); }
    else if (event.key === 'End') { event.preventDefault(); setActive(OPTIONS.length - 1); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(OPTIONS[active][0]); }
    else if (event.key === 'Tab') setOpen(false);
  }

  return <div ref={root} className={`relative ${className}`}>
    <button type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-label={`Город: ${current}`}
      onClick={() => open ? setOpen(false) : show()} onKeyDown={onKey}
      className={`inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border bg-white py-1.5 pl-2.5 pr-2 text-sm font-medium text-gray-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${open ? 'border-primary' : 'border-gray-200 hover:border-gray-300'}`}>
      <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 max-w-[9.5rem] truncate sm:max-w-[12rem]">{current}</span>
      <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} />
    </button>
    {open && <ul ref={list} id={listId} role="listbox" aria-label="Город" tabIndex={-1}
      aria-activedescendant={`${listId}-${active}`}
      className="absolute left-0 top-full z-[1200] mt-2 max-h-[min(22rem,70dvh)] w-60 overflow-y-auto overscroll-contain rounded-xl border border-gray-200 bg-white p-1 shadow-lg">
      {OPTIONS.map(([value, label], index) => {
        const selected = value === city;
        return <li key={value} id={`${listId}-${index}`} data-index={index} role="option" aria-selected={selected}
          onPointerEnter={() => setActive(index)} onClick={() => choose(value)}
          className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ${index === active ? 'bg-gray-100' : ''} ${selected ? 'font-semibold text-primary' : 'text-gray-800'} ${value === 'all' ? 'mb-1 border-b border-gray-100 pb-2.5' : ''}`}>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {selected && <Check aria-hidden="true" className="h-4 w-4 shrink-0" />}
        </li>;
      })}
    </ul>}
  </div>;
}
