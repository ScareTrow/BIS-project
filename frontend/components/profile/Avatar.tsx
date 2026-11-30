'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';

/** Round avatar; a click opens the full square frame, like in messengers. */
export default function Avatar({ src, name, className = 'h-20 w-20 text-3xl' }: { src?: string | null; name: string; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!src) return <span className={`grid shrink-0 place-items-center rounded-full bg-blue-100 font-bold text-blue-700 ${className}`}>{name[0]}</span>;
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label="Открыть фото профиля"
      className={`shrink-0 overflow-hidden rounded-full border focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${className}`}>
      <img src={src} alt="" className="h-full w-full object-cover" />
    </button>
    {open && <Modal title={name} onClose={() => setOpen(false)}>
      <img src={src} alt={`Фото профиля: ${name}`} className="aspect-square w-full rounded-md object-cover" />
    </Modal>}
  </>;
}
