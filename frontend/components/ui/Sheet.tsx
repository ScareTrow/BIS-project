'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

/**
 * A dialog over the page: full screen on phones, a centred panel on larger screens.
 * Esc, the close button and a backdrop click call onClose.
 */
export function Sheet({ title, onClose, children, footer, header, className = 'md:max-w-2xl', labelledBy, fit = false }: {
  title?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  /** Replaces the default title row (still gets the close button). */
  header?: ReactNode;
  className?: string;
  labelledBy?: string;
  /** Short content: a bottom panel as tall as its content on phones instead of a full screen. */
  fit?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (element.showModal) element.showModal(); else element.open = true;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = scroll;
      if (element.close) element.close(); else element.open = false;
    };
  }, []);

  return <dialog ref={dialog} aria-labelledby={labelledBy || (title ? titleId : undefined)} aria-label={!title && !labelledBy ? 'Окно' : undefined}
    className={`fixed z-[2000] w-full max-w-none overflow-hidden bg-white p-0 backdrop:bg-black/50 md:inset-0 md:m-auto md:h-fit md:max-h-[calc(100dvh-3rem)] md:rounded-2xl md:shadow-xl ${fit
      ? 'inset-x-0 bottom-0 top-auto mx-0 mb-0 mt-auto h-auto max-h-[90dvh] rounded-t-2xl shadow-xl'
      : 'inset-0 m-0 h-[100dvh] max-h-none'} ${className}`}
    onCancel={event => { event.preventDefault(); close.current(); }}
    onClick={event => { if (event.target === event.currentTarget) close.current(); }}>
    <div className={`flex flex-col md:max-h-[calc(100dvh-3rem)] ${fit ? 'max-h-[90dvh]' : 'h-full max-h-[100dvh]'}`}>
      <div className="flex shrink-0 items-center gap-3 border-b px-4 py-3 md:px-6">
        <div className="min-w-0 flex-1">{header ?? <h2 id={titleId} className="truncate text-lg font-semibold text-gray-900">{title}</h2>}</div>
        <button type="button" onClick={() => close.current()} aria-label="Закрыть"
          className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 md:px-6 ${fit && !footer ? 'pb-[max(1rem,env(safe-area-inset-bottom))]' : ''}`}>{children}</div>
      {footer && <div className="shrink-0 border-t bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">{footer}</div>}
    </div>
  </dialog>;
}
