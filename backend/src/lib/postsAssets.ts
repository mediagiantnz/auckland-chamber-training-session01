// Reverse-lookup helpers for posts and assets via GSI1.

import { Gsi1, getItem, queryGsi1 } from './db.js';
import { NotFoundError } from './errors.js';
import type { Asset, PostVariant } from './types.js';

interface PostRow extends PostVariant {
  PK: string;
  SK: string;
  workspaceId: string;
}

interface AssetRow extends Asset {
  PK: string;
  SK: string;
  workspaceId: string;
}

export async function resolvePost(postId: string): Promise<PostRow> {
  const refs = await queryGsi1<{ PK: string; SK: string }>(Gsi1.postReversePk(postId), {
    equals: Gsi1.postReverseSk(),
    limit: 1,
  });
  const ref = refs[0];
  if (!ref) throw new NotFoundError(`Post ${postId} not found`);
  const row = await getItem<PostRow>(ref.PK, ref.SK);
  if (!row) throw new NotFoundError(`Post ${postId} not found`);
  return row;
}

export async function resolveAsset(assetId: string): Promise<AssetRow> {
  const refs = await queryGsi1<{ PK: string; SK: string }>(Gsi1.assetReversePk(assetId), {
    equals: Gsi1.assetReverseSk(),
    limit: 1,
  });
  const ref = refs[0];
  if (!ref) throw new NotFoundError(`Asset ${assetId} not found`);
  const row = await getItem<AssetRow>(ref.PK, ref.SK);
  if (!row) throw new NotFoundError(`Asset ${assetId} not found`);
  return row;
}

export function stripPostKeys(row: PostRow): PostVariant {
  const { PK: _pk, SK: _sk, workspaceId: _ws, ...rest } = row as PostRow & {
    GSI1PK?: string; GSI1SK?: string;
  };
  void _pk; void _sk; void _ws;
  // Cast away potential GSI columns.
  const cleaned = { ...rest } as Record<string, unknown>;
  delete cleaned.GSI1PK;
  delete cleaned.GSI1SK;
  return cleaned as unknown as PostVariant;
}

export function stripAssetKeys(row: AssetRow): Asset {
  const { PK: _pk, SK: _sk, workspaceId: _ws, ...rest } = row as AssetRow & {
    GSI1PK?: string; GSI1SK?: string;
  };
  void _pk; void _sk; void _ws;
  const cleaned = { ...rest } as Record<string, unknown>;
  delete cleaned.GSI1PK;
  delete cleaned.GSI1SK;
  return cleaned as unknown as Asset;
}
