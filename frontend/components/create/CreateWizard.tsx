'use client';

import { BlockedNotice } from '@/components/layout/BlockedBanner';
import { Modal } from '@/components/ui/Modal';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { apiClient, errorText, type AdKind, type ApplicationCategory, type LocationPoint } from '@/lib/api';
import { ALL_CATEGORIES, CATEGORY_META } from '@/lib/categories';
import { useCreate } from '@/lib/create';
import { clearDraft, emptyDraft, loadDraft, loadPhotos, saveDraft, savePhotos, type Draft } from '@/lib/draft';
import { useFeed } from '@/lib/feed';
import { validateRequestPhotos } from '@/lib/requestValidation';
import { shrinkPhoto } from '@/lib/shrinkPhoto';
import { useStore } from '@/lib/store';
import { getCityByName } from '@/lib/kazakhstanCities';
import { useNearby } from '@/lib/nearby';
import { AlertTriangle, Camera, Phone, Gift, HandHelping, MapPin, Minus, Plus, Search, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Mark } from './PointMap.client';

const mapLoading = () => <div className="h-full w-full animate-pulse rounded-xl bg-gray-100" />;
const PointPickerMap = dynamic(() => import('./PointMap.client'), { ssr: false, loading: mapLoading });
const PointsPreview = dynamic(() => import('./PointMap.client').then(module => module.PointsPreview), { ssr: false, loading: mapLoading });
const ALMATY: [number, number] = [43.2220, 76.8512];
type Target = 'location' | 'destination';

const TEXT_MIN = 10;
const TEXT_MAX = 1000;

/** Step-by-step creation over the main page. The draft is kept on close, reload and lost connection. */
export default function CreateWizard() {
  const { open, preset, close } = useCreate();
  const user = useStore(state => state.user);
  if (!open || !user?.is_authenticated) return null;
  if (user.blocked) return <Modal title="Создание недоступно" onClose={close}><BlockedNotice /></Modal>;
  return <Wizard preset={preset} onClose={close} hasPhone={Boolean(user.phone?.trim())} />;
}

/** Where the profile sends the author back after the phone is saved: the form reopens with the saved draft. */
export const PHONE_RETURN = '/profile?edit=1&reason=phone&next=' + encodeURIComponent('/?create=1');

