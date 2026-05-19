// Same-origin BFS web crawler. Up to 20 pages, 8s per-page timeout. Respects
// robots.txt by parsing User-agent and Disallow rules for `*`. Extracts the
// page title plus the text content of the main body (after stripping
// scripts, styles, navigation and footer).

import * as cheerio from 'cheerio';
import { nowIso } from './ids.js';
import type { ScanPage } from './types.js';

const MAX_PAGES = 20;
const PAGE_TIMEOUT_MS = 8000;
const USER_AGENT = 'ContentForgeBot/1.0 (+https://automateai.co.nz)';

interface RobotsRules {
  disallow: string[];
}

function parseRobots(text: string): RobotsRules {
  const lines = text.split(/\r?\n/);
  const groups: Array<{ agents: string[]; disallow: string[] }> = [];
  let current: { agents: string[]; disallow: string[] } | undefined;
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!current || current.disallow.length > 0) {
        current = { agents: [value.toLowerCase()], disallow: [] };
        groups.push(current);
      } else {
        current.agents.push(value.toLowerCase());
      }
    } else if (key === 'disallow' && current) {
      if (value.length > 0) {
        current.disallow.push(value);
      }
    }
  }
  // Combine disallow rules from any group whose agents include '*'.
  const disallow: string[] = [];
  for (const g of groups) {
    if (g.agents.includes('*')) {
      disallow.push(...g.disallow);
    }
  }
  return { disallow };
}

function isAllowedByRobots(pathname: string, rules: RobotsRules): boolean {
  for (const rule of rules.disallow) {
    if (rule === '/') return false;
    if (pathname.startsWith(rule)) return false;
  }
  return true;
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response | undefined> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html,*/*' },
      redirect: 'follow',
    });
    return resp;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function loadRobots(origin: string): Promise<RobotsRules> {
  const robotsUrl = `${origin}/robots.txt`;
  const resp = await fetchWithTimeout(robotsUrl, PAGE_TIMEOUT_MS);
  if (!resp || !resp.ok) {
    return { disallow: [] };
  }
  try {
    const text = await resp.text();
    return parseRobots(text);
  } catch {
    return { disallow: [] };
  }
}

function normaliseUrl(href: string, base: URL): URL | undefined {
  try {
    const u = new URL(href, base);
    // Strip the fragment, keep the rest. Drop non-http(s) protocols.
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    u.hash = '';
    return u;
  } catch {
    return undefined;
  }
}

function extractTextAndLinks($: cheerio.CheerioAPI, base: URL): { title: string | undefined; text: string; links: string[] } {
  // Remove non-content elements before grabbing text.
  $('script, style, noscript, nav, footer, header, aside, form, svg').remove();
  const title = $('title').first().text().trim() || undefined;

  // Prefer <main> or <article>, fall back to body.
  const main = $('main').first();
  const article = $('article').first();
  const scope = main.length > 0 ? main : article.length > 0 ? article : $('body');

  const rawText = scope.text();
  const text = rawText.replace(/\s+/g, ' ').trim();

  const links: string[] = [];
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (!href) return;
    const u = normaliseUrl(href, base);
    if (!u) return;
    links.push(u.toString());
  });

  return { title, text, links };
}

export async function scanSite(rawUrl: string): Promise<ScanPage[]> {
  let start: URL;
  try {
    start = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (start.protocol !== 'http:' && start.protocol !== 'https:') {
    throw new Error(`Unsupported scheme: ${start.protocol}`);
  }

  const origin = `${start.protocol}//${start.host}`;
  const rules = await loadRobots(origin);

  const queue: URL[] = [start];
  const seen = new Set<string>([start.toString()]);
  const pages: ScanPage[] = [];

  while (queue.length > 0 && pages.length < MAX_PAGES) {
    const current = queue.shift();
    if (!current) break;

    if (!isAllowedByRobots(current.pathname, rules)) continue;

    const resp = await fetchWithTimeout(current.toString(), PAGE_TIMEOUT_MS);
    if (!resp || !resp.ok) continue;
    const contentType = resp.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('html')) continue;

    let html: string;
    try {
      html = await resp.text();
    } catch {
      continue;
    }

    const $ = cheerio.load(html);
    const { title, text, links } = extractTextAndLinks($, current);

    pages.push({
      url: current.toString(),
      title,
      text,
      fetchedAt: nowIso(),
    });

    for (const href of links) {
      if (pages.length + queue.length >= MAX_PAGES) break;
      let next: URL;
      try {
        next = new URL(href);
      } catch {
        continue;
      }
      if (next.host !== start.host) continue;
      const key = next.toString();
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push(next);
    }
  }

  return pages;
}
