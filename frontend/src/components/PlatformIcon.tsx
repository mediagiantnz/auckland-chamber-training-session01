import type { Platform } from '../lib/types';
import clsx from 'clsx';

export interface PlatformIconProps {
  platform: Platform;
  size?: number;
  className?: string;
}

// Minimal monochrome glyphs (not real brand glyphs)
export function PlatformIcon({ platform, size = 14, className }: PlatformIconProps) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    'aria-hidden': true,
    className: clsx('inline-block', className),
  };

  switch (platform) {
    case 'linkedin':
      return (
        <svg {...props}>
          <rect x="2" y="2" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.2" />
          <path d="M5 7v5M5 5.2v.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M8 12V7.5M8 9c0-.8.7-1.5 1.5-1.5S11 8.2 11 9v3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'facebook':
      return (
        <svg {...props}>
          <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.2" />
          <path d="M9.5 14V8.5h1.4l.2-1.6H9.5V5.9c0-.5.2-.8.9-.8h.8V3.6c-.2 0-.7-.1-1.2-.1-1.2 0-2 .8-2 2.1V7H6.6v1.6h1.4V14" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
        </svg>
      );
    case 'instagram':
      return (
        <svg {...props}>
          <rect x="2" y="2" width="12" height="12" rx="3" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="8" cy="8" r="2.6" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="11.5" cy="4.5" r=".6" fill="currentColor" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg {...props}>
          <path d="M9.5 2.5v7.2a2.3 2.3 0 1 1-2.3-2.3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M9.5 2.5c.2 1.4 1.2 2.4 2.6 2.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
  }
}
