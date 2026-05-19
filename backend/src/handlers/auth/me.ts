// GET /me
// Returns the authenticated user's email.

import { handle, ok } from '../../lib/http.js';
import { requireSession } from '../../lib/auth.js';

export const handler = handle(async (event) => {
  const session = await requireSession(event);
  return ok({ email: session.email });
});
