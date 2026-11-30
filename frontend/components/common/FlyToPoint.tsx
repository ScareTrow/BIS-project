'use client';

import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import type { MapPosition } from './CurrentLocationControl';

export const FOCUS_ZOOM = 16;

/** Zooms to `point` once per new `request` (a press of "my location", a picked search result...). */
export default function FlyToPoint({ point, request }: { point?: MapPosition | null; request: number }) {
  const map = useMap();
  const handled = useRef(0);
  useEffect(() => {
    if (!point || !request || handled.current === request) return;
    handled.current = request;
    map.setView(point, Math.max(map.getZoom(), FOCUS_ZOOM));
  }, [map, point, request]);
  return null;
}
