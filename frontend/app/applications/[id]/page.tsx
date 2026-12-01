'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Old direct links (Telegram, notifications) open the ad over the feed. */
export default function ApplicationLink() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  useEffect(() => { router.replace(`/?ad=${encodeURIComponent(id)}`); }, [id, router]);
  return <p className="container mx-auto p-6 text-gray-600">Открываем объявление…</p>;
}
