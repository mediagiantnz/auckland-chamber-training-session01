// POST /workspaces

import { z } from 'zod';
import { handle, created, parseBody, badRequest } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Gsi1, Keys, putItem } from '../../lib/db.js';
import { newId, nowIso } from '../../lib/ids.js';
import type { Workspace } from '../../lib/types.js';

const Body = z.object({
  name: z.string().min(1).max(120),
  destinationUrl: z.string().url(),
  voiceNotes: z.string().max(8000).optional(),
  primaryColour: z.string().max(32).optional(),
  bioUrl: z.string().url().optional(),
});

export const handler = handle(async (event) => {
  await requireSession(event);

  const parsed = Body.safeParse(parseBody(event));
  if (!parsed.success) {
    return badRequest(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }

  const workspaceId = newId();
  const now = nowIso();
  const workspace: Workspace = {
    workspaceId,
    name: parsed.data.name,
    destinationUrl: parsed.data.destinationUrl,
    ...(parsed.data.voiceNotes !== undefined ? { voiceNotes: parsed.data.voiceNotes } : {}),
    ...(parsed.data.primaryColour !== undefined ? { primaryColour: parsed.data.primaryColour } : {}),
    ...(parsed.data.bioUrl !== undefined ? { bioUrl: parsed.data.bioUrl } : {}),
    archived: false,
    createdAt: now,
    lastActivityAt: now,
  };

  const { PK, SK } = Keys.workspace(workspaceId);
  await putItem({
    ...workspace,
    PK,
    SK,
    GSI1PK: Gsi1.workspaceListPk(),
    GSI1SK: Gsi1.workspaceListSk(now, workspaceId),
  });

  return created(workspace);
});
