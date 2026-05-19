// GET /workspaces/{id}/packages
// Returns package summaries for this workspace. We query PK=WS#<id>,
// begins_with(SK, 'PKG#'), then filter out post/asset rows whose SK contains
// `#POST#` or `#ASSET#`.

import { handle, ok, pathParam } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { queryByPk } from '../../lib/db.js';
import type { Package, PackageSummary } from '../../lib/types.js';

interface PackageRow extends Package {
  PK: string;
  SK: string;
}

export const handler = handle(async (event) => {
  await requireSession(event);
  const id = pathParam(event, 'id');

  const rows = await queryByPk<PackageRow>(`WS#${id}`, { beginsWith: 'PKG#' });
  const directPackages = rows.filter((r) => !r.SK.includes('#POST#') && !r.SK.includes('#ASSET#'));

  const items: PackageSummary[] = directPackages.map((p) => ({
    packageId: p.packageId,
    title: p.blog?.title ?? p.topic?.title ?? 'Untitled package',
    status: p.status,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  }));

  // Newest first.
  items.sort((a, b) => (a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0));

  return ok({ items });
});
