import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TelegramLink from '@/components/community/TelegramLink';
import { clampOffset, coverScale } from '@/components/profile/AvatarEditor';
import { MyAds, MyResponses, shortAddress } from '@/components/profile/ProfileLists';
import { PasswordInput } from '@/components/ui/Input';
import { apiClient, type Application } from '@/lib/api';
import { useStore } from '@/lib/store';

const person = { id: 2, first_name: 'Айгерим', last_name: null, avatar: null, average_rating: null, rating_count: 0 };
function request(overrides: Partial<Application> = {}): Application {
  return {
    id: 1, public_id: 'abc', kind: 'need', category: 'food', category_name: 'Продукты', description: 'Нужны продукты',
    latitude: 43.2, longitude: 76.9, address: 'ул. Абая, 10, Алматы, Казахстан', city: 'Алматы', status: 'open', priority: 'high',
    urgent: true, hidden: false, helpers_needed: 3, date: '2026-11-30T10:00:00Z', photos: [], creator: person, is_own: true,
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

test('my ads split into current and history', () => {
  render(<MyAds items={[
    request({ id: 1, description: 'Текущая' }),
    request({ id: 2, description: 'Готовая', status: 'completed' }),
  ]} />);
  expect(screen.getByText('Текущая')).toBeInTheDocument();
  expect(screen.queryByText('Готовая')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: /Неактивные/ }));
  expect(screen.getByText('Готовая')).toBeInTheDocument();
});

test('expired ads move to Неактивные and are activated from there; ads in their last day can be extended', async () => {
  const restore = jest.spyOn(apiClient, 'authorAction').mockResolvedValue(request());
  const soon = new Date(Date.now() + 5 * 3600 * 1000).toISOString();
  const later = new Date(Date.now() + 60 * 3600 * 1000).toISOString();
  render(<MyAds items={[
    request({ id: 1, public_id: 'a', description: 'Скоро истечёт', renewable: true, expires_at: soon }),
    request({ id: 2, public_id: 'b', description: 'Свежая', renewable: true, expires_at: later }),
    request({ id: 3, public_id: 'c', description: 'Истекла', hidden: true, renewable: true }),
    request({ id: 4, public_id: 'd', description: 'Без проверки', hidden: true, renewable: false }),
  ]} />);
  expect(screen.getAllByRole('button', { name: 'Продлить' })).toHaveLength(1);
  expect(screen.getByText(/истекает через 5 ч/)).toBeInTheDocument();
  expect(screen.queryByText('Истекла')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: /Неактивные/ }));
  expect(screen.getByText('Без проверки')).toBeInTheDocument();
  expect(screen.getByText(/после проверки модератором/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Активировать' }));
  await waitFor(() => expect(restore).toHaveBeenCalledWith('c', 'restore'));
});

test('empty tabs show only the action button, without the list', () => {
  render(<MyAds items={[]} />);
  expect(screen.getByRole('link', { name: 'Создать объявление' })).toHaveAttribute('href', '/?create=1');
  expect(screen.queryByRole('tab', { name: /Активные/ })).not.toBeInTheDocument();
});

test('empty responses offer to find requests nearby', () => {
  render(<MyResponses items={[]} />);
  expect(screen.getByRole('link', { name: 'Найти объявления рядом' })).toHaveAttribute('href', '/');
  expect(screen.queryByRole('tab', { name: /Активные/ })).not.toBeInTheDocument();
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

test('own profile opens as others see it; editing is a separate mode', async () => {
  const ProfilePage = (await import('@/app/profile/page')).default;
  useStore.setState({ authLoading: false, user: { id: 2, email: 'a@x.kz', first_name: 'Айгерим', phone: '+77011234567', isAdmin: false, is_authenticated: true } });
  jest.spyOn(apiClient, 'myApplications').mockResolvedValue({ items: [] } as never);
  jest.spyOn(apiClient, 'myResponses').mockResolvedValue({ items: [] } as never);
  jest.spyOn(apiClient, 'getUser').mockResolvedValue({ ...person, first_name: 'Айгерим', city: 'Алматы', helped_count: 4, reviews: [] });
  render(<ProfilePage />);
  expect(await screen.findByText(/помог\(ла\) по заявкам: 4/)).toBeInTheDocument();
  expect(screen.queryByLabelText('Имя')).not.toBeInTheDocument();
  expect(screen.queryByText(/Как видят ваш профиль/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Редактировать' }));
  expect(screen.getByLabelText('Имя')).toHaveValue('Айгерим');
  fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
  expect(screen.queryByLabelText('Имя')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Редактировать' })).toBeInTheDocument();
});
