'use client';

import { PageContainer } from '@/components/ui/PageContainer';
import { StarRating } from '@/components/ui/StarRating';
import { apiClient, type PublicProfile } from '@/lib/api';
import { formatDate, fullName } from '@/lib/categories';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

export default function UserProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => { apiClient.getUser(Number(id)).then(setProfile).catch(() => setMissing(true)); }, [id]);

  if (missing) return <PageContainer width="content"><p className="card">Пользователь не найден.</p></PageContainer>;
  if (!profile) return <p className="container mx-auto p-6">Загрузка…</p>;
  return <PageContainer width="content">
    <header className="card flex flex-wrap items-center gap-4">
      {profile.avatar
        ? <img src={`/api/uploads/${profile.avatar}`} alt="" className="h-20 w-20 rounded-full border object-cover" />
        : <span className="grid h-20 w-20 place-items-center rounded-full bg-blue-100 text-3xl font-bold text-blue-700">{profile.first_name[0]}</span>}
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">{fullName(profile)}</h1>
        {profile.city && <p className="text-gray-600">{profile.city}</p>}
        <p className="text-gray-700">{profile.average_rating != null
          ? <>★ {profile.average_rating} · отзывов: {profile.rating_count}</>
          : 'Оценок пока нет'} · помог(ла) по заявкам: {profile.helped_count}</p>
      </div>
    </header>
    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Отзывы</h2>
      {!profile.reviews.length && <p className="text-gray-600">Отзывов пока нет.</p>}
      <ul className="space-y-3">{profile.reviews.map(review => <li key={review.id} className="rounded-lg border p-3">
        <StarRating value={review.rating_value} label={`Оценка ${review.rating_value} из 5`} />
        {review.comment && <p className="mt-1 break-words">{review.comment}</p>}
        <p className="mt-1 text-xs text-gray-600">{review.rater.first_name} · {formatDate(review.created_at)}</p>
      </li>)}</ul>
    </section>
  </PageContainer>;
}
