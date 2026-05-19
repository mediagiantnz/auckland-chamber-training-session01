// PATCH /assets/{id}
// Update prompt, caption, storyboard, placement.

import { z } from 'zod';
import { handle, ok, pathParam, parseBody, badRequest } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Keys, updateItem } from '../../lib/db.js';
import { resolveAsset, stripAssetKeys } from '../../lib/postsAssets.js';
import { bumpWorkspaceActivity } from '../../lib/workspaces.js';
import { bumpPackageUpdated } from '../../lib/packages.js';

const Body = z.object({
  prompt: z.string().max(8000).optional(),
  caption: z.string().max(2000).optional(),
  placement: z.enum(['hero', 'inline', 'social']).optional(),
  storyboard: z
    .object({
      hook: z.string().max(1000),
      beats: z.array(z.string().max(1000)).max(8),
      payoff: z.string().max(1000),
    })
    .optional(),
});

export const handler = handle(async (event) => {
  await requireSession(event);
  const assetId = pathParam(event, 'id');

  const parsed = Body.safeParse(parseBody(event));
  if (!parsed.success) {
    return badRequest(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  if (Object.keys(parsed.data).length === 0) {
    return badRequest('No fields to update');
  }

  const asset = await resolveAsset(assetId);

  const { PK, SK } = Keys.asset(asset.workspaceId, asset.packageId, assetId);
  const set: Record<string, unknown> = {};
  if (parsed.data.prompt !== undefined) set.prompt = parsed.data.prompt;
  if (parsed.data.caption !== undefined) set.caption = parsed.data.caption;
  if (parsed.data.placement !== undefined) set.placement = parsed.data.placement;
  if (parsed.data.storyboard !== undefined) set.storyboard = parsed.data.storyboard;

  await updateItem({ PK, SK, set });

  await bumpPackageUpdated(asset.workspaceId, asset.packageId);
  await bumpWorkspaceActivity(asset.workspaceId);

  const fresh = await resolveAsset(assetId);
  return ok(stripAssetKeys(fresh));
});
