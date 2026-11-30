'use client';

import { useEffect, useState } from 'react';
import { useGeo } from '@/lib/geo';

export type MapPosition = [number, number];

/**
 * "My location" on a map: the first press starts following the device, every press
 * asks the map to zoom to the current position (see FlyToPoint).
 */
export function useCurrentLocation() {
  const [tracking, setTracking] = useState(false);
  const [point, setPoint] = useState<MapPosition | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [request, setRequest] = useState(0);
  const shared = useGeo(state => state.position);

  useEffect(() => {
    if (!tracking) return;
    const api = navigator.geolocation;
    if (!api) { setUnavailable(true); setTracking(false); return; }
    let active = true;
    const watch = api.watchPosition(({ coords }) => {
      if (!active) return;
      setUnavailable(false);
      setPoint([coords.latitude, coords.longitude]);
    }, () => {
      if (!active) return;
      setUnavailable(true);
      setTracking(false);
    }, { timeout: 15000, maximumAge: 30000, enableHighAccuracy: true });
    return () => { active = false; api.clearWatch(watch); };
  }, [tracking]);

  function locate() {
    setUnavailable(false);
    setTracking(true);
    setRequest(value => value + 1);
  }
  return { point: point || shared, request, locate, unavailable };
}
