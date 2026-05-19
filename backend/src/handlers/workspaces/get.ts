// GET /workspaces/{id}

import { handle, ok, pathParam } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { getWorkspace } from '../../lib/workspaces.js';

export const handler = handle(async (event) => {
  await requireSession(event);
  const id = pathParam(event, 'id');
  const ws = await getWorkspace(id);
  return ok(ws);
});
