# ContentForge API contract

Authoritative reference shared by infra, backend, and frontend. If you change anything here, update all three.

## Conventions

- Base URL: API Gateway HTTP API stage `/`. Frontend reads from `import.meta.env.VITE_API_BASE_URL`.
- All requests/responses are JSON. `Content-Type: application/json`.
- All IDs are ULIDs (lowercase) generated server-side.
- All timestamps are ISO 8601 strings (UTC).
- Auth: `Authorization: Bearer <jwt>` on every route except `/auth/*`.
- Errors: `{ error: { code: string, message: string } }` with HTTP status.
- CORS: allow `*` for v1.

## Routes

### Auth

`POST /auth/otp/request`
- Body: `{ email: string }`
- Returns: `200 { ok: true }` always (no enumeration).

`POST /auth/otp/verify`
- Body: `{ email: string, code: string }`
- Returns: `200 { token: string, expiresAt: string }` on success, `401` on failure.

`GET /me`
- Returns: `200 { email: string }`

### Workspaces

`GET /workspaces?archived=false`
- Returns: `200 { items: Workspace[] }` sorted by `lastActivityAt` desc.

`POST /workspaces`
- Body: `{ name, destinationUrl, voiceNotes?, primaryColour?, bioUrl? }`
- Returns: `201 Workspace`

`GET /workspaces/{id}` -> `200 Workspace`
`PATCH /workspaces/{id}` -> `200 Workspace` (partial update)
`POST /workspaces/{id}/archive` -> `200 Workspace` (sets archived=true)
`POST /workspaces/{id}/unarchive` -> `200 Workspace`

`GET /workspaces/{id}/packages` -> `200 { items: PackageSummary[] }`

### Scans

`POST /workspaces/{id}/scan` -> `202 { jobId, scanId }`
- Async. Worker fetches pages and stores extracted text on the scan row.

`GET /scans/{scanId}` -> `200 Scan`

`POST /scans/{scanId}/topics` -> `202 { jobId }`
- Async. Worker reads scan, calls Claude, writes topics back on the scan row.

### Packages

`POST /workspaces/{id}/packages`
- Body: `{ topic: Topic }`
- Returns: `201 Package` (status `draft`, no blog yet)

`GET /packages/{id}` -> `200 PackageFull` (with embedded posts and assets)
`PATCH /packages/{id}` -> `200 Package` (edit title, body markdown, status)
`POST /packages/{id}/blog` -> `202 { jobId }` (async blog generation)
`POST /packages/{id}/social` -> `202 { jobId }` (async social variant generation)
`POST /packages/{id}/assets` -> `202 { jobId }` (async asset prompt generation)
`POST /packages/{id}/complete` -> `200 Package` (sets status=complete)

### Post variants

`PATCH /posts/{id}` -> `200 PostVariant` (edit body)
`POST /posts/{id}/regenerate` -> `202 { jobId }` (regenerate just this variant)

### Assets

`PATCH /assets/{id}` -> `200 Asset` (edit prompt)

### Jobs

`GET /jobs/{jobId}` -> `200 { jobId, kind, status, result?, error?, createdAt, updatedAt }`
- `status`: `queued | running | succeeded | failed`
- Frontend polls every 2s until terminal.

### Stats (dummy data)

`GET /stats?workspaceId=&from=&to=&platform=`
- Returns: `200 { perPackage: StatsRow[], perVariant: StatsRow[], perPlatform: StatsRow[], timeseries: { date, views, clicks }[] }`

## TypeScript types (copy verbatim into both backend and frontend)

