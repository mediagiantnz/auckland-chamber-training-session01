// Allowlist check. The secret is a JSON array of allowed email addresses.
// Lookups are case-insensitive.

import { env } from './env.js';
import { getSecretJson } from './secrets.js';

export async function isAllowed(email: string): Promise<boolean> {
  const list = await getSecretJson<string[]>(env.ALLOWED_EMAILS_SECRET_ARN);
  if (!Array.isArray(list)) return false;
  const needle = email.trim().toLowerCase();
  return list.some((entry) => typeof entry === 'string' && entry.trim().toLowerCase() === needle);
}
