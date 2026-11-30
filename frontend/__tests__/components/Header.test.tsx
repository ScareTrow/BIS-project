import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Header from '@/components/layout/Header';
import { apiClient } from '@/lib/api';
import { useStore } from '@/lib/store';

jest.mock('@/lib/api', () => ({
  apiClient: {
    logout: jest.fn(),
    getNotifications: jest.fn().mockResolvedValue({ notifications: [], unread_count: 0 }),
  },
}));

afterEach(() => useStore.getState().setUser(null));

test('guests see the map and a login link, without news or a language menu', () => {
  render(<Header />);
  expect(screen.getByRole('link', { name: 'Карта и заявки' })).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'О проекте' })[0]).toHaveAttribute('href', '/about');
  expect(screen.getAllByRole('link', { name: 'Войти' }).length).toBeGreaterThan(0);
  expect(screen.queryByText('Новости')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Язык' })).not.toBeInTheDocument();
});

test.each([[false, false], [true, true]])('moderation link only for moderators (isAdmin=%s)', (isAdmin, shown) => {
  useStore.getState().setUser({ id: 1, email: 'u@x.kz', first_name: 'U', is_authenticated: true, isAdmin });
  render(<Header />);
  expect(Boolean(screen.queryAllByRole('link', { name: 'Модерация' }).length)).toBe(shown);
});

test('logout clears the session', async () => {
  useStore.getState().setUser({ id: 1, email: 'u@x.kz', first_name: 'U', is_authenticated: true, isAdmin: false });
  jest.mocked(apiClient.logout).mockResolvedValue({});
  render(<Header />);
  fireEvent.click(screen.getAllByRole('button', { name: 'Выйти' })[0]);
  await waitFor(() => expect(useStore.getState().user).toBeNull());
});
