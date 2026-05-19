// DynamoDB DocumentClient singleton and key builders for the single-table
// design described in the PRD. All helpers operate against `env.TABLE_NAME`.

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
  QueryCommand,
  DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import { env } from './env.js';

const lowLevel = new DynamoDBClient({ region: env.AWS_REGION });

export const ddb = DynamoDBDocumentClient.from(lowLevel, {
  marshallOptions: {
    removeUndefinedValues: true,
    convertEmptyValues: false,
  },
});

// ---------------------------------------------------------------------------
// Key builders. Each entity type lives at a deterministic PK/SK pair so we
// can query collections via PK + begins_with(SK, ...).

export const Keys = {
  userProfile(email: string) {
    return { PK: `USER#${email.toLowerCase()}`, SK: 'PROFILE' };
  },
  otp(email: string, otpId: string) {
    return { PK: `OTP#${email.toLowerCase()}`, SK: otpId };
  },
  otpCollection(email: string) {
    return { PK: `OTP#${email.toLowerCase()}` };
  },
  workspace(workspaceId: string) {
    return { PK: `WS#${workspaceId}`, SK: 'META' };
  },
  scan(workspaceId: string, scanId: string) {
    return { PK: `WS#${workspaceId}`, SK: `SCAN#${scanId}` };
  },
  packageMeta(workspaceId: string, packageId: string) {
    return { PK: `WS#${workspaceId}`, SK: `PKG#${packageId}` };
  },
  post(workspaceId: string, packageId: string, postId: string) {
    return { PK: `WS#${workspaceId}`, SK: `PKG#${packageId}#POST#${postId}` };
  },
  asset(workspaceId: string, packageId: string, assetId: string) {
    return { PK: `WS#${workspaceId}`, SK: `PKG#${packageId}#ASSET#${assetId}` };
  },
  stats(workspaceId: string, date: string, packageId: string) {
    return { PK: `WS#${workspaceId}`, SK: `STATS#${date}#${packageId}` };
  },
  job(jobId: string) {
    return { PK: `JOB#${jobId}`, SK: 'META' };
  },
};

// ---------------------------------------------------------------------------
// GSI1 key builders. GSI1 is `WORKSPACES`, `SCAN#<id>`, `RECENT#PKG` etc.

export const Gsi1 = {
  workspaceListSk(lastActivityIso: string, workspaceId: string) {
    return `${lastActivityIso}#${workspaceId}`;
  },
  workspaceListPk(): string {
    return 'WORKSPACES';
  },
  scanReversePk(scanId: string): string {
    return `SCAN#${scanId}`;
  },
  scanReverseSk(): string {
    return 'META';
  },
  recentPackagePk(): string {
    return 'RECENT#PKG';
  },
  recentPackageSk(createdAtIso: string, workspaceId: string, packageId: string) {
    return `${createdAtIso}#${workspaceId}#${packageId}`;
  },
  // Reverse lookup for posts and assets: client only knows the entity id, so
  // we store a per-row GSI1 entry to find its workspace/package quickly.
  postReversePk(postId: string): string {
    return `POST#${postId}`;
  },
  postReverseSk(): string {
    return 'META';
  },
  assetReversePk(assetId: string): string {
    return `ASSET#${assetId}`;
  },
  assetReverseSk(): string {
    return 'META';
  },
};

// ---------------------------------------------------------------------------
// Generic helpers.

export async function getItem<T = Record<string, unknown>>(PK: string, SK: string): Promise<T | undefined> {
  const out = await ddb.send(
    new GetCommand({
      TableName: env.TABLE_NAME,
      Key: { PK, SK },
    }),
  );
  return out.Item as T | undefined;
}

export async function putItem(item: Record<string, unknown>): Promise<void> {
  await ddb.send(
    new PutCommand({
      TableName: env.TABLE_NAME,
      Item: item,
    }),
  );
}

export interface UpdateOptions {
  PK: string;
  SK: string;
  set?: Record<string, unknown>;
  remove?: string[];
  conditionExpression?: string;
}

