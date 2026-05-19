// POST /posts/{id}/regenerate

import { handle, accepted, pathParam } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { createJob } from '../../lib/jobs.js';
import { invokeWorkerAsync } from '../../lib/invoke.js';
import { resolvePost } from '../../lib/postsAssets.js';

export const handler = handle(async (event) => {
  await requireSession(event);
  const postId = pathParam(event, 'id');
  const post = await resolvePost(postId);

  const job = await createJob({
    kind: 'regenerate_post',
    workspaceId: post.workspaceId,
    packageId: post.packageId,
  });
  await invokeWorkerAsync({
    jobId: job.jobId,
    kind: 'regenerate_post',
    payload: { postId, packageId: post.packageId, workspaceId: post.workspaceId },
  });

  return accepted({ jobId: job.jobId });
});
