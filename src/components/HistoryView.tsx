import { useMemo, useState } from 'react';
import { Download, History, Search, Trash2 } from 'lucide-react';
import type { CheckRunRecord, HealthStatus } from '../types/probe';
import { formatLatency, MethodTag, StatusLabel } from './StatusIndicator';

interface HistoryViewProps {
  runs: CheckRunRecord[];
  onDeleteRun: (runId: string) => void;
}

export function HistoryView({ runs, onDeleteRun }: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | HealthStatus>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return runs.filter((r) => {
      if (filter !== 'all' && r.healthStatus !== filter) return false;
      if (q) {
        return (
          r.monitorName.toLowerCase().includes(q) ||
          r.url.toLowerCase().includes(q) ||
          (r.error || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [runs, search, filter]);

  function handleExportCsv() {
    if (filtered.length === 0) return;
    const header = [
      'Checked At',
      'Monitor',
      'Method',
      'URL',
      'Health',
      'HTTP Status',
      'Latency (ms)',
      'Assertions',
      'Error',
    ].join(',');
    const rows = filtered.map((r) =>
      [
        r.checkedAt,
        `"${r.monitorName.replace(/"/g, '""')}"`,
        r.method,
        `"${r.url.replace(/"/g, '""')}"`,
        r.healthStatus,
        r.status ?? '',
        Math.round(r.totalMs),
        `${r.assertionsPassed}/${r.assertionsTotal}`,
        `"${(r.error || '').replace(/"/g, '""')}"`,
      ].join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `probedeck-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Check History
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Audit log of recent endpoint checks, HTTP status responses, latency measurements, and assertion outcomes.
          </p>
        </div>

        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search check logs..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(
            [
              { id: 'all', label: 'All Runs' },
              { id: 'healthy', label: 'Healthy' },
              { id: 'degraded', label: 'Degraded' },
              { id: 'down', label: 'Down' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === f.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {runs.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2.5">
          <History className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No check runs recorded yet
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Run a Quick Check or test any Monitor to record latency, HTTP status, and diagnostic results here.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-5 pr-4">Timestamp</th>
                  <th className="py-3 px-4">Endpoint</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Health</th>
                  <th className="py-3 px-4 text-right">HTTP</th>
                  <th className="py-3 px-4 text-right">Latency</th>
                  <th className="py-3 px-4 text-right">Assertions</th>
                  <th className="py-3 pl-4 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                    >
                      No check runs match your filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((run) => (
                    <tr key={run.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 pl-5 pr-4 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(run.checkedAt).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {run.monitorName}
                        </div>
                        <div className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                          {run.error ? run.error : run.url}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <MethodTag method={run.method} />
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel status={run.healthStatus} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {run.status ?? run.statusText ?? '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {formatLatency(run.totalMs)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {run.assertionsPassed}/{run.assertionsTotal}
                      </td>
                      <td className="py-3 pl-4 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteRun(run.id)}
                          title="Delete record"
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
