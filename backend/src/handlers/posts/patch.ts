// PATCH /posts/{id}
// Update the post body, recompute charCount.

import { z } from 'zod';
import { handle, ok, pathParam, parseBody, badRequest } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Keys, updateItem } from '../../lib/db.js';
import { resolvePost, stripPostKeys } from '../../lib/postsAssets.js';
import { bumpWorkspaceActivity } from '../../lib/workspaces.js';
import { bumpPackageUpdated } from '../../lib/packages.js';

const Body = z.object({
  body: z.string().min(1).max(20000),
});

export const handler = handle(async (event) => {
  await requireSession(event);
  const postId = pathParam(event, 'id');

  const parsed = Body.safeParse(parseBody(event));
  if (!parsed.success) {
    return badRequest(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }

  const post = await resolvePost(postId);
  const newBody = parsed.data.body;
  const charCount = newBody.length;

  const { PK, SK } = Keys.post(post.workspaceId, post.packageId, postId);
  await updateItem({
    PK,
    SK,
    set: { body: newBody, charCount },
  });

  await bumpPackageUpdated(post.workspaceId, post.packageId);
  await bumpWorkspaceActivity(post.workspaceId);

  const fresh = await resolvePost(postId);
  return ok(stripPostKeys(fresh));
});
