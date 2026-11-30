'use client';

import { useEffect } from 'react';
import { TileLayer, useMap } from 'react-leaflet';
import { useCurrentLocation, type MapPosition } from '@/components/common/CurrentLocationControl';
import FlyToPoint from '@/components/common/FlyToPoint';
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

export default function MapView({ applications = [], resources = [], center, zoom = 11, location }: {
  applications?: Application[];
  resources?: Resource[];
  center: MapPosition;
  zoom?: number;
  location?: ReturnType<typeof useCurrentLocation>;
}) {
  // Every map gets the "my location" button; pages may share their own tracker.
  const ownLocation = useCurrentLocation();
  const tracker = location || ownLocation;
  // Own fix or shared geolocation (profile setting): the user is on every map and moves with them.
  const me = tracker.point;
  return <div className="relative isolate h-[420px] w-full overflow-hidden rounded-lg border bg-white sm:h-[560px]">
    <LeafletMap center={center} zoom={zoom} style={{ height: '100%', width: '100%' }} className="map-container">
      <MapResizeHandler />
      <MapCenterController center={center} zoom={zoom} />
      <FlyToPoint point={tracker.point} request={tracker.request} />
      <TileLayer {...mapTiles} />
      {resources.map(resource => <ResourceMarker key={resource.id} resource={resource} />)}
      {applications.map(application => <ApplicationMarker key={application.id} application={application} />)}
      {me && <CurrentLocationMarker point={me} />}
    </LeafletMap>
    <MapLocateButton {...tracker} />
  </div>;
}
