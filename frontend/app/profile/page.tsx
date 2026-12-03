'use client';

import TelegramLink from '@/components/community/TelegramLink';
import VolunteerLocation from '@/components/community/VolunteerLocation';
import AvatarEditor from '@/components/profile/AvatarEditor';
import { MyAds, MyResponses, type ResponseEntry } from '@/components/profile/ProfileLists';
import { ProfileCard, ProfileReviews } from '@/components/profile/PublicProfileView';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PageContainer } from '@/components/ui/PageContainer';
import { Select } from '@/components/ui/Select';
import { apiClient, errorText, type Application, type PublicProfile } from '@/lib/api';
import { CITIES } from '@/lib/categories';
import { safeNext } from '@/lib/nextPath';
import { formatPhone } from '@/lib/phone';
import { useFeed } from '@/lib/feed';
import { useStore } from '@/lib/store';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

type Tab = 'requests' | 'responses';

export default function ProfilePage() {
  return <Suspense><Profile /></Suspense>;
}

function Profile() {
  const router = useRouter();
  const params = useSearchParams();
  const welcome = params.get('welcome') === '1';
  // Sent here from the create form without a phone: back to the form once it is saved.
  const next = safeNext(params.get('next'));
  const needPhone = params.get('reason') === 'phone';
  const { user, authLoading } = useStore();
  // By default the profile opens as other people see it; editing is a separate mode.
  const [editing, setEditing] = useState(welcome || params.get('edit') === '1');
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [tab, setTab] = useState<Tab>('requests');
  const [requests, setRequests] = useState<Application[] | null>(null);
  const [responses, setResponses] = useState<ResponseEntry[] | null>(null);

  useEffect(() => {
    if (!authLoading && !user?.is_authenticated) router.replace('/login?next=%2Fprofile');
  }, [authLoading, user?.is_authenticated, router]);

  // Reload after an action in the ad window (it bumps the feed revision).
  const revision = useFeed(state => state.revision);
  useEffect(() => {
    if (!user?.is_authenticated) return;
    void apiClient.myApplications().then(data => setRequests(data.items)).catch(() => setRequests(current => current ?? []));
    void apiClient.myResponses().then(data => setResponses(data.items)).catch(() => setResponses(current => current ?? []));
  }, [user?.is_authenticated, revision]);

  // The public card; reloaded after the profile is saved (the store user changes).
  useEffect(() => {
    if (!user?.is_authenticated) return;
    void apiClient.getUser(user.id).then(setProfile).catch(() => setProfile({ ...user, average_rating: user.average_rating ?? null, rating_count: user.rating_count ?? 0, helped_count: 0, reviews: [] }));
  }, [user]);

  if (authLoading || !user?.is_authenticated) return <p className="container mx-auto p-6">Загрузка…</p>;

  return <PageContainer width="content">
    {editing
      ? <ProfileForm onClose={() => setEditing(false)} next={next} needPhone={needPhone}
          onSaved={() => { if (next) router.push(next); else setEditing(false); }} />
      : profile
        ? <ProfileCard profile={profile} action={<Button variant="secondary" size="sm" className="w-full sm:w-auto" onClick={() => setEditing(true)}>Редактировать</Button>} />
        : <p className="card text-gray-600">Загрузка профиля…</p>}

    {welcome && editing && <p className="rounded-md bg-blue-50 p-4 text-sm text-blue-900">
      Добро пожаловать! Укажите телефон и город — телефон увидят только те, с кем вы договариваетесь о помощи.
      По желанию сохраните местоположение для оповещений о заявках рядом. <Link href="/" className="underline">Перейти к карте</Link>
    </p>}

    {profile && <ProfileReviews profile={profile} />}

    <section className="card space-y-4">
      <div role="tablist" className="flex flex-wrap gap-2">
        {([['requests', 'Мои объявления'], ['responses', 'Мои отклики']] as const).map(([value, label]) =>
          <button key={value} role="tab" type="button" aria-selected={tab === value} onClick={() => setTab(value)}
            className={`rounded-md px-4 py-2 text-sm font-semibold ${tab === value ? 'bg-blue-50 text-primary' : 'text-gray-600 hover:bg-gray-50'}`}>{label}</button>)}
      </div>
      {tab === 'requests' && <MyAds items={requests} />}
      {tab === 'responses' && <MyResponses items={responses} />}
    </section>

    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Telegram</h2>
      <p className="text-sm text-gray-700">В боте можно создавать объявления, принимать отклики, управлять бронью, завершать объявления и получать уведомления.</p>
      <TelegramLink />
    </section>

    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Оповещения о заявках рядом</h2>
      <VolunteerLocation />
    </section>

    <LogoutButton />
  </PageContainer>;
}

