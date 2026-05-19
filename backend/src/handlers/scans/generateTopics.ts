// POST /scans/{scanId}/topics

import { handle, accepted, pathParam, notFound } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Gsi1, queryGsi1 } from '../../lib/db.js';
import { createJob } from '../../lib/jobs.js';
import { invokeWorkerAsync } from '../../lib/invoke.js';

export const handler = handle(async (event) => {
  await requireSession(event);
  const scanId = pathParam(event, 'scanId');

  const refs = await queryGsi1<{ PK: string; SK: string; workspaceId: string }>(
    Gsi1.scanReversePk(scanId),
    { equals: Gsi1.scanReverseSk(), limit: 1 },
  );
  const ref = refs[0];
  if (!ref) return notFound();

  const job = await createJob({ kind: 'topics', workspaceId: ref.workspaceId, scanId });

  await invokeWorkerAsync({
    jobId: job.jobId,
    kind: 'topics',
    payload: { workspaceId: ref.workspaceId, scanId },
  });

  return accepted({ jobId: job.jobId });
});
