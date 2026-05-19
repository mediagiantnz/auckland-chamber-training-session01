// GET /packages/{id}
// Returns PackageFull (with embedded posts and assets) by scanning all rows
// under the package SK prefix.

import { handle, ok, pathParam, notFound } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { queryByPk } from '../../lib/db.js';
import { resolvePackageWorkspace } from '../../lib/packages.js';
import type { Asset, Package, PackageFull, PostVariant } from '../../lib/types.js';

interface AnyRow extends Record<string, unknown> {
  PK: string;
  SK: string;
}

export const handler = handle(async (event) => {
  await requireSession(event);
  const packageId = pathParam(event, 'id');

  const { workspaceId } = await resolvePackageWorkspace(packageId);

  const rows = await queryByPk<AnyRow>(`WS#${workspaceId}`, { beginsWith: `PKG#${packageId}` });

  const metaSk = `PKG#${packageId}`;
  let meta: (Package & AnyRow) | undefined;
  const posts: PostVariant[] = [];
  const assets: Asset[] = [];

  function stripInternal(r: Record<string, unknown>): Record<string, unknown> {
    const copy = { ...r };
    delete copy.PK;
    delete copy.SK;
    delete copy.GSI1PK;
    delete copy.GSI1SK;
    delete copy.workspaceId;
    return copy;
  }

  for (const row of rows) {
    if (row.SK === metaSk) {
      meta = row as Package & AnyRow;
    } else if (row.SK.includes('#POST#')) {
      posts.push(stripInternal(row) as unknown as PostVariant);
    } else if (row.SK.includes('#ASSET#')) {
      assets.push(stripInternal(row) as unknown as Asset);
    }
  }

  if (!meta) return notFound();

  const { PK: _pk, SK: _sk, GSI1PK: _gpk, GSI1SK: _gsk, ...basePackage } = meta as Package & AnyRow & {
    GSI1PK?: string;
    GSI1SK?: string;
  };
  void _pk; void _sk; void _gpk; void _gsk;

  const full: PackageFull = {
    ...(basePackage as Package),
    posts,
    assets,
  };
  return ok(full);
});
