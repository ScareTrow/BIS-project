import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdDialog from '@/components/ad/AdDialog';
import AdCard from '@/components/ad/AdCard';
import CreateWizard from '@/components/create/CreateWizard';
import SignUpPage from '@/app/sign-up/page';
import { apiClient, type Application } from '@/lib/api';
import { useCreate } from '@/lib/create';
import { safeNext } from '@/lib/nextPath';
import { formatPhone } from '@/lib/phone';
import { validateRequestPhotos } from '@/lib/requestValidation';
import { useStore } from '@/lib/store';

jest.mock('next/navigation', () => {
  const push = jest.fn();
  return {
    useRouter: () => ({ push, replace: jest.fn() }),
    useParams: () => ({}),
    useSearchParams: () => new URLSearchParams('ad=abc&next=/?create=1'),
    usePathname: () => '/',
    __push: push,
  };
});

const person = { id: 2, first_name: 'Айгерим', last_name: null, avatar: null, average_rating: null, rating_count: 0 };
function ad(overrides: Partial<Application> = {}): Application {
  return {
    id: 1, public_id: 'abc', kind: 'need', category: 'food', category_name: 'Продукты', description: 'Нужны продукты для соседки',
    latitude: 43.2, longitude: 76.9, address: 'Абая 1', city: 'Алматы', status: 'open', priority: 'normal', urgent: false,
    hidden: false, helpers_needed: 2, accepted_count: 0, date: '2026-11-30T10:00:00Z', photos: [], creator: person, is_own: false,
    actions: [], ...overrides,
  };
}
const user = { id: 2, email: 'a@x.kz', first_name: 'Айгерим', isAdmin: false, is_authenticated: true };

beforeEach(() => { useStore.setState({ user: null, authLoading: false }); jest.restoreAllMocks(); localStorage.clear(); });

test('helpers respond from the ad window', async () => {
  useStore.setState({ user: { ...user, id: 5 } });
  jest.spyOn(apiClient, 'getApplication').mockResolvedValue(ad({ actions: ['respond'] }));
  const respond = jest.spyOn(apiClient, 'respond').mockResolvedValue(ad({ my_response: { id: 9, status: 'pending' } }));
  render(<AdDialog />);
  expect(await screen.findByText(/Принято 0 из 2/)).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Откликнуться' }));
  await waitFor(() => expect(respond).toHaveBeenCalledWith('abc'));
});

test('an offer is reserved only after confirmation', async () => {
  useStore.setState({ user: { ...user, id: 5 } });
  jest.spyOn(apiClient, 'getApplication').mockResolvedValue(ad({ kind: 'offer', actions: ['reserve'] }));
  const reserve = jest.spyOn(apiClient, 'reserve').mockResolvedValue(ad({ kind: 'offer', status: 'in_progress' }));
  render(<AdDialog />);
  fireEvent.click(await screen.findByRole('button', { name: 'Получить помощь' }));
  expect(reserve).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Подтверждаю' }));
  await waitFor(() => expect(reserve).toHaveBeenCalledWith('abc'));
});

test('guests are sent to log in and back to the ad', async () => {
  jest.spyOn(apiClient, 'getApplication').mockResolvedValue(ad());
  render(<AdDialog />);
  expect(await screen.findByRole('link', { name: 'Откликнуться' })).toHaveAttribute('href', `/login?next=${encodeURIComponent('/?ad=abc')}`);
});

test('the author accepts helpers and completes with confirmation', async () => {
  useStore.setState({ user });
  const responses = [1, 2].map(id => ({ id, status: 'pending' as const, created_at: '', rated: false, can_rate: false,
    responder: { ...person, id: 10 + id, first_name: `Помощник ${id}` } }));
  const own = ad({ is_own: true, actions: ['complete', 'cancel', 'close_recruitment'], responses });
  jest.spyOn(apiClient, 'getApplication').mockResolvedValue(own);
  const decide = jest.spyOn(apiClient, 'decide').mockResolvedValue(own);
  const action = jest.spyOn(apiClient, 'authorAction').mockResolvedValue({ ...own, status: 'completed' });
  render(<AdDialog />);
  const accept = await screen.findAllByRole('button', { name: 'Принять' });
  expect(accept).toHaveLength(2);
  fireEvent.click(accept[0]);
  await waitFor(() => expect(decide).toHaveBeenCalledWith('abc', 1, 'accept'));
  fireEvent.click(await screen.findByRole('button', { name: 'Отметить помощь полученной' }));
  fireEvent.click(screen.getByRole('button', { name: 'Да' }));
  await waitFor(() => expect(action).toHaveBeenCalledWith('abc', 'complete'));
});

