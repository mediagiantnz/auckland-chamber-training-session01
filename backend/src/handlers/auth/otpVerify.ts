// POST /auth/otp/verify
// Burns the OTP on success, returns a 7-day session JWT.

import { z } from 'zod';
import { handle, ok, parseBody, unauthorised } from '../../lib/http.js';
import { Keys, deleteItem, queryByPk } from '../../lib/db.js';
import { isAllowed } from '../../lib/allowlist.js';
import { signSession } from '../../lib/auth.js';

const Body = z.object({
  email: z.string().email(),
  code: z.string().regex(/^\d{6}$/),
});

interface OtpRow {
  PK: string;
  SK: string;
  otpId: string;
  code: string;
  ttl: number;
}

export const handler = handle(async (event) => {
  const parsed = Body.safeParse(parseBody(event));
  if (!parsed.success) {
    return unauthorised('Invalid email or code');
  }
  const email = parsed.data.email.trim().toLowerCase();
  const code = parsed.data.code.trim();

  // Allowlist check first (denied emails never see a token).
  const allowed = await isAllowed(email);
  if (!allowed) {
    return unauthorised('Invalid email or code');
  }

  const { PK } = Keys.otpCollection(email);
  const rows = await queryByPk<OtpRow>(PK);
  const nowSec = Math.floor(Date.now() / 1000);
  const match = rows.find((r) => r.code === code && r.ttl > nowSec);
  if (!match) {
    return unauthorised('Invalid email or code');
  }

  // Burn the matched OTP. We deliberately leave other unrelated OTPs alone;
  // they will TTL out naturally.
  await deleteItem(match.PK, match.SK);

  const session = await signSession(email);
  return ok(session);
});
