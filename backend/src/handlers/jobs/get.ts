// GET /jobs/{jobId}

import { handle, ok, pathParam, notFound } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { getJob } from '../../lib/jobs.js';

export const handler = handle(async (event) => {
  await requireSession(event);
  const jobId = pathParam(event, 'jobId');
  const job = await getJob(jobId);
  if (!job) return notFound();
  return ok(job);
});