export async function updateItem(opts: UpdateOptions): Promise<Record<string, unknown> | undefined> {
  const setEntries = Object.entries(opts.set ?? {}).filter(([, v]) => v !== undefined);
  const exprParts: string[] = [];
  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};

  if (setEntries.length > 0) {
    const fragments: string[] = [];
    for (let i = 0; i < setEntries.length; i += 1) {
      const entry = setEntries[i];
      if (!entry) continue;
      const [key, value] = entry;
      const nameToken = `#n${i}`;
      const valueToken = `:v${i}`;
      names[nameToken] = key;
      values[valueToken] = value;
      fragments.push(`${nameToken} = ${valueToken}`);
    }
    if (fragments.length > 0) {
      exprParts.push(`SET ${fragments.join(', ')}`);
    }
  }

  if (opts.remove && opts.remove.length > 0) {
    const removeFragments: string[] = [];
    for (let i = 0; i < opts.remove.length; i += 1) {
      const key = opts.remove[i];
      if (!key) continue;
      const nameToken = `#r${i}`;
      names[nameToken] = key;
      removeFragments.push(nameToken);
    }
    if (removeFragments.length > 0) {
      exprParts.push(`REMOVE ${removeFragments.join(', ')}`);
    }
  }

  if (exprParts.length === 0) return undefined;

  const out = await ddb.send(
    new UpdateCommand({
      TableName: env.TABLE_NAME,
      Key: { PK: opts.PK, SK: opts.SK },
      UpdateExpression: exprParts.join(' '),
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: Object.keys(values).length > 0 ? values : undefined,
      ConditionExpression: opts.conditionExpression,
      ReturnValues: 'ALL_NEW',
    }),
  );
  return out.Attributes as Record<string, unknown> | undefined;
}

export async function deleteItem(PK: string, SK: string): Promise<void> {
  await ddb.send(
    new DeleteCommand({
      TableName: env.TABLE_NAME,
      Key: { PK, SK },
    }),
  );
}

export interface QueryByPkOptions {
  beginsWith?: string;
  scanIndexForward?: boolean;
  limit?: number;
  filterExpression?: string;
  expressionAttributeNames?: Record<string, string>;
  expressionAttributeValues?: Record<string, unknown>;
}

export async function queryByPk<T = Record<string, unknown>>(
  PK: string,
  opts: QueryByPkOptions = {},
): Promise<T[]> {
  const names: Record<string, string> = { '#pk': 'PK', ...(opts.expressionAttributeNames ?? {}) };
  const values: Record<string, unknown> = { ':pk': PK, ...(opts.expressionAttributeValues ?? {}) };
  let keyExpr = '#pk = :pk';
  if (opts.beginsWith !== undefined) {
    names['#sk'] = 'SK';
    values[':skp'] = opts.beginsWith;
    keyExpr += ' AND begins_with(#sk, :skp)';
  }
  const out = await ddb.send(
    new QueryCommand({
      TableName: env.TABLE_NAME,
      KeyConditionExpression: keyExpr,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ScanIndexForward: opts.scanIndexForward,
      Limit: opts.limit,
      FilterExpression: opts.filterExpression,
    }),
  );
  return (out.Items ?? []) as T[];
}

export interface QueryGsi1Options {
  beginsWith?: string;
  equals?: string;
  scanIndexForward?: boolean;
  limit?: number;
  filterExpression?: string;
  expressionAttributeNames?: Record<string, string>;
  expressionAttributeValues?: Record<string, unknown>;
}

export async function queryGsi1<T = Record<string, unknown>>(
  GSI1PK: string,
  opts: QueryGsi1Options = {},
): Promise<T[]> {
  const names: Record<string, string> = { '#gpk': 'GSI1PK', ...(opts.expressionAttributeNames ?? {}) };
  const values: Record<string, unknown> = { ':gpk': GSI1PK, ...(opts.expressionAttributeValues ?? {}) };
  let keyExpr = '#gpk = :gpk';
  if (opts.beginsWith !== undefined) {
    names['#gsk'] = 'GSI1SK';
    values[':gskp'] = opts.beginsWith;
    keyExpr += ' AND begins_with(#gsk, :gskp)';
  } else if (opts.equals !== undefined) {
    names['#gsk'] = 'GSI1SK';
    values[':gske'] = opts.equals;
    keyExpr += ' AND #gsk = :gske';
  }
  const out = await ddb.send(
    new QueryCommand({
      TableName: env.TABLE_NAME,
      IndexName: 'GSI1',
      KeyConditionExpression: keyExpr,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ScanIndexForward: opts.scanIndexForward,
      Limit: opts.limit,
      FilterExpression: opts.filterExpression,
    }),
  );
  return (out.Items ?? []) as T[];
}