test('a missing ad says so', async () => {
  jest.spyOn(apiClient, 'getApplication').mockRejectedValue({ response: { status: 404 } });
  render(<AdDialog />);
  expect(await screen.findByText('Объявление больше недоступно')).toBeInTheDocument();
});

test('cards show type and urgency as text, without response counts', () => {
  render(<AdCard ad={ad({ urgent: true, response_count: 4 })} href="/?ad=abc" />);
  expect(screen.getByText('Нужна помощь')).toBeInTheDocument();
  expect(screen.getByText('Срочно')).toBeInTheDocument();
  expect(screen.queryByText(/отклик/i)).not.toBeInTheDocument();
});

test('cards are text only: photos open with the ad', () => {
  const { container } = render(<AdCard ad={ad({ photos: ['/api/uploads/a.jpg'] })} href="/?ad=abc" />);
  expect(container.querySelector('img[src*="uploads"]')).toBeNull();
  expect(screen.getByTitle('Есть фото')).toBeInTheDocument();
});

test('the wizard asks the type first and validates before the next step', async () => {
  useStore.setState({ user });
  useCreate.getState().start();
  render(<CreateWizard />);
  fireEvent.click(screen.getByRole('button', { name: /Предлагаю помощь/ }));
  expect(screen.getByLabelText('Шаг 1 из 2')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
  expect(await screen.findByText('Выберите категорию')).toBeInTheDocument();
  expect(screen.getByText('Описание: от 10 до 1000 символов')).toBeInTheDocument();
});

test('without a phone the wizard sends the author to the profile and keeps the draft', async () => {
  useStore.setState({ user });
  localStorage.setItem('asar.draft', JSON.stringify({ kind: 'offer', step: 2, category: 'clothing', description: 'Отдам детские куртки',
    location: { latitude: 43.2, longitude: 76.9, address: 'Абая 1' }, destination: null, helpers: 1, urgent: false, token: 't1' }));
  const create = jest.spyOn(apiClient, 'createApplication');
  useCreate.getState().start();
  render(<CreateWizard />);
  fireEvent.click(screen.getByRole('button', { name: 'Указать телефон' }));
  const { __push } = jest.requireMock('next/navigation');
  await waitFor(() => expect(__push).toHaveBeenCalledWith('/profile?edit=1&reason=phone&next=%2F%3Fcreate%3D1'));
  expect(create).not.toHaveBeenCalled();
  expect(JSON.parse(localStorage.getItem('asar.draft') || '{}').description).toBe('Отдам детские куртки');
});

test('sign-up asks only for name, email and password and returns to the chosen action', async () => {
  const signup = jest.spyOn(apiClient, 'signup').mockResolvedValue({ success: true, user: { ...user } });
  render(<SignUpPage />);
  expect(screen.queryByLabelText(/Телефон/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Имя'), { target: { value: 'Айгерим' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@x.kz' } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'secret123' } });
  fireEvent.change(screen.getByLabelText('Повторите пароль'), { target: { value: 'secret123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));
  await waitFor(() => expect(signup).toHaveBeenCalled());
  const { __push } = jest.requireMock('next/navigation');
  await waitFor(() => expect(__push).toHaveBeenCalledWith('/?create=1'));
});

test('helpers', () => {
  expect(safeNext('/?ad=abc')).toBe('/?ad=abc');
  expect(safeNext('//evil.example')).toBeNull();
  expect(safeNext('https://evil.example')).toBeNull();
  expect(formatPhone('87011234567')).toBe('+7 701 123 45 67');
  expect(validateRequestPhotos([])).toBeNull();
  expect(validateRequestPhotos([], { min: 1 })).toMatch('от 1 до 3');
  expect(validateRequestPhotos([new File(['x'], 'a.gif', { type: 'image/gif' })])).toMatch('JPEG');
});
