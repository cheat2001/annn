import { ChevronDown } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

export const inputStyle =
  'w-full rounded-control border border-line bg-surface px-3 py-2 text-ink placeholder:text-ink-soft select-text';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-ink-soft">{label}</span>
      {children}
    </label>
  );
}

export function TextInput({ className = '', ...props }: ComponentProps<'input'>) {
  return <input type="text" className={`${inputStyle} ${className}`} {...props} />;
}

/** `className` sizes the control; it fills its container unless told otherwise. */
export function Select({ className = 'w-full', ...props }: ComponentProps<'select'>) {
  return (
    <span className={`relative inline-block ${className}`}>
      <select className={`${inputStyle} appearance-none truncate pr-9`} {...props} />
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-soft"
      />
    </span>
  );
}
