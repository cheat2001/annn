import type { ComponentProps } from 'react';

const VARIANTS = {
  primary: 'bg-leaf text-on-leaf hover:bg-leaf-hover px-5 py-2.5',
  quiet: 'border border-line bg-surface hover:border-ink-soft px-4 py-2',
  danger: 'border border-danger text-danger hover:bg-danger hover:text-paper px-4 py-2',
};

interface Props extends ComponentProps<'button'> {
  variant?: keyof typeof VARIANTS;
}

export function Button({ variant = 'primary', className = '', ...props }: Props) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-control text-[0.9375rem] font-medium transition-colors duration-150 ease-calm disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label'> {
  label: string;
  active?: boolean;
}

/** A button that shows only an icon. The label is read aloud and shown on hover. */
export function IconButton({ label, active, className = '', ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={`grid size-9 shrink-0 place-items-center rounded-control text-ink-soft transition-colors duration-150 ease-calm hover:bg-line/50 hover:text-ink aria-pressed:bg-line/60 aria-pressed:text-ink ${className}`}
      {...props}
    />
  );
}
