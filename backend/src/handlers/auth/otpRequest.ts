// POST /auth/otp/request
// Always returns 200 to avoid enumeration. Only sends the OTP if the email is
// on the allowlist.

import { z } from 'zod';
import { handle, ok, parseBody } from '../../lib/http.js';
import { Keys, putItem } from '../../lib/db.js';
import { newId, nowIso } from '../../lib/ids.js';
import { isAllowed } from '../../lib/allowlist.js';
import { sendOtpEmail } from '../../lib/ses.js';

const Body = z.object({
  email: z.string().email(),
});

function sixDigitCode(): string {
  const n = Math.floor(Math.random() * 1_000_000);
  return n.toString().padStart(6, '0');
}

export const handler = handle(async (event) => {
  const parsed = Body.safeParse(parseBody(event));
  if (!parsed.success) {
    // Even on malformed body we return 200 so as not to leak signal. We do log.
    console.log(JSON.stringify({ event: 'otp_request_invalid', issues: parsed.error.issues }));
    return ok({ ok: true });
  }
  const email = parsed.data.email.trim().toLowerCase();

  const allowed = await isAllowed(email);
  if (!allowed) {
    console.log(JSON.stringify({ event: 'otp_request_denied', emailHash: hashEmail(email) }));
    return ok({ ok: true });
  }

  const code = sixDigitCode();
  const otpId = newId();
  const nowSec = Math.floor(Date.now() / 1000);
  const ttl = nowSec + 10 * 60;
  const { PK, SK } = Keys.otp(email, otpId);
  await putItem({
    PK,
    SK,
    otpId,
    email,
    code,
    createdAt: nowIso(),
    ttl,
  });

  try {
    await sendOtpEmail(email, code);
  } catch (err) {
    // Log but still return 200; failing to send is treated as a soft error so
    // the public API does not change shape based on SES state.
    console.error(JSON.stringify({
      event: 'otp_send_failed',
      message: (err as Error).message,
    }));
  }

  return ok({ ok: true });
});

function hashEmail(email: string): string {
  // Cheap, non-cryptographic identifier for logs.
  let h = 0;
  for (let i = 0; i < email.length; i += 1) {
    h = (h << 5) - h + email.charCodeAt(i);
    h |= 0;
  }
  return `e${h}`;
}
