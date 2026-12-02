import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Header from '@/components/layout/Header';
import BottomNav from '@/components/layout/BottomNav';
import { apiClient } from '@/lib/api';
import { useStore } from '@/lib/store';

jest.mock('@/lib/api', () => ({
  apiClient: {
    logout: jest.fn(),
    getNotifications: jest.fn().mockResolvedValue({ notifications: [], unread_count: 0 }),
  },
}));

const user = { id: 1, email: 'u@x.kz', first_name: 'U', is_authenticated: true };
afterEach(() => useStore.getState().setUser(null));

test('guests see the logo, about and login, without notifications', () => {
  render(<Header />);
  expect(screen.getByRole('link', { name: 'ASAR — главная' })).toHaveAttribute('href', '/');
  expect(screen.getByRole('button', { name: 'О проекте' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Войти' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Уведомления' })).not.toBeInTheDocument();
});

test('the about icon opens and closes the about panel', async () => {
  render(<Header />);
  const icon = screen.getByRole('button', { name: 'О проекте' });
  fireEvent.click(icon);
  expect(await screen.findByRole('dialog', { name: 'О проекте ASAR' })).toBeInTheDocument();
  expect(icon).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(icon);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  fireEvent.click(icon);
  await screen.findByRole('dialog');
  fireEvent.keyDown(document, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  fireEvent.click(icon);
  fireEvent.click(await screen.findByRole('button', { name: 'Закрыть' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test.each([[false, false], [true, true]])('moderation link only for moderators (isAdmin=%s)', (isAdmin, shown) => {
  useStore.getState().setUser({ ...user, isAdmin });
  render(<Header />);
  expect(Boolean(screen.queryAllByRole('link', { name: 'Модерация' }).length)).toBe(shown);
});

test('signed-in users get notifications and can log out from the menu', async () => {
  useStore.getState().setUser({ ...user, isAdmin: false });
  jest.mocked(apiClient.logout).mockResolvedValue({});
  render(<Header />);
  expect(screen.getByRole('button', { name: 'Уведомления' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Меню профиля' }));
  fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
  await waitFor(() => expect(useStore.getState().user).toBeNull());
});

test('the mobile bar has feed, notifications, create, map and profile', () => {
  useStore.getState().setUser({ ...user, isAdmin: false });
  render(<BottomNav />);
  for (const name of ['Лента', 'Уведомления', 'Карта', 'Профиль']) expect(screen.getByText(name)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Создать объявление' })).toBeInTheDocument();
});

test('the city list is a styled listbox that keeps the choice', async () => {
  const { default: CitySelect } = await import('@/components/layout/CitySelect');
  const { useFeed } = await import('@/lib/feed');
  render(<CitySelect />);
  fireEvent.click(screen.getByRole('button', { name: 'Город: Все города' }));
  fireEvent.click(screen.getByRole('option', { name: 'Астана' }));
  expect(useFeed.getState().city).toBe('Астана');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole('button', { name: 'Город: Астана' }), { key: 'ArrowDown' });
  expect(screen.getByRole('option', { name: 'Астана' })).toHaveAttribute('aria-selected', 'true');
});
