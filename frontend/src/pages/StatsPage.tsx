import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getStats, listWorkspaces, ApiException } from '../lib/api';
import type { Workspace, StatsResponse, StatsRow } from '../lib/types';
import { Card } from '../components/Card';
import { Chip } from '../components/Chip';
import { Spinner } from '../components/Spinner';
import { compactNumber, platformLabels } from '../lib/format';

type Platform = 'all' | 'linkedin' | 'facebook' | 'instagram' | 'tiktok';
type DateRange = '7d' | '30d' | '90d';

const RANGE_LABEL: Record<DateRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

function rangeBounds(r: DateRange): { from: string; to: string } {
  const to = new Date();
  const from = new Date();
  const days = r === '7d' ? 7 : r === '30d' ? 30 : 90;
  from.setDate(to.getDate() - days);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) };
}

export function StatsPage() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState<string>('');
  const [range, setRange] = useState<DateRange>('30d');
  const [platform, setPlatform] = useState<Platform>('all');

  const [data, setData] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await listWorkspaces(false);
        setWorkspaces(res.items);
      } catch {
        // ignore
      }
    })();
  }, []);

  const loadStats = async () => {
    setLoading(true);
    setError(null);
    const { from, to } = rangeBounds(range);
    try {
      const res = await getStats({
        workspaceId: workspaceId || undefined,
        from,
        to,
        platform: platform === 'all' ? undefined : platform,
      });
      setData(res);
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Could not load stats');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, range, platform]);

  const totals = useMemo(() => {
    if (!data) return { views: 0, clicks: 0, ctr: 0, engagement: 0 };
    const views = data.timeseries.reduce((s, p) => s + p.views, 0);
    const clicks = data.timeseries.reduce((s, p) => s + p.clicks, 0);
    const ctr = views > 0 ? clicks / views : 0;
    const engagement =
      data.perPlatform.length > 0
        ? data.perPlatform.reduce((s, r) => s + r.engagementRate, 0) / data.perPlatform.length
        : 0;
    return { views, clicks, ctr, engagement };
  }, [data]);

  return (
    <div className="grid-page py-10">
      <div className="flex items-end justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1
            className="font-display text-ink-950 display-tight"
            style={{ fontSize: 32, fontWeight: 600, lineHeight: 1.1 }}
          >
            Stats
          </h1>
          <p className="mt-1.5 text-sm text-ink-500">Views, clicks and engagement across your content.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-paper-100 border border-line text-[12px] text-ink-500">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
          Dummy data. Real integrations land in v1.1.
        </span>
      </div>

      <Card className="mb-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <FilterGroup label="Workspace">
            <select
              value={workspaceId}
              onChange={(e) => setWorkspaceId(e.target.value)}
              className="input-base h-9 text-[13px] min-w-[180px]"
            >
              <option value="">All workspaces</option>
              {workspaces.map((w) => (
                <option key={w.workspaceId} value={w.workspaceId}>{w.name}</option>
              ))}
            </select>
          </FilterGroup>

          <FilterGroup label="Date range">
            <div className="flex gap-1.5">
              {(['7d', '30d', '90d'] as DateRange[]).map((r) => (
                <Chip key={r} active={range === r} onClick={() => setRange(r)}>
                  {RANGE_LABEL[r]}
                </Chip>
              ))}
            </div>
          </FilterGroup>

          <FilterGroup label="Platform">
            <div className="flex flex-wrap gap-1.5">
              <Chip active={platform === 'all'} onClick={() => setPlatform('all')}>All</Chip>
              {(['linkedin', 'facebook', 'instagram', 'tiktok'] as const).map((p) => (
                <Chip key={p} active={platform === p} onClick={() => setPlatform(p)}>
                  {platformLabels[p]}
                </Chip>
              ))}
            </div>
          </FilterGroup>
        </div>
      </Card>

      {loading && (
        <div className="py-20 flex justify-center">
          <Spinner size={16} label="Loading stats" />
        </div>
      )}

      {!loading && error && (
        <Card>
          <p className="text-sm text-amber-700">{error}</p>
        </Card>
      )}

      {!loading && !error && data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <Stat label="Views" value={compactNumber(totals.views)} />
            <Stat label="Clicks to site" value={compactNumber(totals.clicks)} />
            <Stat label="CTR" value={`${(totals.ctr * 100).toFixed(2)}%`} />
            <Stat label="Engagement" value={`${(totals.engagement * 100).toFixed(1)}%`} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
            <Card className="lg:col-span-2">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-base text-ink-950 display-tight">Views and clicks over time</h3>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.timeseries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="#E5E2D8" strokeDasharray="2 4" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11, fill: '#5A6470' }}
                      axisLine={{ stroke: '#E5E2D8' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#5A6470' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={compactNumber}
                    />
                    <Tooltip
                      contentStyle={{
                        background: '#FAFAF7',
                        border: '1px solid #E5E2D8',
                        borderRadius: 10,
                        fontSize: 12,
                      }}
                      labelStyle={{ color: '#0B0F14' }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="views" stroke="#0B0F14" strokeWidth={1.5} dot={false} />
                    <Line type="monotone" dataKey="clicks" stroke="#3498DB" strokeWidth={1.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <h3 className="font-display text-base text-ink-950 display-tight mb-4">By platform</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.perPlatform}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#E5E2D8" strokeDasharray="2 4" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5A6470' }} axisLine={{ stroke: '#E5E2D8' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#5A6470' }} axisLine={false} tickLine={false} tickFormatter={compactNumber} />
                    <Tooltip
                      contentStyle={{
                        background: '#FAFAF7',
                        border: '1px solid #E5E2D8',
                        borderRadius: 10,
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="views" fill="#3498DB" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <StatsTable title="Top packages" rows={data.perPackage.slice(0, 8)} />
            <StatsTable title="Top variants" rows={data.perVariant.slice(0, 8)} />
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <div className="text-[11px] uppercase tracking-wider text-ink-500">{label}</div>
      <div className="mt-2 font-display text-2xl text-ink-950 display-tight tabular-nums">{value}</div>
    </Card>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="field-label mb-2">{label}</div>
      <div>{children}</div>
    </div>
  );
}

function StatsTable({ title, rows }: { title: string; rows: StatsRow[] }) {
  return (
    <Card padded={false}>
      <div className="px-5 py-4 border-b border-line">
        <h3 className="font-display text-base text-ink-950 display-tight">{title}</h3>
      </div>
      {rows.length === 0 ? (
        <div className="p-8 text-center text-sm text-ink-500">No rows in the selected window.</div>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-ink-500 border-b border-line">
              <th className="px-5 py-2.5 font-medium">Label</th>
              <th className="px-5 py-2.5 font-medium text-right">Views</th>
              <th className="px-5 py-2.5 font-medium text-right">Clicks</th>
              <th className="px-5 py-2.5 font-medium text-right">CTR</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-line last:border-0 hover:bg-paper-50/60">
                <td className="px-5 py-2.5 text-ink-950 truncate max-w-[280px]">{r.label}</td>
                <td className="px-5 py-2.5 text-right tabular-nums">{compactNumber(r.views)}</td>
                <td className="px-5 py-2.5 text-right tabular-nums">{compactNumber(r.clicksToDestination)}</td>
                <td className="px-5 py-2.5 text-right tabular-nums text-ink-500">
                  {(r.ctr * 100).toFixed(2)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
