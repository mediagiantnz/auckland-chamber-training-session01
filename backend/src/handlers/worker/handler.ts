// Worker Lambda. Direct-invoked (no APIGW envelope) with the payload shape:
//   { jobId: string, kind: JobKind, payload: Record<string, unknown> }
//
// On entry: set the job to running. On exit: set succeeded with a result, or
// failed with an error message. Each kind dispatches to the appropriate
// shared-lib helper.

import { Gsi1, Keys, getItem, putItem, queryByPk, updateItem } from '../../lib/db.js';
import { newId, nowIso } from '../../lib/ids.js';
import { setJobFailed, setJobRunning, setJobSucceeded } from '../../lib/jobs.js';
import { scanSite } from '../../lib/scrape.js';
import {
  generateBlog,
  generateImagePrompts,
  generateSocialVariants,
  generateTopics,
  generateVideoScript,
} from '../../lib/anthropic.js';
import { bumpWorkspaceActivity } from '../../lib/workspaces.js';
import type {
  Asset,
  BlogContent,
  JobKind,
  Package,
  Platform,
  PostVariant,
  Scan,
  Topic,
  Workspace,
} from '../../lib/types.js';

interface WorkerEvent {
  jobId: string;
  kind: JobKind;
  payload: Record<string, unknown>;
}

interface WorkspaceRow extends Workspace {
  PK: string;
  SK: string;
}

interface PackageRow extends Package {
  PK: string;
  SK: string;
}

interface ScanRow extends Scan {
  PK: string;
  SK: string;
}

function asString(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error('expected non-empty string');
  }
  return value;
}

async function loadWorkspace(workspaceId: string): Promise<Workspace> {
  const { PK, SK } = Keys.workspace(workspaceId);
  const row = await getItem<WorkspaceRow>(PK, SK);
  if (!row) throw new Error(`workspace ${workspaceId} not found`);
  const { PK: _pk, SK: _sk, ...rest } = row;
  void _pk; void _sk;
  return rest;
}

async function loadScan(workspaceId: string, scanId: string): Promise<Scan> {
  const { PK, SK } = Keys.scan(workspaceId, scanId);
  const row = await getItem<ScanRow>(PK, SK);
  if (!row) throw new Error(`scan ${scanId} not found`);
  const { PK: _pk, SK: _sk, ...rest } = row;
  void _pk; void _sk;
  return rest;
}

async function loadPackage(workspaceId: string, packageId: string): Promise<Package> {
  const { PK, SK } = Keys.packageMeta(workspaceId, packageId);
  const row = await getItem<PackageRow>(PK, SK);
  if (!row) throw new Error(`package ${packageId} not found`);
  const { PK: _pk, SK: _sk, ...rest } = row;
  void _pk; void _sk;
  return rest as Package;
}

async function loadLatestScanForWorkspace(workspaceId: string): Promise<Scan | undefined> {
  const rows = await queryByPk<ScanRow>(`WS#${workspaceId}`, { beginsWith: 'SCAN#' });
  if (rows.length === 0) return undefined;
  rows.sort((a, b) => (a.startedAt > b.startedAt ? -1 : 1));
  const top = rows[0];
  if (!top) return undefined;
  const { PK: _pk, SK: _sk, ...rest } = top;
  void _pk; void _sk;
  return rest;
}

async function bumpPackageTokenUsage(workspaceId: string, packageId: string, addCalls = 1): Promise<void> {
  // We don't currently track per-call token deltas at the lib boundary; bump
  // the call counter here so the package shows generation activity.
  const { PK, SK } = Keys.packageMeta(workspaceId, packageId);
  const current = await getItem<PackageRow>(PK, SK);
  const usage = current?.tokenUsage ?? { inputTokens: 0, outputTokens: 0, calls: 0 };
  await updateItem({
    PK,
    SK,
    set: { tokenUsage: { ...usage, calls: usage.calls + addCalls }, updatedAt: nowIso() },
  });
}

// ---------------------------------------------------------------------------
// Per-kind handlers

async function runScan(payload: Record<string, unknown>): Promise<unknown> {
  const workspaceId = asString(payload.workspaceId);
  const scanId = asString(payload.scanId);
  const url = asString(payload.url);

  const pages = await scanSite(url);
  const finishedAt = nowIso();

  const { PK, SK } = Keys.scan(workspaceId, scanId);
  await updateItem({
    PK,
    SK,
    set: { pages, finishedAt, status: 'succeeded' },
  });
  await bumpWorkspaceActivity(workspaceId);

  return { scanId, pageCount: pages.length };
}

