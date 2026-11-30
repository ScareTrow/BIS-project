'use client';

import { mapTiles } from '@/lib/mapTiles';

import { useEffect, useRef } from 'react';
import { TileLayer, Marker, useMapEvents, useMap } from 'react-leaflet';
import MapContainer from './LeafletMap';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import LeafletIconFix from './LeafletIconFix';
import CurrentLocationMarker from './CurrentLocationMarker';
import { useCurrentLocation, type MapPosition } from './CurrentLocationControl';
import FlyToPoint from './FlyToPoint';
import MapLocateButton from '@/components/home/MapLocateButton';

interface ApplicationMapProps {
  center: [number, number];
  onLocationSelect: (lat: number, lng: number) => void;
  selected?: boolean;
  userPosition?: MapPosition;
  /** Bump to zoom in on `center` (current location found, search result picked). Map clicks only move the pin. */
  focus?: number;
}

function LocationMarker({ onLocationSelect }: { onLocationSelect: (lat: number, lng: number) => void }) {
  const markerRef = useRef<L.Marker>(null);

  useMapEvents({
    click(e) {
      const { lat, lng } = e.latlng;
      onLocationSelect(lat, lng);
      
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      }
    },
  });

  return null;
}

function MapUpdater({ center }: { center: [number, number] }) {
  const map = useMap();
  
  useEffect(() => {
    map.setView(center, map.getZoom());
  }, [center, map]);
  
  return null;
}

// Глобальная инициализация иконок Leaflet (выполняется один раз при загрузке модуля)
if (typeof window !== 'undefined') {
  delete (L.Icon.Default.prototype as any)._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
    iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
  });
}

export default function ApplicationMap({ center, onLocationSelect, selected = true, userPosition, focus = 0 }: ApplicationMapProps) {
  const markerRef = useRef<L.Marker>(null);
  const location = useCurrentLocation();
  const ownPosition = userPosition || location.point;

  useEffect(() => {
    // Дополнительная инициализация на случай, если глобальная не сработала
    delete (L.Icon.Default.prototype as any)._getIconUrl;
    L.Icon.Default.mergeOptions({
      iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
      iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
      shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
    });
  }, []);

  useEffect(() => {
    if (markerRef.current) {
      markerRef.current.setLatLng(center);
    }
  }, [center]);

  return (
    <div className="relative isolate overflow-hidden rounded-lg border border-gray-200" style={{ height: '360px', width: '100%' }}>
    <MapContainer
      center={center}
      zoom={12}
      style={{ height: '100%', width: '100%', maxWidth: '100%' }}
      className="w-full h-full"
    >
      <LeafletIconFix />
      <MapUpdater center={center} />
      <TileLayer {...mapTiles} />
      {selected && <Marker
        position={center} 
        ref={markerRef}
        icon={new L.Icon.Default({
          iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
          iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
          shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
        })}
      />}
      <LocationMarker onLocationSelect={onLocationSelect} />
      <FlyToPoint point={location.point} request={location.request} />
      <FlyToPoint point={center} request={focus} />
      {ownPosition && <CurrentLocationMarker point={ownPosition} />}
    </MapContainer>
    <MapLocateButton {...location} />
    </div>
  );
}

