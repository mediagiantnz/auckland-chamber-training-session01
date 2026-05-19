import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  getPackage,
  patchPackage,
  generateBlog,
  generateSocial,
  generateAssets,
  completePackage,
  patchPost,
  regeneratePost,
  patchAsset,
  ApiException,
} from '../lib/api';
import type {
  PackageFull,
  PostVariant,
  Asset,
  Platform,
  Job,
} from '../lib/types';
import { Card } from '../components/Card';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Textarea } from '../components/Textarea';
import { Tag } from '../components/Chip';
import { Tabs } from '../components/Tabs';
import { CopyButton } from '../components/CopyButton';
import { PackageStatusPill } from '../components/PackageStatusPill';
import { PlatformIcon } from '../components/PlatformIcon';
import { Spinner } from '../components/Spinner';
import { EmptyState } from '../components/EmptyState';
import { usePolling } from '../lib/usePolling';
import {
  charCountClass,
  compactNumber,
  platformLabels,
  platformLimits,
  platformLinkBehaviour,
  wordCount,
} from '../lib/format';
import clsx from 'clsx';

const PLATFORMS: Platform[] = ['linkedin', 'facebook', 'instagram', 'tiktok'];

export function PackageEditorPage() {
  const { id = '' } = useParams<{ id: string }>();

  const [pkg, setPkg] = useState<PackageFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [blogJobId, setBlogJobId] = useState<string | null>(null);
  const [socialJobId, setSocialJobId] = useState<string | null>(null);
  const [assetsJobId, setAssetsJobId] = useState<string | null>(null);
  const [activePlatform, setActivePlatform] = useState<Platform>('linkedin');
  const [previewMode, setPreviewMode] = useState<'edit' | 'preview'>('edit');

  // Local drafts for the blog
  const [titleDraft, setTitleDraft] = useState('');
  const [metaDraft, setMetaDraft] = useState('');
  const [bodyDraft, setBodyDraft] = useState('');

  const load = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const p = await getPackage(id);
      setPkg(p);
      setTitleDraft(p.blog?.title ?? '');
      setMetaDraft(p.blog?.metaDescription ?? '');
      setBodyDraft(p.blog?.bodyMarkdown ?? '');
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not load package');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Polling
  usePolling(blogJobId, async (job: Job) => {
    setBlogJobId(null);
    if (job.status === 'succeeded') await load();
    else if (job.status === 'failed') setError(job.error ?? 'Blog generation failed');
  });
  usePolling(socialJobId, async (job: Job) => {
    setSocialJobId(null);
    if (job.status === 'succeeded') await load();
    else if (job.status === 'failed') setError(job.error ?? 'Social generation failed');
  });
  usePolling(assetsJobId, async (job: Job) => {
    setAssetsJobId(null);
    if (job.status === 'succeeded') await load();
    else if (job.status === 'failed') setError(job.error ?? 'Asset generation failed');
  });

  const onGenerateBlog = async () => {
    if (!pkg) return;
    try {
      const res = await generateBlog(pkg.packageId);
      setBlogJobId(res.jobId);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not start blog generation');
    }
  };

  const onGenerateSocial = async () => {
    if (!pkg) return;
    try {
      const res = await generateSocial(pkg.packageId);
      setSocialJobId(res.jobId);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not start social generation');
    }
  };

  const onGenerateAssets = async () => {
    if (!pkg) return;
    try {
      const res = await generateAssets(pkg.packageId);
      setAssetsJobId(res.jobId);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not start asset generation');
    }
  };

  const onSaveBlog = async () => {
    if (!pkg || !pkg.blog) return;
    const dirty =
      titleDraft !== pkg.blog.title ||
      metaDraft !== pkg.blog.metaDescription ||
      bodyDraft !== pkg.blog.bodyMarkdown;
    if (!dirty) return;
    try {
      const updated = await patchPackage(pkg.packageId, {
        blog: {
          title: titleDraft,
          metaDescription: metaDraft,
          bodyMarkdown: bodyDraft,
          suggestedInternalLinks: pkg.blog.suggestedInternalLinks,
        },
      });
      setPkg((prev) => (prev ? { ...prev, ...updated } as PackageFull : prev));
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not save blog');
    }
  };

  const onMarkComplete = async () => {
    if (!pkg) return;
    try {
      const updated = await completePackage(pkg.packageId);
      setPkg((prev) => (prev ? { ...prev, ...updated } as PackageFull : prev));
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not mark complete');
    }
  };

  const onRegenerateAll = async () => {
    if (!pkg) return;
    try {
      const a = await generateBlog(pkg.packageId);
      setBlogJobId(a.jobId);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not regenerate');
    }
  };

  const updatePostInState = (next: PostVariant) => {
    setPkg((prev) =>
      prev
        ? {
            ...prev,
            posts: prev.posts.map((p) => (p.postId === next.postId ? next : p)),
          }
        : prev,
    );
  };

  const updateAssetInState = (next: Asset) => {
    setPkg((prev) =>
      prev
        ? { ...prev, assets: prev.assets.map((a) => (a.assetId === next.assetId ? next : a)) }
        : prev,
    );
  };

  const postsByPlatform = useMemo(() => {
    const map: Record<Platform, PostVariant[]> = {
      linkedin: [],
      facebook: [],
      instagram: [],
      tiktok: [],
    };
    if (!pkg) return map;
    for (const p of pkg.posts) {
      map[p.platform].push(p);
    }
    return map;
  }, [pkg]);

  const imageAssets = useMemo(() => (pkg ? pkg.assets.filter((a) => a.kind === 'image') : []), [pkg]);
  const videoAssets = useMemo(() => (pkg ? pkg.assets.filter((a) => a.kind === 'video') : []), [pkg]);

  if (loading) {
    return (
      <div className="grid-page py-20 flex justify-center">
        <Spinner size={18} label="Loading package" />
      </div>
    );
  }

  if (error && !pkg) {
    return (
      <div className="grid-page py-12">
        <Card>
          <p className="text-sm text-amber-700">{error}</p>
          <Button variant="secondary" size="sm" className="mt-3" onClick={load}>Try again</Button>
        </Card>
      </div>
    );
  }

  if (!pkg) return null;

  const blogReady = !!pkg.blog;
  const tokens = pkg.tokenUsage ?? { inputTokens: 0, outputTokens: 0, calls: 0 };

  return (
    <>
      {/* Sticky top toolbar */}
      <div className="sticky top-14 z-20 bg-paper-50/85 backdrop-blur border-b border-line">
        <div className="grid-page h-14 flex items-center justify-between gap-4">
          <nav className="text-xs text-ink-500 min-w-0 flex items-center gap-1.5">
            <Link to={`/workspaces/${pkg.workspaceId}`} className="hover:text-ink-950 truncate">
              Workspace
            </Link>
            <span className="text-ink-300">/</span>
            <span className="text-ink-700 truncate">{pkg.topic.title}</span>
            <PackageStatusPill status={pkg.status} className="ml-2" />
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-paper-100 border border-line text-[12px] text-ink-500">
              <span className="text-ink-700 font-medium tabular-nums">
                {compactNumber(tokens.inputTokens)}
              </span>
              in
              <span className="mx-1 text-ink-300">/</span>
              <span className="text-ink-700 font-medium tabular-nums">
                {compactNumber(tokens.outputTokens)}
              </span>
              out
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={onRegenerateAll}
              disabled={!!blogJobId || !!socialJobId || !!assetsJobId}
            >
              Regenerate everything
            </Button>
            <Button
              size="sm"
              onClick={onMarkComplete}
              disabled={pkg.status === 'complete'}
            >
              {pkg.status === 'complete' ? 'Completed' : 'Mark complete'}
            </Button>
          </div>
        </div>
      </div>

      <div className="grid-page py-8">
        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT pane: Topic & Blog */}
          <section className="lg:col-span-5 space-y-5 min-w-0">
            <Card>
              <div className="flex items-start justify-between mb-2 gap-3">
                <h2 className="font-display text-base text-ink-950 display-tight">Topic</h2>
                <Tag>{pkg.topic.angle}</Tag>
              </div>
              <h3 className="font-display text-lg text-ink-950 leading-snug display-tight">
                {pkg.topic.title}
              </h3>
              <p className="text-xs text-ink-500 mt-1.5">Audience: {pkg.topic.audience}</p>
              {pkg.topic.keywords.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {pkg.topic.keywords.map((k) => (
                    <Tag key={k}>{k}</Tag>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display text-base text-ink-950 display-tight">Blog</h2>
                {blogReady && (
                  <span className="text-xs text-ink-500 tabular-nums">
                    {wordCount(bodyDraft)} words
                  </span>
                )}
              </div>

              {!blogReady && !blogJobId && (
                <EmptyState
                  title="No blog yet"
                  description="Generate a long-form post from this topic and the workspace voice."
                  action={<Button onClick={onGenerateBlog}>Generate blog</Button>}
                />
              )}

              {blogJobId && (
                <div className="py-8 text-center">
                  <div className="inline-flex items-center gap-2 text-sm text-ink-500">
                    <Spinner size={14} />
                    Writing the blog. This usually takes thirty to ninety seconds.
                  </div>
                  <div className="mt-4 h-1.5 w-full max-w-sm mx-auto rounded-full bg-paper-200 overflow-hidden">
                    <div className="h-full w-1/3 bg-accent animate-pulse" />
                  </div>
                </div>
              )}

              {blogReady && (
                <div className="space-y-4">
                  <Input
                    label="Title"
                    name="title"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onBlur={onSaveBlog}
                  />
                  <Input
                    label="Meta description"
                    name="meta"
                    value={metaDraft}
                    onChange={(e) => setMetaDraft(e.target.value)}
                    onBlur={onSaveBlog}
                    hint={`${metaDraft.length} of 160 recommended characters`}
                  />

                  {pkg.blog && pkg.blog.suggestedInternalLinks.length > 0 && (
                    <div>
                      <label className="field-label">Suggested internal links</label>
                      <div className="space-y-1.5">
                        {pkg.blog.suggestedInternalLinks.map((l, i) => (
                          <div
                            key={`${l.url}-${i}`}
                            className="flex items-center justify-between gap-3 rounded-lg border border-line bg-paper-50 px-3 py-2"
                          >
                            <div className="min-w-0">
                              <p className="text-sm text-ink-950 truncate">{l.anchor}</p>
                              <p className="text-[11px] text-ink-500 truncate">{l.url}</p>
                            </div>
                            <CopyButton value={`[${l.anchor}](${l.url})`} label="Copy" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="field-label mb-0">Body</label>
                      <div className="inline-flex bg-paper-200 rounded-md p-0.5 text-[12px]">
                        <button
                          type="button"
                          onClick={() => setPreviewMode('edit')}
                          className={clsx(
                            'h-6 px-2 rounded',
                            previewMode === 'edit' ? 'bg-paper-50 text-ink-950 shadow-edge' : 'text-ink-500',
                          )}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode('preview')}
                          className={clsx(
                            'h-6 px-2 rounded',
                            previewMode === 'preview' ? 'bg-paper-50 text-ink-950 shadow-edge' : 'text-ink-500',
                          )}
                        >
                          Preview
                        </button>
                      </div>
                    </div>

                    {previewMode === 'edit' ? (
                      <Textarea
                        name="body"
                        value={bodyDraft}
                        onChange={(e) => setBodyDraft(e.target.value)}
                        onBlur={onSaveBlog}
                        rows={18}
                        className="font-mono text-[13px]"
                      />
                    ) : (
                      <div className="rounded-lg border border-line bg-paper-50 p-5 max-h-[600px] overflow-y-auto prose-mini">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{bodyDraft}</ReactMarkdown>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <CopyButton value={bodyDraft} label="Copy markdown" />
                    <Button size="sm" variant="ghost" onClick={onGenerateBlog} disabled={!!blogJobId}>
                      Regenerate blog
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          </section>

          {/* CENTRE pane: Social */}
          <section className="lg:col-span-4 space-y-5 min-w-0">
            <Card padded={false}>
              <div className="px-5 pt-5 flex items-center justify-between gap-3">
                <h2 className="font-display text-base text-ink-950 display-tight">Social variants</h2>
                <Button
                  size="sm"
                  onClick={onGenerateSocial}
                  disabled={!blogReady || !!socialJobId}
                  title={!blogReady ? 'Generate the blog first' : ''}
                >
                  Generate all platforms
                </Button>
              </div>

              <div className="mt-4">
                <Tabs
                  align="start"
                  value={activePlatform}
                  onChange={setActivePlatform}
                  items={PLATFORMS.map((p) => ({
                    value: p,
                    label: (
                      <span className="inline-flex items-center gap-2">
                        <PlatformIcon platform={p} />
                        {platformLabels[p]}
                      </span>
                    ),
                    count: postsByPlatform[p].length || undefined,
                  }))}
                />
              </div>

              <div className="p-5">
                {socialJobId && (
                  <div className="mb-4 px-3 py-2 rounded-lg border border-accent-100 bg-accent-100 text-accent-600 inline-flex items-center gap-2 text-xs font-medium">
                    <Spinner size={11} className="text-accent-600" />
                    Drafting posts for all platforms
                  </div>
                )}

                {postsByPlatform[activePlatform].length === 0 && !socialJobId && (
                  <EmptyState
                    title={`No ${platformLabels[activePlatform]} posts yet`}
                    description={blogReady ? 'Generate variants for this platform.' : 'Generate the blog first.'}
                    action={
                      blogReady ? (
                        <Button size="sm" onClick={onGenerateSocial} disabled={!!socialJobId}>
                          Generate posts
                        </Button>
                      ) : undefined
                    }
                  />
                )}

                <div className="space-y-4">
                  {postsByPlatform[activePlatform].map((post) => (
                    <PostCard
                      key={post.postId}
                      post={post}
                      onSaved={updatePostInState}
                      onError={(m) => setError(m)}
                    />
                  ))}
                </div>
              </div>
            </Card>
          </section>

          {/* RIGHT pane: Assets */}
          <section className="lg:col-span-3 space-y-5 min-w-0">
            <Card>
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-display text-base text-ink-950 display-tight">Image prompts</h2>
                {assetsJobId ? (
                  <Spinner size={12} />
                ) : (
                  <Button size="sm" variant="ghost" onClick={onGenerateAssets} disabled={!blogReady}>
                    {imageAssets.length === 0 ? 'Generate' : 'Regenerate'}
                  </Button>
                )}
              </div>

              {imageAssets.length === 0 && !assetsJobId && (
                <p className="text-xs text-ink-500">
                  Image prompts appear once the blog is generated.
                </p>
              )}

              <div className="space-y-3">
                {imageAssets.map((a) => (
                  <ImagePromptCard key={a.assetId} asset={a} onSaved={updateAssetInState} />
                ))}
              </div>
            </Card>

            <Card>
              <h2 className="font-display text-base text-ink-950 display-tight mb-3">Video</h2>
              {videoAssets.length === 0 && !assetsJobId && (
                <p className="text-xs text-ink-500">
                  Video script appears once the blog is generated.
                </p>
              )}
              <div className="space-y-3">
                {videoAssets.map((a) => (
                  <VideoCard key={a.assetId} asset={a} onSaved={updateAssetInState} />
                ))}
              </div>
            </Card>

            <p className="text-[11px] text-ink-300 px-1">
              ENABLE_REAL_ASSETS=false. Generation is stubbed in v1; prompts and scripts are stored only.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}

function PostCard({
  post,
  onSaved,
  onError,
}: {
  post: PostVariant;
  onSaved: (p: PostVariant) => void;
  onError: (m: string) => void;
}) {
  const [body, setBody] = useState(post.body);
  const [regenJobId, setRegenJobId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBody(post.body);
  }, [post.body, post.postId]);

  const limits = platformLimits[post.platform];
  const linkBehaviour = post.linkBehaviour || platformLinkBehaviour[post.platform];

  const onBlur = async () => {
    if (body === post.body) return;
    setSaving(true);
    try {
      const updated = await patchPost(post.postId, { body, charCount: body.length });
      onSaved(updated);
    } catch (e) {
      onError(e instanceof ApiException ? e.message : 'Could not save post');
    } finally {
      setSaving(false);
    }
  };

  const onRegen = async () => {
    try {
      const res = await regeneratePost(post.postId);
      setRegenJobId(res.jobId);
    } catch (e) {
      onError(e instanceof ApiException ? e.message : 'Could not regenerate');
    }
  };

  usePolling(regenJobId, async (job: Job) => {
    setRegenJobId(null);
    if (job.status === 'succeeded' && job.result) {
      // Result shape assumed to be PostVariant
      onSaved(job.result as PostVariant);
    } else if (job.status === 'failed') {
      onError(job.error ?? 'Regeneration failed');
    }
  });

  const countClass = charCountClass(post.platform, body.length);

  return (
    <div className="rounded-xl border border-line bg-paper-50 p-4">
      <div className="flex items-center justify-between mb-2">
        <Tag>{post.angle}</Tag>
        <span className={clsx('text-[11px] tabular-nums', countClass)}>
          {body.length} chars
          <span className="text-ink-300 mx-1">/</span>
          <span className="text-ink-500">{limits.min} to {limits.max}</span>
        </span>
      </div>
      <Textarea
        name={`post-${post.postId}`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onBlur={onBlur}
        autoSize
        rows={5}
        className="bg-paper-50"
      />
      <div className="mt-1 h-1 rounded-full bg-paper-200 overflow-hidden">
        <div
          className={clsx(
            'h-full transition-all',
            body.length > limits.max ? 'bg-amber-500' : 'bg-accent',
          )}
          style={{ width: `${Math.min(100, (body.length / limits.max) * 100)}%` }}
        />
      </div>
      <div className="mt-3 flex items-center justify-between text-[12px]">
        <span className="text-ink-500">
          {linkBehaviour === 'direct' ? 'Direct link' : 'Link in bio'}
        </span>
        <div className="flex items-center gap-1">
          {saving && <Spinner size={10} />}
          <CopyButton value={body} />
          <button
            type="button"
            onClick={onRegen}
            disabled={!!regenJobId}
            className="inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-[12px] font-medium text-ink-500 hover:text-ink-950 hover:bg-paper-100 disabled:opacity-50"
          >
            {regenJobId ? <Spinner size={10} /> : (
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path d="M3 8a5 5 0 1 1 1.5 3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                <path d="M3 4v3h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
            Regenerate
          </button>
        </div>
      </div>
    </div>
  );
}

function ImagePromptCard({
  asset,
  onSaved,
}: {
  asset: Asset;
  onSaved: (a: Asset) => void;
}) {
  const [prompt, setPrompt] = useState(asset.prompt);

  useEffect(() => setPrompt(asset.prompt), [asset.prompt, asset.assetId]);

  const onBlur = async () => {
    if (prompt === asset.prompt) return;
    try {
      const updated = await patchAsset(asset.assetId, { prompt });
      onSaved(updated);
    } catch {
      // ignore
    }
  };

  return (
    <div className="rounded-lg border border-line bg-paper-50 overflow-hidden">
      <div className="h-28 bg-paper-100 flex items-center justify-center border-b border-line">
        <div className="flex flex-col items-center text-ink-300">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
            <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.3" />
            <circle cx="8.5" cy="9.5" r="1.3" stroke="currentColor" strokeWidth="1.3" />
            <path d="M21 16l-5.5-5.5L8 18" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="mt-1 text-[11px]">Image placeholder</span>
        </div>
      </div>
      <div className="p-3">
        <div className="flex items-center justify-between mb-2">
          {asset.placement && <Tag>{asset.placement}</Tag>}
          <CopyButton value={prompt} />
        </div>
        <Textarea
          name={`asset-${asset.assetId}`}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onBlur={onBlur}
          rows={3}
          className="text-[13px]"
        />
      </div>
    </div>
  );
}

function VideoCard({
  asset,
  onSaved,
}: {
  asset: Asset;
  onSaved: (a: Asset) => void;
}) {
  const [caption, setCaption] = useState(asset.caption ?? '');
  const [hook, setHook] = useState(asset.storyboard?.hook ?? '');
  const [beats, setBeats] = useState<string[]>(asset.storyboard?.beats ?? ['', '', '']);
  const [payoff, setPayoff] = useState(asset.storyboard?.payoff ?? '');

  useEffect(() => {
    setCaption(asset.caption ?? '');
    setHook(asset.storyboard?.hook ?? '');
    setBeats(asset.storyboard?.beats ?? ['', '', '']);
    setPayoff(asset.storyboard?.payoff ?? '');
  }, [asset]);

  const save = async () => {
    try {
      const updated = await patchAsset(asset.assetId, {
        caption,
        storyboard: { hook, beats, payoff },
      });
      onSaved(updated);
    } catch {
      // ignore
    }
  };

  return (
    <div className="rounded-lg border border-line bg-paper-50 p-3 space-y-3">
      <div>
        <label className="field-label">Caption</label>
        <Textarea
          name={`caption-${asset.assetId}`}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          onBlur={save}
          rows={2}
          className="text-[13px]"
        />
      </div>

      <div>
        <label className="field-label">Script</label>
        <div className="space-y-1.5">
          <ScriptLine label="Hook" value={hook} onChange={setHook} onBlur={save} />
          {beats.map((b, i) => (
            <ScriptLine
              key={i}
              label={`Beat ${i + 1}`}
              value={b}
              onChange={(v) =>
                setBeats((prev) => prev.map((x, idx) => (idx === i ? v : x)))
              }
              onBlur={save}
            />
          ))}
          <ScriptLine label="Payoff" value={payoff} onChange={setPayoff} onBlur={save} />
        </div>
      </div>

      <div className="pt-1">
        <CopyButton
          value={[
            `Hook: ${hook}`,
            ...beats.map((b, i) => `Beat ${i + 1}: ${b}`),
            `Payoff: ${payoff}`,
            '',
            `Caption: ${caption}`,
          ].join('\n')}
          label="Copy script"
        />
      </div>
    </div>
  );
}

function ScriptLine({
  label,
  value,
  onChange,
  onBlur,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur: () => void;
}) {
  return (
    <div className="grid grid-cols-[64px_1fr] gap-2 items-start">
      <span className="text-[11px] uppercase tracking-wider text-ink-500 pt-2">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        className="input-base h-9 text-[13px]"
      />
    </div>
  );
}
