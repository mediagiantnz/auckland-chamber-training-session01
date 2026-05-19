// Minimal SES wrapper for one specific job: sending the OTP email.

import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { env } from './env.js';

const client = new SESClient({ region: env.AWS_REGION });

export async function sendOtpEmail(to: string, code: string): Promise<void> {
  const subject = 'Your ContentForge sign-in code';
  const text = [
    'Your ContentForge sign-in code is:',
    '',
    code,
    '',
    'This code expires in 10 minutes.',
    'If you did not request this code, you can ignore this email.',
    '',
    'Automate AI',
  ].join('\n');

  const html = [
    '<!doctype html>',
    '<html lang="en-NZ"><body style="font-family: -apple-system, system-ui, sans-serif; color: #111;">',
    '<p>Your ContentForge sign-in code is:</p>',
    `<p style="font-size: 28px; letter-spacing: 6px; font-weight: 600;">${code}</p>`,
    '<p>This code expires in 10 minutes.</p>',
    '<p>If you did not request this code, you can ignore this email.</p>',
    '<p style="color:#666;">Automate AI</p>',
    '</body></html>',
  ].join('');

  await client.send(
    new SendEmailCommand({
      Source: env.SES_FROM_ADDRESS,
      Destination: { ToAddresses: [to] },
      Message: {
        Subject: { Data: subject, Charset: 'UTF-8' },
        Body: {
          Text: { Data: text, Charset: 'UTF-8' },
          Html: { Data: html, Charset: 'UTF-8' },
        },
      },
    }),
  );
}
