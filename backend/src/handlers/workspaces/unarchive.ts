// POST /workspaces/{id}/unarchive

import { handle, ok, pathParam } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Gsi1, Keys, updateItem } from '../../lib/db.js';
import { nowIso } from '../../lib/ids.js';
import { getWorkspace } from '../../lib/workspaces.js';

export const handler = handle(async (event) => {
  await requireSession(event);
  const id = pathParam(event, 'id');
  await getWorkspace(id);

  const now = nowIso();
  const { PK, SK } = Keys.workspace(id);
  await updateItem({
    PK,
    SK,
    set: {
      archived: false,
      lastActivityAt: now,
      GSI1PK: Gsi1.workspaceListPk(),
      GSI1SK: Gsi1.workspaceListSk(now, id),
    },
  });

  return ok(await getWorkspace(id));
});
