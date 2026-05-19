// POST /packages/{id}/complete

import { handle, ok, pathParam } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Keys, updateItem } from '../../lib/db.js';
import { nowIso } from '../../lib/ids.js';
import { getPackageRow, resolvePackageWorkspace, stripPackageKeys } from '../../lib/packages.js';
import { bumpWorkspaceActivity } from '../../lib/workspaces.js';

export const handler = handle(async (event) => {
  await requireSession(event);
  const packageId = pathParam(event, 'id');
  const { workspaceId } = await resolvePackageWorkspace(packageId);

  const { PK, SK } = Keys.packageMeta(workspaceId, packageId);
  await updateItem({
    PK,
    SK,
    set: { status: 'complete', updatedAt: nowIso() },
  });

  await bumpWorkspaceActivity(workspaceId);

  const fresh = await getPackageRow(workspaceId, packageId);
  return ok(stripPackageKeys(fresh));
});
