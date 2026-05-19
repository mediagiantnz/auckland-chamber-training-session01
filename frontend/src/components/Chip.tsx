import type { ButtonHTMLAttributes, ReactNode } from 'react';
import clsx from 'clsx';

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  children: ReactNode;
}

export function Chip({ active, className, children, ...rest }: ChipProps) {
  return (
    <button
      type="button"
      className={clsx(
        'inline-flex items-center h-8 px-3 rounded-full text-[13px] font-medium border transition-colors',
        active
          ? 'bg-ink-950 text-paper-50 border-ink-950'
          : 'bg-paper-100 text-ink-700 border-line hover:bg-paper-200',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center h-6 px-2 rounded-full text-[12px] font-medium',
        'bg-paper-200 text-ink-700 border border-line',
        className,
      )}
    >
      {children}
    </span>
  );
}
