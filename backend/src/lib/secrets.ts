// Cached Secrets Manager reader. We intentionally cache by ARN in memory for
// up to 5 minutes; Lambda containers persist across invocations so this
// dramatically reduces cold reads.

import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { env } from './env.js';

const client = new SecretsManagerClient({ region: env.AWS_REGION });

const TTL_MS = 5 * 60 * 1000;

interface CacheEntry {
  value: string;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();

export async function getSecretString(arn: string): Promise<string> {
  const cached = cache.get(arn);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const out = await client.send(new GetSecretValueCommand({ SecretId: arn }));
  const value = out.SecretString;
  if (!value) {
    throw new Error(`Secret has no SecretString: ${arn}`);
  }
  cache.set(arn, { value, expiresAt: now + TTL_MS });
  return value;
}

export async function getSecretJson<T>(arn: string): Promise<T> {
  const raw = await getSecretString(arn);
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    throw new Error(`Secret at ${arn} is not valid JSON: ${(err as Error).message}`);
  }
}
