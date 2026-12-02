'use client';

import LeafletMap from '@/components/common/LeafletMap';
import { mapTiles } from '@/lib/mapTiles';
import L from 'leaflet';
import { LocateFixed, MapPin, Minus, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Marker, Polyline, TileLayer, useMap } from 'react-leaflet';

export interface Mark { letter: string; point: [number, number] }

function letterIcon(letter: string) {
  return L.divIcon({
    className: 'ad-marker',
    html: `<div style="display:grid;place-items:center;width:28px;height:28px;border-radius:9999px;background:#2563eb;color:#fff;font:700 13px/1 sans-serif;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)">${letter}</div>`,
    iconSize: [28, 28], iconAnchor: [14, 14],
  });
}

function CenterReader({ reader, jump }: { reader: React.MutableRefObject<(() => [number, number]) | null>; jump: [number, number] | null }) {
  const map = useMap();
  useEffect(() => { reader.current = () => { const c = map.getCenter(); return [c.lat, c.lng]; }; }, [map, reader]);
  useEffect(() => { if (jump) map.setView(jump, 17); }, [map, jump]);
  // The map can mount while its box is still being laid out.
  useEffect(() => { const timer = setTimeout(() => map.invalidateSize(), 200); return () => clearTimeout(timer); }, [map]);
  return null;
}

function Controls() {
  const map = useMap();
  const box = useRef<HTMLDivElement>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (box.current) { L.DomEvent.disableClickPropagation(box.current); L.DomEvent.disableScrollPropagation(box.current); } }, []);
  function locate() {
    setError('');
    if (!navigator.geolocation) { setError('Браузер не умеет определять местоположение'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLocating(false);
      map.setView([coords.latitude, coords.longitude], 17);
    }, failure => {
      setLocating(false);
      setError(failure.code === failure.PERMISSION_DENIED ? 'Доступ к геолокации запрещён в настройках браузера' : 'Не удалось определить местоположение');
    }, { enableHighAccuracy: true, timeout: 10000 });
  }
  const button = 'grid h-11 w-11 place-items-center bg-white text-gray-800 hover:bg-gray-50';
  return <div ref={box} className="absolute bottom-3 right-3 z-[1000] flex flex-col items-end gap-2">
    {error && <p role="status" className="max-w-[14rem] rounded-lg bg-white px-3 py-2 text-xs text-gray-700 shadow">{error}</p>}
    <button type="button" className={`${button} rounded-full border border-gray-200 shadow-md ${locating ? 'text-primary' : ''}`}
      aria-label="Моё местоположение" title="Моё местоположение" onClick={locate}><LocateFixed aria-hidden="true" className="h-5 w-5" /></button>
    <div className="flex flex-col overflow-hidden rounded-xl border border-gray-200 shadow-md">
      <button type="button" className={button} aria-label="Приблизить" onClick={() => map.zoomIn()}><Plus aria-hidden="true" className="h-5 w-5" /></button>
      <button type="button" className={`${button} border-t`} aria-label="Отдалить" onClick={() => map.zoomOut()}><Minus aria-hidden="true" className="h-5 w-5" /></button>
    </div>
  </div>;
}

/** Pick a point: the point is the centre of the map, under the pin. Other chosen points are shown for reference. */
export default function PointPickerMap({ center, letter, others, reader, jump }: {
  center: [number, number]; letter?: string; others: Mark[];
  reader: React.MutableRefObject<(() => [number, number]) | null>; jump: [number, number] | null;
}) {
  return <div className="relative h-full w-full">
    <LeafletMap center={center} zoom={16} style={{ height: '100%', width: '100%' }} className="map-container rounded-xl" zoomControl={false}>
      <TileLayer {...mapTiles} />
      <CenterReader reader={reader} jump={jump} />
      {others.map(mark => <Marker key={mark.letter} position={mark.point} icon={letterIcon(mark.letter)} interactive={false} />)}
      <Controls />
    </LeafletMap>
    <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-[1000] -translate-x-1/2 -translate-y-full">
      {letter
        ? <div className="flex flex-col items-center">
            <span className="grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-primary text-base font-bold text-white shadow-lg">{letter}</span>
            <span className="h-3 w-0.5 bg-primary" />
          </div>
        : <MapPin className="h-11 w-11 fill-primary text-white drop-shadow-lg" strokeWidth={1.5} />}
    </div>
  </div>;
}

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = JSON.stringify(points);
  useEffect(() => {
    const fit = () => {
      map.invalidateSize();
      if (points.length === 1) map.setView(points[0], 15);
      else map.fitBounds(L.latLngBounds(points).pad(0.25), { maxZoom: 16 });
    };
    fit();
    const timer = setTimeout(fit, 200);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

/** A small map with the chosen points, so the author sees what was picked. */
export function PointsPreview({ marks }: { marks: Mark[] }) {
  const points = marks.map(mark => mark.point);
  return <LeafletMap center={points[0]} zoom={14} style={{ height: '100%', width: '100%' }} className="map-container rounded-xl" zoomControl={false}>
    <TileLayer {...mapTiles} />
    <Fit points={points} />
    {points.length > 1 && <Polyline positions={points} pathOptions={{ color: '#2563eb', weight: 3, opacity: 0.7, dashArray: '6 8' }} />}
    {marks.map(mark => <Marker key={mark.letter} position={mark.point} icon={letterIcon(mark.letter)} interactive={false} />)}
  </LeafletMap>;
}
