'use client';
import { create } from 'zustand';

export type GeoPoint = [number, number];
/** on: this device shares its position; denied: the browser refused; off: not shared from this device. */
export type GeoStatus = 'off' | 'on' | 'denied';

const KEY = 'asar.geolocation';

/** Per-device choice: 'on' after the user enabled sharing here, 'off' after they turned it off. */
export function deviceChoice(): 'on' | 'off' | null {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'on' || value === 'off' ? value : null;
  } catch { return null; }
}
export function setDeviceChoice(value: 'on' | 'off') {
  try { localStorage.setItem(KEY, value); } catch { /* private mode: falls back to permission state */ }
}

interface GeoState {
  position: GeoPoint | null;
  status: GeoStatus;
  /** Bumped when the user changes the device choice so the tracker re-reads it. */
  revision: number;
  set: (state: Partial<Pick<GeoState, 'position' | 'status'>>) => void;
  bump: () => void;
}
export const useGeo = create<GeoState>(set => ({
  position: null, status: 'off', revision: 0,
  set: state => set(state),
  bump: () => set(state => ({ revision: state.revision + 1 })),
}));

export function distanceMeters([lat1, lon1]: GeoPoint, [lat2, lon2]: GeoPoint) {
  const rad = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * rad / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}
