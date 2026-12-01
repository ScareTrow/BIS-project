'use client';
import { create } from 'zustand';
import type { AdKind, ApplicationCategory } from './api';

export type View = 'list' | 'map';
export type Sort = 'new' | 'old' | 'near';
export type Radius = 0 | 1 | 5 | 10;
export interface Filters { sort: Sort; radius: Radius; urgentOnly: boolean }
export const DEFAULT_FILTERS: Filters = { sort: 'new', radius: 0, urgentOnly: false };

const KEY = 'asar.feed';

function read(): Partial<FeedState> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    return typeof saved === 'object' && saved ? saved : {};
  } catch { return {}; }
}

interface FeedState {
  /** 'all' or a city name; shared by the header, the list and the map. */
  city: string;
  cityChosen: boolean;
  category: ApplicationCategory | 'all';
  kind: AdKind | 'all';
  filters: Filters;
  view: View;
  /** Last map position, kept while switching between the map and the list. */
  mapView: { center: [number, number]; zoom: number; city: string } | null;
  /** Bumped to make the feed reload (an ad was created or changed). */
  revision: number;
  hydrated: boolean;
  setCity: (city: string, chosen?: boolean) => void;
  setCategory: (category: ApplicationCategory | 'all') => void;
  setKind: (kind: AdKind | 'all') => void;
  setFilters: (filters: Partial<Filters>) => void;
  setView: (view: View) => void;
  setMapView: (mapView: FeedState['mapView']) => void;
  refresh: () => void;
  hydrate: () => void;
}

function persist(state: FeedState) {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      city: state.cityChosen ? state.city : undefined, cityChosen: state.cityChosen, view: state.view,
    }));
  } catch { /* private mode: the defaults are fine */ }
}

export const useFeed = create<FeedState>((set, get) => ({
  city: 'all', cityChosen: false, category: 'all', kind: 'all', filters: DEFAULT_FILTERS,
  view: 'list', mapView: null, revision: 0, hydrated: false,
  setCity: (city, chosen = true) => {
    if (city === get().city && (!chosen || get().cityChosen)) return;
    set({ city, cityChosen: chosen || get().cityChosen }); persist(get()); },
  setCategory: category => set({ category }),
  setKind: kind => set({ kind }),
  setFilters: filters => set(state => ({ filters: { ...state.filters, ...filters } })),
  setView: view => { set({ view }); persist(get()); },
  setMapView: mapView => set({ mapView }),
  refresh: () => set(state => ({ revision: state.revision + 1 })),
  hydrate: () => {
    if (get().hydrated) return;
    const saved = read();
    set({
      hydrated: true,
      view: saved.view === 'map' ? 'map' : 'list',
      ...(saved.cityChosen && typeof saved.city === 'string' ? { city: saved.city, cityChosen: true } : {}),
    });
  },
}));
