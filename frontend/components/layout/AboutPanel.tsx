'use client';

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import AboutContent from './AboutContent';

const DURATION = 200;

/**
 * «О проекте» as a panel under the header that slides in and out over the current page.
 * The header icon toggles it; the close button, a tap on the dimmed page and Esc close it.
 */
export default function AboutPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const frame = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(frame);
    }
    setShown(false);
    const timer = setTimeout(() => setMounted(false), DURATION);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', escape);
    return () => { document.body.style.overflow = scroll; document.removeEventListener('keydown', escape); };
  }, [open, onClose]);

  if (!mounted) return null;
  return <div className="fixed inset-x-0 bottom-0 top-14 z-[880] md:top-16">
    <div aria-hidden="true" onClick={onClose}
      className={`absolute inset-0 bg-black/40 transition-opacity duration-200 ${shown ? 'opacity-100' : 'opacity-0'}`} />
    <div role="dialog" aria-modal="true" aria-labelledby="about-panel-title"
      className={`relative mx-auto max-h-[calc(100%-7.5rem)] overflow-y-auto overscroll-contain rounded-b-2xl bg-gray-50 shadow-xl transition duration-200 ease-out md:mt-2 md:max-h-[calc(100%-1rem)] md:max-w-2xl md:rounded-2xl ${shown ? 'translate-y-0 opacity-100' : '-translate-y-4 opacity-0'}`}>
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b bg-white px-4 py-3 md:px-6">
        <div className="min-w-0 flex-1">
          <h2 id="about-panel-title" className="text-lg font-semibold text-gray-900">О проекте ASAR</h2>
          <p className="text-sm text-gray-600">Платформа взаимопомощи: люди просят о помощи и помогают тем, кто рядом.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Закрыть"
          className="-mr-2 grid h-10 w-10 shrink-0 place-items-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div className="space-y-4 p-4 md:p-6">
        <AboutContent />
      </div>
    </div>
  </div>;
}
