import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  AssertionConfig,
  HttpMethod,
  KeyValuePair,
  MonitorEndpoint,
  ProbeRequestPayload,
} from '../types/probe';

const HTTP_METHODS: HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

interface MonitorModalProps {
  existingMonitor?: MonitorEndpoint | null;
  initialPayload?: ProbeRequestPayload | null;
  onClose: () => void;
  onSave: (data: {
    id?: string;
    name: string;
    group: string;
    url: string;
    method: HttpMethod;
    headers: KeyValuePair[];
    queryParams: KeyValuePair[];
    body: string;
    timeoutMs: number;
    followRedirects: boolean;
    assertions: AssertionConfig;
  }) => Promise<void> | void;
}

export function MonitorModal({
  existingMonitor,
  initialPayload,
  onClose,
  onSave,
}: MonitorModalProps) {
  const [name, setName] = useState(() => {
    if (existingMonitor) return existingMonitor.name;
    if (initialPayload?.url) {
      try {
        const parsed = new URL(initialPayload.url);
        return `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`.slice(0, 80);
      } catch {
        return 'New Endpoint';
      }
    }
    return '';
  });
  const [group, setGroup] = useState(existingMonitor?.group || 'Core API');
  const [method, setMethod] = useState<HttpMethod>(
    existingMonitor?.method || initialPayload?.method || 'GET',
  );
  const [url, setUrl] = useState(
    existingMonitor?.url || initialPayload?.url || '',
  );
  const [headers, setHeaders] = useState<KeyValuePair[]>(() => {
    if (existingMonitor) return existingMonitor.headers;
    if (initialPayload?.headers) {
      return initialPayload.headers.map((h, i) => ({
        id: `h-${i}-${Date.now()}`,
        key: h.key,
        value: h.value,
        enabled: true,
      }));
    }
    return [];
  });
  const [queryParams, setQueryParams] = useState<KeyValuePair[]>(() => {
    if (existingMonitor) return existingMonitor.queryParams;
    if (initialPayload?.queryParams) {
      return initialPayload.queryParams.map((q, i) => ({
        id: `q-${i}-${Date.now()}`,
        key: q.key,
        value: q.value,
        enabled: true,
      }));
    }
    return [];
  });
  const [body, setBody] = useState(
    existingMonitor?.body || initialPayload?.body || '',
  );
  const [timeoutMs, setTimeoutMs] = useState(
    existingMonitor?.timeoutMs || initialPayload?.timeoutMs || 10000,
  );
  const [followRedirects, setFollowRedirects] = useState(
    existingMonitor?.followRedirects ?? initialPayload?.followRedirects ?? true,
  );
  const [assertions, setAssertions] = useState<AssertionConfig>(
    existingMonitor?.assertions ||
      initialPayload?.assertions || {
        expectedStatus: '2xx',
        maxLatencyMs: 2500,
        bodyContains: '',
        jsonPath: '',
        jsonExpectedValue: '',
        checkSsl: true,
      },
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Monitor name is required.');
      return;
    }
    if (!url.trim()) {
      setError('Endpoint URL is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        id: existingMonitor?.id,
        name: name.trim(),
        group: group.trim() || 'General',
        url: url.trim(),
        method,
        headers: headers.filter((h) => h.key.trim()),
        queryParams: queryParams.filter((q) => q.key.trim()),
        body,
        timeoutMs: Math.min(25000, Math.max(1000, timeoutMs)),
        followRedirects,
        assertions,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save monitor.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {existingMonitor ? 'Edit Endpoint Monitor' : 'New Endpoint Monitor'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Monitor Name
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Production Auth Health"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Collection / Group
              </label>
              <input
                type="text"
                maxLength={60}
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                placeholder="Core API"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              HTTP Method &amp; URL
            </label>
            <div className="flex items-center gap-2.5">
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as HttpMethod)}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                {HTTP_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                maxLength={2048}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://api.example.com/health"
                className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
              Health Assertions
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Expected Status
                </label>
                <input
                  type="text"
                  value={assertions.expectedStatus}
                  onChange={(e) =>
                    setAssertions((a) => ({ ...a, expectedStatus: e.target.value }))
                  }
                  placeholder="2xx or 200"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Max Latency (ms)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60000}
                  value={assertions.maxLatencyMs ?? ''}
                  onChange={(e) =>
                    setAssertions((a) => ({
                      ...a,
                      maxLatencyMs: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Body Contains
                </label>
                <input
                  type="text"
                  value={assertions.bodyContains}
                  onChange={(e) =>
                    setAssertions((a) => ({ ...a, bodyContains: e.target.value }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  JSON Path (e.g. status)
                </label>
                <input
                  type="text"
                  value={assertions.jsonPath}
                  onChange={(e) =>
                    setAssertions((a) => ({ ...a, jsonPath: e.target.value }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Expected JSON Value
                </label>
                <input
                  type="text"
                  value={assertions.jsonExpectedValue}
                  onChange={(e) =>
                    setAssertions((a) => ({
                      ...a,
                      jsonExpectedValue: e.target.value,
                    }))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  Timeout (ms)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={25000}
                  value={timeoutMs}
                  onChange={(e) => setTimeoutMs(Number(e.target.value) || 10000)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 mt-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assertions.checkSsl}
                  onChange={(e) =>
                    setAssertions((a) => ({ ...a, checkSsl: e.target.checked }))
                  }
                  className="w-4 h-4 rounded border-slate-300 text-blue-600"
                />
                Verify TLS/SSL Certificate
              </label>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={followRedirects}
                  onChange={(e) => setFollowRedirects(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600"
                />
                Follow Redirects
              </label>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Headers ({headers.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setHeaders((prev) => [
                    ...prev,
                    { id: crypto.randomUUID(), key: '', value: '', enabled: true },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400"
              >
                <Plus className="w-3.5 h-3.5" /> Add Header
              </button>
            </div>
            {headers.map((h) => (
              <div key={h.id} className="flex items-center gap-2">
                <input
                  type="text"
                  value={h.key}
                  onChange={(e) =>
                    setHeaders((prev) =>
                      prev.map((x) => (x.id === h.id ? { ...x, key: e.target.value } : x)),
                    )
                  }
                  placeholder="Header Key"
                  className="flex-1 h-8 px-2.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={h.value}
                  onChange={(e) =>
                    setHeaders((prev) =>
                      prev.map((x) => (x.id === h.id ? { ...x, value: e.target.value } : x)),
                    )
                  }
                  placeholder="Value"
                  className="flex-1 h-8 px-2.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() =>
                    setHeaders((prev) => prev.filter((x) => x.id !== h.id))
                  }
                  className="p-1.5 text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {method !== 'GET' && method !== 'HEAD' && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Request Body
              </label>
              <textarea
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder='{"check": "ok"}'
                className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? 'Saving...' : existingMonitor ? 'Save Changes' : 'Create Monitor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
