'use client';

import CurrentLocationMarker from '@/components/common/CurrentLocationMarker';
import LeafletMap from '@/components/common/LeafletMap';
import type { Application } from '@/lib/api';
import { CATEGORY_META, KIND_META, URGENT_COLOR } from '@/lib/categories';
import { mapTiles } from '@/lib/mapTiles';
import L from 'leaflet';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Marker, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet';

export interface MapState { center: [number, number]; zoom: number }

const CLUSTER_PX = 56;

function pinIcon(ad: Application) {
  const { Icon } = CATEGORY_META[ad.category] || CATEGORY_META.household;
  const color = ad.urgent ? URGENT_COLOR : KIND_META[ad.kind].color;
  return L.divIcon({
    className: 'ad-marker',
    html: renderToStaticMarkup(<div className={`ad-pin ${ad.urgent ? 'ad-pin-urgent' : ''}`} style={{ background: color }}>
      <Icon size={16} aria-hidden="true" />{ad.urgent && <b aria-hidden="true">!</b>}
    </div>),
    iconSize: [34, 34], iconAnchor: [17, 34],
  });
}

function clusterIcon(items: Application[]) {
  const urgent = items.some(item => item.urgent);
  const kinds = new Set(items.map(item => item.kind));
  const color = urgent ? URGENT_COLOR : kinds.size > 1 ? '#475569' : KIND_META[items[0].kind].color;
  const size = items.length < 10 ? 36 : items.length < 100 ? 44 : 52;
  return L.divIcon({
    className: 'ad-cluster-icon',
    html: `<div class="ad-cluster" style="width:${size}px;height:${size}px;background:${color}">${items.length}</div>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  });
}

const destinationIcon = L.divIcon({
  className: 'ad-marker',
  html: '<div style="display:grid;place-items:center;width:24px;height:24px;border-radius:9999px;background:#0e7490;color:#fff;font:700 12px/1 sans-serif;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)">Б</div>',
  iconSize: [24, 24], iconAnchor: [12, 12],
});

/** Delivery ads: a dashed line from the pickup pin (A) to where to deliver (B). */
function Routes({ items, onOpen }: { items: Application[]; onOpen: (ad: Application) => void }) {
  return <>{items.filter(ad => ad.destination).map(ad => {
    const to: [number, number] = [ad.destination!.latitude, ad.destination!.longitude];
    return <Fragment key={`route-${ad.id}`}>
      <Polyline positions={[[ad.latitude, ad.longitude], to]}
        pathOptions={{ color: '#0e7490', weight: 3, opacity: 0.7, dashArray: '6 8' }}
        eventHandlers={{ click: () => onOpen(ad) }} />
      <Marker position={to} icon={destinationIcon} title={`Доставка, точка Б: ${ad.destination!.address || 'куда доставить'}`}
        keyboard eventHandlers={{ click: () => onOpen(ad) }} />
    </Fragment>;
  })}</>;
}

/** Groups pins that would overlap at the current zoom; a click on a group zooms into it. */
function Pins({ items, onOpen }: { items: Application[]; onOpen: (ad: Application) => void }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const groups = useMemo(() => {
    const cells = new Map<string, Application[]>();
    for (const item of items) {
      const point = map.project([item.latitude, item.longitude], zoom);
      const key = `${Math.floor(point.x / CLUSTER_PX)}:${Math.floor(point.y / CLUSTER_PX)}`;
      const cell = cells.get(key);
      if (cell) cell.push(item); else cells.set(key, [item]);
    }
    return Array.from(cells.values());
  }, [items, zoom, map]);
  const icons = useRef(new Map<string, L.DivIcon>());
  const iconFor = (ad: Application) => {
    const key = `${ad.kind}:${ad.category}:${ad.urgent}`;
    let icon = icons.current.get(key);
    if (!icon) { icon = pinIcon(ad); icons.current.set(key, icon); }
    return icon;
  };
  return <>{groups.map(group => {
    if (group.length === 1 || zoom >= map.getMaxZoom()) {
      return group.map(ad => <Marker key={ad.id} position={[ad.latitude, ad.longitude]} icon={iconFor(ad)}
        zIndexOffset={ad.urgent ? 1000 : 0} title={`${KIND_META[ad.kind].label}${ad.urgent ? ', срочно' : ''}: ${CATEGORY_META[ad.category]?.label}`}
        keyboard eventHandlers={{ click: () => onOpen(ad) }} />);
    }
    const lat = group.reduce((sum, ad) => sum + ad.latitude, 0) / group.length;
    const lng = group.reduce((sum, ad) => sum + ad.longitude, 0) / group.length;
    return <Marker key={`c-${group[0].id}-${group.length}`} position={[lat, lng]} icon={clusterIcon(group)}
      zIndexOffset={group.some(ad => ad.urgent) ? 900 : 100} title={`Объявлений: ${group.length}`}
      eventHandlers={{ click: () => {
        const bounds = L.latLngBounds(group.map(ad => [ad.latitude, ad.longitude] as [number, number]));
        if (bounds.getNorthEast().equals(bounds.getSouthWest())) map.setView(bounds.getCenter(), Math.min(map.getZoom() + 3, map.getMaxZoom()));
        else map.fitBounds(bounds.pad(0.3), { maxZoom: map.getMaxZoom() });
      } }} />;
  })}</>;
}

function ViewKeeper({ onChange }: { onChange: (state: MapState) => void }) {
  const map = useMap();
  useMapEvents({ moveend: () => { const c = map.getCenter(); onChange({ center: [c.lat, c.lng], zoom: map.getZoom() }); } });
  return null;
}

/** Moves the map when the requested view changes (a new city), never on simple re-renders. */
function ViewSetter({ view }: { view: MapState & { key: string } }) {
  const map = useMap();
  const last = useRef(view.key);
  useEffect(() => {
    if (last.current === view.key) return;
    last.current = view.key;
    map.setView(view.center, view.zoom);
  }, [map, view]);
  return null;
}

function Controls({ onLocate, locating, children }: { onLocate: () => void; locating?: boolean; children?: ReactNode }) {
  const map = useMap();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) { L.DomEvent.disableClickPropagation(box.current); L.DomEvent.disableScrollPropagation(box.current); }
  }, []);
  const button = 'grid h-11 w-11 place-items-center bg-white text-gray-800 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
  return <div ref={box} className="absolute bottom-6 right-3 z-[1000] flex flex-col items-end gap-2">
    {children}
    <div className="flex flex-col overflow-hidden rounded-xl border border-gray-200 shadow-md">
      <button type="button" className={button} aria-label="Приблизить" title="Приблизить" onClick={() => map.zoomIn()}><Plus aria-hidden="true" className="h-5 w-5" /></button>
      <button type="button" className={`${button} border-t`} aria-label="Отдалить" title="Отдалить" onClick={() => map.zoomOut()}><Minus aria-hidden="true" className="h-5 w-5" /></button>
    </div>
    <button type="button" className={`${button} rounded-full border border-gray-200 shadow-md ${locating ? 'text-primary' : ''}`}
      aria-label="Моё местоположение" title="Моё местоположение" onClick={onLocate}>
      <LocateFixed aria-hidden="true" className="h-5 w-5" />
    </button>
  </div>;
}

function Locator({ point, request }: { point: [number, number] | null; request: number }) {
  const map = useMap();
  const handled = useRef(0);
  useEffect(() => {
    if (!point || !request || handled.current === request) return;
    handled.current = request;
    map.setView(point, Math.max(map.getZoom(), 15));
  }, [map, point, request]);
  return null;
}

function TileWatch({ onFail }: { onFail: () => void }) {
  const counts = useRef({ ok: 0, failed: 0 });
  const map = useMap();
  useEffect(() => {
    const ok = () => { counts.current.ok++; };
    const failed = () => { counts.current.failed++; if (counts.current.failed >= 6 && counts.current.ok === 0) onFail(); };
    map.on('tileload', ok);
    map.on('tileerror', failed);
    return () => { map.off('tileload', ok); map.off('tileerror', failed); };
  }, [map, onFail]);
  return null;
}

function CenterReader({ reader }: { reader: React.MutableRefObject<(() => [number, number]) | null> }) {
  const map = useMap();
  useEffect(() => { reader.current = () => { const c = map.getCenter(); return [c.lat, c.lng]; }; }, [map, reader]);
  useEffect(() => {
    const jump = (event: Event) => map.setView((event as CustomEvent<[number, number]>).detail, 17);
    window.addEventListener('asar:map-jump', jump);
    return () => window.removeEventListener('asar:map-jump', jump);
  }, [map]);
  return null;
}

export default function FeedMap({ items, view, onOpen, onView, me, locate, onTileFail, picking, centerReader, overlay }: {
  items: Application[];
  view: MapState & { key: string };
  onOpen: (ad: Application) => void;
  onView: (state: MapState) => void;
  me: [number, number] | null;
  locate: { request: number; run: () => void; point: [number, number] | null };
  onTileFail: () => void;
  picking?: boolean;
  centerReader?: React.MutableRefObject<(() => [number, number]) | null>;
  overlay?: ReactNode;
}) {
  // Guests get delivery ads without a place: those stay in the list only.
  const placed = useMemo(() => items.filter(ad => ad.latitude != null && ad.longitude != null), [items]);
  return <LeafletMap center={view.center} zoom={view.zoom} style={{ height: '100%', width: '100%' }} className="map-container" zoomControl={false}>
    <TileLayer {...mapTiles} />
    <TileWatch onFail={onTileFail} />
    <ViewSetter view={view} />
    <ViewKeeper onChange={onView} />
    <Locator point={locate.point} request={locate.request} />
    {centerReader && <CenterReader reader={centerReader} />}
    {!picking && <Routes items={placed} onOpen={onOpen} />}
    {!picking && <Pins items={placed} onOpen={onOpen} />}
    {me && <CurrentLocationMarker point={me} />}
    <Controls onLocate={locate.run}>{overlay}</Controls>
  </LeafletMap>;
}
