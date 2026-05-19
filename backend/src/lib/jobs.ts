// Job row helpers. Jobs are stored at PK=`JOB#<jobId>`, SK=`META` and track
// the lifecycle of any async worker invocation.

import { Keys, getItem, putItem, updateItem } from './db.js';
import { newId, nowIso } from './ids.js';
import type { Job, JobKind, JobStatus } from './types.js';

interface CreateJobInput {
  kind: JobKind;
  workspaceId?: string;
  packageId?: string;
  scanId?: string;
}

interface JobRow extends Job {
  PK: string;
  SK: string;
}

export async function createJob(input: CreateJobInput): Promise<Job> {
  const jobId = newId();
  const now = nowIso();
  const row: JobRow = {
    ...Keys.job(jobId),
    jobId,
    kind: input.kind,
    status: 'queued' as JobStatus,
    ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
    ...(input.packageId ? { packageId: input.packageId } : {}),
    ...(input.scanId ? { scanId: input.scanId } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await putItem(row as unknown as Record<string, unknown>);
  // Strip the table keys before returning the contract-shaped Job.
  const { PK: _pk, SK: _sk, ...rest } = row;
  void _pk;
  void _sk;
  return rest;
}

export async function setJobRunning(jobId: string): Promise<void> {
  const { PK, SK } = Keys.job(jobId);
  await updateItem({
    PK,
    SK,
    set: { status: 'running' satisfies JobStatus, updatedAt: nowIso() },
  });
}

export async function setJobSucceeded(jobId: string, result: unknown): Promise<void> {
  const { PK, SK } = Keys.job(jobId);
  await updateItem({
    PK,
    SK,
    set: { status: 'succeeded' satisfies JobStatus, result, updatedAt: nowIso() },
  });
}

export async function setJobFailed(jobId: string, error: string): Promise<void> {
  const { PK, SK } = Keys.job(jobId);
  await updateItem({
    PK,
    SK,
    set: { status: 'failed' satisfies JobStatus, error, updatedAt: nowIso() },
  });
}

export async function getJob(jobId: string): Promise<Job | undefined> {
  const { PK, SK } = Keys.job(jobId);
  const row = await getItem<JobRow>(PK, SK);
  if (!row) return undefined;
  const { PK: _pk, SK: _sk, ...rest } = row;
  void _pk;
  void _sk;
  return rest;
}
