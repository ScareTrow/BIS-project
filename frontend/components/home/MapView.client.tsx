'use client';

import { useEffect } from 'react';
import { TileLayer, useMap } from 'react-leaflet';
import type { MapPosition, useCurrentLocation } from '@/components/common/CurrentLocationControl';
import CurrentLocationMarker from '@/components/common/CurrentLocationMarker';
import LeafletMap from '@/components/common/LeafletMap';
import type { Application, Resource } from '@/lib/api';
import { mapTiles } from '@/lib/mapTiles';
import ApplicationMarker from './ApplicationMarker';
import MapLocateButton from './MapLocateButton';
import MapResizeHandler from './MapResizeHandler';
import ResourceMarker from './ResourceMarker';

function MapCenterController({ center, zoom }: { center: MapPosition; zoom: number }) {
  const map = useMap();
  useEffect(() => { map.setView(center, zoom); }, [center, zoom, map]);
  return null;
}

function FlyToUser({ point }: { point?: MapPosition }) {
  const map = useMap();
  useEffect(() => { if (point) map.setView(point, Math.max(map.getZoom(), 14)); }, [map, point]);
  return null;
}

export default function MapView({ applications = [], resources = [], center, zoom = 11, location }: {
  applications?: Application[];
  resources?: Resource[];
  center: MapPosition;
  zoom?: number;
  location?: ReturnType<typeof useCurrentLocation>;
}) {
  return <div className="relative isolate h-[420px] w-full overflow-hidden rounded-lg border bg-white sm:h-[560px]">
    <LeafletMap center={center} zoom={zoom} style={{ height: '100%', width: '100%' }} className="map-container">
      <MapResizeHandler />
      <MapCenterController center={center} zoom={zoom} />
      <FlyToUser point={location?.fix?.initial} />
      <TileLayer {...mapTiles} />
      {resources.map(resource => <ResourceMarker key={resource.id} resource={resource} />)}
      {applications.map(application => <ApplicationMarker key={application.id} application={application} />)}
      {location?.fix && <CurrentLocationMarker point={location.fix.point} />}
    </LeafletMap>
    {location && <MapLocateButton {...location} />}
  </div>;
}
