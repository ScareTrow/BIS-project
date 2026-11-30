'use client';

import { LocateFixed } from 'lucide-react';
import type { useCurrentLocation } from '@/components/common/CurrentLocationControl';
import { Button } from '@/components/ui/Button';

export default function MapLocateButton({ locate, unavailable }: ReturnType<typeof useCurrentLocation>) {
  const label = 'Моё местоположение';
  return <>
    <Button variant="secondary" className="absolute bottom-8 right-3 z-[1000] w-11 !rounded-full !p-0 shadow-md"
      onClick={locate} aria-label={label} title={label}>
      <LocateFixed className="h-5 w-5" aria-hidden="true" />
    </Button>
    {unavailable && <p role="status" className="absolute bottom-8 left-3 right-16 z-[1000] w-fit rounded-md bg-white px-3 py-2 text-sm text-gray-900 shadow-md">
      Не удалось определить местоположение
    </p>}
  </>;
}
