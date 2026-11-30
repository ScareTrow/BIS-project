'use client';

import { useEffect, useRef, useState } from 'react';
import { apiClient } from '@/lib/api';
import { deviceChoice, distanceMeters, useGeo, type GeoPoint } from '@/lib/geo';
import { useStore } from '@/lib/store';

/** Send a new alert point only after a real move or a while; keeps the API quiet on GPS jitter. */
const MIN_MOVE_M = 200;
const MIN_INTERVAL_MS = 10 * 60 * 1000;

/**
 * While the site is open and the user has geolocation enabled, follows the device position:
 * shows it on every map and keeps the server-side point for "requests within 10 km" alerts current.
 * Browsers cannot do this with the site closed; Telegram live location covers that case.
 */
export default function GeoTracker() {
  const { user, setUser } = useStore();
  const { set, revision } = useGeo();
  const [allowed, setAllowed] = useState(false);
  const sent = useRef<{ point: GeoPoint; at: number } | null>(null);
  const enabled = Boolean(user?.is_authenticated && user.has_location);

  useEffect(() => {
    if (!enabled) { setAllowed(false); set({ position: null, status: 'off' }); return; }
    const choice = deviceChoice();
    if (choice === 'off') { setAllowed(false); set({ position: null, status: 'off' }); return; }
    if (choice === 'on') { setAllowed(true); return; }
    // Enabled elsewhere (another device or Telegram): follow only if this browser already granted access, never prompt.
    let active = true;
    navigator.permissions?.query({ name: 'geolocation' })
      .then(result => { if (active) setAllowed(result.state === 'granted'); })
      .catch(() => { /* no Permissions API: wait for an explicit enable */ });
    return () => { active = false; };
  }, [enabled, revision, set]);

  useEffect(() => {
    if (!allowed || !navigator.geolocation) return;
    let active = true;
    const watch = navigator.geolocation.watchPosition(({ coords }) => {
      if (!active) return;
      const point: GeoPoint = [coords.latitude, coords.longitude];
      set({ position: point, status: 'on' });
      const last = sent.current;
      if (last && distanceMeters(last.point, point) < MIN_MOVE_M && Date.now() - last.at < MIN_INTERVAL_MS) return;
      sent.current = { point, at: Date.now() };
      apiClient.saveLocation(point[0], point[1])
        .then(({ user: fresh }) => { if (active) setUser({ ...fresh, is_authenticated: true }); })
        .catch(() => { sent.current = last; });
    }, error => {
      if (active && error.code === error.PERMISSION_DENIED) set({ position: null, status: 'denied' });
    }, { enableHighAccuracy: true, maximumAge: 30000, timeout: 30000 });
    return () => { active = false; navigator.geolocation.clearWatch(watch); };
  }, [allowed, set, setUser]);

  return null;
}
