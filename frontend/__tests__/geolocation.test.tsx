import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import VolunteerLocation from '@/components/community/VolunteerLocation';
import GeoTracker from '@/components/layout/GeoTracker';
import { apiClient } from '@/lib/api';
import { useGeo } from '@/lib/geo';
import { useStore } from '@/lib/store';

const base = { id: 2, email: 'a@x.kz', first_name: 'А', isAdmin: false, is_authenticated: true, telegram_linked: true };
type Success = (p: { coords: { latitude: number; longitude: number } }) => void;
type Failure = (e: { code: number; PERMISSION_DENIED: number }) => void;

function mockGeolocation(behaviour: 'allow' | 'deny') {
  let watcher: Success | null = null;
  const geo = {
    getCurrentPosition: jest.fn((ok: Success, fail: Failure) => behaviour === 'allow'
      ? ok({ coords: { latitude: 43.2, longitude: 76.9 } })
      : fail({ code: 1, PERMISSION_DENIED: 1 })),
    watchPosition: jest.fn((ok: Success) => { watcher = ok; return 1; }),
    clearWatch: jest.fn(),
  };
  Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true });
  return { geo, move: (latitude: number, longitude: number) => act(() => watcher?.({ coords: { latitude, longitude } })) };
}

beforeEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
  useGeo.setState({ position: null, status: 'off', revision: 0 });
});

test('enabling asks the browser, saves the point and offers to disable', async () => {
  mockGeolocation('allow');
  useStore.setState({ user: { ...base, has_location: false } });
  const save = jest.spyOn(apiClient, 'saveLocation').mockResolvedValue({ user: { ...base, has_location: true } });
  render(<VolunteerLocation />);
  expect(screen.getByText(/Разрешите доступ к геолокации/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Включить геолокацию' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith(43.2, 76.9));
  expect(await screen.findByText('Геолокация включена')).toBeInTheDocument();
  expect(useGeo.getState().position).toEqual([43.2, 76.9]);

  const clear = jest.spyOn(apiClient, 'clearLocation').mockResolvedValue({ user: { ...base, has_location: false } });
  fireEvent.click(screen.getByRole('button', { name: 'Отключить геолокацию' }));
  await waitFor(() => expect(clear).toHaveBeenCalled());
  expect(await screen.findByRole('button', { name: 'Включить геолокацию' })).toBeInTheDocument();
  expect(useGeo.getState().position).toBeNull();
});

test('a refusal explains why geolocation is needed', async () => {
  mockGeolocation('deny');
  useStore.setState({ user: { ...base, has_location: false } });
  render(<VolunteerLocation />);
  fireEvent.click(screen.getByRole('button', { name: 'Включить геолокацию' }));
  expect(await screen.findByText(/Включите геолокацию, чтобы получать уведомления/)).toBeInTheDocument();
});

test('while the site is open, real moves update the alert point and jitter does not', async () => {
  const { move } = mockGeolocation('allow');
  localStorage.setItem('asar.geolocation', 'on');
  useStore.setState({ user: { ...base, has_location: true } });
  const save = jest.spyOn(apiClient, 'saveLocation').mockResolvedValue({ user: { ...base, has_location: true } });
  render(<GeoTracker />);
  move(43.2, 76.9);
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  move(43.2005, 76.9); // ~55 m
  expect(save).toHaveBeenCalledTimes(1);
  expect(useGeo.getState().position).toEqual([43.2005, 76.9]);
  move(43.21, 76.9); // ~1.1 km
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
});

test('turned off on this device: nothing is tracked', () => {
  const { geo } = mockGeolocation('allow');
  localStorage.setItem('asar.geolocation', 'off');
  useStore.setState({ user: { ...base, has_location: true } });
  render(<GeoTracker />);
  expect(geo.watchPosition).not.toHaveBeenCalled();
});

jest.mock('next/dynamic', () => () => function MapStub({ center }: { center: [number, number] }) {
  return <div data-testid="map">{center.join(',')}</div>;
});

test('a new request starts at the current location with its short address', async () => {
  mockGeolocation('allow');
  useStore.setState({ user: { ...base, city: 'Алматы' } });
  jest.spyOn(apiClient, 'reverseLocation').mockResolvedValue({ latitude: 43.2, longitude: 76.9, address: 'Толе би, 59' });
  const { default: AddressPicker } = await import('@/components/common/AddressPicker');
  function Form() {
    const [value, setValue] = (require('react') as typeof import('react')).useState<import('@/lib/api').LocationPoint | null>(null);
    return <AddressPicker title="Где нужна помощь" value={value} onChange={setValue} autoLocate />;
  }
  render(<Form />);
  expect(await screen.findByDisplayValue('Толе би, 59')).toBeInTheDocument();
  expect(screen.queryByText(/Выбрано/)).not.toBeInTheDocument();
  expect(screen.getByTestId('map')).toHaveTextContent('43.2,76.9');
  expect(screen.queryByRole('button', { name: 'Моё местоположение' })).not.toBeInTheDocument();
});
