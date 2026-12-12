import { useState } from 'react';
import { Download, Play, CheckSquare, Square } from 'lucide-react';
import type { MonitorEndpoint, ProbeResult } from '../types/probe';
import { formatLatency, MethodTag, StatusLabel } from './StatusIndicator';

interface BatchRunOutput {
  results: Array<{ monitor: MonitorEndpoint; result: ProbeResult }>;
  summary: {
    total: number;
    healthy: number;
    degraded: number;
    down: number;
    avgLatencyMs: number;
    elapsedMs: number;
  };
  executedAt: string;
}

interface BatchRunnerViewProps {
  monitors: MonitorEndpoint[];
  running: boolean;
  lastBatch: BatchRunOutput | null;
  onExecuteBatch: (selectedMonitors: MonitorEndpoint[]) => void;
}

export function BatchRunnerView({
  monitors,
  running,
  lastBatch,
  onExecuteBatch,
}: BatchRunnerViewProps) {
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

  const effectiveSelected = monitors.filter((m) =>
    Object.keys(selectedIds).length === 0 ? true : Boolean(selectedIds[m.id]),
  );

  function toggleMonitor(id: string) {
    setSelectedIds((prev) => {
      const base =
        Object.keys(prev).length === 0
          ? Object.fromEntries(monitors.map((m) => [m.id, true]))
          : { ...prev };
      base[id] = !base[id];
      return base;
    });
  }

  function selectAll(val: boolean) {
    setSelectedIds(Object.fromEntries(monitors.map((m) => [m.id, val])));
  }

  function handleExportJson() {
    if (!lastBatch) return;
    const blob = new Blob([JSON.stringify(lastBatch, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `probedeck-batch-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportCsv() {
    if (!lastBatch) return;
    const header = [
      'Name',
      'Method',
      'URL',
      'Health',
      'HTTP Status',
      'Latency (ms)',
      'Assertions Passed',
      'Assertions Total',
      'Error',
    ].join(',');
    const rows = lastBatch.results.map(({ monitor, result }) => {
      const passed = result.assertions.filter((a) => a.passed).length;
      return [
        `"${monitor.name.replace(/"/g, '""')}"`,
        monitor.method,
        `"${result.url.replace(/"/g, '""')}"`,
        result.healthStatus,
        result.status ?? '',
        Math.round(result.timings.totalMs),
        passed,
        result.assertions.length,
        `"${(result.error || '').replace(/"/g, '""')}"`,
      ].join(',');
    });
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `probedeck-batch-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Batch Suite Runner
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Execute concurrent health checks across up to 25 saved URLs and APIs and export verification reports.
          </p>
        </div>

        <button
          type="button"
          disabled={running || effectiveSelected.length === 0}
          onClick={() => onExecuteBatch(effectiveSelected.slice(0, 25))}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-4 h-4" />
          {running
            ? 'Running Suite...'
            : `Run ${Math.min(25, effectiveSelected.length)} Selected`}
        </button>
      </div>

      {/* Selection Panel */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-slate-50/70 dark:bg-slate-900/70">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
            Select Endpoints to Verify ({effectiveSelected.length} of {monitors.length})
          </span>
          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => selectAll(true)}
              className="text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={() => selectAll(false)}
              className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:underline whitespace-nowrap"
            >
              Clear
            </button>
          </div>
        </div>

        {monitors.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Add endpoints in Monitors to run batch verification suites.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-64 overflow-y-auto">
            {monitors.map((m) => {
              const checked =
                Object.keys(selectedIds).length === 0 ? true : Boolean(selectedIds[m.id]);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleMonitor(m.id)}
                  className="w-full px-5 py-2.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <MethodTag method={m.method} />
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {m.name}
                    </span>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate hidden sm:inline">
                      {m.url}
                    </span>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                    {m.group}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Batch Report */}
      {lastBatch && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Latest Suite Report
            </h2>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Checked</div>
              <div className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {lastBatch.summary.total}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Healthy</div>
              <div className="font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                {lastBatch.summary.healthy}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Degraded</div>
              <div className="font-mono text-xl font-semibold tabular-nums text-amber-700 dark:text-amber-400 mt-1">
                {lastBatch.summary.degraded}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Down</div>
              <div className="font-mono text-xl font-semibold tabular-nums text-red-700 dark:text-red-400 mt-1">
                {lastBatch.summary.down}
              </div>
            </div>
            <div className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Suite Elapsed</div>
              <div className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {formatLatency(lastBatch.summary.elapsedMs)}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-5 pr-4">Endpoint</th>
                    <th className="py-3 px-4">Result</th>
                    <th className="py-3 px-4 text-right">HTTP</th>
                    <th className="py-3 px-4 text-right">Latency</th>
                    <th className="py-3 px-4 text-right">Assertions</th>
                    <th className="py-3 pl-4 pr-5">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {lastBatch.results.map(({ monitor, result }) => {
                    const passed = result.assertions.filter((a) => a.passed).length;
                    const failedAssertion = result.assertions.find((a) => !a.passed);
                    return (
                      <tr key={monitor.id}>
                        <td className="py-3 pl-5 pr-4 max-w-xs">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {monitor.name}
                          </div>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                            {monitor.method} {monitor.url}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <StatusLabel status={result.healthStatus} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {result.status ?? result.errorCode ?? '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {formatLatency(result.timings.totalMs)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {passed}/{result.assertions.length}
                        </td>
                        <td className="py-3 pl-4 pr-5 text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate">
                          {result.error ||
                            (failedAssertion
                              ? `${failedAssertion.label}: ${failedAssertion.actual}`
                              : 'All assertions passed')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
