// POST /workspaces/{id}/scan

import { z } from 'zod';
import { handle, accepted, badRequest, pathParam, parseBody } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Gsi1, Keys, putItem } from '../../lib/db.js';
import { newId, nowIso } from '../../lib/ids.js';
import { createJob } from '../../lib/jobs.js';
import { invokeWorkerAsync } from '../../lib/invoke.js';
import { getWorkspace } from '../../lib/workspaces.js';

const Body = z.object({
  url: z.string().url().optional(),
});

export const handler = handle(async (event) => {
  await requireSession(event);
  const workspaceId = pathParam(event, 'id');
  const workspace = await getWorkspace(workspaceId);

  const parsed = Body.safeParse(parseBody(event));
  if (!parsed.success) {
    return badRequest('Invalid request body');
  }
  const url = parsed.data.url ?? workspace.destinationUrl;
  if (!url) return badRequest('No URL to scan');

  const scanId = newId();
  const startedAt = nowIso();

  const { PK, SK } = Keys.scan(workspaceId, scanId);
  await putItem({
    PK,
    SK,
    scanId,
    workspaceId,
    startedAt,
    pages: [],
    status: 'queued',
    GSI1PK: Gsi1.scanReversePk(scanId),
    GSI1SK: Gsi1.scanReverseSk(),
  });

  const job = await createJob({ kind: 'scan', workspaceId, scanId });

  await invokeWorkerAsync({
    jobId: job.jobId,
    kind: 'scan',
    payload: { workspaceId, scanId, url },
  });

  return accepted({ jobId: job.jobId, scanId });
});
