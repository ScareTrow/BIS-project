'use client';

import AddressPicker from '@/components/common/AddressPicker';
import PhotoPreviews from '@/components/common/PhotoPreviews';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { apiClient, errorText, type ApplicationCategory, type LocationPoint } from '@/lib/api';
import { ALL_CATEGORIES, CATEGORY_META } from '@/lib/categories';
import { validateRequestPhotos } from '@/lib/requestValidation';
import { useStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

/** A free offer: published at once, no reservations or quantities. */
export default function NewResourcePage() {
  const router = useRouter();
  const { user, authLoading } = useStore();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ApplicationCategory>('clothing');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState<LocationPoint | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [consent, setConsent] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!authLoading && !user?.is_authenticated) router.replace('/login?next=%2Fresources%2Fnew');
  }, [authLoading, user?.is_authenticated, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (name.trim().length < 3) { setError('Название: минимум 3 символа'); return; }
    if (!location) { setError('Выберите точку на карте'); return; }
    if (photos.length) {
      const photoError = validateRequestPhotos(photos, { min: 0 });
      if (photoError) { setError(photoError); return; }
    }
    const data = new FormData();
    data.append('name', name.trim());
    data.append('category', category);
    data.append('description', description.trim());
    data.append('latitude', String(location.latitude));
    data.append('longitude', String(location.longitude));
    if (location.address) data.append('address', location.address);
    data.append('contact_consent', String(consent));
    photos.forEach(photo => data.append('photos', photo));
    setBusy(true);
    try {
      await apiClient.createResource(data);
      router.push('/?tab=resources');
    } catch (failure) {
      setError(errorText(failure));
      setBusy(false);
    }
  }

  if (authLoading || !user?.is_authenticated) return <p className="container mx-auto p-6">Загрузка…</p>;
  return <PageContainer width="form">
    <PageHeader title="Предложить ресурс" description="Например, вещи, продукты или помощь, которую вы готовы отдать бесплатно. Объявление появится сразу; снять его можно в профиле." />
    <form className="card space-y-5" onSubmit={submit} noValidate>
      <Input id="resource-name" label="Название" maxLength={160} value={name} onChange={event => setName(event.target.value)} />
      <Select label="Категория" value={category} onChange={setCategory}
        options={ALL_CATEGORIES.map(value => ({ value, label: CATEGORY_META[value].label }))} />
      <Textarea id="resource-description" label="Описание (необязательно)" rows={4} maxLength={1000}
        value={description} onChange={event => setDescription(event.target.value)} />
      <AddressPicker title="Где забрать" value={location} onChange={setLocation} allowCurrentLocation />
      <label className="form-field">Фото (необязательно, до 3)
        <input className="form-file" type="file" multiple accept="image/jpeg,image/png,.jpg,.jpeg,.jfif,.png"
          onChange={event => setPhotos(Array.from(event.target.files || []))} />
      </label>
      <PhotoPreviews photos={photos} />
      <label className="flex items-start gap-2 text-sm text-gray-800">
        <input type="checkbox" className="mt-1" checked={consent} onChange={event => setConsent(event.target.checked)} />
        <span>Показывать мой телефон вошедшим пользователям, чтобы со мной могли связаться.</span>
      </label>
      {error && <p role="alert" className="text-danger-dark">{error}</p>}
      <Button type="submit" busy={busy}>Опубликовать</Button>
    </form>
  </PageContainer>;
}
