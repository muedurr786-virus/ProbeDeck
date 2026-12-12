import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Edit3,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CheckRunRecord,
  HealthStatus,
  MonitorEndpoint,
  ProbeResult,
} from '../types/probe';
import {
  formatLatency,
  formatRelativeTime,
  MethodTag,
  StatusLabel,
} from './StatusIndicator';
import { ProbeResponsePanel } from './ProbeResponsePanel';

interface MonitorsViewProps {
  monitors: MonitorEndpoint[];
  checkRuns: CheckRunRecord[];
  latestResultsByMonitor: Record<string, ProbeResult>;
  loadingMonitors: boolean;
  checkingIds: Record<string, boolean>;
  batchRunning: boolean;
  onCheckMonitor: (monitor: MonitorEndpoint) => void;
  onRunAll: () => void;
  onEditMonitor: (monitor: MonitorEndpoint) => void;
  onDeleteMonitor: (monitorId: string) => void;
  onNewMonitor: () => void;
  onLoadStarters: () => void;
  onOpenInQuickCheck: (monitor: MonitorEndpoint) => void;
}

export function MonitorsView({
  monitors,
  checkRuns,
  latestResultsByMonitor,
  loadingMonitors,
  checkingIds,
  batchRunning,
  onCheckMonitor,
  onRunAll,
  onEditMonitor,
  onDeleteMonitor,
  onNewMonitor,
  onLoadStarters,
  onOpenInQuickCheck,
}: MonitorsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | HealthStatus | 'pending'>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const groups = useMemo(() => {
    const set = new Set<string>();
    monitors.forEach((m) => set.add(m.group || 'General'));
    return Array.from(set).sort();
  }, [monitors]);

  const filteredMonitors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monitors.filter((m) => {
      if (statusFilter !== 'all' && m.lastStatus !== statusFilter) return false;
      if (groupFilter !== 'all' && (m.group || 'General') !== groupFilter) return false;
      if (q) {
        return (
          m.name.toLowerCase().includes(q) ||
          m.url.toLowerCase().includes(q) ||
          m.group.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [monitors, search, statusFilter, groupFilter]);

  const stats = useMemo(() => {
    const total = monitors.length;
    const healthy = monitors.filter((m) => m.lastStatus === 'healthy').length;
    const issues = monitors.filter(
      (m) => m.lastStatus === 'degraded' || m.lastStatus === 'down',
    ).length;
    const withLatency = monitors.filter((m) => typeof m.lastLatencyMs === 'number');
    const avgLatency = withLatency.length
      ? Math.round(
          withLatency.reduce((sum, m) => sum + (m.lastLatencyMs || 0), 0) /
            withLatency.length,
        )
      : null;
    return { total, healthy, issues, avgLatency };
  }, [monitors]);

  const selectedMonitor = useMemo(
    () => monitors.find((m) => m.id === selectedId) || null,
    [monitors, selectedId],
  );

  const selectedMonitorRuns = useMemo(() => {
    if (!selectedMonitor) return [];
    return checkRuns
      .filter((r) => r.monitorId === selectedMonitor.id)
      .slice(0, 20);
  }, [checkRuns, selectedMonitor]);

  const selectedLatestResult = selectedMonitor
    ? latestResultsByMonitor[selectedMonitor.id]
    : undefined;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Endpoint Monitors
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Track availability, HTTP status codes, SSL validity, and latency across your URLs and APIs.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={batchRunning || monitors.length === 0}
            onClick={onRunAll}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${batchRunning ? 'animate-spin' : ''}`} />
            {batchRunning ? 'Checking All...' : 'Check All Now'}
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Saved Endpoints</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {stats.total}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Healthy</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {stats.healthy}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Degraded / Down</div>
          <div
            className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
              stats.issues > 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {stats.issues}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Average Latency</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {formatLatency(stats.avgLatency)}
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by name, URL, or group..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            aria-label="Filter by collection"
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            <option value="all">All Collections</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>

        {/* Segmented Filter Control */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'healthy', label: 'Healthy' },
              { id: 'degraded', label: 'Degraded' },
              { id: 'down', label: 'Down' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === f.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Loading Skeleton */}
      {loadingMonitors && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 animate-pulse">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-14 px-5 flex items-center justify-between">
              <div className="h-4 w-64 bg-slate-200 dark:bg-slate-800 rounded" />
              <div className="h-4 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loadingMonitors && monitors.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
          <Server className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              No saved endpoint monitors yet
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Add your production URLs and API endpoints to run recurring checks, or load sample public endpoints to test immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNewMonitor}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add First Endpoint
            </button>
            <button
              type="button"
              onClick={onLoadStarters}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Load Sample Endpoints
            </button>
          </div>
        </div>
      )}

      {/* Data Table */}
      {!loadingMonitors && monitors.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-5 pr-4">Endpoint</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">HTTP</th>
                  <th className="py-3 px-4 text-right">Latency</th>
                  <th className="py-3 px-4 text-right">Pass Rate</th>
                  <th className="py-3 px-4">Last Checked</th>
                  <th className="py-3 pl-4 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredMonitors.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No monitors match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredMonitors.map((monitor) => {
                    const isChecking = Boolean(checkingIds[monitor.id]);
                    const isSelected = selectedId === monitor.id;
                    const passRate =
                      monitor.totalChecks > 0
                        ? Math.round((monitor.passedChecks / monitor.totalChecks) * 100)
                        : null;

                    return (
                      <tr
                        key={monitor.id}
                        onClick={() =>
                          setSelectedId((prev) =>
                            prev === monitor.id ? null : monitor.id,
                          )
                        }
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/60 dark:bg-blue-950/20'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3 pl-5 pr-4 max-w-xs">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {monitor.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                            {monitor.group} · {monitor.url}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <MethodTag method={monitor.method} />
                        </td>
                        <td className="py-3 px-4">
                          <StatusLabel status={monitor.lastStatus} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {monitor.lastHttpCode ?? '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {formatLatency(monitor.lastLatencyMs)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {passRate !== null ? `${passRate}%` : '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatRelativeTime(monitor.lastCheckedAt)}
                        </td>
                        <td
                          className="py-3 pl-4 pr-5 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isChecking}
                              onClick={() => onCheckMonitor(monitor)}
                              title="Run check now"
                              className="p-1.5 rounded-md text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 disabled:opacity-40"
                            >
                              <Play className={`w-4 h-4 ${isChecking ? 'animate-pulse' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenInQuickCheck(monitor)}
                              title="Open in Quick Check"
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <ArrowUpRight className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditMonitor(monitor)}
                              title="Edit monitor"
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (selectedId === monitor.id) setSelectedId(null);
                                onDeleteMonitor(monitor.id);
                              }}
                              title="Delete monitor"
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Selected Monitor Diagnostic Drawer / Panel */}
      {selectedMonitor && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {selectedMonitor.name}
                </h2>
                <StatusLabel status={selectedMonitor.lastStatus} />
              </div>
              <p className="font-mono text-xs text-slate-500 dark:text-slate-400 mt-1 break-all">
                {selectedMonitor.method} {selectedMonitor.url}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={Boolean(checkingIds[selectedMonitor.id])}
                onClick={() => onCheckMonitor(selectedMonitor)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                {checkingIds[selectedMonitor.id] ? 'Running...' : 'Run Check'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label="Close details"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Latency History Strip */}
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
              <span>Recent Latency History ({selectedMonitorRuns.length} runs)</span>
              <span className="font-mono tabular-nums">
                {selectedMonitor.passedChecks}/{selectedMonitor.totalChecks} checks passed
              </span>
            </div>
            {selectedMonitorRuns.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No check runs recorded yet for this endpoint. Click Run Check above to inspect live response diagnostics.
              </p>
            ) : (
              <div className="flex items-end gap-1.5 h-16 p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                {selectedMonitorRuns
                  .slice()
                  .reverse()
                  .map((run) => {
                    const maxMs = Math.max(
                      ...selectedMonitorRuns.map((r) => r.totalMs || 1),
                      100,
                    );
                    const pct = Math.max(12, Math.round((run.totalMs / maxMs) * 100));
                    const barColor =
                      run.healthStatus === 'healthy'
                        ? 'bg-emerald-500'
                        : run.healthStatus === 'degraded'
                          ? 'bg-amber-500'
                          : 'bg-red-500';
                    return (
                      <div
                        key={run.id}
                        className="flex-1 flex flex-col justify-end h-full min-w-[8px] max-w-[28px]"
                        title={`${run.healthStatus.toUpperCase()} · ${run.status ?? run.statusText} · ${Math.round(run.totalMs)} ms`}
                      >
                        <div
                          className={`w-full rounded-sm ${barColor} transition-all`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {selectedLatestResult && (
            <ProbeResponsePanel result={selectedLatestResult} />
          )}
        </div>
      )}
    </div>
  );
}
