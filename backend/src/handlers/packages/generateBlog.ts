// POST /packages/{id}/blog

import { handle, accepted, pathParam } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Keys, updateItem } from '../../lib/db.js';
import { nowIso } from '../../lib/ids.js';
import { createJob } from '../../lib/jobs.js';
import { invokeWorkerAsync } from '../../lib/invoke.js';
import { resolvePackageWorkspace } from '../../lib/packages.js';
import { bumpWorkspaceActivity } from '../../lib/workspaces.js';

export const handler = handle(async (event) => {
  await requireSession(event);
  const packageId = pathParam(event, 'id');
  const { workspaceId } = await resolvePackageWorkspace(packageId);

  const { PK, SK } = Keys.packageMeta(workspaceId, packageId);
  await updateItem({
    PK,
    SK,
    set: { status: 'generating', updatedAt: nowIso() },
  });

  const job = await createJob({ kind: 'blog', workspaceId, packageId });
  await invokeWorkerAsync({
    jobId: job.jobId,
    kind: 'blog',
    payload: { workspaceId, packageId },
  });

  await bumpWorkspaceActivity(workspaceId);

  return accepted({ jobId: job.jobId });
});
