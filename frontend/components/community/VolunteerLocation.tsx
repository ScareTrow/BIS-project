'use client';

import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiClient, errorText } from '@/lib/api';
import { deviceChoice, setDeviceChoice, useGeo } from '@/lib/geo';
import { useStore } from '@/lib/store';

const DENIED = 'Включите геолокацию, чтобы получать уведомления о новых заявках поблизости через Telegram.';

/** Turns location sharing on or off; GeoTracker keeps the point current while the site is open. */
export default function VolunteerLocation() {
  const { user, setUser } = useStore();
  const { status, set, bump } = useGeo();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const denied = status === 'denied';
  const enabled = Boolean(user?.has_location) && !denied && deviceChoice() !== 'off';

  function enable() {
    setMessage(null);
    if (!navigator.geolocation) { setMessage({ text: DENIED, error: true }); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const { user: fresh } = await apiClient.saveLocation(coords.latitude, coords.longitude);
        setDeviceChoice('on');
        set({ position: [coords.latitude, coords.longitude], status: 'on' });
        setUser({ ...fresh, is_authenticated: true });
        bump();
      } catch (error) { setMessage({ text: errorText(error), error: true }); }
      finally { setBusy(false); }
    }, error => {
      setBusy(false);
      if (error.code === error.PERMISSION_DENIED) set({ position: null, status: 'denied' });
      else setMessage({ text: 'Не удалось определить местоположение. Попробуйте ещё раз.', error: true });
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  }

  async function disable() {
    setBusy(true);
    setMessage(null);
    try {
      const { user: fresh } = await apiClient.clearLocation();
      setDeviceChoice('off');
      set({ position: null, status: 'off' });
      setUser({ ...fresh, is_authenticated: true });
      bump();
    } catch (error) { setMessage({ text: errorText(error), error: true }); }
    finally { setBusy(false); }
  }

  return <div className="space-y-3">
    <p className="text-sm text-gray-700">
      Разрешите доступ к геолокации, чтобы получать уведомления о новых заявках в радиусе 10 км от вас.
    </p>
    {enabled
      ? <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700">
            <MapPin className="h-4 w-4" aria-hidden="true" />Геолокация включена
          </p>
          <Button variant="ghost" size="sm" busy={busy} onClick={disable}>Отключить геолокацию</Button>
        </div>
      : <>
          {denied && <p role="alert" className="text-sm text-amber-900">{DENIED}</p>}
          <Button variant="secondary" size="sm" busy={busy} onClick={enable}>
            <MapPin className="h-4 w-4" aria-hidden="true" />Включить геолокацию
          </Button>
        </>}
    {enabled && !user?.telegram_linked && <p className="text-sm text-gray-600">Уведомления приходят в Telegram — привяжите его в блоке выше.</p>}
    {enabled && user?.telegram_linked && <p className="text-xs text-gray-500">
      Пока сайт открыт, точка обновляется при перемещении. Чтобы она обновлялась и с закрытым сайтом, отправьте боту /location
      и выберите «Транслировать геопозицию».
    </p>}
    {message && <p role={message.error ? 'alert' : 'status'} className={`text-sm ${message.error ? 'text-danger-dark' : ''}`}>{message.text}</p>}
  </div>;
}
