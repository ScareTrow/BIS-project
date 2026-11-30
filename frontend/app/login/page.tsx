'use client';

import { AuthCard } from '@/components/auth/AuthForm';
import { Button } from '@/components/ui/Button';
import { Input, PasswordInput } from '@/components/ui/Input';
import { apiClient, errorText } from '@/lib/api';
import { safeNext } from '@/lib/nextPath';
import { useStore } from '@/lib/store';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

export default function LoginPage() {
  return <Suspense><Login /></Suspense>;
}

function Login() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const setUser = useStore(state => state.setUser);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { user } = await apiClient.login(email, password);
      setUser({ ...user, is_authenticated: true });
      router.push(next || (user.isAdmin ? '/admin' : '/'));
    } catch (failure) {
      setError(errorText(failure, 'Не удалось войти'));
      setBusy(false);
    }
  }

  return <AuthCard title="Вход" subtitle="Гости видят карту; чтобы попросить или предложить помощь, войдите.">
    <form className="space-y-4" onSubmit={submit}>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <Input id="email" label="Email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} />
      <PasswordInput id="password" label="Пароль" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} />
      <Button type="submit" className="w-full" busy={busy}>Войти</Button>
    </form>
    <p className="text-center text-sm text-gray-600">Нет аккаунта?{' '}
      <Link href={next ? `/sign-up?next=${encodeURIComponent(next)}` : '/sign-up'} className="font-semibold text-primary underline">Зарегистрироваться</Link>
    </p>
  </AuthCard>;
}
