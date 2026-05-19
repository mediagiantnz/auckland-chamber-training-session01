// PATCH /workspaces/{id}
// Partial update of brand fields. Bumps lastActivityAt and the GSI1SK.

import { z } from 'zod';
import { handle, ok, pathParam, parseBody, badRequest } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Gsi1, Keys, updateItem } from '../../lib/db.js';
import { nowIso } from '../../lib/ids.js';
import { getWorkspace } from '../../lib/workspaces.js';

const Body = z.object({
  name: z.string().min(1).max(120).optional(),
  destinationUrl: z.string().url().optional(),
  voiceNotes: z.string().max(8000).optional(),
  primaryColour: z.string().max(32).optional(),
  logoS3Key: z.string().max(512).optional(),
  bioUrl: z.string().url().optional(),
});

export const handler = handle(async (event) => {
  await requireSession(event);
  const id = pathParam(event, 'id');

  const parsed = Body.safeParse(parseBody(event));
  if (!parsed.success) {
    return badRequest(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }

  // Confirm existence (also gives us a 404 path).
  await getWorkspace(id);

  const now = nowIso();
  const set: Record<string, unknown> = {
    ...parsed.data,
    lastActivityAt: now,
    GSI1PK: Gsi1.workspaceListPk(),
    GSI1SK: Gsi1.workspaceListSk(now, id),
  };

  const { PK, SK } = Keys.workspace(id);
  await updateItem({ PK, SK, set });

  const fresh = await getWorkspace(id);
  return ok(fresh);
});
