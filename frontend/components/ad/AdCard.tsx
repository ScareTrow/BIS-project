'use client';

import { AvatarImage } from '@/components/layout/Header';
import type { Application } from '@/lib/api';
import { formatDistance, fullName, KIND_META, timeAgo } from '@/lib/categories';
import { Camera, MapPin, Star } from 'lucide-react';
import Link from 'next/link';
import { CategoryLabel, KindBadge, UrgentBadge } from './AdBadges';

/** The whole card opens the ad. Text only, like a notice board: photos are shown inside the ad, if the author added any. */
export default function AdCard({ ad, href, distance }: { ad: Application; href: string; distance?: number | null }) {
  const author = ad.creator;
  return <Link href={href} scroll={false}
    className={`group relative flex h-full min-w-0 flex-col gap-1.5 overflow-hidden rounded-xl border bg-white p-3 pt-4 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${ad.urgent ? 'border-red-300' : 'border-gray-200'}`}>
    <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: ad.urgent ? '#dc2626' : KIND_META[ad.kind].color }} />
    <div className="flex flex-wrap items-center gap-1.5">
      <KindBadge kind={ad.kind} />
      {ad.urgent && <UrgentBadge />}
      {ad.photos.length > 0 && <span className="ml-auto inline-flex items-center gap-0.5 text-xs text-gray-400" title="Есть фото"><Camera aria-hidden="true" className="h-3.5 w-3.5" />{ad.photos.length}<span className="sr-only"> фото</span></span>}
    </div>
    <CategoryLabel category={ad.category} />
    <p className="line-clamp-3 break-words [overflow-wrap:anywhere] text-sm text-gray-900">{ad.description}</p>
    <div className="mt-auto flex min-w-0 items-center gap-2 pt-1 text-xs text-gray-500">
      <AvatarImage src={author.avatar} name={fullName(author)} className="h-6 w-6 text-[10px]" />
      <span className="min-w-0 truncate font-medium text-gray-700">{author.first_name}</span>
      {author.average_rating != null && <span className="inline-flex shrink-0 items-center gap-0.5"><Star aria-hidden="true" className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{author.average_rating}</span>}
      <span className="ml-auto flex shrink-0 items-center gap-2">
        {distance != null && <span className="inline-flex items-center gap-0.5"><MapPin aria-hidden="true" className="h-3.5 w-3.5" />{formatDistance(distance)}</span>}
        <time dateTime={ad.date}>{timeAgo(ad.date)}</time>
      </span>
    </div>
  </Link>;
}

export function AdCardSkeleton() {
  return <div aria-hidden="true" className="flex overflow-hidden rounded-xl border border-gray-200 bg-white p-3 pt-4">
    <div className="flex flex-1 flex-col gap-2">
      <div className="h-4 w-28 animate-pulse rounded bg-gray-200" />
      <div className="h-3 w-20 animate-pulse rounded bg-gray-200" />
      <div className="h-3 w-full animate-pulse rounded bg-gray-200" />
      <div className="h-3 w-2/3 animate-pulse rounded bg-gray-200" />
    </div>
  </div>;
}
