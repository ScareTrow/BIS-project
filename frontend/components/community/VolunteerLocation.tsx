'use client';

import { useState } from 'react';
import AddressPicker from '@/components/common/AddressPicker';
import { Button } from '@/components/ui/Button';
import { apiClient, errorText, LocationPoint } from '@/lib/api';
import { useStore } from '@/lib/store';

/** Optional, one-off point for "help needed within 10 km" Telegram notices. No background tracking. */
export default function VolunteerLocation() {
  const { user, setUser } = useStore();
  const [point, setPoint] = useState<LocationPoint | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function save() {
    if (!point) { setMessage('Выберите точку на карте'); return; }
    setBusy(true);
    try {
      const { user: fresh } = await apiClient.saveLocation(point.latitude, point.longitude);
      setUser({ ...fresh, is_authenticated: true });
      setEditing(false);
      setMessage('Местоположение сохранено');
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }

  async function clear() {
    setBusy(true);
    try {
      const { user: fresh } = await apiClient.clearLocation();
      setUser({ ...fresh, is_authenticated: true });
      setMessage('Местоположение удалено, оповещения о заявках рядом отключены');
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }

  return <div className="space-y-3">
    <p className="text-sm text-gray-700">
      Если сохранить точку и привязать Telegram, бот будет сообщать о новых заявках в радиусе 10 км.
      Точка никому не показывается, её можно изменить или удалить в любой момент.
    </p>
    <p className="text-sm font-medium">{user?.has_location ? 'Местоположение сохранено' : 'Местоположение не указано'}</p>
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" disabled={busy} onClick={() => setEditing(true)}>{user?.has_location ? 'Изменить' : 'Указать местоположение'}</Button>
      {user?.has_location && <Button variant="ghost" size="sm" busy={busy} onClick={clear}>Удалить</Button>}
    </div>
    {editing && <>
      <AddressPicker title="Где вы готовы помогать" value={point} onChange={setPoint} allowCurrentLocation />
      <Button busy={busy} disabled={!point} onClick={save}>Сохранить местоположение</Button>
    </>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </div>;
}
