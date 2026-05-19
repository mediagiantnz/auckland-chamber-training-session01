// Workspace-row helpers shared by multiple handlers. Workspaces have a
// META row indexed on GSI1 by `lastActivityAt`. Bumping `lastActivityAt`
// also moves the GSI1SK so the workspace floats to the top of recency
// lists.

import { Gsi1, Keys, getItem, updateItem } from './db.js';
import { nowIso } from './ids.js';
import { NotFoundError } from './errors.js';
import type { Workspace } from './types.js';

interface WorkspaceRow extends Workspace {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
}

export async function getWorkspace(workspaceId: string): Promise<Workspace> {
  const { PK, SK } = Keys.workspace(workspaceId);
  const row = await getItem<WorkspaceRow>(PK, SK);
  if (!row) throw new NotFoundError(`Workspace ${workspaceId} not found`);
  const { PK: _pk, SK: _sk, GSI1PK: _gpk, GSI1SK: _gsk, ...rest } = row;
  void _pk; void _sk; void _gpk; void _gsk;
  return rest;
}

// Bump lastActivityAt and the GSI1SK so the workspace surfaces as recently
// active. Used by any handler that mutates a workspace or any of its
// descendants.
export async function bumpWorkspaceActivity(workspaceId: string): Promise<void> {
  const { PK, SK } = Keys.workspace(workspaceId);
  const now = nowIso();
  await updateItem({
    PK,
    SK,
    set: {
      lastActivityAt: now,
      GSI1PK: Gsi1.workspaceListPk(),
      GSI1SK: Gsi1.workspaceListSk(now, workspaceId),
    },
  });
}
