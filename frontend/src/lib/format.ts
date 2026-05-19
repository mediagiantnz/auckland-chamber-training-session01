import type { Platform } from './types';

export function timeAgo(iso: string | undefined | null): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const now = Date.now();
  const seconds = Math.round((now - then) / 1000);
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.round(days / 365);
  return `${years}y ago`;
}

export const platformLabels: Record<Platform, string> = {
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
};

export const platformLimits: Record<Platform, { min: number; max: number }> = {
  linkedin: { min: 1200, max: 1800 },
  facebook: { min: 400, max: 800 },
  instagram: { min: 150, max: 400 },
  tiktok: { min: 80, max: 400 },
};

export const platformLinkBehaviour: Record<Platform, 'direct' | 'bio'> = {
  linkedin: 'direct',
  facebook: 'direct',
  instagram: 'bio',
  tiktok: 'bio',
};

export function charCountClass(platform: Platform, count: number): string {
  const limit = platformLimits[platform];
  if (count > limit.max) return 'text-amber-700';
  if (count < limit.min) return 'text-ink-500';
  return 'text-ink-700';
}

export function wordCount(markdown: string): number {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`\-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export function compactNumber(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export function formatDate(iso: string | undefined | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-NZ', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function safeUrl(value: string): string {
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  return `https://${value}`;
}

export function hostnameOf(value: string): string {
  try {
    return new URL(safeUrl(value)).hostname.replace(/^www\./, '');
  } catch {
    return value;
  }
}
