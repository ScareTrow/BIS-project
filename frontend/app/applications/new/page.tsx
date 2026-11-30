'use client';

import AddressPicker from '@/components/common/AddressPicker';
import PhotoPreviews from '@/components/common/PhotoPreviews';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { Select } from '@/components/ui/Select';
import { apiClient, errorText, type ApplicationCategory, type LocationPoint } from '@/lib/api';
import { ALL_CATEGORIES, CATEGORY_META } from '@/lib/categories';
import { validateRequestPhotos } from '@/lib/requestValidation';
import { useStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

type Errors = Partial<Record<'description' | 'location' | 'photos' | 'submit', string>>;

/** One short form for every category; details such as a delivery route go into the description. */
export default function NewApplicationPage() {
  const router = useRouter();
  const { user, authLoading } = useStore();
  const [category, setCategory] = useState<ApplicationCategory>('food');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState<LocationPoint | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [consent, setConsent] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!authLoading && !user?.is_authenticated) router.replace('/login?next=%2Fapplications%2Fnew');
  }, [authLoading, user?.is_authenticated, router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const text = description.trim();
    const found: Errors = {};
    if (text.length < 10 || text.length > 1000) found.description = 'Описание: от 10 до 1000 символов';
    if (!location) found.location = 'Выберите точку на карте или найдите адрес';
    const photoError = validateRequestPhotos(photos);
    if (photoError) found.photos = photoError;
    setErrors(found);
    if (Object.keys(found).length || !location) return;
    const data = new FormData();
    data.append('category', category);
    data.append('description', text);
    data.append('latitude', String(location.latitude));
    data.append('longitude', String(location.longitude));
    if (location.address) data.append('address', location.address);
    data.append('contact_consent', String(consent));
    photos.forEach(photo => data.append('photos', photo));
    setBusy(true);
    try {
      const result = await apiClient.createApplication(data);
      router.push(`/applications/${result.public_id}`);
    } catch (failure) {
      setErrors({ submit: errorText(failure) });
      setBusy(false);
    }
  }

  if (authLoading || !user?.is_authenticated) return <p className="container mx-auto p-6">Загрузка…</p>;
  return <PageContainer width="form">
    <PageHeader title="Попросить помощь" description="Заявка появится на карте после проверки модератором. Срочная ситуация — используйте SOS на главной." />
    <form className="card space-y-5" onSubmit={submit} noValidate>
      <Select label="Категория" value={category} onChange={setCategory}
        options={ALL_CATEGORIES.map(value => ({ value, label: CATEGORY_META[value].label }))} />
      <Textarea id="request-description" label="Что нужно" rows={5} maxLength={1000} value={description}
        hint={category === 'delivery' ? 'Укажите, что, откуда и куда доставить. Точка на карте — место назначения.' : 'Опишите, чем помочь. Детали можно уточнить с помощником.'}
        error={errors.description} onChange={event => setDescription(event.target.value)} />
      <AddressPicker title={category === 'delivery' ? 'Куда доставить' : 'Где нужна помощь'} value={location}
        onChange={point => { setLocation(point); setErrors(current => ({ ...current, location: undefined })); }} allowCurrentLocation />
      <p className="text-sm text-gray-600">Выбранная точка будет видна всем на карте. Не указывайте номер квартиры — его можно сообщить помощнику лично.</p>
      {errors.location && <p role="alert" className="text-danger-dark">{errors.location}</p>}
      <label className="form-field">Фото (1–3, JPEG или PNG до 10 МБ)
        <input ref={photoInput} className="form-file" type="file" multiple accept="image/jpeg,image/png,.jpg,.jpeg,.jfif,.png"
          onChange={event => { setPhotos(Array.from(event.target.files || [])); setErrors(current => ({ ...current, photos: undefined })); }} />
      </label>
      {errors.photos && <p role="alert" className="text-danger-dark">{errors.photos}</p>}
      <PhotoPreviews photos={photos} onRemove={index => {
        setPhotos(current => current.filter((_, i) => i !== index));
        if (photoInput.current) photoInput.current.value = '';
      }} />
      <label className="flex items-start gap-2 text-sm text-gray-800">
        <input type="checkbox" className="mt-1" checked={consent} onChange={event => setConsent(event.target.checked)} />
        <span>Показывать мой телефон вошедшим пользователям. Без согласия телефон увидят только принятые помощники.
          {!user.phone && <> Телефон пока не указан — добавьте его в <a href="/profile" className="text-primary underline">профиле</a>.</>}</span>
      </label>
      {errors.submit && <p role="alert" className="text-danger-dark">{errors.submit}</p>}
      <Button type="submit" busy={busy}>Отправить на проверку</Button>
    </form>
  </PageContainer>;
}
