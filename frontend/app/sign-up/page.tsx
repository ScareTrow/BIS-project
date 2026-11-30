'use client';

import { AuthCard } from '@/components/auth/AuthForm';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { apiClient, errorText } from '@/lib/api';
import { safeNext } from '@/lib/nextPath';
import { useStore } from '@/lib/store';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

export default function SignUpPage() {
  return <Suspense><SignUp /></Suspense>;
}

/** Name, email and password only. Phone and city are asked later in the profile. */
function SignUp() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const setUser = useStore(state => state.setUser);
  const [form, setForm] = useState({ firstName: '', email: '', password1: '', password2: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (name: keyof typeof form) => ({
    value: form[name], onChange: (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [name]: event.target.value }),
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    if (form.firstName.trim().length < 2) { setError('Имя: минимум 2 символа'); return; }
    if (form.password1.length < 8) { setError('Пароль: минимум 8 символов'); return; }
    if (form.password1 !== form.password2) { setError('Пароли не совпадают'); return; }
    setBusy(true);
    try {
      const { user } = await apiClient.signup({ ...form, firstName: form.firstName.trim(), email: form.email.trim() });
      setUser({ ...user, is_authenticated: true });
      router.push(next || '/profile?welcome=1');
    } catch (failure) {
      setError(errorText(failure, 'Не удалось зарегистрироваться'));
      setBusy(false);
    }
  }

  return <AuthCard title="Регистрация" subtitle="Один аккаунт, чтобы просить о помощи и помогать другим.">
    <form className="space-y-4" onSubmit={submit} noValidate>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <Input id="firstName" label="Имя" autoComplete="given-name" required maxLength={150} {...field('firstName')} />
      <Input id="email" label="Email" type="email" autoComplete="email" required {...field('email')} />
      <Input id="password1" label="Пароль" type="password" autoComplete="new-password" hint="Не меньше 8 символов" required {...field('password1')} />
      <Input id="password2" label="Повторите пароль" type="password" autoComplete="new-password" required {...field('password2')} />
      <Button type="submit" className="w-full" busy={busy}>Зарегистрироваться</Button>
    </form>
    <p className="text-center text-sm text-gray-600">Уже есть аккаунт?{' '}
      <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} className="font-semibold text-primary underline">Войти</Link>
    </p>
  </AuthCard>;
}
