// GET /workspaces?archived=false
// Lists workspaces sorted by lastActivityAt desc via GSI1.

import { handle, ok, queryParam } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Gsi1, queryGsi1 } from '../../lib/db.js';
import type { Workspace } from '../../lib/types.js';

interface WorkspaceRow extends Workspace {
  PK: string;
  SK: string;
  GSI1PK?: string;
  GSI1SK?: string;
}

function stripKeys(row: WorkspaceRow): Workspace {
  const { PK: _pk, SK: _sk, GSI1PK: _gpk, GSI1SK: _gsk, ...rest } = row;
  void _pk; void _sk; void _gpk; void _gsk;
  return rest;
}

export const handler = handle(async (event) => {
  await requireSession(event);

  const archivedParam = queryParam(event, 'archived');
  // Default: show non-archived only.
  const wantArchived = archivedParam === 'true';

  const rows = await queryGsi1<WorkspaceRow>(Gsi1.workspaceListPk(), {
    scanIndexForward: false, // newest activity first
  });

  const items = rows
    .map(stripKeys)
    .filter((w) => (wantArchived ? w.archived === true : w.archived !== true));

  return ok({ items });
});
