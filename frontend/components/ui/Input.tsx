'use client';

import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';

type LabeledField = {
  id: string;
  label: string;
  hint?: string;
  error?: string;
};

function Field({ id, label, hint, error, children }: LabeledField & { children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-2">
      <label className="text-sm font-medium text-gray-700" htmlFor={id}>{label}</label>
      {children}
      {hint && <span id={`${id}-hint`} className="text-sm text-gray-600">{hint}</span>}
      {error && <span id={`${id}-error`} role="alert" className="text-sm text-danger-dark">{error}</span>}
    </div>
  );
}

function describedBy(id: string, hint?: string, error?: string, extra?: string) {
  return [extra, hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
}

type InputProps = ComponentPropsWithoutRef<'input'> & LabeledField;
type TextareaProps = ComponentPropsWithoutRef<'textarea'> & LabeledField;

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({
  id, label, hint, error, className = '', 'aria-describedby': extra, 'aria-invalid': invalid, ...props
}, ref) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <input
        {...props}
        ref={ref}
        id={id}
        className={`form-input motion-reduce:transition-none ${className}`}
        aria-describedby={describedBy(id, hint, error, extra)}
        aria-invalid={error ? true : invalid}
      />
    </Field>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({
  id, label, hint, error, className = '', 'aria-describedby': extra, 'aria-invalid': invalid, ...props
}, ref) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <textarea
        {...props}
        ref={ref}
        id={id}
        className={`form-textarea motion-reduce:transition-none ${className}`}
        aria-describedby={describedBy(id, hint, error, extra)}
        aria-invalid={error ? true : invalid}
      />
    </Field>
  );
});

/** Password field with a button that shows or hides what was typed. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, 'type'>>(function PasswordInput({
  id, label, hint, error, className = '', 'aria-describedby': extra, 'aria-invalid': invalid, ...props
}, ref) {
  const [visible, setVisible] = useState(false);
  const toggleLabel = visible ? 'Скрыть пароль' : 'Показать пароль';
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <div className="relative">
        <input
          {...props}
          ref={ref}
          id={id}
          type={visible ? 'text' : 'password'}
          className={`form-input pr-11 motion-reduce:transition-none ${className}`}
          aria-describedby={describedBy(id, hint, error, extra)}
          aria-invalid={error ? true : invalid}
        />
        <button type="button" onClick={() => setVisible(value => !value)} aria-label={toggleLabel} title={toggleLabel}
          aria-pressed={visible} aria-controls={id}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-md text-gray-500 hover:text-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
          {visible ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>
    </Field>
  );
});
