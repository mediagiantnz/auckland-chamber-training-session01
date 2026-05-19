import clsx from 'clsx';

export interface SpinnerProps {
  size?: number;
  className?: string;
  label?: string;
}

export function Spinner({ size = 14, className, label }: SpinnerProps) {
  return (
    <span className={clsx('inline-flex items-center gap-2 text-ink-500', className)}>
      <span
        className="inline-block rounded-full border-2 border-current border-r-transparent animate-spin"
        style={{ width: size, height: size }}
        aria-hidden
      />
      {label && <span className="text-xs">{label}</span>}
    </span>
  );
}
