'use client';

import Avatar from '@/components/profile/Avatar';
import { StarRating } from '@/components/ui/StarRating';
import { type PublicProfile } from '@/lib/api';
import { formatDate, fullName } from '@/lib/categories';
import type { ReactNode } from 'react';

/** Profile card as other people see it. `action` (e.g. "Редактировать") sits in the card's corner. */
export function ProfileCard({ profile, action }: { profile: PublicProfile; action?: ReactNode }) {
  return <header className="card flex flex-wrap items-center gap-4">
    <Avatar src={profile.avatar ? `/api/uploads/${profile.avatar}` : null} name={fullName(profile)} />
    <div className="min-w-0 flex-1 space-y-1">
      <h1 className="break-words text-2xl font-bold">{fullName(profile)}</h1>
      {profile.city && <p className="text-gray-600">{profile.city}</p>}
      <p className="text-gray-700">{profile.average_rating != null
        ? <>★ {profile.average_rating} · отзывов: {profile.rating_count}</>
        : 'Оценок пока нет'} · помог(ла) по заявкам: {profile.helped_count}</p>
    </div>
    {action && <div className="w-full sm:w-auto sm:self-start">{action}</div>}
  </header>;
}

export function ProfileReviews({ profile }: { profile: PublicProfile }) {
  return <section className="card space-y-3">
    <h2 className="text-lg font-semibold">Отзывы</h2>
    {!profile.reviews.length && <p className="text-gray-600">Отзывов пока нет.</p>}
    <ul className="space-y-3">{profile.reviews.map(review => <li key={review.id} className="rounded-lg border p-3">
      <StarRating value={review.rating_value} label={`Оценка ${review.rating_value} из 5`} />
      {review.comment && <p className="mt-1 break-words">{review.comment}</p>}
      <p className="mt-1 text-xs text-gray-600">{review.rater.first_name} · {formatDate(review.created_at)}</p>
    </li>)}</ul>
  </section>;
}
