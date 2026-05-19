import type { ReactNode } from 'react';
import clsx from 'clsx';

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={clsx(
        'flex flex-col items-center justify-center text-center py-16 px-6',
        'border border-dashed border-line rounded-xl bg-paper-100/60',
        className,
      )}
    >
      <div className="h-10 w-10 mb-4 rounded-full bg-paper-200 border border-line flex items-center justify-center">
        <span className="block h-2 w-2 rounded-full bg-ink-300" aria-hidden />
      </div>
      <h3 className="font-display text-lg text-ink-950">{title}</h3>
      {description && <p className="mt-1.5 text-sm text-ink-500 max-w-sm">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
