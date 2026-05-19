// Wrapper around InvokeCommand with InvocationType=Event for fire-and-forget
// dispatching to the worker Lambda.

import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { env } from './env.js';
import type { JobKind } from './types.js';

const client = new LambdaClient({ region: env.AWS_REGION });

export interface WorkerInvocation {
  jobId: string;
  kind: JobKind;
  payload: Record<string, unknown>;
}

export async function invokeWorkerAsync(invocation: WorkerInvocation): Promise<void> {
  await client.send(
    new InvokeCommand({
      FunctionName: env.WORKER_FN_NAME,
      InvocationType: 'Event',
      Payload: new TextEncoder().encode(JSON.stringify(invocation)),
    }),
  );
}
