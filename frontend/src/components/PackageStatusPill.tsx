import type { PackageStatus } from '../lib/types';
import clsx from 'clsx';

const labels: Record<PackageStatus, string> = {
  draft: 'Draft',
  generating: 'Generating',
  generated: 'Generated',
  complete: 'Complete',
};

const dot: Record<PackageStatus, string> = {
  draft: 'bg-ink-300',
  generating: 'bg-accent animate-pulse',
  generated: 'bg-accent-600',
  complete: 'bg-emerald-600',
};

export function PackageStatusPill({ status, className }: { status: PackageStatus; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 h-6 px-2 rounded-full text-[12px] font-medium',
        'bg-paper-50 border border-line text-ink-700',
        className,
      )}
    >
      <span className={clsx('h-1.5 w-1.5 rounded-full', dot[status])} aria-hidden />
      {labels[status]}
    </span>
  );
}
