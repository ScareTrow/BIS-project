'use client';

import { Check, Copy, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { InlineConfirm } from '@/components/ui/ActionFeedback';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { apiClient } from '@/lib/api';
import { useStore } from '@/lib/store';

/** One-time link: the bot proves the Telegram account belongs to this user. */
export default function TelegramLink() {
  const { user, setUser } = useStore();
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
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
    setCopied(false);
    try { setUrl((await apiClient.createTelegramLink()).bot_url); }
    catch { setError(true); }
    finally { setBusy(false); }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: the link can still be opened with the main button */ }
  }

  if (linked) return <div className="space-y-3">
    <p role="status" className="text-sm font-medium text-green-700">
      Telegram привязан{user?.telegram_username ? ` (@${user.telegram_username})` : ''}. Уведомления приходят в бот.
    </p>
    <InlineConfirm danger prompt="Отвязать Telegram? Уведомления в бот перестанут приходить."
      onConfirm={async () => { const { user: fresh } = await apiClient.unlinkTelegram(); setUser({ ...fresh, is_authenticated: true }); }}>
      Отвязать Telegram
    </InlineConfirm>
  </div>;

  return <div className="space-y-2">
    <Button variant="secondary" busy={busy} onClick={createLink}>Привязать Telegram</Button>
    {error && <p role="alert" className="text-sm text-danger-dark">Бот сейчас недоступен. Попробуйте позже.</p>}
    {url && <Modal title="Привязка Telegram" onClose={() => setUrl('')}>
      <p className="text-sm text-gray-700">Откройте бота и нажмите «Start» — аккаунт привяжется автоматически.</p>
      <div className="flex gap-2">
        <a href={url} target="_blank" rel="noopener noreferrer" className="btn btn-primary inline-flex min-h-11 flex-1 items-center justify-center gap-2 px-4">
          <Send className="h-4 w-4" aria-hidden="true" />Открыть Telegram
        </a>
        <button type="button" onClick={copyLink} aria-label={copied ? 'Ссылка скопирована' : 'Скопировать ссылку'} title={copied ? 'Ссылка скопирована' : 'Скопировать ссылку'}
          className="btn btn-secondary grid min-h-11 w-11 shrink-0 place-items-center !p-0">
          {copied ? <Check className="h-5 w-5 text-green-700" aria-hidden="true" /> : <Copy className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>
      {copied && <p role="status" className="text-sm text-green-700">Ссылка скопирована</p>}
    </Modal>}
  </div>;
}
