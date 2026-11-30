'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiClient } from '@/lib/api';
import { useStore } from '@/lib/store';

/** One-time link: the bot proves the Telegram account belongs to this user. */
export default function TelegramLink() {
  const { user, setUser } = useStore();
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const linked = Boolean(user?.telegram_linked);

  useEffect(() => {
    if (linked || !url) return;
    const refresh = async () => {
      try {
        const { user: fresh } = await apiClient.getSession();
        if (fresh.telegram_linked) { setUser({ ...fresh, is_authenticated: true }); setUrl(''); }
      } catch { /* try again on the next focus */ }
    };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [linked, url, setUser]);

  async function createLink() {
    setBusy(true);
    setError(false);
    try { setUrl((await apiClient.createTelegramLink()).bot_url); }
    catch { setError(true); }
    finally { setBusy(false); }
  }

  if (linked) return <p role="status" className="text-sm font-medium text-green-700">
    Telegram привязан{user?.telegram_username ? ` (@${user.telegram_username})` : ''}. Уведомления приходят в бот.
  </p>;
  return <div className="space-y-2">
    {!url && <Button variant="secondary" busy={busy} onClick={createLink}>Привязать Telegram</Button>}
    {url && <>
      <a href={url} target="_blank" rel="noopener noreferrer" className="btn btn-outline inline-flex">Открыть бота и нажать Start</a>
      <p className="text-xs text-gray-600">Ссылка действует 10 минут. После привязки вернитесь на эту страницу.</p>
    </>}
    {error && <p role="alert" className="text-sm text-danger-dark">Бот сейчас недоступен. Попробуйте позже.</p>}
  </div>;
}
