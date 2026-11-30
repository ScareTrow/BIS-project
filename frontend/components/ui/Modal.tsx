'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

/** Native modal dialog: Esc, the close button and a backdrop click all call onClose. */
export function Modal({ title, onClose, children, className = 'max-w-md', closeDisabled = false }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  closeDisabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (element.showModal) element.showModal(); else element.open = true;
    return () => { if (element.close) element.close(); else element.open = false; };
  }, []);

  return <dialog ref={dialog} aria-labelledby={titleId}
    className={`z-[2000] m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto rounded-lg bg-white p-0 backdrop:bg-black/50 ${className}`}
    onCancel={event => { event.preventDefault(); if (!closeDisabled) onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !closeDisabled) onClose(); }}>
    <div className="space-y-4 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <h2 id={titleId} className="text-lg font-semibold text-gray-900">{title}</h2>
        <button type="button" onClick={onClose} disabled={closeDisabled} aria-label="Закрыть"
          className="-m-2 grid h-10 w-10 shrink-0 place-items-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-800">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {children}
    </div>
  </dialog>;
}
