import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { HealthStatus } from '../types/probe';

export function StatusLabel({
  status,
  compact = false,
}: {
  status: HealthStatus | 'pending';
  compact?: boolean;
}) {
  if (status === 'healthy') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'Healthy' : 'Healthy'}</span>
      </span>
    );
  }
  if (status === 'degraded') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span>Degraded</span>
      </span>
    );
  }
  if (status === 'down') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap shrink-0">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Down</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>Pending</span>
    </span>
  );
}

export function MethodTag({ method }: { method: string }) {
  const colorMap: Record<string, string> = {
    GET: 'text-blue-700 dark:text-blue-400',
    POST: 'text-emerald-700 dark:text-emerald-400',
    PUT: 'text-amber-700 dark:text-amber-400',
    PATCH: 'text-amber-700 dark:text-amber-400',
    DELETE: 'text-red-700 dark:text-red-400',
    HEAD: 'text-slate-600 dark:text-slate-400',
    OPTIONS: 'text-slate-600 dark:text-slate-400',
  };
  return (
    <span
      className={`font-mono text-xs font-semibold tracking-tight whitespace-nowrap shrink-0 ${
        colorMap[method] || 'text-slate-700 dark:text-slate-300'
      }`}
    >
      {method}
    </span>
  );
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  return `${Math.round(ms)} ms`;
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString();
}