function ProfileForm({ onClose, onSaved, next, needPhone }: {
  onClose: () => void; onSaved: () => void; next: string | null; needPhone: boolean;
}) {
  const router = useRouter();
  const { user, setUser } = useStore();
  const [form, setForm] = useState({
    first_name: user?.first_name || '', last_name: user?.last_name || '',
    phone: user?.phone || '', city: user?.city || '',
  });
  const [avatar, setAvatar] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [editing, setEditing] = useState<File | null>(null);
  useEffect(() => {
    if (!avatar) { setPreview(''); return; }
    const url = URL.createObjectURL(avatar);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatar]);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (needPhone && form.phone.replace(/\D/g, '').length < 11) {
      setMessage({ text: 'Укажите номер телефона полностью: +7 7XX XXX XX XX', error: true });
      return;
    }
    setBusy(true);
    setMessage(null);
    const data = new FormData();
    Object.entries(form).forEach(([key, value]) => data.append(key, value.trim()));
    if (avatar) data.append('avatar', avatar);
    try {
      const { user: fresh } = await apiClient.updateProfile(data);
      setUser({ ...fresh, is_authenticated: true });
      setAvatar(null);
      onSaved();
    } catch (error) { setMessage({ text: errorText(error), error: true }); }
    finally { setBusy(false); }
  }

  return <form className="card space-y-4" onSubmit={save}>
    <h1 className="text-xl font-bold">Редактирование профиля</h1>
    {needPhone && <p role="status" className="rounded-md bg-blue-50 p-4 text-sm text-blue-900">
      Чтобы создать объявление, укажите номер телефона: по нему с вами свяжется принятый помощник.
      {next ? ' После сохранения вернём вас к форме, всё введённое сохранено.' : ''}
    </p>}
    <div className="grid gap-4 sm:grid-cols-2">
      <Input id="first_name" label="Имя" value={form.first_name} maxLength={150} onChange={event => setForm({ ...form, first_name: event.target.value })} />
      <Input id="last_name" label="Фамилия (необязательно)" value={form.last_name} maxLength={150} onChange={event => setForm({ ...form, last_name: event.target.value })} />
      <Input id="phone" label="Телефон" type="tel" autoFocus={needPhone} required={needPhone} placeholder="+7 7XX XXX XX XX" value={form.phone}
        hint="Виден только участникам: принятым помощникам или тому, кто забронировал ваше предложение"
        onChange={event => setForm({ ...form, phone: formatPhone(event.target.value) })} />
      <Select label="Город" value={form.city || ''} onChange={city => setForm({ ...form, city })}
        options={[{ value: '', label: 'Не указан' }, ...CITIES.map(name => ({ value: name, label: name }))]} />
    </div>
    <div className="form-field">Аватар (необязательно)
      <div className="flex flex-wrap items-center gap-3">
        {preview && <img src={preview} alt="Новый аватар" className="h-14 w-14 rounded-full border object-cover" />}
        <label className="btn btn-secondary relative min-h-9 w-fit cursor-pointer px-3 py-1.5 text-sm">
          {preview ? 'Выбрать другое фото' : 'Выбрать фото'}
          <input className="absolute inset-0 w-full cursor-pointer opacity-0" type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) setEditing(file); }} />
        </label>
        {preview && <button type="button" className="text-sm text-gray-600 underline" onClick={() => setAvatar(null)}>Не менять</button>}
      </div>
    </div>
    {editing && <AvatarEditor file={editing} onCancel={() => setEditing(null)}
      onDone={file => { setAvatar(file); setEditing(null); }} />}
    {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-danger-dark' : 'text-success'}>{message.text}</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" busy={busy}>Сохранить</Button>
      <Button type="button" variant="secondary" disabled={busy} onClick={() => next ? router.push(next) : onClose()}>
        {next ? 'Вернуться к форме' : 'Отмена'}
      </Button>
    </div>
  </form>;
}

/** On phones the header has no menu, so signing out lives at the end of the profile. */
function LogoutButton() {
  const router = useRouter();
  const setUser = useStore(state => state.setUser);
  const [failed, setFailed] = useState(false);
  return <div className="md:hidden">
    <Button variant="secondary" className="w-full" onClick={async () => {
      setFailed(false);
      try { await apiClient.logout(); setUser(null); router.push('/'); } catch { setFailed(true); }
    }}>Выйти</Button>
    {failed && <p role="alert" className="mt-2 text-sm text-danger-dark">Не удалось выйти. Попробуйте ещё раз.</p>}
  </div>;
}
