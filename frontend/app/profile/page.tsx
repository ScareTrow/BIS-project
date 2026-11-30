'use client';

import CategoryBadge from '@/components/common/CategoryBadge';
import TelegramLink from '@/components/community/TelegramLink';
import VolunteerLocation from '@/components/community/VolunteerLocation';
import ListView from '@/components/home/ListView';
import { InlineConfirm } from '@/components/ui/ActionFeedback';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClassName } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PageContainer } from '@/components/ui/PageContainer';
import { Select } from '@/components/ui/Select';
import { apiClient, errorText, type Application, type Resource, type ResponseStatus } from '@/lib/api';
import { CITIES, fullName, RESPONSE_STATUS } from '@/lib/categories';
import { formatPhone } from '@/lib/phone';
import { useStore } from '@/lib/store';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';

type Tab = 'requests' | 'responses' | 'resources';

export default function ProfilePage() {
  return <Suspense><Profile /></Suspense>;
}

function Profile() {
  const router = useRouter();
  const welcome = useSearchParams().get('welcome') === '1';
  const { user, authLoading } = useStore();
  const [tab, setTab] = useState<Tab>('requests');
  const [requests, setRequests] = useState<Application[] | null>(null);
  const [responses, setResponses] = useState<{ response: { id: number; status: ResponseStatus }; application: Application }[] | null>(null);
  const [resources, setResources] = useState<Resource[] | null>(null);

  useEffect(() => {
    if (!authLoading && !user?.is_authenticated) router.replace('/login?next=%2Fprofile');
  }, [authLoading, user?.is_authenticated, router]);

  const loadResources = useCallback(() => apiClient.myResources().then(data => setResources(data.items)), []);
  useEffect(() => {
    if (!user?.is_authenticated) return;
    void apiClient.myApplications().then(data => setRequests(data.items)).catch(() => setRequests([]));
    void apiClient.myResponses().then(data => setResponses(data.items)).catch(() => setResponses([]));
    void loadResources().catch(() => setResources([]));
  }, [user?.is_authenticated, loadResources]);

  if (authLoading || !user?.is_authenticated) return <p className="container mx-auto p-6">Загрузка…</p>;

  return <PageContainer width="content">
    <header className="flex flex-wrap items-center gap-4">
      {user.avatar
        ? <img src={`/api/uploads/${user.avatar}`} alt="" className="h-16 w-16 rounded-full border object-cover" />
        : <span className="grid h-16 w-16 place-items-center rounded-full bg-blue-100 text-2xl font-bold text-blue-700">{user.first_name[0]}</span>}
      <div>
        <h1 className="text-2xl font-bold">{fullName(user)}</h1>
        <p className="text-sm text-gray-600">{user.email} · виден только вам</p>
        <p className="text-sm text-gray-700">{user.average_rating != null ? `★ ${user.average_rating} · отзывов: ${user.rating_count}` : 'Отзывов пока нет'}
          {' · '}<Link className="text-primary underline" href={`/users/${user.id}`}>публичный профиль</Link></p>
      </div>
    </header>

    {welcome && <p className="rounded-md bg-blue-50 p-4 text-sm text-blue-900">
      Добро пожаловать! Укажите телефон и город ниже — телефон увидят только те, с кем вы договариваетесь о помощи.
      По желанию сохраните местоположение для оповещений о заявках рядом. <Link href="/" className="underline">Перейти к карте</Link>
    </p>}

    <section className="card space-y-4">
      <div role="tablist" className="flex flex-wrap gap-2">
        {([['requests', 'Мои заявки'], ['responses', 'Мои отклики'], ['resources', 'Мои ресурсы']] as const).map(([value, label]) =>
          <button key={value} role="tab" type="button" aria-selected={tab === value} onClick={() => setTab(value)}
            className={`rounded-md px-4 py-2 text-sm font-semibold ${tab === value ? 'bg-blue-50 text-primary' : 'text-gray-600 hover:bg-gray-50'}`}>{label}</button>)}
      </div>
      {tab === 'requests' && (requests === null ? <p>Загрузка…</p> : requests.length
        ? <ListView applications={requests} showStatus />
        : <p className="text-gray-600">Заявок пока нет. <Link href="/applications/new" className="text-primary underline">Попросить помощь</Link></p>)}
      {tab === 'responses' && (responses === null ? <p>Загрузка…</p> : responses.length
        ? <ul className="space-y-2">{responses.map(({ response, application }) => <li key={response.id}>
            <Link href={`/applications/${application.public_id}`} className="flex flex-wrap items-center gap-2 rounded-lg border p-3 hover:bg-gray-50">
              <CategoryBadge category={application.category} />
              <span className="min-w-0 flex-1 truncate">{application.description}</span>
              <Badge tone={response.status === 'accepted' ? 'info' : response.status === 'completed' ? 'success' : 'neutral'}>{RESPONSE_STATUS[response.status]}</Badge>
            </Link>
          </li>)}</ul>
        : <p className="text-gray-600">Вы ещё не откликались. <Link href="/" className="text-primary underline">Найти заявки рядом</Link></p>)}
      {tab === 'resources' && (resources === null ? <p>Загрузка…</p> : <div className="space-y-3">
        <Link href="/resources/new" className={buttonClassName({ size: 'sm' })}>Предложить ресурс</Link>
        {!resources.length && <p className="text-gray-600">Вы ещё ничего не предлагали.</p>}
        <ul className="space-y-2">{resources.map(resource => <li key={resource.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
          <CategoryBadge category={resource.category} />
          <span className="min-w-0 flex-1 font-medium">{resource.name}</span>
          {resource.status === 'active'
            ? <InlineConfirm prompt="Снять объявление с карты?" onConfirm={() => apiClient.removeResource(resource.id).then(loadResources)}>Снять</InlineConfirm>
            : <Badge tone={resource.status === 'taken_down' ? 'danger' : 'neutral'}>
                {resource.status === 'taken_down' ? `Снято модератором${resource.removal_reason ? `: ${resource.removal_reason}` : ''}` : 'Снято вами'}
              </Badge>}
        </li>)}</ul>
      </div>)}
    </section>

    <ProfileForm />

    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Telegram</h2>
      <p className="text-sm text-gray-700">В боте можно создавать заявки, принимать отклики, завершать заявки и получать уведомления.</p>
      <TelegramLink />
    </section>

    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Оповещения о заявках рядом</h2>
      <VolunteerLocation />
    </section>
  </PageContainer>;
}

function ProfileForm() {
  const { user, setUser } = useStore();
  const [form, setForm] = useState({
    first_name: user?.first_name || '', last_name: user?.last_name || '',
    phone: user?.phone || '', city: user?.city || '',
  });
  const [avatar, setAvatar] = useState<File | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const data = new FormData();
    Object.entries(form).forEach(([key, value]) => data.append(key, value.trim()));
    if (avatar) data.append('avatar', avatar);
    try {
      const { user: fresh } = await apiClient.updateProfile(data);
      setUser({ ...fresh, is_authenticated: true });
      setMessage({ text: 'Профиль сохранён' });
    } catch (error) { setMessage({ text: errorText(error), error: true }); }
    finally { setBusy(false); }
  }

  return <form className="card space-y-4" onSubmit={save}>
    <h2 className="text-lg font-semibold">Личные данные</h2>
    <div className="grid gap-4 sm:grid-cols-2">
      <Input id="first_name" label="Имя" value={form.first_name} maxLength={150} onChange={event => setForm({ ...form, first_name: event.target.value })} />
      <Input id="last_name" label="Фамилия (необязательно)" value={form.last_name} maxLength={150} onChange={event => setForm({ ...form, last_name: event.target.value })} />
      <Input id="phone" label="Телефон" type="tel" placeholder="+7 7XX XXX XX XX" value={form.phone}
        hint="Показывается только с вашего согласия в заявке и принятым помощникам"
        onChange={event => setForm({ ...form, phone: formatPhone(event.target.value) })} />
      <Select label="Город" value={form.city || ''} onChange={city => setForm({ ...form, city })}
        options={[{ value: '', label: 'Не указан' }, ...CITIES.map(name => ({ value: name, label: name }))]} />
    </div>
    <label className="form-field">Аватар (необязательно)
      <input className="form-file" type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" onChange={event => setAvatar(event.target.files?.[0] || null)} />
    </label>
    {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-danger-dark' : 'text-success'}>{message.text}</p>}
    <Button type="submit" busy={busy}>Сохранить</Button>
  </form>;
}
