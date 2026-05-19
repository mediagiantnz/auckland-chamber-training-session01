import { webcrypto } from 'node:crypto';

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

function encodeTime(now: number, len: number): string {
  let out = '';
  for (let i = len - 1; i >= 0; i--) {
    const mod = now % 32;
    out = ALPHABET[mod] + out;
    now = Math.floor(now / 32);
  }
  return out;
}

function encodeRandom(len: number): string {
  const bytes = new Uint8Array(len);
  webcrypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ALPHABET[bytes[i]! & 0x1f];
  }
  return out;
}

// All entity IDs are lowercase ULIDs per the API contract.
export function newId(): string {
  return encodeTime(Date.now(), 10) + encodeRandom(16);
}

export function nowIso(): string {
  return new Date().toISOString();
}
