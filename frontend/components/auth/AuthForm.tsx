'use client';

import AuthBackground, { AuthCardShell } from '@/components/ui/AuthBackground';
import type { ReactNode } from 'react';

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return <AuthBackground>
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-12">
      <div className="relative z-10 w-full max-w-md">
        <AuthCardShell>
          <div className="card space-y-6">
            <div className="text-center">
              <h1 className="text-3xl font-bold text-gray-900">{title}</h1>
              {subtitle && <p className="mt-2 text-sm text-gray-600">{subtitle}</p>}
            </div>
            {children}
          </div>
        </AuthCardShell>
      </div>
    </div>
  </AuthBackground>;
}