async function runTopics(payload: Record<string, unknown>): Promise<unknown> {
  const workspaceId = asString(payload.workspaceId);
  const scanId = asString(payload.scanId);

  const [workspace, scan] = await Promise.all([
    loadWorkspace(workspaceId),
    loadScan(workspaceId, scanId),
  ]);
  const topics: Topic[] = await generateTopics({
    pages: scan.pages,
    ...(workspace.voiceNotes !== undefined ? { voiceNotes: workspace.voiceNotes } : {}),
  });

  const { PK, SK } = Keys.scan(workspaceId, scanId);
  await updateItem({ PK, SK, set: { topics } });
  await bumpWorkspaceActivity(workspaceId);

  return { count: topics.length };
}

async function runBlog(payload: Record<string, unknown>): Promise<unknown> {
  const workspaceId = asString(payload.workspaceId);
  const packageId = asString(payload.packageId);

  const [workspace, pkg] = await Promise.all([
    loadWorkspace(workspaceId),
    loadPackage(workspaceId, packageId),
  ]);
  const scan = await loadLatestScanForWorkspace(workspaceId);

  const blog: BlogContent = await generateBlog({
    topic: pkg.topic,
    scanPages: scan?.pages ?? [],
    ...(workspace.voiceNotes !== undefined ? { voiceNotes: workspace.voiceNotes } : {}),
    destinationUrl: workspace.destinationUrl,
  });

  const { PK, SK } = Keys.packageMeta(workspaceId, packageId);
  await updateItem({
    PK,
    SK,
    set: {
      blog,
      status: 'generated',
      updatedAt: nowIso(),
    },
  });
  await bumpPackageTokenUsage(workspaceId, packageId);
  await bumpWorkspaceActivity(workspaceId);

  return { title: blog.title };
}

const PLATFORMS: Platform[] = ['linkedin', 'facebook', 'instagram', 'tiktok'];

const PLATFORM_LINK_BEHAVIOUR: Record<Platform, 'direct' | 'bio'> = {
  linkedin: 'direct',
  facebook: 'direct',
  instagram: 'bio',
  tiktok: 'bio',
};

async function runSocial(payload: Record<string, unknown>): Promise<unknown> {
  const workspaceId = asString(payload.workspaceId);
  const packageId = asString(payload.packageId);

  const [workspace, pkg] = await Promise.all([
    loadWorkspace(workspaceId),
    loadPackage(workspaceId, packageId),
  ]);
  if (!pkg.blog) throw new Error('blog not generated yet');

  const created: PostVariant[] = [];
  for (const platform of PLATFORMS) {
    const variants = await generateSocialVariants({
      blog: pkg.blog,
      platform,
      destinationUrl: workspace.destinationUrl,
      ...(workspace.bioUrl !== undefined ? { bioUrl: workspace.bioUrl } : {}),
    });
    for (const v of variants) {
      const postId = newId();
      const now = nowIso();
      const post: PostVariant = {
        postId,
        packageId,
        platform,
        angle: v.angle,
        body: v.body,
        charCount: v.body.length,
        linkBehaviour: PLATFORM_LINK_BEHAVIOUR[platform],
        createdAt: now,
      };
      const { PK, SK } = Keys.post(workspaceId, packageId, postId);
      await putItem({
        ...post,
        PK,
        SK,
        workspaceId,
        GSI1PK: Gsi1.postReversePk(postId),
        GSI1SK: Gsi1.postReverseSk(),
      });
      created.push(post);
    }
    await bumpPackageTokenUsage(workspaceId, packageId);
  }

  await bumpWorkspaceActivity(workspaceId);
  return { variants: created.length };
}

