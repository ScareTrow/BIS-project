'use client';

import PhotoGallery from '@/components/common/PhotoGallery';
import type { Resource } from '@/lib/api';
import { fullName } from '@/lib/categories';
import { useStore } from '@/lib/store';
import Link from 'next/link';

/** Name, description, photos and how to reach the owner. No reservations: people agree directly. */
export default function ResourceDetails({ resource, compact = false }: { resource: Resource; compact?: boolean }) {
  const user = useStore(state => state.user);
  return <div className="space-y-2 text-sm">
    <p className="text-base font-semibold text-gray-900">{resource.name}</p>
    {resource.description && <p className={`break-words text-gray-700 ${compact ? 'line-clamp-4' : ''}`}>{resource.description}</p>}
    {resource.address && <p className="text-gray-600">{resource.address}</p>}
    <PhotoGallery photos={resource.photos.map((src, i) => ({ src, alt: `${resource.name}, фото ${i + 1}` }))} />
    <p className="text-gray-700">Предлагает: <Link href={`/users/${resource.owner.id}`} className="text-primary hover:underline">{fullName(resource.owner)}</Link></p>
    {resource.owner_contact?.phone
      ? <p>Телефон: <a className="font-semibold text-primary" href={`tel:${resource.owner_contact.phone}`}>{resource.owner_contact.phone}</a></p>
      : user?.is_authenticated
        ? <p className="text-gray-600">Владелец не указал телефон для связи.</p>
        : <p className="text-gray-600"><Link href="/login?next=%2F%3Ftab%3Dresources" className="text-primary underline">Войдите</Link>, чтобы увидеть контакты.</p>}
  </div>;
}
