// PATCH /packages/{id}
// Partial update: blog content (title, metaDescription, bodyMarkdown), status.

import { z } from 'zod';
import { handle, ok, pathParam, parseBody, badRequest } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Keys, updateItem } from '../../lib/db.js';
import { nowIso } from '../../lib/ids.js';
import { bumpWorkspaceActivity } from '../../lib/workspaces.js';
import { getPackageRow, resolvePackageWorkspace, stripPackageKeys } from '../../lib/packages.js';
import type { BlogContent, PackageStatus } from '../../lib/types.js';

const Body = z.object({
  title: z.string().min(1).max(300).optional(),
  metaDescription: z.string().max(500).optional(),
  bodyMarkdown: z.string().max(40000).optional(),
  status: z.enum(['draft', 'generating', 'generated', 'complete']).optional(),
});

export const handler = handle(async (event) => {
  await requireSession(event);
  const packageId = pathParam(event, 'id');

  const parsed = Body.safeParse(parseBody(event));
  if (!parsed.success) {
    return badRequest(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }

  const { workspaceId } = await resolvePackageWorkspace(packageId);
  const current = await getPackageRow(workspaceId, packageId);

  const blogUpdates: Partial<BlogContent> = {};
  if (parsed.data.title !== undefined) blogUpdates.title = parsed.data.title;
  if (parsed.data.metaDescription !== undefined) blogUpdates.metaDescription = parsed.data.metaDescription;
  if (parsed.data.bodyMarkdown !== undefined) blogUpdates.bodyMarkdown = parsed.data.bodyMarkdown;

  const set: Record<string, unknown> = { updatedAt: nowIso() };

  if (Object.keys(blogUpdates).length > 0) {
    const blog: BlogContent = {
      title: blogUpdates.title ?? current.blog?.title ?? '',
      metaDescription: blogUpdates.metaDescription ?? current.blog?.metaDescription ?? '',
      bodyMarkdown: blogUpdates.bodyMarkdown ?? current.blog?.bodyMarkdown ?? '',
      suggestedInternalLinks: current.blog?.suggestedInternalLinks ?? [],
    };
    set.blog = blog;
  }
  if (parsed.data.status !== undefined) {
    set.status = parsed.data.status satisfies PackageStatus;
  }

  const { PK, SK } = Keys.packageMeta(workspaceId, packageId);
  await updateItem({ PK, SK, set });
  await bumpWorkspaceActivity(workspaceId);

  const fresh = await getPackageRow(workspaceId, packageId);
  return ok(stripPackageKeys(fresh));
});
