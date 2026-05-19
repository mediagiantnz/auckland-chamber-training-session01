// GET /scans/{scanId}
// Uses GSI1 reverse lookup to find the workspace, then reads the full row.

import { handle, ok, pathParam, notFound } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';
import { Gsi1, getItem, queryGsi1 } from '../../lib/db.js';
import type { Scan } from '../../lib/types.js';

interface ScanRow extends Scan {
  PK: string;
  SK: string;
}

export const handler = handle(async (event) => {
  await requireSession(event);
  const scanId = pathParam(event, 'scanId');

  const refs = await queryGsi1<{ PK: string; SK: string }>(Gsi1.scanReversePk(scanId), {
    equals: Gsi1.scanReverseSk(),
    limit: 1,
  });
  const ref = refs[0];
  if (!ref) return notFound();
  const row = await getItem<ScanRow>(ref.PK, ref.SK);
  if (!row) return notFound();
  const { PK: _pk, SK: _sk, ...rest } = row;
  void _pk; void _sk;
  return ok(rest);
});
