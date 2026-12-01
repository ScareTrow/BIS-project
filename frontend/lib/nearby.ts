'use client';
import { create } from 'zustand';
import type { GeoPoint } from './geo';

/** unknown: not asked yet; granted: we follow the position; denied: blocked in the browser; unsupported: no API. */
export type Permission = 'unknown' | 'granted' | 'denied' | 'unsupported';

interface NearbyState {
  position: GeoPoint | null;
  permission: Permission;
  /** The user asked for geolocation; the tracker starts watching. */
  requested: number;
  set: (state: Partial<Pick<NearbyState, 'position' | 'permission'>>) => void;
  request: () => void;
}

/** The current device position for distances, "nearest first" and the radius filter (signed-in users only). */
export const useNearby = create<NearbyState>(set => ({
  position: null, permission: 'unknown', requested: 0,
  set: state => set(state),
  request: () => set(state => ({ requested: state.requested + 1 })),
}));
