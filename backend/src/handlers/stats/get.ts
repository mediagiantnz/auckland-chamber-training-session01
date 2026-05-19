// GET /stats?workspaceId=&from=&to=&platform=
// Returns deterministic dummy stats. The shape is real; the numbers are
// derived from a small string hash so they remain stable for a given query.

import { handle, ok, queryParam } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import type { Platform, StatsRow } from '../../lib/types.js';

// Tiny FNV-1a 32 bit, returns a uint32. Deterministic and no deps.
function hash32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// Pseudo-random number generator seeded from a string.
function prng(seed: string): () => number {
  let state = hash32(seed) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0xffffffff;
  };
}

const PLATFORMS: Platform[] = ['linkedin', 'facebook', 'instagram', 'tiktok'];

function rowsFromSeeds(seed: string, count: number, labelPrefix: string): StatsRow[] {
  const r = prng(seed);
  const out: StatsRow[] = [];
  for (let i = 0; i < count; i += 1) {
    const views = 800 + Math.floor(r() * 12000);
    const clicks = Math.floor(views * (0.005 + r() * 0.06));
    const ctr = views === 0 ? 0 : Math.round((clicks / views) * 10000) / 10000;
    const engagementRate = Math.round((0.005 + r() * 0.08) * 10000) / 10000;
    out.push({
      key: `${labelPrefix}-${i + 1}`,
      label: `${labelPrefix} ${i + 1}`,
      views,
      clicksToDestination: clicks,
      ctr,
      engagementRate,
    });
  }
  return out;
}

function timeseries(seed: string, fromIso: string, toIso: string): { date: string; views: number; clicks: number }[] {
  const fromDate = new Date(fromIso);
  const toDate = new Date(toIso);
  if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime()) || fromDate > toDate) {
    return [];
  }
  const days = Math.min(180, Math.max(1, Math.floor((toDate.getTime() - fromDate.getTime()) / 86_400_000)));
  const r = prng(`${seed}|ts`);
  const out: { date: string; views: number; clicks: number }[] = [];
  for (let i = 0; i <= days; i += 1) {
    const d = new Date(fromDate.getTime() + i * 86_400_000);
    const date = d.toISOString().slice(0, 10);
    const views = 200 + Math.floor(r() * 1800);
    const clicks = Math.floor(views * (0.01 + r() * 0.05));
    out.push({ date, views, clicks });
  }
  return out;
}

export const handler = handle(async (event) => {
  await requireSession(event);

  const workspaceId = queryParam(event, 'workspaceId') ?? 'all';
  const from = queryParam(event, 'from') ?? new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const to = queryParam(event, 'to') ?? new Date().toISOString().slice(0, 10);
  const platformFilter = queryParam(event, 'platform');

  const seed = `${workspaceId}|${from}|${to}|${platformFilter ?? 'all'}`;

  const perPackage = rowsFromSeeds(`${seed}|pkg`, 6, 'Package');
  const perVariant = rowsFromSeeds(`${seed}|var`, 12, 'Variant');
  let perPlatform = PLATFORMS.map((p) => {
    const r = prng(`${seed}|plat|${p}`);
    const views = 2000 + Math.floor(r() * 24000);
    const clicks = Math.floor(views * (0.01 + r() * 0.05));
    const ctr = views === 0 ? 0 : Math.round((clicks / views) * 10000) / 10000;
    const engagementRate = Math.round((0.01 + r() * 0.08) * 10000) / 10000;
    return {
      key: p,
      label: p.charAt(0).toUpperCase() + p.slice(1),
      views,
      clicksToDestination: clicks,
      ctr,
      engagementRate,
    } as StatsRow;
  });
  if (platformFilter && (PLATFORMS as string[]).includes(platformFilter)) {
    perPlatform = perPlatform.filter((row) => row.key === platformFilter);
  }

  const ts = timeseries(seed, from, to);

  return ok({
    perPackage,
    perVariant,
    perPlatform,
    timeseries: ts,
  });
});
