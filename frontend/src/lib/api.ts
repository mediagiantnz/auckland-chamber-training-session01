import { getAuthToken, useAuth } from './auth';
import type {
  Workspace,
  Scan,
  Topic,
  Package,
  PackageFull,
  PackageSummary,
  PostVariant,
  Asset,
  Job,
  StatsResponse,
  ApiError,
} from './types';

const BASE_URL: string = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export class ApiException extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  skipAuth?: boolean;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, skipAuth = false } = opts;

  const url = new URL(`${BASE_URL}${path}`, BASE_URL || window.location.origin);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      url.searchParams.set(k, String(v));
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (!skipAuth) {
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url.toString(), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && !skipAuth) {
    useAuth.getState().logout();
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const data: unknown = text ? safeJson(text) : undefined;

  if (!res.ok) {
    const err = (data as ApiError | undefined)?.error;
    throw new ApiException(
      res.status,
      err?.code ?? `HTTP_${res.status}`,
      err?.message ?? res.statusText ?? 'Request failed',
    );
  }

  return data as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// Auth
export const requestOtp = (email: string) =>
  request<{ ok: true }>('/auth/otp/request', { method: 'POST', body: { email }, skipAuth: true });

export const verifyOtp = (email: string, code: string) =>
  request<{ token: string; expiresAt: string }>('/auth/otp/verify', {
    method: 'POST',
    body: { email, code },
    skipAuth: true,
  });

export const me = () => request<{ email: string }>('/me');

// Workspaces
export const listWorkspaces = (archived = false) =>
  request<{ items: Workspace[] }>('/workspaces', { query: { archived } });

export const createWorkspace = (
  body: Pick<Workspace, 'name' | 'destinationUrl'> &
    Partial<Pick<Workspace, 'voiceNotes' | 'primaryColour' | 'bioUrl'>>,
) => request<Workspace>('/workspaces', { method: 'POST', body });

export const getWorkspace = (id: string) => request<Workspace>(`/workspaces/${id}`);

export const patchWorkspace = (id: string, body: Partial<Workspace>) =>
  request<Workspace>(`/workspaces/${id}`, { method: 'PATCH', body });

export const archiveWorkspace = (id: string) =>
  request<Workspace>(`/workspaces/${id}/archive`, { method: 'POST' });

export const unarchiveWorkspace = (id: string) =>
  request<Workspace>(`/workspaces/${id}/unarchive`, { method: 'POST' });

export const listPackages = (workspaceId: string) =>
  request<{ items: PackageSummary[] }>(`/workspaces/${workspaceId}/packages`);

// Scans
export const startScan = (workspaceId: string) =>
  request<{ jobId: string; scanId: string }>(`/workspaces/${workspaceId}/scan`, { method: 'POST' });

export const getScan = (scanId: string) => request<Scan>(`/scans/${scanId}`);

export const generateTopics = (scanId: string) =>
  request<{ jobId: string }>(`/scans/${scanId}/topics`, { method: 'POST' });

// Packages
export const createPackage = (workspaceId: string, topic: Topic) =>
  request<Package>(`/workspaces/${workspaceId}/packages`, { method: 'POST', body: { topic } });

export const getPackage = (id: string) => request<PackageFull>(`/packages/${id}`);

export const patchPackage = (id: string, body: Partial<Package>) =>
  request<Package>(`/packages/${id}`, { method: 'PATCH', body });

export const generateBlog = (id: string) =>
  request<{ jobId: string }>(`/packages/${id}/blog`, { method: 'POST' });

export const generateSocial = (id: string) =>
  request<{ jobId: string }>(`/packages/${id}/social`, { method: 'POST' });

export const generateAssets = (id: string) =>
  request<{ jobId: string }>(`/packages/${id}/assets`, { method: 'POST' });

export const completePackage = (id: string) =>
  request<Package>(`/packages/${id}/complete`, { method: 'POST' });

// Posts
export const patchPost = (id: string, body: Partial<PostVariant>) =>
  request<PostVariant>(`/posts/${id}`, { method: 'PATCH', body });

export const regeneratePost = (id: string) =>
  request<{ jobId: string }>(`/posts/${id}/regenerate`, { method: 'POST' });

// Assets
export const patchAsset = (id: string, body: Partial<Asset>) =>
  request<Asset>(`/assets/${id}`, { method: 'PATCH', body });

// Jobs
export const getJob = (jobId: string) => request<Job>(`/jobs/${jobId}`);

// Stats
export const getStats = (params: {
  workspaceId?: string;
  from?: string;
  to?: string;
  platform?: string;
}) => request<StatsResponse>('/stats', { query: params });
