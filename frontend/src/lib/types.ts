// Copied verbatim from API_CONTRACT.md. Source of truth.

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

export interface StatsResponse {
  perPackage: StatsRow[];
  perVariant: StatsRow[];
  perPlatform: StatsRow[];
  timeseries: { date: string; views: number; clicks: number }[];
}

export interface ApiError {
  error: { code: string; message: string };
}
