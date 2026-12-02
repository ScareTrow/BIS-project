'use client';

import { ProfileCard, ProfileReviews } from '@/components/profile/PublicProfileView';
import { buttonClassName } from '@/components/ui/Button';
import { PageContainer } from '@/components/ui/PageContainer';
import { apiClient, type PublicProfile } from '@/lib/api';
import { useStore } from '@/lib/store';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

export default function UserProfilePage() {
  const { id } = useParams<{ id: string }>();
  const me = useStore(state => state.user);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => { apiClient.getUser(Number(id)).then(setProfile).catch(() => setMissing(true)); }, [id]);

  if (missing) return <PageContainer width="content"><p className="card">Пользователь не найден.</p></PageContainer>;
  if (!profile) return <p className="container mx-auto p-6">Загрузка…</p>;
  const own = me?.is_authenticated && me.id === profile.id;
  return <PageContainer width="content">
    <ProfileCard profile={profile}
      action={own && <Link href="/profile?edit=1" className={buttonClassName({ variant: 'secondary', size: 'sm', className: 'w-full sm:w-auto' })}>Редактировать</Link>} />
    <ProfileReviews profile={profile} />
  </PageContainer>;
}
