import { Ellipsis, HeartPulse, Shirt, ShoppingBasket, Truck, Wrench, type LucideIcon } from 'lucide-react';
import type { AdKind, Application, ApplicationCategory, RequestStatus, ResponseStatus } from './api';

export const CATEGORY_META: Record<ApplicationCategory, { Icon: LucideIcon; color: string; label: string }> = {
  food: { Icon: ShoppingBasket, color: '#15803d', label: 'Продукты' },
  clothing: { Icon: Shirt, color: '#7c3aed', label: 'Одежда и вещи' },
  household: { Icon: Wrench, color: '#b45309', label: 'Бытовая и социальная помощь' },
  delivery: { Icon: Truck, color: '#0e7490', label: 'Доставка' },
  health: { Icon: HeartPulse, color: '#be123c', label: 'Здоровье и безопасность' },
  other: { Icon: Ellipsis, color: '#475569', label: 'Другое' },
};

export const ALL_CATEGORIES = Object.keys(CATEGORY_META) as ApplicationCategory[];

/** Blue for requests, green for offers; always shown with the label. */
export const KIND_META: Record<AdKind, { label: string; short: string; color: string; tint: string }> = {
  need: { label: 'Нужна помощь', short: 'Нужна помощь', color: '#2563eb', tint: 'bg-blue-50 text-blue-700' },
  offer: { label: 'Предлагаю помощь', short: 'Предлагают помощь', color: '#16a34a', tint: 'bg-green-50 text-green-700' },
};

export const URGENT_COLOR = '#dc2626';

export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: 'info' | 'warning' | 'success' | 'danger' | 'neutral' }> = {
  pending: { label: 'На модерации', tone: 'warning' },
  open: { label: 'Идёт набор', tone: 'info' },
  in_progress: { label: 'В работе', tone: 'info' },
  completed: { label: 'Завершена', tone: 'success' },
  rejected: { label: 'Отклонена', tone: 'danger' },
  cancelled: { label: 'Отменена', tone: 'neutral' },
};

/** Status of an ad as its author sees it in the profile. */
export function adStatus(ad: Pick<Application, 'kind' | 'status' | 'hidden'>): { label: string; tone: 'info' | 'warning' | 'success' | 'danger' | 'neutral' } {
  if (ad.hidden && ad.status === 'open') return { label: 'Срок публикации истёк', tone: 'warning' };
  if (ad.kind === 'offer') {
    const labels: Record<RequestStatus, string> = {
      pending: 'На модерации', open: 'Доступно', in_progress: 'Забронировано', completed: 'Закрыто',
      rejected: 'Отклонено', cancelled: 'Отменено',
    };
    return { label: labels[ad.status], tone: REQUEST_STATUS[ad.status].tone };
  }
  return REQUEST_STATUS[ad.status];
}

export const RESPONSE_STATUS: Record<ResponseStatus, string> = {
  pending: 'Ожидает решения автора',
  accepted: 'Принят',
  declined: 'Отклонён автором',
  withdrawn: 'Помощник отказался',
  cancelled: 'Объявление закрыто',
  completed: 'Помощь оказана',
  excluded: 'Исключён автором',
};

export const RESERVATION_STATUS: Record<ResponseStatus, string> = {
  pending: 'Ожидает', accepted: 'Забронировано вами', declined: 'Отклонено', withdrawn: 'Вы отменили бронь',
  cancelled: 'Объявление закрыто', completed: 'Получено', excluded: 'Бронь отменена автором',
};

export const CITIES = [
  'Алматы', 'Астана', 'Шымкент', 'Караганда', 'Актобе', 'Тараз', 'Павлодар', 'Усть-Каменогорск', 'Семей',
  'Атырау', 'Костанай', 'Кызылорда', 'Уральск', 'Петропавловск', 'Актау', 'Туркестан', 'Кокшетау',
  'Талдыкорган', 'Жезказган', 'Конаев',
];

export function fullName(person?: { first_name: string; last_name?: string | null } | null) {
  return person ? [person.first_name, person.last_name].filter(Boolean).join(' ') : '';
}

export function formatDate(value?: string | null) {
  if (!value) return '';
  return new Date(value).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
}

/** «5 мин назад», «вчера», «3 дек». */
export function timeAgo(value?: string | null, now = Date.now()) {
  if (!value) return '';
  const date = new Date(value);
  const minutes = Math.max(0, Math.round((now - date.getTime()) / 60000));
  if (minutes < 1) return 'только что';
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'вчера';
  if (days < 7) return `${days} дн назад`;
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

export function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.max(10, Math.round(meters / 10) * 10)} м` : `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} км`;
}

/** A small preview of an uploaded ad photo for cards and strips; the full photo is for the gallery. */
export function thumbUrl(src: string) {
  return src.startsWith('/api/uploads/') && !src.includes('?') ? `${src}?size=thumb` : src;
}
