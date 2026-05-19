// JWT helpers. We use HS256 with a secret stored in Secrets Manager. The
// `requireSession` helper extracts the bearer token from the APIGW v2 event
// and returns the authenticated email.

import { SignJWT, jwtVerify } from 'jose';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { env } from './env.js';
import { getSecretString } from './secrets.js';
import { UnauthorisedError } from './errors.js';

const ISSUER = 'contentforge';
const AUDIENCE = 'contentforge-web';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

let cachedKey: Uint8Array | undefined;

async function getKey(): Promise<Uint8Array> {
  if (cachedKey) return cachedKey;
  const raw = await getSecretString(env.JWT_SECRET_ARN);
  // The secret may be wrapped in JSON `{ "secret": "..." }` or a plain string.
  // Accept either, prefer the wrapped form.
  let value = raw;
  try {
    const parsed = JSON.parse(raw) as { secret?: string };
    if (parsed && typeof parsed.secret === 'string') {
      value = parsed.secret;
    }
  } catch {
    // Plain string secret, fine.
  }
  cachedKey = new TextEncoder().encode(value);
  return cachedKey;
}

export interface SessionResult {
  token: string;
  expiresAt: string;
}

export async function signSession(email: string): Promise<SessionResult> {
  const key = await getKey();
  const issuedAtSec = Math.floor(Date.now() / 1000);
  const expSec = issuedAtSec + SESSION_TTL_SECONDS;
  const token = await new SignJWT({ email })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setSubject(email)
    .setIssuedAt(issuedAtSec)
    .setExpirationTime(expSec)
    .sign(key);
  return {
    token,
    expiresAt: new Date(expSec * 1000).toISOString(),
  };
}

export interface VerifiedSession {
  email: string;
}

export async function verifySession(token: string): Promise<VerifiedSession> {
  const key = await getKey();
  try {
    const { payload } = await jwtVerify(token, key, {
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    const email = typeof payload.email === 'string' ? payload.email : undefined;
    if (!email) {
      throw new UnauthorisedError('Invalid session payload');
    }
    return { email };
  } catch (err) {
    if (err instanceof UnauthorisedError) throw err;
    throw new UnauthorisedError('Invalid or expired session');
  }
}

function extractBearer(event: APIGatewayProxyEventV2): string | undefined {
  const headers = event.headers ?? {};
  const auth = headers.authorization ?? headers.Authorization;
  if (typeof auth !== 'string') return undefined;
  const trimmed = auth.trim();
  if (trimmed.toLowerCase().startsWith('bearer ')) {
    return trimmed.slice(7).trim();
  }
  return undefined;
}

export async function requireSession(event: APIGatewayProxyEventV2): Promise<VerifiedSession> {
  const token = extractBearer(event);
  if (!token) {
    throw new UnauthorisedError('Missing bearer token');
  }
  return verifySession(token);
}
