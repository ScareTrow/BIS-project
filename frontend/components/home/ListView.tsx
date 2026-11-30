import CategoryBadge from '@/components/common/CategoryBadge';
import { Badge } from '@/components/ui/Badge';
import { SosBadge, StatusBadge } from '@/components/ui/StatusBadge';
import type { Application } from '@/lib/api';
import { formatDate } from '@/lib/categories';
import { MapPin, Users } from 'lucide-react';
import Link from 'next/link';

export default function ListView({ applications, showStatus = false }: { applications: Application[]; showStatus?: boolean }) {
  return <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
    {applications.map(app => <li key={app.id} className="min-w-0">
      <Link href={'/applications/' + app.public_id}
        className={`card flex h-full flex-col gap-3 transition-shadow hover:shadow-md ${app.is_sos || app.priority === 'high' ? 'border-red-300' : ''}`}>
        <div className="flex flex-wrap items-center gap-2">
          <CategoryBadge category={app.category} />
          {app.is_sos && <SosBadge reviewed={app.sos_reviewed} />}
          {!app.is_sos && app.priority === 'high' && <Badge tone="danger">Срочно</Badge>}
          {showStatus && <StatusBadge status={app.status} />}
        </div>
        <p className="line-clamp-3 flex-1 break-words text-gray-900">{app.description}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600">
          {(app.address || app.city) && <span className="inline-flex min-w-0 items-center gap-1 break-words">
            <MapPin aria-hidden="true" className="h-4 w-4 shrink-0" />{app.address || app.city}
          </span>}
          {app.accepted_count > 0 && <span className="inline-flex items-center gap-1"><Users aria-hidden="true" className="h-4 w-4" />помогают: {app.accepted_count}</span>}
          <time dateTime={app.date}>{formatDate(app.date)}</time>
        </div>
      </Link>
    </li>)}
  </ul>;
}
