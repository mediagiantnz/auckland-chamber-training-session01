import type { ReactNode } from 'react';
import clsx from 'clsx';

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
}

export interface TabsProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  items: TabItem<T>[];
  align?: 'centre' | 'start';
}

export function Tabs<T extends string>({ value, onChange, items, align = 'centre' }: TabsProps<T>) {
  return (
    <div
      className={clsx(
        'flex border-b border-line',
        align === 'centre' ? 'justify-center' : 'justify-start',
      )}
    >
      <div className="flex gap-1">
        {items.map((it) => {
          const active = it.value === value;
          return (
            <button
              key={it.value}
              type="button"
              onClick={() => onChange(it.value)}
              className={clsx(
                'relative px-4 py-3 text-sm font-medium transition-colors',
                'focus:outline-none focus-visible:bg-paper-100 rounded-t',
                active ? 'text-ink-950' : 'text-ink-500 hover:text-ink-700',
              )}
            >
              <span className="inline-flex items-center gap-2">
                {it.label}
                {typeof it.count === 'number' && (
                  <span
                    className={clsx(
                      'inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[11px]',
                      active ? 'bg-ink-950 text-paper-50' : 'bg-paper-200 text-ink-500',
                    )}
                  >
                    {it.count}
                  </span>
                )}
              </span>
              <span
                className={clsx(
                  'absolute left-2 right-2 -bottom-px h-0.5 rounded-full transition-colors',
                  active ? 'bg-ink-950' : 'bg-transparent',
                )}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
