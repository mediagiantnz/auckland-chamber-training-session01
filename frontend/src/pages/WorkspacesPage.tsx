import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  listWorkspaces,
  createWorkspace,
  ApiException,
} from '../lib/api';
import type { Workspace } from '../lib/types';
import { Card } from '../components/Card';
import { Chip } from '../components/Chip';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';
import { Input } from '../components/Input';
import { Textarea } from '../components/Textarea';
import { EmptyState } from '../components/EmptyState';
import { Spinner } from '../components/Spinner';
import { hostnameOf, timeAgo } from '../lib/format';

type Filter = 'all' | 'active' | 'archived';

export function WorkspacesPage() {
  const [items, setItems] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('active');
  const [modalOpen, setModalOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      // List both, filter client-side for instant toggling
      const [active, archived] = await Promise.all([
        listWorkspaces(false),
        listWorkspaces(true),
      ]);
      const merged = [...active.items, ...archived.items];
      // Dedup by id (in case backend returns overlap)
      const seen = new Set<string>();
      const out: Workspace[] = [];
      for (const w of merged) {
        if (seen.has(w.workspaceId)) continue;
        seen.add(w.workspaceId);
        out.push(w);
      }
      out.sort((a, b) => (a.lastActivityAt < b.lastActivityAt ? 1 : -1));
      setItems(out);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Unable to load workspaces');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const visible = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'active') return items.filter((w) => !w.archived);
    return items.filter((w) => w.archived);
  }, [items, filter]);

  return (
    <div className="grid-page py-10">
      <div className="flex items-end justify-between mb-8">
        <div>
          <h1
            className="font-display text-ink-950 display-tight"
            style={{ fontSize: 32, fontWeight: 600, lineHeight: 1.1 }}
          >
            Workspaces
          </h1>
          <p className="mt-1.5 text-sm text-ink-500">
            One workspace per brand. {items.length} total.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>New workspace</Button>
      </div>

      <div className="flex items-center gap-2 mb-6">
        <Chip active={filter === 'all'} onClick={() => setFilter('all')}>All</Chip>
        <Chip active={filter === 'active'} onClick={() => setFilter('active')}>Active</Chip>
        <Chip active={filter === 'archived'} onClick={() => setFilter('archived')}>Archived</Chip>
      </div>

      {loading && (
        <div className="py-20 flex justify-center">
          <Spinner size={18} label="Loading workspaces" />
        </div>
      )}

      {!loading && error && (
        <Card>
          <div className="text-sm text-amber-700">{error}</div>
          <Button variant="secondary" size="sm" className="mt-3" onClick={load}>
            Try again
          </Button>
        </Card>
      )}

      {!loading && !error && visible.length === 0 && (
        <EmptyState
          title="No workspaces yet"
          description="Create your first workspace to start generating content."
          action={<Button onClick={() => setModalOpen(true)}>New workspace</Button>}
        />
      )}

      {!loading && !error && visible.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {visible.map((w) => (
            <Link key={w.workspaceId} to={`/workspaces/${w.workspaceId}`} className="group">
              <Card interactive className="h-full flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="h-9 w-9 rounded-lg flex items-center justify-center border border-line shrink-0"
                      style={{ backgroundColor: w.primaryColour ?? '#E4F1FB' }}
                    >
                      <span className="font-display text-sm text-ink-950">
                        {w.name.slice(0, 1).toUpperCase()}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-base text-ink-950 truncate display-tight">
                        {w.name}
                      </h3>
                      <p className="text-xs text-ink-500 truncate">{hostnameOf(w.destinationUrl)}</p>
                    </div>
                  </div>
                  {w.archived && (
                    <span className="text-[10px] uppercase tracking-wider text-ink-500 border border-line rounded-full px-2 py-0.5">
                      Archived
                    </span>
                  )}
                </div>

                <div className="mt-auto flex items-center justify-between text-xs text-ink-500">
                  <span>Last updated {timeAgo(w.lastActivityAt) || 'recently'}</span>
                  <span className="inline-flex items-center gap-1 text-ink-700 group-hover:text-ink-950">
                    Open
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden>
                      <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <NewWorkspaceModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={(w) => {
          setItems((prev) => [w, ...prev]);
          setModalOpen(false);
        }}
      />
    </div>
  );
}

function NewWorkspaceModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (w: Workspace) => void;
}) {
  const [name, setName] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('');
  const [voiceNotes, setVoiceNotes] = useState('');
  const [bioUrl, setBioUrl] = useState('');
  const [primaryColour, setPrimaryColour] = useState('#3498DB');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setName('');
      setDestinationUrl('');
      setVoiceNotes('');
      setBioUrl('');
      setPrimaryColour('#3498DB');
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !destinationUrl.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const w = await createWorkspace({
        name: name.trim(),
        destinationUrl: destinationUrl.trim(),
        voiceNotes: voiceNotes.trim() || undefined,
        bioUrl: bioUrl.trim() || undefined,
        primaryColour,
      });
      onCreated(w);
    } catch (err) {
      setError(err instanceof ApiException ? err.message : 'Could not create workspace');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New workspace"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="new-workspace-form" loading={submitting}>Create workspace</Button>
        </>
      }
    >
      <form id="new-workspace-form" onSubmit={submit} className="space-y-4">
        <Input
          label="Name"
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Automate AI"
          required
          autoFocus
        />
        <Input
          label="Destination URL"
          name="destinationUrl"
          value={destinationUrl}
          onChange={(e) => setDestinationUrl(e.target.value)}
          placeholder="https://automateai.co.nz"
          required
          hint="The site we will scan and link out to."
        />
        <Textarea
          label="Voice notes"
          name="voiceNotes"
          value={voiceNotes}
          onChange={(e) => setVoiceNotes(e.target.value)}
          placeholder="Direct, plain New Zealand English. Confident, never hyped."
          rows={3}
        />
        <Input
          label="Bio URL"
          name="bioUrl"
          value={bioUrl}
          onChange={(e) => setBioUrl(e.target.value)}
          placeholder="https://linktr.ee/yourbrand"
          hint="Optional. Used for 'link in bio' platforms."
        />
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
