// Package row helpers. Packages are stored at PK=`WS#<workspaceId>`, SK=`PKG#<packageId>`,
// and indexed on GSI1 as `RECENT#PKG` so we have a recent-package feed.
// We also use GSI1 to reverse-lookup a package without knowing its workspace.

import { Gsi1, Keys, getItem, queryGsi1, updateItem } from './db.js';
import { nowIso } from './ids.js';
import { NotFoundError } from './errors.js';
import type { Package } from './types.js';

export interface PackageRow extends Package {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
}

export function stripPackageKeys(row: PackageRow): Package {
  const { PK: _pk, SK: _sk, GSI1PK: _gpk, GSI1SK: _gsk, ...rest } = row;
  void _pk; void _sk; void _gpk; void _gsk;
  return rest;
}

// Resolve a packageId to its workspaceId via GSI1 (RECENT#PKG / ...#workspaceId#packageId).
// Used by /packages/{id} routes where the client only knows the package id.
export async function resolvePackageWorkspace(packageId: string): Promise<{ workspaceId: string; row: PackageRow }> {
  // Filter on packageId attribute to avoid having to know the exact GSI1SK timestamp.
  const rows = await queryGsi1<PackageRow>(Gsi1.recentPackagePk(), {
    filterExpression: '#pid = :pid',
    expressionAttributeNames: { '#pid': 'packageId' },
    expressionAttributeValues: { ':pid': packageId },
    scanIndexForward: false,
    limit: 1,
  });
  const row = rows[0];
  if (!row) throw new NotFoundError(`Package ${packageId} not found`);
  return { workspaceId: row.workspaceId, row };
}

export async function getPackageRow(workspaceId: string, packageId: string): Promise<PackageRow> {
  const { PK, SK } = Keys.packageMeta(workspaceId, packageId);
  const row = await getItem<PackageRow>(PK, SK);
  if (!row) throw new NotFoundError(`Package ${packageId} not found`);
  return row;
}

export async function bumpPackageUpdated(workspaceId: string, packageId: string): Promise<void> {
  const { PK, SK } = Keys.packageMeta(workspaceId, packageId);
  await updateItem({ PK, SK, set: { updatedAt: nowIso() } });
}
