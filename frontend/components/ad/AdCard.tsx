'use client';

import { AvatarImage } from '@/components/layout/Header';
import type { Application } from '@/lib/api';
import { formatDistance, fullName, KIND_META, thumbUrl, timeAgo } from '@/lib/categories';
import { ImageOff, MapPin, Star } from 'lucide-react';
import Link from 'next/link';
import { CategoryLabel, KindBadge, UrgentBadge } from './AdBadges';

/** The whole card opens the ad. No response counts, no statuses: only what helps to decide. */
export default function AdCard({ ad, href, distance, eager = false }: { ad: Application; href: string; distance?: number | null; eager?: boolean }) {
  const author = ad.creator;
  return <Link href={href} scroll={false}
    className={`group flex h-full min-w-0 gap-3 overflow-hidden rounded-xl border bg-white p-2.5 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-col sm:gap-0 sm:p-0 ${ad.urgent ? 'border-red-300' : 'border-gray-200'}`}>
    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-gray-100 sm:aspect-[4/3] sm:h-auto sm:w-full sm:rounded-none">
      {ad.photos[0]
        ? <img src={thumbUrl(ad.photos[0])} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" fetchPriority={eager ? 'high' : 'auto'} width={480} height={360} className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]" />
        : <span className="grid h-full w-full place-items-center text-gray-400"><ImageOff aria-hidden="true" className="h-6 w-6" /></span>}
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: ad.urgent ? '#dc2626' : KIND_META[ad.kind].color }} />
    </div>
    <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <KindBadge kind={ad.kind} />
        {ad.urgent && <UrgentBadge />}
      </div>
      <CategoryLabel category={ad.category} />
      <p className="line-clamp-2 break-words text-sm text-gray-900 sm:line-clamp-3">{ad.description}</p>
      <div className="mt-auto flex min-w-0 items-center gap-2 pt-1 text-xs text-gray-500">
        <AvatarImage src={author.avatar} name={fullName(author)} className="h-6 w-6 text-[10px]" />
        <span className="min-w-0 truncate font-medium text-gray-700">{author.first_name}</span>
        {author.average_rating != null && <span className="inline-flex shrink-0 items-center gap-0.5"><Star aria-hidden="true" className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{author.average_rating}</span>}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {distance != null && <span className="inline-flex items-center gap-0.5"><MapPin aria-hidden="true" className="h-3.5 w-3.5" />{formatDistance(distance)}</span>}
          <time dateTime={ad.date}>{timeAgo(ad.date)}</time>
        </span>
      </div>
    </div>
  </Link>;
}

export function AdCardSkeleton() {
  return <div aria-hidden="true" className="flex gap-3 overflow-hidden rounded-xl border border-gray-200 bg-white p-2.5 sm:flex-col sm:gap-0 sm:p-0">
    <div className="h-24 w-24 shrink-0 animate-pulse rounded-lg bg-gray-200 sm:aspect-[4/3] sm:h-auto sm:w-full sm:rounded-none" />
    <div className="flex flex-1 flex-col gap-2 sm:p-3">
      <div className="h-4 w-28 animate-pulse rounded bg-gray-200" />
      <div className="h-3 w-20 animate-pulse rounded bg-gray-200" />
      <div className="h-3 w-full animate-pulse rounded bg-gray-200" />
      <div className="h-3 w-2/3 animate-pulse rounded bg-gray-200" />
    </div>
  </div>;
}
