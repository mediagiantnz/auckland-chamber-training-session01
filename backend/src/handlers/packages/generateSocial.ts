// POST /packages/{id}/social

import { handle, accepted, pathParam } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { createJob } from '../../lib/jobs.js';
import { invokeWorkerAsync } from '../../lib/invoke.js';
import { resolvePackageWorkspace } from '../../lib/packages.js';
import { bumpWorkspaceActivity } from '../../lib/workspaces.js';

export const handler = handle(async (event) => {
  await requireSession(event);
  const packageId = pathParam(event, 'id');
  const { workspaceId } = await resolvePackageWorkspace(packageId);

  const job = await createJob({ kind: 'social', workspaceId, packageId });
  await invokeWorkerAsync({
    jobId: job.jobId,
    kind: 'social',
    payload: { workspaceId, packageId },
  });

  await bumpWorkspaceActivity(workspaceId);

  return accepted({ jobId: job.jobId });
});
