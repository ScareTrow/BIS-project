import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TelegramLink from '@/components/community/TelegramLink';
import { clampOffset, coverScale } from '@/components/profile/AvatarEditor';
import { MyRequests, MyResponses, shortAddress } from '@/components/profile/ProfileLists';
import { PasswordInput } from '@/components/ui/Input';
import { apiClient, type Application } from '@/lib/api';
import { useStore } from '@/lib/store';

const person = { id: 2, first_name: 'Айгерим', last_name: null, avatar: null, average_rating: null, rating_count: 0 };
function request(overrides: Partial<Application> = {}): Application {
  return {
    id: 1, public_id: 'abc', category: 'food', category_name: 'Продукты', description: 'Нужны продукты',
    latitude: 43.2, longitude: 76.9, address: 'ул. Абая, 10, Алматы, Казахстан', city: 'Алматы', status: 'open', priority: 'high',
    is_sos: false, sos_reviewed: false, date: '2026-11-30T10:00:00Z', photos: [], creator: person, is_own: true,
    response_count: 0, accepted_count: 2, ...overrides,
  };
}

beforeEach(() => { jest.restoreAllMocks(); });

test('password can be shown and hidden', () => {
  render(<PasswordInput id="pw" label="Пароль" defaultValue="secret" />);
  const input = screen.getByLabelText('Пароль');
  expect(input).toHaveAttribute('type', 'password');
  fireEvent.click(screen.getByRole('button', { name: 'Показать пароль' }));
  expect(input).toHaveAttribute('type', 'text');
  fireEvent.click(screen.getByRole('button', { name: 'Скрыть пароль' }));
  expect(input).toHaveAttribute('type', 'password');
});

test('my requests split into current and history; history drops urgency', () => {
  render(<MyRequests items={[
    request({ id: 1, description: 'Текущая' }),
    request({ id: 2, description: 'Готовая', status: 'completed' }),
  ]} />);
  expect(screen.getByText('Текущая')).toBeInTheDocument();
  expect(screen.getByText('Срочно')).toBeInTheDocument();
  expect(screen.getByText('ул. Абая, 10', { exact: false })).toBeInTheDocument();
  expect(screen.getByText(/помогают: 2/)).toBeInTheDocument();
  expect(screen.queryByText('Готовая')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: /История/ }));
  expect(screen.getByText('Готовая')).toBeInTheDocument();
  expect(screen.queryByText('Срочно')).not.toBeInTheDocument();
});

test('empty tabs show only the action button, without the list', () => {
  render(<MyRequests items={[]} />);
  expect(screen.getByRole('link', { name: 'Создать заявку' })).toHaveAttribute('href', '/applications/new');
  expect(screen.queryByRole('tab', { name: /Текущие/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/Заявок пока нет/)).not.toBeInTheDocument();
});

test('empty responses offer to find requests nearby', () => {
  render(<MyResponses items={[]} />);
  expect(screen.getByRole('link', { name: 'Найти заявки рядом' })).toHaveAttribute('href', '/');
  expect(screen.queryByRole('tab', { name: /Текущие/ })).not.toBeInTheDocument();
});

test('addresses are shortened', () => {
  expect(shortAddress('ул. Абая, 10, Алматы, Казахстан')).toBe('ул. Абая, 10');
  expect(shortAddress(null, 'Астана')).toBe('Астана');
});

test('avatar frame never leaves the image', () => {
  const image = { width: 800, height: 400 };
  expect(coverScale(image, 0)).toBeCloseTo(320 / 400);
  const t = clampOffset(image, { zoom: 1, angle: 0, flip: false, x: 10000, y: 10000 });
  expect(t.y).toBeCloseTo(0);
  expect(t.x).toBeCloseTo((800 * 0.8 - 320) / 2);
  const rotated = clampOffset(image, { zoom: 2, angle: 90, flip: true, x: 10000, y: 0 });
  expect(Math.abs(rotated.x)).toBeLessThan(10000);
});

test('telegram link opens a dialog with copy button, and can be unlinked', async () => {
  useStore.setState({ user: { id: 2, email: 'a@x.kz', first_name: 'А', isAdmin: false, is_authenticated: true, telegram_linked: false } });
  jest.spyOn(apiClient, 'createTelegramLink').mockResolvedValue({ bot_url: 'https://t.me/bot?start=link_x', expires_in: 600 });
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText } });
  const { unmount } = render(<TelegramLink />);
  fireEvent.click(screen.getByRole('button', { name: 'Привязать Telegram' }));
  expect(await screen.findByRole('link', { name: 'Открыть Telegram' })).toHaveAttribute('href', 'https://t.me/bot?start=link_x');
  expect(screen.queryByText(/10 минут/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Скопировать ссылку' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('https://t.me/bot?start=link_x'));
  unmount();

  useStore.setState({ user: { id: 2, email: 'a@x.kz', first_name: 'А', isAdmin: false, is_authenticated: true, telegram_linked: true } });
  const unlink = jest.spyOn(apiClient, 'unlinkTelegram').mockResolvedValue({ user: { id: 2, email: 'a@x.kz', first_name: 'А', isAdmin: false, telegram_linked: false } });
  render(<TelegramLink />);
  fireEvent.click(screen.getByRole('button', { name: 'Отвязать Telegram' }));
  fireEvent.click(screen.getByRole('button', { name: /Подтвердить|Да/ }));
  await waitFor(() => expect(unlink).toHaveBeenCalled());
  expect(await screen.findByRole('button', { name: 'Привязать Telegram' })).toBeInTheDocument();
});
