'use client';

import CategoryBadge from '@/components/common/CategoryBadge';
import type { Resource } from '@/lib/api';
import L from 'leaflet';
import { MapPinned } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Marker, Popup } from 'react-leaflet';
import ResourceDetails from './ResourceDetails';

export function ResourceSymbol() {
  return <span className="resource-marker resource-marker-available"><MapPinned size={17} aria-hidden="true" /></span>;
}

const resourceIcon = typeof window === 'undefined' ? undefined : L.divIcon({
  className: 'resource-marker-icon', html: renderToStaticMarkup(<ResourceSymbol />),
  iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14],
});

export default function ResourceMarker({ resource }: { resource: Resource }) {
  return <Marker position={[resource.latitude, resource.longitude]} icon={resourceIcon} title={resource.name}>
    <Popup>
      <div className="min-w-[200px] max-w-[260px] space-y-2 p-1">
        <CategoryBadge category={resource.category} />
        <ResourceDetails resource={resource} compact />
      </div>
    </Popup>
  </Marker>;
}
