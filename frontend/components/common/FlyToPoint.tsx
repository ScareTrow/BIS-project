'use client';

import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import type { MapPosition } from './CurrentLocationControl';

/** Centres the map once on a newly found position (e.g. the user's location). */
export default function FlyToPoint({ point }: { point?: MapPosition }) {
  const map = useMap();
  useEffect(() => { if (point) map.setView(point, Math.max(map.getZoom(), 14)); }, [map, point]);
  return null;
}
