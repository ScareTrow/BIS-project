'use client';

import CategoryBadge from '@/components/common/CategoryBadge';
import { SosBadge } from '@/components/ui/StatusBadge';
import { Badge } from '@/components/ui/Badge';
import type { Application } from '@/lib/api';
import { CATEGORY_META } from '@/lib/categories';
import L from 'leaflet';
import Link from 'next/link';
import { useMemo } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Marker, Popup } from 'react-leaflet';

export default function ApplicationMarker({ application }: { application: Application }) {
  const { category, is_sos, priority } = application;
  const { Icon, color, label } = CATEGORY_META[category] || CATEGORY_META.household;
  const high = priority === 'high';
  const icon = useMemo(() => L.divIcon({
    className: 'application-marker',
    html: renderToStaticMarkup(
      <div className={['application-pin', (is_sos || high) && 'application-pin-sos'].filter(Boolean).join(' ')}
        style={{ backgroundColor: is_sos || high ? '#dc2626' : color }}>
        <Icon size={17} aria-hidden="true" />
        {is_sos && <span aria-hidden="true">!</span>}
      </div>),
    iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -34],
  }), [Icon, color, is_sos, high]);

  return <Marker position={[application.latitude, application.longitude]} icon={icon}
    title={[label, is_sos && 'SOS', high && 'высокий приоритет'].filter(Boolean).join(' · ')}
    zIndexOffset={is_sos ? 1000 : high ? 500 : 0}>
    <Popup>
      <div className="min-w-[200px] space-y-2 p-1">
        <div className="flex flex-wrap items-center gap-2">
          <CategoryBadge category={category} />
          {is_sos && <SosBadge reviewed={application.sos_reviewed} />}
          {!is_sos && high && <Badge tone="danger">Срочно</Badge>}
        </div>
        <p className="line-clamp-3 text-sm text-gray-700">{application.description}</p>
        {application.accepted_count > 0 && <p className="text-xs text-gray-600">Уже помогают: {application.accepted_count}</p>}
        <Link href={`/applications/${application.public_id}`} className="text-sm font-semibold text-primary hover:underline">
          Открыть заявку и откликнуться
        </Link>
      </div>
    </Popup>
  </Marker>;
}
