// POST /workspaces/{id}/packages

import { z } from 'zod';
import { handle, created, pathParam, parseBody, badRequest } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Gsi1, Keys, putItem } from '../../lib/db.js';
import { newId, nowIso } from '../../lib/ids.js';
import { getWorkspace, bumpWorkspaceActivity } from '../../lib/workspaces.js';
import type { Package } from '../../lib/types.js';

const Body = z.object({
  topic: z.object({
    topicId: z.string().optional(),
    title: z.string().min(1),
    angle: z.string().min(1),
    audience: z.string().min(1),
    keywords: z.array(z.string()).default([]),
  }),
});

export const handler = handle(async (event) => {
  await requireSession(event);
  const workspaceId = pathParam(event, 'id');
  await getWorkspace(workspaceId);

  const parsed = Body.safeParse(parseBody(event));
  if (!parsed.success) {
    return badRequest(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }

  const packageId = newId();
  const now = nowIso();
  const topic = {
    topicId: parsed.data.topic.topicId ?? newId(),
    title: parsed.data.topic.title,
    angle: parsed.data.topic.angle,
    audience: parsed.data.topic.audience,
    keywords: parsed.data.topic.keywords,
  };

  const pkg: Package = {
    packageId,
    workspaceId,
    topic,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    tokenUsage: { inputTokens: 0, outputTokens: 0, calls: 0 },
  };

  const { PK, SK } = Keys.packageMeta(workspaceId, packageId);
  await putItem({
    ...pkg,
    PK,
    SK,
    GSI1PK: Gsi1.recentPackagePk(),
    GSI1SK: Gsi1.recentPackageSk(now, workspaceId, packageId),
  });

  await bumpWorkspaceActivity(workspaceId);

  return created(pkg);
});
