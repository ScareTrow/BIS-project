import { HeartPulse, Shirt, ShoppingBasket, Truck, Wrench, type LucideIcon } from 'lucide-react';
import type { ApplicationCategory, RequestStatus, ResponseStatus } from './api';

export const CATEGORY_META: Record<ApplicationCategory, { Icon: LucideIcon; color: string; label: string }> = {
  food: { Icon: ShoppingBasket, color: '#15803d', label: 'Продукты' },
  clothing: { Icon: Shirt, color: '#7c3aed', label: 'Одежда и вещи' },
  household: { Icon: Wrench, color: '#b45309', label: 'Бытовая и социальная помощь' },
  delivery: { Icon: Truck, color: '#0e7490', label: 'Доставка' },
  health: { Icon: HeartPulse, color: '#be123c', label: 'Здоровье и безопасность' },
};

export const ALL_CATEGORIES = Object.keys(CATEGORY_META) as ApplicationCategory[];

export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: 'info' | 'warning' | 'success' | 'danger' | 'neutral' }> = {
  pending: { label: 'На модерации', tone: 'warning' },
  open: { label: 'Открыта', tone: 'info' },
  completed: { label: 'Завершена', tone: 'success' },
  rejected: { label: 'Отклонена', tone: 'danger' },
  cancelled: { label: 'Отменена', tone: 'neutral' },
};

export const RESPONSE_STATUS: Record<ResponseStatus, string> = {
  pending: 'Ожидает решения автора',
  accepted: 'Принят',
  declined: 'Отклонён автором',
  withdrawn: 'Помощник отказался',
  cancelled: 'Заявка закрыта',
  completed: 'Помощь оказана',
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