async function runAssets(payload: Record<string, unknown>): Promise<unknown> {
  const workspaceId = asString(payload.workspaceId);
  const packageId = asString(payload.packageId);

  const pkg = await loadPackage(workspaceId, packageId);
  if (!pkg.blog) throw new Error('blog not generated yet');

  const [imagePrompts, video] = await Promise.all([
    generateImagePrompts({ blog: pkg.blog }),
    generateVideoScript({ blog: pkg.blog }),
  ]);

  const created: Asset[] = [];

  for (const img of imagePrompts) {
    const assetId = newId();
    const now = nowIso();
    const asset: Asset = {
      assetId,
      packageId,
      kind: 'image',
      prompt: img.prompt,
      placement: img.placement,
      createdAt: now,
    };
    const { PK, SK } = Keys.asset(workspaceId, packageId, assetId);
    await putItem({
      ...asset,
      PK,
      SK,
      workspaceId,
      GSI1PK: Gsi1.assetReversePk(assetId),
      GSI1SK: Gsi1.assetReverseSk(),
    });
    created.push(asset);
  }

  {
    const assetId = newId();
    const now = nowIso();
    const asset: Asset = {
      assetId,
      packageId,
      kind: 'video',
      prompt: video.caption,
      caption: video.caption,
      placement: 'social',
      storyboard: video.storyboard,
      createdAt: now,
    };
    const { PK, SK } = Keys.asset(workspaceId, packageId, assetId);
    await putItem({
      ...asset,
      PK,
      SK,
      workspaceId,
      GSI1PK: Gsi1.assetReversePk(assetId),
      GSI1SK: Gsi1.assetReverseSk(),
    });
    created.push(asset);
  }

  await bumpPackageTokenUsage(workspaceId, packageId, 2);
  await bumpWorkspaceActivity(workspaceId);

  return { assets: created.length };
}

async function runRegeneratePost(payload: Record<string, unknown>): Promise<unknown> {
  const workspaceId = asString(payload.workspaceId);
  const packageId = asString(payload.packageId);
  const postId = asString(payload.postId);

  const { PK, SK } = Keys.post(workspaceId, packageId, postId);
  const row = await getItem<PostVariant & { PK: string; SK: string }>(PK, SK);
  if (!row) throw new Error(`post ${postId} not found`);

  const [workspace, pkg] = await Promise.all([
    loadWorkspace(workspaceId),
    loadPackage(workspaceId, packageId),
  ]);
  if (!pkg.blog) throw new Error('blog not generated yet');

  const variants = await generateSocialVariants({
    blog: pkg.blog,
    platform: row.platform,
    destinationUrl: workspace.destinationUrl,
    ...(workspace.bioUrl !== undefined ? { bioUrl: workspace.bioUrl } : {}),
  });
  const same = variants.find((v) => v.angle === row.angle) ?? variants[0];
  const body = same?.body ?? row.body;

  await updateItem({
    PK,
    SK,
    set: { body, charCount: body.length },
  });
  await bumpPackageTokenUsage(workspaceId, packageId);
  await bumpWorkspaceActivity(workspaceId);

  return { postId, charCount: body.length };
}

// ---------------------------------------------------------------------------
// Dispatcher

export async function handler(event: WorkerEvent): Promise<void> {
  if (!event || typeof event !== 'object' || typeof event.jobId !== 'string') {
    throw new Error('worker received malformed event');
  }
  const { jobId, kind, payload } = event;

  try {
    await setJobRunning(jobId);
  } catch (err) {
    console.error(JSON.stringify({
      event: 'worker_set_running_failed',
      jobId,
      message: (err as Error).message,
    }));
    // Continue: the work is still worth doing.
  }

  try {
    let result: unknown;
    switch (kind) {
      case 'scan':
        result = await runScan(payload);
        break;
      case 'topics':
        result = await runTopics(payload);
        break;
      case 'blog':
        result = await runBlog(payload);
        break;
      case 'social':
        result = await runSocial(payload);
        break;
      case 'assets':
        result = await runAssets(payload);
        break;
      case 'regenerate_post':
        result = await runRegeneratePost(payload);
        break;
      default:
        throw new Error(`unknown job kind: ${String(kind)}`);
    }
    await setJobSucceeded(jobId, result);
  } catch (err) {
    const message = (err as Error).message || 'unknown error';
    console.error(JSON.stringify({
      event: 'worker_job_failed',
      jobId,
      kind,
      message,
      stack: (err as Error).stack,
    }));
    try {
      await setJobFailed(jobId, message);
    } catch (markErr) {
      console.error(JSON.stringify({
        event: 'worker_set_failed_failed',
        jobId,
        message: (markErr as Error).message,
      }));
    }
  }
}