function Wizard({ preset, onClose, hasPhone }: { preset: AdKind | null; onClose: () => void; hasPhone: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const refresh = useFeed(state => state.refresh);
  const [draft, setDraft] = useState<Draft>(() => {
    const saved = loadDraft();
    if (saved && (saved.description || saved.category || saved.location)) return saved;
    return emptyDraft(preset);
  });
  const [photos, setPhotos] = useState<File[]>([]);
  const [photosLoaded, setPhotosLoaded] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  // The point being picked on the map inside the form: the main one (A) or, for delivery, where to deliver (B).
  const [picking, setPicking] = useState<Target | null>(null);

  useEffect(() => { void loadPhotos().then(files => { setPhotos(files); setPhotosLoaded(true); }); }, []);
  useEffect(() => { saveDraft(draft); }, [draft]);
  useEffect(() => { if (photosLoaded) void savePhotos(photos); }, [photos, photosLoaded]);
  const need = draft.kind === 'need';
  const total = need ? 3 : 2;
  const delivery = draft.category === 'delivery';
  const update = (patch: Partial<Draft>) => setDraft(current => ({ ...current, ...patch }));

  function validate(step: number) {
    const found: Record<string, string> = {};
    if (step === 1) {
      if (!draft.category) found.category = 'Выберите категорию';
      const length = draft.description.trim().length;
      if (length < TEXT_MIN || length > TEXT_MAX) found.description = `Описание: от ${TEXT_MIN} до ${TEXT_MAX} символов`;
      const photoError = validateRequestPhotos(photos);
      if (photoError) found.photos = photoError;
    }
    if (step === 2 && !draft.location) found.location = delivery ? 'Укажите, откуда забрать (точка А)' : 'Укажите место на карте';
    if (step === 2 && delivery && !draft.destination) found.destination = 'Укажите, куда доставить (точка Б)';
    setErrors(found);
    return !Object.keys(found).length;
  }

  function next() {
    if (!validate(draft.step)) return;
    if (draft.step >= total) { void submit(); return; }
    update({ step: draft.step + 1 });
  }

  function savePoint(target: Target, point: LocationPoint) {
    setDraft(current => ({ ...current, [target]: point }));
    setErrors(current => ({ ...current, [target]: '' }));
    setPicking(null);
  }

  // Helpers accepted by the author need a number to call; the draft stays saved while the phone is added.
  async function askPhone() {
    saveDraft(draft);
    await savePhotos(photos);
    onClose();
    router.push(PHONE_RETURN);
  }

  async function submit() {
    if (sending.current) return;
    for (let step = 1; step <= total; step++) if (!validate(step)) { update({ step }); return; }
    if (!hasPhone) { await askPhone(); return; }
    sending.current = true;
    setBusy(true);
    const data = new FormData();
    data.append('kind', draft.kind || 'need');
    data.append('category', draft.category || '');
    data.append('description', draft.description.trim());
    data.append('latitude', String(draft.location!.latitude));
    data.append('longitude', String(draft.location!.longitude));
    if (draft.location!.address) data.append('address', draft.location!.address);
    if (delivery && draft.destination) {
      data.append('dest_latitude', String(draft.destination.latitude));
      data.append('dest_longitude', String(draft.destination.longitude));
      if (draft.destination.address) data.append('dest_address', draft.destination.address);
    }
    data.append('client_token', draft.token);
    if (need) { data.append('helpers_needed', String(draft.helpers)); data.append('urgent', String(draft.urgent)); }
    // Read every photo into memory first: a photo the browser can no longer read breaks the whole upload.
    let ready: File[];
    try {
      ready = await Promise.all(photos.map(async photo => {
        const copy = new File([await photo.arrayBuffer()], photo.name, { type: photo.type || 'image/jpeg' });
        return shrinkPhoto(copy);
      }));
    } catch {
      setPhotos([]);
      setErrors({ photos: 'Не удалось прочитать фото. Добавьте их заново.' });
      update({ step: 1 });
      sending.current = false;
      setBusy(false);
      return;
    }
    for (const photo of ready) data.append('photos', photo);
    try {
      const created = await apiClient.createApplication(data);
      clearDraft();
      onClose();
      refresh();
      if (pathname !== '/') router.push('/');
      toast?.show(created.status === 'open'
        ? { title: 'Заявка опубликована', message: 'Она уже в ленте и на карте, людям рядом отправлено оповещение.' }
        : { title: 'Отправлено на модерацию', message: 'Объявление появится в ленте после проверки. Мы пришлём уведомление.' });
    } catch (error) {
      if (errorText(error).includes('номер телефона в профиле')) { await askPhone(); return; }
      const offline = typeof navigator !== 'undefined' && !navigator.onLine;
      setErrors({ submit: offline ? 'Нет подключения к интернету. Черновик сохранён — отправьте, когда связь появится.' : errorText(error) });
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (picking) {
    const pickTitle = !delivery ? 'Укажите место' : picking === 'location' ? 'Точка А: откуда забрать' : 'Точка Б: куда доставить';
    return <Sheet title={pickTitle} onClose={onClose} className="md:max-w-xl">
      <PickStep draft={draft} target={picking} delivery={delivery} onCancel={() => setPicking(null)} onDone={point => savePoint(picking, point)} />
    </Sheet>;
  }

  const title = !draft.kind ? 'Создать объявление'
    : draft.step === 1 ? (need ? 'Какая помощь вам нужна?' : 'Чем вы можете помочь?')
    : draft.step === 2 ? (delivery ? 'Откуда и куда доставить?' : need ? 'Где нужна помощь?' : 'Где можно получить помощь?')
    : 'Уточните детали';
  const last = draft.kind && draft.step === total;

  const footer = draft.kind ? <div className="space-y-2">
    {last && <p className="flex items-center gap-1.5 text-xs text-gray-600"><AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 text-amber-600" />После отправки редактирование будет недоступно.</p>}
    {last && !hasPhone && <p className="flex items-center gap-1.5 text-xs text-gray-600"><Phone aria-hidden="true" className="h-3.5 w-3.5 text-primary" />Перед отправкой укажите телефон в профиле, черновик сохранится.</p>}
    {errors.submit && <p role="alert" className="text-sm text-danger-dark">{errors.submit}</p>}
    <div className="flex gap-2">
      <button type="button" disabled={busy} onClick={() => draft.step > 1 ? update({ step: draft.step - 1 }) : update({ kind: null, step: 0 })}
        className="rounded-xl border border-gray-300 px-5 py-3 font-semibold text-gray-800 hover:bg-gray-50">Назад</button>
      <button type="button" disabled={busy} onClick={next}
        className={`flex-1 rounded-xl px-5 py-3 font-semibold text-white disabled:opacity-60 ${need ? 'bg-primary hover:bg-primary-dark' : 'bg-green-600 hover:bg-green-700'}`}>
        {busy ? 'Отправляем…' : last ? (hasPhone ? 'Отправить' : 'Указать телефон') : 'Далее'}
      </button>
    </div>
  </div> : undefined;

  return <Sheet title={title} onClose={onClose} footer={footer} className="md:max-w-xl" fit={!draft.kind}
    header={<div className="min-w-0">
      <h2 className="truncate text-lg font-semibold text-gray-900">{title}</h2>
      {draft.kind && <div className="mt-2 flex items-center gap-2" aria-label={`Шаг ${draft.step} из ${total}`}>
        {Array.from({ length: total }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < draft.step ? (need ? 'bg-primary' : 'bg-green-600') : 'bg-gray-200'}`} />)}
        <span className="shrink-0 text-xs text-gray-500">Шаг {draft.step} из {total}</span>
      </div>}
    </div>}>
    {!draft.kind && <KindStep onChoose={kind => update({ kind, step: 1, ...(kind === 'offer' ? { urgent: false, helpers: 1 } : {}) })} />}
    {draft.kind && draft.step === 1 && <DetailsStep draft={draft} update={update} photos={photos} setPhotos={setPhotos} errors={errors} />}
    {draft.kind && draft.step === 2 && <LocationStep draft={draft} onPick={target => setPicking(target || 'location')} errors={errors} />}
    {need && draft.step === 3 && <ExtrasStep draft={draft} update={update} />}
    {(draft.description || draft.category) && <button type="button" className="mt-6 text-xs text-gray-500 underline"
      onClick={() => { clearDraft(); setPhotos([]); setErrors({}); setDraft(emptyDraft()); }}>Очистить черновик и начать заново</button>}
  </Sheet>;
}

function KindStep({ onChoose }: { onChoose: (kind: AdKind) => void }) {
  const card = 'flex w-full items-start gap-4 rounded-2xl border-2 p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
  return <div className="space-y-3">
    <button type="button" onClick={() => onChoose('need')} className={`${card} border-blue-200 hover:border-primary hover:bg-blue-50`}>
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-blue-100 text-primary"><HandHelping aria-hidden="true" className="h-6 w-6" /></span>
      <span><span className="block text-lg font-semibold text-gray-900">Нужна помощь</span>
        <span className="block text-sm text-gray-600">Попросите о помощи: продукты, вещи, доставка, помощь по дому.</span></span>
    </button>
    <button type="button" onClick={() => onChoose('offer')} className={`${card} border-green-200 hover:border-green-600 hover:bg-green-50`}>
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-green-100 text-green-700"><Gift aria-hidden="true" className="h-6 w-6" /></span>
      <span><span className="block text-lg font-semibold text-gray-900">Предлагаю помощь</span>
        <span className="block text-sm text-gray-600">Отдайте вещи или продукты, предложите свою помощь. Кто первый — тот и забрал.</span></span>
    </button>
  </div>;
}

function DetailsStep({ draft, update, photos, setPhotos, errors }: {
  draft: Draft; update: (patch: Partial<Draft>) => void; photos: File[]; setPhotos: (files: File[]) => void; errors: Record<string, string>;
}) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    if (!URL.createObjectURL) return;
    const list = photos.map(photo => URL.createObjectURL(photo));
    setUrls(list);
    return () => list.forEach(url => URL.revokeObjectURL(url));
  }, [photos]);
  const input = useRef<HTMLInputElement>(null);
  return <div className="space-y-5">
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-gray-900">Категория</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {ALL_CATEGORIES.map(value => {
          const { Icon, color, label } = CATEGORY_META[value];
          const active = draft.category === value;
          return <button key={value} type="button" aria-pressed={active} onClick={() => update({ category: value as ApplicationCategory })}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium ${active ? 'border-primary bg-blue-50 text-gray-900 ring-1 ring-primary' : 'border-gray-200 text-gray-700 hover:bg-gray-50'}`}>
            <Icon aria-hidden="true" className="h-5 w-5 shrink-0" style={{ color }} />{label}
          </button>;
        })}
      </div>
      {errors.category && <p role="alert" className="mt-1 text-sm text-danger-dark">{errors.category}</p>}
    </fieldset>
    <label className="form-field" htmlFor="ad-description">Описание
      <textarea id="ad-description" className="form-textarea" rows={5} maxLength={TEXT_MAX} value={draft.description}
        aria-invalid={Boolean(errors.description)}
        placeholder={draft.kind === 'need' ? 'Что нужно, когда и какие детали важны. Номер квартиры сообщите помощнику лично.' : 'Что вы отдаёте или чем можете помочь, как и когда можно забрать.'}
        onChange={event => update({ description: event.target.value })} />
      <span className="flex justify-between text-xs font-normal text-gray-500">
        <span>{errors.description && <span role="alert" className="text-danger-dark">{errors.description}</span>}</span>
        <span>{draft.description.trim().length}/{TEXT_MAX}</span>
      </span>
    </label>
    <div className="space-y-2">
      <p className="text-sm font-semibold text-gray-900">Фото <span className="font-normal text-gray-500">— необязательно, до 3, JPEG или PNG</span></p>
      <div className="flex flex-wrap gap-2">
        {photos.map((photo, index) => <div key={photo.name + index} className="relative h-24 w-24 overflow-hidden rounded-xl border">
          {urls[index] && <img src={urls[index]} alt={`Фото ${index + 1}`} className="h-full w-full object-cover" />}
          <button type="button" aria-label={`Удалить фото ${index + 1}`} onClick={() => setPhotos(photos.filter((_, i) => i !== index))}
            className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white"><X aria-hidden="true" className="h-4 w-4" /></button>
        </div>)}
        {photos.length < 3 && <label className="grid h-24 w-24 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-gray-300 text-gray-500 hover:border-primary hover:text-primary">
          <span className="flex flex-col items-center gap-1 text-xs"><Camera aria-hidden="true" className="h-6 w-6" />Добавить</span>
          <input ref={input} type="file" multiple accept="image/jpeg,image/png,.jpg,.jpeg,.jfif,.png" className="sr-only" aria-label="Добавить фото"
            onChange={event => {
              const files = Array.from(event.target.files || []);
              event.target.value = '';
              setPhotos([...photos, ...files].slice(0, 3));
            }} />
        </label>}
      </div>
      {errors.photos && <p role="alert" className="text-sm text-danger-dark">{errors.photos}</p>}
    </div>
  </div>;
}

function LocationStep({ draft, onPick, errors }: {
  draft: Draft; onPick: (target?: 'location' | 'destination') => void; errors: Record<string, string>;
}) {
  const delivery = draft.category === 'delivery';
  return <div className="space-y-4">
    {delivery
      ? <>
          <PointField label="Точка А — откуда забрать" letter="А" point={draft.location} empty="Указать, откуда забрать"
            onPick={() => onPick('location')} error={errors.location} />
          <PointField label="Точка Б — куда доставить" letter="Б" point={draft.destination} empty="Указать, куда доставить"
            onPick={() => onPick('destination')} error={errors.destination} />
        </>
      : <PointField point={draft.location} empty="Указать место на карте" onPick={() => onPick('location')} error={errors.location} />}
    {delivery && draft.location && draft.destination && <div className="h-48 overflow-hidden rounded-xl border border-gray-200">
      <PointsPreview marks={[
        { letter: 'А', point: [draft.location.latitude, draft.location.longitude] },
        { letter: 'Б', point: [draft.destination.latitude, draft.destination.longitude] },
      ]} />
    </div>}
    {delivery && <p className="text-sm text-gray-600">Не передавайте деньги и документы. Передавайте доставку только принятому помощнику.</p>}
  </div>;
}

function PickStep({ draft, target, delivery, onCancel, onDone }: {
  draft: Draft; target: Target; delivery: boolean; onCancel: () => void; onDone: (point: LocationPoint) => void;
}) {
  const position = useNearby(state => state.position);
  const city = useFeed(state => state.city);
  const reader = useRef<(() => [number, number]) | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocationPoint[]>([]);
  const [message, setMessage] = useState('');
  const [jump, setJump] = useState<[number, number] | null>(null);
  const [center] = useState<[number, number]>(() => {
    const own = draft[target];
    const other = target === 'location' ? draft.destination : draft.location;
    const known = own || (delivery ? other : null);
    if (known) return [known.latitude, known.longitude];
    if (position) return position;
    const cityPoint = city && city !== 'all' ? getCityByName(city) : undefined;
    return cityPoint ? [cityPoint.lat, cityPoint.lng] : ALMATY;
  });
  const others: Mark[] = [];
  if (delivery && target === 'destination' && draft.location) others.push({ letter: 'А', point: [draft.location.latitude, draft.location.longitude] });
  if (delivery && target === 'location' && draft.destination) others.push({ letter: 'Б', point: [draft.destination.latitude, draft.destination.longitude] });

  async function confirm() {
    const point = reader.current?.();
    if (!point) return;
    setBusy(true);
    let address = '';
    try { address = (await apiClient.reverseLocation(point[0], point[1])).address || ''; } catch { /* the point works without an address */ }
    onDone({ latitude: point[0], longitude: point[1], address });
  }

  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (query.trim().length < 3) { setMessage('Введите не меньше 3 символов'); return; }
    setMessage('');
    try {
      const points = await apiClient.searchLocations(query.trim(), city === 'all' ? '' : city);
      setResults(points);
      if (!points.length) setMessage('Ничего не нашли. Передвиньте карту к нужному месту.');
    } catch { setMessage('Поиск временно недоступен. Передвиньте карту к нужному месту.'); }
  }

  return <div className="flex h-full min-h-[420px] flex-col gap-3">
    <form onSubmit={search} className="flex gap-2">
      <label className="sr-only" htmlFor="pick-search">Найти адрес</label>
      <input id="pick-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Найти адрес"
        className="min-w-0 flex-1 rounded-xl border border-gray-300 px-3 py-2.5 text-base outline-none focus:border-primary" />
      <button type="submit" aria-label="Найти" className="grid h-11 w-11 place-items-center rounded-xl bg-gray-100 text-gray-700"><Search aria-hidden="true" className="h-5 w-5" /></button>
    </form>
    {message && <p role="status" className="text-sm text-gray-700">{message}</p>}
    {!!results.length && <ul className="max-h-40 divide-y overflow-y-auto rounded-xl border">
      {results.map((point, index) => <li key={index}><button type="button" className="w-full p-3 text-left text-sm hover:bg-gray-50"
        onClick={() => { setJump([point.latitude, point.longitude]); setResults([]); }}>{point.address}</button></li>)}
    </ul>}
    <div className="min-h-[280px] flex-1 md:h-[26rem] md:flex-none">
      <PointPickerMap center={center} letter={delivery ? (target === 'location' ? 'А' : 'Б') : undefined} others={others} reader={reader} jump={jump} />
    </div>
    <div className="flex gap-2">
      <button type="button" onClick={onCancel} className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50">Назад</button>
      <button type="button" onClick={confirm} disabled={busy} className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-dark disabled:opacity-60">
        {busy ? 'Сохраняем…' : 'Подтвердить точку'}
      </button>
    </div>
  </div>;
}

function PointField({ label, letter, point, empty, onPick, error }: {
  label?: string; letter?: string; point: Draft['location']; empty: string; onPick: () => void; error?: string;
}) {
  const marker = letter
    ? <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-white">{letter}</span>
    : <MapPin aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />;
  return <div className="space-y-1.5">
    {label && <p className="text-sm font-semibold text-gray-900">{label}</p>}
    {point
      ? <div className="flex items-start gap-3 rounded-xl border border-gray-200 p-4">
          {marker}
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-medium text-gray-900">{point.address || 'Точка на карте выбрана'}</p>
            <button type="button" onClick={onPick} className="mt-1 text-sm font-semibold text-primary">Изменить</button>
          </div>
        </div>
      : <button type="button" onClick={onPick} className={`flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 px-4 font-semibold text-gray-700 hover:border-primary hover:text-primary ${letter ? 'py-5' : 'py-8'}`}>
          {marker}{empty}
        </button>}
    {error && <p role="alert" className="text-sm text-danger-dark">{error}</p>}
  </div>;
}

function ExtrasStep({ draft, update }: { draft: Draft; update: (patch: Partial<Draft>) => void }) {
  return <div className="space-y-6">
    <div className="space-y-2">
      <p className="text-sm font-semibold text-gray-900">Сколько нужно помощников</p>
      <div className="flex items-center gap-4">
        <button type="button" aria-label="Меньше" disabled={draft.helpers <= 1} onClick={() => update({ helpers: draft.helpers - 1 })}
          className="grid h-11 w-11 place-items-center rounded-full border border-gray-300 disabled:opacity-40"><Minus aria-hidden="true" className="h-5 w-5" /></button>
        <span className="min-w-[2ch] text-center text-2xl font-semibold" aria-live="polite">{draft.helpers}</span>
        <button type="button" aria-label="Больше" disabled={draft.helpers >= 50} onClick={() => update({ helpers: draft.helpers + 1 })}
          className="grid h-11 w-11 place-items-center rounded-full border border-gray-300 disabled:opacity-40"><Plus aria-hidden="true" className="h-5 w-5" /></button>
      </div>
      <p className="text-sm text-gray-600">Вы можете завершить набор досрочно.</p>
    </div>
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-semibold text-gray-900">Срочность</legend>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={!draft.urgent} onClick={() => update({ urgent: false })}
          className={`rounded-xl border px-3 py-3 text-sm font-semibold ${!draft.urgent ? 'border-primary bg-blue-50 text-primary ring-1 ring-primary' : 'border-gray-200 text-gray-700'}`}>Не срочно</button>
        <button type="button" aria-pressed={draft.urgent} onClick={() => update({ urgent: true })}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-3 text-sm font-semibold ${draft.urgent ? 'border-red-600 bg-red-50 text-red-700 ring-1 ring-red-600' : 'border-gray-200 text-gray-700'}`}>
          <AlertTriangle aria-hidden="true" className="h-4 w-4" />Срочно
        </button>
      </div>
      <p className="text-sm text-gray-600">{draft.urgent
        ? 'Срочная заявка сразу появится в ленте и на карте, людям рядом придёт уведомление.'
        : 'Заявка появится в ленте после проверки модератором.'}</p>
    </fieldset>
  </div>;
}
