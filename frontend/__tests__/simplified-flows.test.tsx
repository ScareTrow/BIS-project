import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ApplicationPage from '@/app/applications/[id]/page';
import NewApplicationPage from '@/app/applications/new/page';
import SignUpPage from '@/app/sign-up/page';
import ListView from '@/components/home/ListView';
import { apiClient, type Application } from '@/lib/api';
import { safeNext } from '@/lib/nextPath';
import { formatPhone } from '@/lib/phone';
import { validateRequestPhotos } from '@/lib/requestValidation';
import { useStore } from '@/lib/store';

jest.mock('next/navigation', () => {
  const push = jest.fn();
  return {
    useRouter: () => ({ push, replace: jest.fn() }),
    useParams: () => ({ id: 'abc' }),
    useSearchParams: () => new URLSearchParams('next=/applications/new'),
    usePathname: () => '/',
    __push: push,
  };
});
jest.mock('@/components/home/MapView', () => () => null);
jest.mock('@/components/common/AddressPicker', () => ({ onChange }: { onChange: (p: object) => void }) =>
  <button type="button" onClick={() => onChange({ latitude: 43.2, longitude: 76.9, address: 'Абая 1' })}>pick</button>);

const person = { id: 2, first_name: 'Айгерим', last_name: null, avatar: null, average_rating: null, rating_count: 0 };
function request(overrides: Partial<Application> = {}): Application {
  return {
    id: 1, public_id: 'abc', category: 'food', category_name: 'Продукты', description: 'Нужны продукты для соседки',
    latitude: 43.2, longitude: 76.9, address: 'Абая 1', city: 'Алматы', status: 'open', priority: 'normal',
    is_sos: false, sos_reviewed: false, date: '2026-11-30T10:00:00Z', photos: [], creator: person, is_own: false,
    response_count: 0, accepted_count: 0, actions: [], ...overrides,
  };
}
const user = { id: 2, email: 'a@x.kz', first_name: 'Айгерим', isAdmin: false, is_authenticated: true };

beforeEach(() => { useStore.setState({ user: null, authLoading: false }); jest.restoreAllMocks(); });

test('helpers respond from the request page', async () => {
  useStore.setState({ user: { ...user, id: 5 } });
  jest.spyOn(apiClient, 'getApplication').mockResolvedValue(request({ actions: ['respond'] }));
  const respond = jest.spyOn(apiClient, 'respond').mockResolvedValue(request({ my_response: { id: 9, status: 'pending' } }));
  render(<ApplicationPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Откликнуться' }));
  await waitFor(() => expect(respond).toHaveBeenCalledWith('abc'));
  expect(await screen.findByText('Ожидает решения автора')).toBeInTheDocument();
});

test('the author accepts several helpers and completes in one step', async () => {
  useStore.setState({ user });
  const responses = [1, 2].map(id => ({ id, status: 'pending' as const, created_at: '', rated: false, can_rate: false,
    responder: { ...person, id: 10 + id, first_name: `Помощник ${id}` } }));
  jest.spyOn(apiClient, 'getApplication').mockResolvedValue(request({ is_own: true, actions: ['complete', 'cancel'], responses }));
  const decide = jest.spyOn(apiClient, 'decide').mockImplementation(async () =>
    request({ is_own: true, actions: ['complete', 'cancel'], responses }));
  const complete = jest.spyOn(apiClient, 'complete').mockResolvedValue(request({ is_own: true, status: 'completed', responses }));
  render(<ApplicationPage />);
  const accept = await screen.findAllByRole('button', { name: 'Принять' });
  expect(accept).toHaveLength(2);
  fireEvent.click(accept[0]);
  await waitFor(() => expect(decide).toHaveBeenCalledWith('abc', 1, 'accept'));
  fireEvent.click(screen.getByRole('button', { name: 'Помощь получена — завершить' }));
  fireEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));
  await waitFor(() => expect(complete).toHaveBeenCalledWith('abc'));
});

test('an unreviewed SOS is never labelled as approved', () => {
  render(<ListView applications={[request({ is_sos: true, sos_reviewed: false, category: 'health' })]} />);
  expect(screen.getByText('SOS · ещё не проверено')).toBeInTheDocument();
  expect(screen.queryByText(/одобрен/i)).not.toBeInTheDocument();
});

test('sign-up asks only for name, email and password and returns to the chosen action', async () => {
  const signup = jest.spyOn(apiClient, 'signup').mockResolvedValue({ success: true, user: { ...user } });
  render(<SignUpPage />);
  expect(screen.queryByLabelText(/Телефон/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Город/)).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Имя'), { target: { value: 'Айгерим' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@x.kz' } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'secret123' } });
  fireEvent.change(screen.getByLabelText('Повторите пароль'), { target: { value: 'secret123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));
  await waitFor(() => expect(signup).toHaveBeenCalled());
  const { __push } = jest.requireMock('next/navigation');
  await waitFor(() => expect(__push).toHaveBeenCalledWith('/applications/new'));
});

test('the request form sends one short form with photos', async () => {
  useStore.setState({ user });
  const create = jest.spyOn(apiClient, 'createApplication').mockResolvedValue({ id: 1, public_id: 'new', status: 'pending' });
  render(<NewApplicationPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Отправить на проверку' }));
  expect(await screen.findByText('Описание: от 10 до 1000 символов')).toBeInTheDocument();
  expect(create).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Что нужно'), { target: { value: 'Нужна помощь с покупками' } });
  fireEvent.click(screen.getByRole('button', { name: 'pick' }));
  const photo = new File(['x'], 'photo.png', { type: 'image/png' });
  fireEvent.change(screen.getByLabelText(/Фото/), { target: { files: [photo] } });
  fireEvent.click(screen.getByRole('button', { name: 'Отправить на проверку' }));
  await waitFor(() => expect(create).toHaveBeenCalled());
  const data = create.mock.calls[0][0];
  expect(data.get('category')).toBe('food');
  expect(data.getAll('photos')).toHaveLength(1);
  expect(data.get('contact_consent')).toBe('true');
});

test('helpers', () => {
  expect(safeNext('/applications/abc')).toBe('/applications/abc');
  expect(safeNext('//evil.example')).toBeNull();
  expect(safeNext('https://evil.example')).toBeNull();
  expect(formatPhone('87011234567')).toBe('+7 701 123 45 67');
  expect(validateRequestPhotos([])).toMatch('от 1 до 3');
  expect(validateRequestPhotos([new File(['x'], 'a.gif', { type: 'image/gif' })])).toMatch('JPEG');
});
