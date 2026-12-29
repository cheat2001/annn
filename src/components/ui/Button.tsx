import type { ComponentProps } from 'react';

export function Button({ className = '', ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className={`rounded-control bg-leaf px-5 py-2.5 text-[0.9375rem] font-medium text-on-leaf transition-colors duration-150 ease-calm hover:bg-leaf-hover ${className}`}
      {...props}
    />
  );
}
