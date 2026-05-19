import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  getWorkspace,
  patchWorkspace,
  archiveWorkspace,
  unarchiveWorkspace,
  listPackages,
  startScan,
  getScan,
  generateTopics,
  createPackage,
  ApiException,
} from '../lib/api';
import type { Workspace, PackageSummary, Scan, Topic, Job } from '../lib/types';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { Textarea } from '../components/Textarea';
import { Tag } from '../components/Chip';
import { PackageStatusPill } from '../components/PackageStatusPill';
import { Spinner } from '../components/Spinner';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { Input } from '../components/Input';
import { hostnameOf, safeUrl, timeAgo } from '../lib/format';
import { usePolling } from '../lib/usePolling';

export function WorkspaceDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [packages, setPackages] = useState<PackageSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [voiceNotesDraft, setVoiceNotesDraft] = useState('');
  const [voiceSaving, setVoiceSaving] = useState<'idle' | 'saving' | 'saved'>('idle');

  const [scanJobId, setScanJobId] = useState<string | null>(null);
  const [scanId, setScanId] = useState<string | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [topicsJobId, setTopicsJobId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [w, pkgs] = await Promise.all([
        getWorkspace(id),
        listPackages(id),
      ]);
      setWorkspace(w);
      setVoiceNotesDraft(w.voiceNotes ?? '');
      setPackages(pkgs.items);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Unable to load workspace');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const onSaveVoice = async () => {
    if (!workspace || voiceNotesDraft === (workspace.voiceNotes ?? '')) return;
    setVoiceSaving('saving');
    try {
      const updated = await patchWorkspace(workspace.workspaceId, { voiceNotes: voiceNotesDraft });
      setWorkspace(updated);
      setVoiceSaving('saved');
      window.setTimeout(() => setVoiceSaving('idle'), 1500);
    } catch {
      setVoiceSaving('idle');
    }
  };

  const onStartScan = async () => {
    if (!workspace) return;
    try {
      const res = await startScan(workspace.workspaceId);
      setScanJobId(res.jobId);
      setScanId(res.scanId);
      setScan(null);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not start scan');
    }
  };

  // Polling: scan completion
  usePolling(scanJobId, async (job: Job) => {
    setScanJobId(null);
    if (job.status === 'succeeded' && scanId) {
      try {
        const s = await getScan(scanId);
        setScan(s);
        // Auto-kick topic generation
        if (!s.topics || s.topics.length === 0) {
          const t = await generateTopics(scanId);
          setTopicsJobId(t.jobId);
        }
      } catch (e) {
        setError(e instanceof ApiException ? e.message : 'Could not load scan');
      }
    } else if (job.status === 'failed') {
      setError(job.error ?? 'Scan failed');
    }
  });

  // Polling: topics completion
  usePolling(topicsJobId, async (job: Job) => {
    setTopicsJobId(null);
    if (job.status === 'succeeded' && scanId) {
      try {
        const s = await getScan(scanId);
        setScan(s);
      } catch {
        // ignore
      }
    } else if (job.status === 'failed') {
      setError(job.error ?? 'Topic generation failed');
    }
  });

  const onCreatePackage = async (topic: Topic) => {
    if (!workspace) return;
    try {
      const pkg = await createPackage(workspace.workspaceId, topic);
      navigate(`/packages/${pkg.packageId}`);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not create package');
    }
  };

  const toggleArchive = async () => {
    if (!workspace) return;
    try {
      const updated = workspace.archived
        ? await unarchiveWorkspace(workspace.workspaceId)
        : await archiveWorkspace(workspace.workspaceId);
      setWorkspace(updated);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not update archive state');
    }
  };

  const topics = scan?.topics ?? [];
  const scanInProgress = !!scanJobId;
  const topicsInProgress = !!topicsJobId;

  if (loading) {
    return (
      <div className="grid-page py-20 flex justify-center">
        <Spinner size={18} label="Loading workspace" />
      </div>
    );
  }

  if (error && !workspace) {
    return (
      <div className="grid-page py-12">
        <Card>
          <p className="text-sm text-amber-700">{error}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={load}>Try again</Button>
        </Card>
      </div>
    );
  }

  if (!workspace) return null;

  return (
    <div className="grid-page py-10">
      <nav className="mb-6 text-xs text-ink-500">
        <Link to="/workspaces" className="hover:text-ink-950">Workspaces</Link>
        <span className="mx-1.5 text-ink-300">/</span>
        <span className="text-ink-700">{workspace.name}</span>
      </nav>

      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <div
              className="h-10 w-10 rounded-lg flex items-center justify-center border border-line shrink-0"
              style={{ backgroundColor: workspace.primaryColour ?? '#E4F1FB' }}
            >
              <span className="font-display text-base text-ink-950">
                {workspace.name.slice(0, 1).toUpperCase()}
              </span>
            </div>
            <div className="min-w-0">
              <h1
                className="font-display text-ink-950 display-tight truncate"
                style={{ fontSize: 28, fontWeight: 600, lineHeight: 1.15 }}
              >
                {workspace.name}
              </h1>
              <a
                href={safeUrl(workspace.destinationUrl)}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1.5 text-xs text-ink-500 hover:text-ink-950"
              >
                {hostnameOf(workspace.destinationUrl)}
                <ExternalLinkIcon />
              </a>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/stats"
            className="inline-flex h-10 px-4 items-center text-sm font-medium rounded-lg text-ink-700 hover:bg-paper-100"
          >
            Stats
          </Link>
          <Button variant="secondary" onClick={() => setEditOpen(true)}>Edit</Button>
          <Button variant="ghost" onClick={toggleArchive}>
            {workspace.archived ? 'Unarchive' : 'Archive'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-10">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-display text-base text-ink-950 display-tight">Voice notes</h2>
            <span className="text-xs text-ink-500">
              {voiceSaving === 'saving' && 'Saving'}
              {voiceSaving === 'saved' && 'Saved'}
              {voiceSaving === 'idle' && 'Auto-saves on blur'}
            </span>
          </div>
          <Textarea
            name="voiceNotes"
            value={voiceNotesDraft}
            onChange={(e) => setVoiceNotesDraft(e.target.value)}
            onBlur={onSaveVoice}
            placeholder="Tone, sentence length, words to avoid, signature phrases."
            rows={5}
          />
        </Card>

        <Card>
          <h2 className="font-display text-base text-ink-950 display-tight mb-2">Scan site</h2>
          <p className="text-xs text-ink-500 mb-4">
            Crawls up to 20 pages of {hostnameOf(workspace.destinationUrl)} to ground topic ideas.
          </p>
          {scanInProgress ? (
            <div className="inline-flex items-center gap-2 h-9 px-3 rounded-full bg-accent-100 text-accent-600 text-xs font-medium">
              <Spinner size={11} className="text-accent-600" />
              Scanning pages
            </div>
          ) : (
            <Button onClick={onStartScan}>Scan site</Button>
          )}
        </Card>
      </div>

      {(scan || topicsInProgress) && (
        <section className="mb-10">
          <div className="flex items-end justify-between mb-4">
            <div>
              <h2 className="font-display text-lg text-ink-950 display-tight">Topic suggestions</h2>
              <p className="text-xs text-ink-500 mt-1">
                {topicsInProgress
                  ? 'Generating angles from the scanned content'
                  : `${topics.length} ideas. Click create to start a package.`}
              </p>
            </div>
            {!topicsInProgress && scanId && (
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  if (!scanId) return;
                  const t = await generateTopics(scanId);
                  setTopicsJobId(t.jobId);
                }}
              >
                Regenerate topics
              </Button>
            )}
          </div>
          {topicsInProgress ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Card key={i} className="animate-pulse">
                  <div className="h-3 w-3/4 rounded bg-paper-200 mb-2" />
                  <div className="h-3 w-1/2 rounded bg-paper-200 mb-4" />
                  <div className="h-2 w-full rounded bg-paper-200 mb-1.5" />
                  <div className="h-2 w-5/6 rounded bg-paper-200" />
                </Card>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {topics.map((t) => (
                <Card key={t.topicId} className="flex flex-col gap-3">
                  <div>
                    <h3 className="font-display text-base text-ink-950 leading-snug display-tight">
                      {t.title}
                    </h3>
                    <p className="text-xs text-ink-500 mt-1">Angle: {t.angle}</p>
                    <p className="text-xs text-ink-500">Audience: {t.audience}</p>
                  </div>
                  {t.keywords.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {t.keywords.slice(0, 6).map((k) => (
                        <Tag key={k}>{k}</Tag>
                      ))}
                    </div>
                  )}
                  <div className="mt-auto pt-1">
                    <Button size="sm" onClick={() => onCreatePackage(t)}>
                      Create package
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      <section>
        <div className="flex items-end justify-between mb-4">
          <div>
            <h2 className="font-display text-lg text-ink-950 display-tight">Packages</h2>
            <p className="text-xs text-ink-500 mt-1">{packages.length} total</p>
          </div>
        </div>

        {packages.length === 0 ? (
          <EmptyState
            title="No packages yet"
            description="Run a site scan, choose a topic, and a package will land here."
          />
        ) : (
          <Card padded={false}>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-ink-500 border-b border-line">
                  <th className="px-5 py-3 font-medium">Title</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Last updated</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {packages.map((p) => (
                  <tr
                    key={p.packageId}
                    className="border-b border-line last:border-0 hover:bg-paper-50/60 cursor-pointer transition-colors"
                    onClick={() => navigate(`/packages/${p.packageId}`)}
                  >
                    <td className="px-5 py-3.5 font-medium text-ink-950">{p.title || 'Untitled package'}</td>
                    <td className="px-5 py-3.5"><PackageStatusPill status={p.status} /></td>
                    <td className="px-5 py-3.5 text-xs text-ink-500">{timeAgo(p.updatedAt)}</td>
                    <td className="px-5 py-3.5 text-right text-ink-500">
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden className="inline-block">
                        <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </section>

      <EditWorkspaceModal
        workspace={workspace}
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSaved={(w) => {
          setWorkspace(w);
          setEditOpen(false);
        }}
      />
    </div>
  );
}

function ExternalLinkIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M7 3H3v10h10V9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 3h4v4M13 3L8 8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface EditModalProps {
  open: boolean;
  workspace: Workspace;
  onClose: () => void;
  onSaved: (w: Workspace) => void;
}

function EditWorkspaceModal({ open, workspace, onClose, onSaved }: EditModalProps) {
  const initial = useMemo(
    () => ({
      name: workspace.name,
      destinationUrl: workspace.destinationUrl,
      bioUrl: workspace.bioUrl ?? '',
      primaryColour: workspace.primaryColour ?? '#3498DB',
    }),
    [workspace],
  );

  const [name, setName] = useState(initial.name);
  const [destinationUrl, setDestinationUrl] = useState(initial.destinationUrl);
  const [bioUrl, setBioUrl] = useState(initial.bioUrl);
  const [primaryColour, setPrimaryColour] = useState(initial.primaryColour);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(initial.name);
      setDestinationUrl(initial.destinationUrl);
      setBioUrl(initial.bioUrl);
      setPrimaryColour(initial.primaryColour);
      setError(null);
    }
  }, [open, initial]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const updated = await patchWorkspace(workspace.workspaceId, {
        name,
        destinationUrl,
        bioUrl: bioUrl || undefined,
        primaryColour,
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof ApiException ? err.message : 'Could not save changes');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit workspace"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} type="button">Cancel</Button>
          <Button form="edit-workspace-form" type="submit" loading={saving}>Save changes</Button>
        </>
      }
    >
      <form id="edit-workspace-form" onSubmit={submit} className="space-y-4">
        <Input label="Name" name="name" value={name} onChange={(e) => setName(e.target.value)} required />
        <Input
          label="Destination URL"
          name="destinationUrl"
          value={destinationUrl}
          onChange={(e) => setDestinationUrl(e.target.value)}
          required
        />
        <Input label="Bio URL" name="bioUrl" value={bioUrl} onChange={(e) => setBioUrl(e.target.value)} />
        <div>
          <label className="field-label">Primary colour</label>
          <div className="flex items-center gap-3">
            <input
              type="color"
              value={/^#[0-9a-fA-F]{6}$/.test(primaryColour) ? primaryColour : '#3498DB'}
              onChange={(e) => setPrimaryColour(e.target.value)}
              className="h-10 w-12 rounded-lg border border-line bg-paper-50 cursor-pointer"
              aria-label="Primary colour"
            />
            <Input
              name="primaryColour"
              value={primaryColour}
              onChange={(e) => setPrimaryColour(e.target.value)}
              className="font-mono"
            />
          </div>
        </div>
        {error && <p className="text-xs text-amber-700">{error}</p>}
      </form>
    </Modal>
  );
}
