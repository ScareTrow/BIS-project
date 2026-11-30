'use client';

import AddressPicker from '@/components/common/AddressPicker';
import PhotoPreviews from '@/components/common/PhotoPreviews';
import { Textarea } from '@/components/ui/Input';
import { useEffect, useRef, useState } from 'react';
import { apiClient, errorText, LocationPoint } from '@/lib/api';
import { validateRequestPhotos } from '@/lib/requestValidation';

/** SOS: photo + location, published at once (TSIS US-10) and checked by a moderator afterwards. */
export default function SOSDialog({ onClose, onCreated }: {
  onClose: () => void;
  onCreated: (point: [number, number]) => void;
}) {
  const [point, setPoint] = useState<LocationPoint | null>(null);
  const [editingLocation, setEditingLocation] = useState(false);
  const [status, setStatus] = useState('Определяем ваше местоположение…');
  const [errors, setErrors] = useState<Partial<Record<'photos' | 'location' | 'submit', string>>>({});
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (element.showModal) element.showModal(); else element.open = true;
    return () => { if (element.close) element.close(); else element.open = false; };
  }, []);

  useEffect(() => {
    let mounted = true;
    if (!navigator.geolocation) { setEditingLocation(true); setStatus('Геолокация недоступна — выберите место на карте.'); return; }
    navigator.geolocation.getCurrentPosition(position => {
      if (!mounted) return;
      setPoint(current => current || { latitude: position.coords.latitude, longitude: position.coords.longitude, address: '' });
      setStatus('Местоположение определено.');
    }, () => {
      if (mounted) { setEditingLocation(true); setStatus('Нет доступа к геолокации — выберите место на карте.'); }
    }, { timeout: 8000, maximumAge: 0, enableHighAccuracy: true });
    return () => { mounted = false; };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});
    if (!point) { setErrors({ location: 'Выберите место на карте' }); return; }
    const photoError = validateRequestPhotos(photos);
    if (photoError) { setErrors({ photos: photoError }); return; }
    const data = new FormData();
    data.append('latitude', String(point.latitude));
    data.append('longitude', String(point.longitude));
    if (point.address) data.append('address', point.address);
    if (description.trim()) data.append('description', description.trim());
    data.append('contact_consent', 'true');
    photos.forEach(photo => data.append('photos', photo));
    setBusy(true);
    try {
      await apiClient.createSOS(data);
      onCreated([point.latitude, point.longitude]);
    } catch (failure) {
      setErrors({ submit: errorText(failure) });
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="sos-title"
    className="z-[2000] m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-lg bg-white backdrop:bg-black/50"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={submit} noValidate className="mx-auto max-w-xl space-y-4 rounded-lg bg-white p-6">
      <div className="flex justify-between gap-4">
        <h2 id="sos-title" className="text-2xl font-bold text-danger-dark">SOS</h2>
        <button type="button" autoFocus disabled={busy} onClick={onClose} className="rounded-md px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100">Закрыть</button>
      </div>
      <p className="rounded-md bg-red-50 p-3 text-sm text-red-900">
        При угрозе жизни сначала звоните <a href="tel:112" className="font-bold underline">112</a>. ASAR не заменяет экстренные службы:
        SOS сразу появится на карте и придёт людям рядом, модератор проверит его позже.
      </p>
      <label className="form-field">Фото места (1–3, JPEG/PNG)
        <span className="btn btn-secondary relative w-fit cursor-pointer">
          Сделать или выбрать фото
          <input type="file" multiple accept="image/*" capture="environment" className="absolute inset-0 w-full cursor-pointer opacity-0"
            onChange={event => { setPhotos(Array.from(event.target.files ?? [])); setErrors(current => ({ ...current, photos: undefined })); }} />
        </span>
      </label>
      {errors.photos && <p role="alert" className="text-danger-dark">{errors.photos}</p>}
      <PhotoPreviews photos={photos} />
      <p role="status">{status}</p>
      {point && !editingLocation && <button type="button" className="text-primary underline" onClick={() => setEditingLocation(true)}>Изменить место</button>}
      {editingLocation && <AddressPicker title="Место" value={point} onChange={place => {
        setPoint(place);
        setErrors(current => ({ ...current, location: undefined }));
      }} />}
      {errors.location && <p role="alert" className="text-danger-dark">{errors.location}</p>}
      <Textarea id="sos-description" label="Что случилось (необязательно)" rows={2} maxLength={1000}
        value={description} onChange={event => setDescription(event.target.value)} />
      {errors.submit && <p role="alert" className="text-danger-dark">{errors.submit}</p>}
      <button type="submit" className="btn bg-red-600 text-white" disabled={busy || !point}>{busy ? 'Отправляем…' : 'Отправить SOS'}</button>
    </form>
  </dialog>;
}