```ts
export type Platform = 'linkedin' | 'facebook' | 'instagram' | 'tiktok';
export type Angle = 'hook' | 'stat' | 'story';
export type PackageStatus = 'draft' | 'generating' | 'generated' | 'complete';
export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';
export type JobKind = 'scan' | 'topics' | 'blog' | 'social' | 'assets' | 'regenerate_post';
export type AssetKind = 'image' | 'video';

export interface Workspace {
  workspaceId: string;
  name: string;
  destinationUrl: string;
  voiceNotes?: string;
  primaryColour?: string;
  logoS3Key?: string;
  bioUrl?: string;
  archived: boolean;
  createdAt: string;
  lastActivityAt: string;
}

export interface ScanPage {
  url: string;
  title?: string;
  text: string;
  fetchedAt: string;
}

export interface Topic {
  topicId: string;
  title: string;
  angle: string;
  audience: string;
  keywords: string[];
}

export interface Scan {
  scanId: string;
  workspaceId: string;
  startedAt: string;
  finishedAt?: string;
  pages: ScanPage[];
  topics?: Topic[];
}

export interface BlogContent {
  title: string;
  metaDescription: string;
  bodyMarkdown: string;
  suggestedInternalLinks: { anchor: string; url: string }[];
}

export interface Package {
  packageId: string;
  workspaceId: string;
  topic: Topic;
  status: PackageStatus;
  blog?: BlogContent;
  createdAt: string;
  updatedAt: string;
  tokenUsage: { inputTokens: number; outputTokens: number; calls: number };
}

export interface PostVariant {
  postId: string;
  packageId: string;
  platform: Platform;
  angle: Angle;
  body: string;
  charCount: number;
  linkBehaviour: 'direct' | 'bio';
  createdAt: string;
}

export interface Asset {
  assetId: string;
  packageId: string;
  kind: AssetKind;
  prompt: string;
  placement?: 'hero' | 'inline' | 'social';
  storyboard?: { hook: string; beats: string[]; payoff: string };
  caption?: string;
  s3Key?: string;
  createdAt: string;
}

export interface PackageFull extends Package {
  posts: PostVariant[];
  assets: Asset[];
}

export interface PackageSummary {
  packageId: string;
  title: string;
  status: PackageStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Job {
  jobId: string;
  kind: JobKind;
  status: JobStatus;
  workspaceId?: string;
  packageId?: string;
  scanId?: string;
  result?: unknown;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StatsRow {
  key: string;
  label: string;
  views: number;
  clicksToDestination: number;
  ctr: number;
  engagementRate: number;
}
```

## Environment variables (Lambda runtime)

- `TABLE_NAME` -> DDB table name
- `JWT_SECRET_ARN` -> Secrets Manager ARN
- `ANTHROPIC_SECRET_ARN` -> Secrets Manager ARN
- `ALLOWED_EMAILS_SECRET_ARN` -> Secrets Manager ARN
- `SES_FROM_ADDRESS` -> `noreply@automateai.co.nz`
- `ASSETS_BUCKET` -> S3 bucket name
- `WORKER_FN_NAME` -> Lambda function name of the worker
- `ENABLE_REAL_ASSETS` -> `false`
- `OPUS_MODEL` -> `claude-opus-4-7`
- `HAIKU_MODEL` -> `claude-haiku-4-5-20251001`

## Async job pattern

Long-running endpoints (`/scan`, `/topics`, `/blog`, `/social`, `/assets`, `/regenerate`) follow:

1. Dispatcher Lambda: validate, create `JOB#<jobId>` row with status `queued`, invoke worker Lambda async (`InvocationType: Event`), return `202 { jobId }`.
2. Worker Lambda: receives `{ jobId, kind, payload }`. Sets job to `running`. Does work (Claude calls, scraping, DDB writes). Sets job to `succeeded` with result, or `failed` with error.
3. Frontend polls `GET /jobs/{jobId}` every 2 seconds until terminal.

There is a single worker Lambda dispatching internally on `kind`. Single function name kept in `WORKER_FN_NAME` env var.

## Claude usage

Wrap the SDK in `lib/anthropic.ts` with:
- Cached secret fetch
- Prompt caching (cache_control on system + reference content)
- Per-call token usage logging via `console.log(JSON.stringify({ event: 'claude_usage', model, inputTokens, outputTokens, cachedTokens, kind }))`
- Helpers: `generateBlog(topic, scanContext, voiceNotes)`, `generateTopics(scanPages)`, `generateSocial(blog, platform)`, `generateImagePrompts(blog)`, `generateVideoScript(blog)`
