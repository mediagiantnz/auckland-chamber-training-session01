import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import clsx from 'clsx';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
}

const variantStyles: Record<Variant, string> = {
  primary:
    'bg-ink-950 text-paper-50 hover:bg-ink-700 active:bg-ink-700 ' +
    'disabled:bg-ink-300 disabled:cursor-not-allowed shadow-edge',
  secondary:
    'bg-paper-100 text-ink-700 border border-line hover:bg-paper-200 ' +
    'active:bg-paper-200 disabled:opacity-50 disabled:cursor-not-allowed',
  ghost:
    'bg-transparent text-ink-700 hover:bg-paper-100 ' +
    'active:bg-paper-200 disabled:opacity-50 disabled:cursor-not-allowed',
  danger:
    'bg-paper-100 text-amber-800 border border-amber-200 hover:bg-amber-50 ' +
    'disabled:opacity-50 disabled:cursor-not-allowed',
};

const sizeStyles: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, leadingIcon, trailingIcon, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex items-center justify-center rounded-lg font-medium',
        'transition-colors focus:outline-none focus:ring-4 focus:ring-accent-100',
        variantStyles[variant],
        sizeStyles[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-current border-r-transparent animate-spin opacity-70" />
      ) : (
        leadingIcon
      )}
      <span>{children}</span>
      {!loading && trailingIcon}
    </button>
  );
});
