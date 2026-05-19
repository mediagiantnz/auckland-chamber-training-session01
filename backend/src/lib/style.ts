// Post-processors that enforce ContentForge's house style on any LLM output:
// - NZ English on common US spellings
// - no em dashes (or en dashes used as em dashes)
// - no emoji
//
// Conservative on purpose: we only touch high-confidence US spellings.

function firstIsUpper(s: string): boolean {
  const ch = s.charAt(0);
  if (ch.length === 0) return false;
  return ch === ch.toUpperCase() && ch !== ch.toLowerCase();
}

function capitalisedLike(reference: string, replacement: string): string {
  if (firstIsUpper(reference)) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

// `m` is the matched word. Each entry rewrites it in-place.
const US_NZ_RULES: Array<[RegExp, (m: string) => string]> = [
  [/\borganiz(e|es|ed|ing|ation|ations|ational)\b/gi, (m) => m.replace(/z/i, firstIsUpper(m) ? 'S' : 's')],
  [/\boptimiz(e|es|ed|ing|ation)\b/gi, (m) => m.replace(/z/i, firstIsUpper(m) ? 'S' : 's')],
  [/\bcustomiz(e|es|ed|ing|ation)\b/gi, (m) => m.replace(/z/i, firstIsUpper(m) ? 'S' : 's')],
  [/\banalyz(e|es|ed|ing)\b/gi, (m) => m.replace(/z/i, firstIsUpper(m) ? 'S' : 's')],
  [/\bcolor(s|ed|ing|ful|ation)?\b/gi, (m) => capitalisedLike(m, m.toLowerCase().replace('color', 'colour'))],
  [/\bfavor(s|ed|ing|ite|ites|able)?\b/gi, (m) => capitalisedLike(m, m.toLowerCase().replace('favor', 'favour'))],
  [/\bbehavior(s|al)?\b/gi, (m) => capitalisedLike(m, m.toLowerCase().replace('behavior', 'behaviour'))],
  [/\bcenter(s|ed|ing)?\b/gi, (m) => capitalisedLike(m, m.toLowerCase().replace('center', 'centre'))],
  // 'license' as noun -> 'licence'. We touch only the bare noun form; we leave
  // 'licensed', 'licensing' alone.
  [/\blicense\b/g, () => 'licence'],
  [/\bLicense\b/g, () => 'Licence'],
];

function stripDashes(input: string): string {
  // U+2014 em dash and U+2013 en dash. Replace ' - ', ' -- ', ' — ', '—', '–'.
  let out = input;
  out = out.replace(/\s+—\s+/g, ', ');
  out = out.replace(/—/g, ', ');
  out = out.replace(/\s+–\s+/g, ', ');
  out = out.replace(/–/g, ', ');
  out = out.replace(/\s+--\s+/g, ', ');
  return out;
}

// Emoji ranges. Targets the common emoji blocks without removing legitimate
// punctuation or accented characters.
const EMOJI_REGEX = /[\u{1F300}-\u{1FAFF}\u{1F900}-\u{1F9FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{2600}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{2300}-\u{23FF}\u{2B00}-\u{2BFF}️]/gu;

function stripEmoji(input: string): string {
  return input.replace(EMOJI_REGEX, '');
}

function applyUsNz(input: string): string {
  let out = input;
  for (const [pattern, replacer] of US_NZ_RULES) {
    out = out.replace(pattern, (match) => replacer(match));
  }
  return out;
}

export function enforceHouseStyle(input: string): string {
  if (typeof input !== 'string' || input.length === 0) return input;
  let out = input;
  out = stripDashes(out);
  out = stripEmoji(out);
  out = applyUsNz(out);
  // Tidy doubled commas left by dash removal.
  out = out.replace(/,\s*,/g, ',');
  return out;
}

// Walk an arbitrary JSON value applying enforceHouseStyle to every string leaf.
export function enforceHouseStyleDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return enforceHouseStyle(value) as unknown as T;
  if (Array.isArray(value)) {
    return value.map((v) => enforceHouseStyleDeep(v)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = enforceHouseStyleDeep(v);
    }
    return out as unknown as T;
  }
  return value;
}
