import type { HTMLAttributes, ReactNode } from 'react';
import clsx from 'clsx';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  padded?: boolean;
  interactive?: boolean;
}

export function Card({ className, children, padded = true, interactive, ...rest }: CardProps) {
  return (
    <div
      className={clsx(
        'card',
        padded && 'p-5',
        interactive && 'transition-shadow hover:shadow-soft hover:border-ink-300/40 cursor-pointer',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
