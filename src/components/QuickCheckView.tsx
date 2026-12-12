import { useState } from 'react';
import { Play, Plus, Trash2, Sparkles, Activity } from 'lucide-react';
import type {
  AssertionConfig,
  HttpMethod,
  KeyValuePair,
  ProbeRequestPayload,
  ProbeResult,
} from '../types/probe';
import { QUICK_PRESETS, type QuickPreset } from '../lib/presets';
import { ProbeResponsePanel } from './ProbeResponsePanel';

const HTTP_METHODS: HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

type RequestTab = 'assertions' | 'headers' | 'params' | 'body' | 'options';

interface QuickCheckViewProps {
  initialDraft?: {
    method: HttpMethod;
    url: string;
    headers: KeyValuePair[];
    queryParams: KeyValuePair[];
    body: string;
    timeoutMs: number;
    followRedirects: boolean;
    assertions: AssertionConfig;
  } | null;
  onProbeComplete?: (result: ProbeResult, payload: ProbeRequestPayload) => void;
  onSaveAsMonitor: (payload: ProbeRequestPayload) => void;
}

export function QuickCheckView({
  initialDraft,
  onProbeComplete,
  onSaveAsMonitor,
}: QuickCheckViewProps) {
  const [method, setMethod] = useState<HttpMethod>(initialDraft?.method || 'GET');
  const [url, setUrl] = useState(
    initialDraft?.url || 'https://api.github.com/zen',
  );
  const [headers, setHeaders] = useState<KeyValuePair[]>(
    initialDraft?.headers || [
      { id: 'h1', key: 'Accept', value: 'application/json', enabled: true },
    ],
  );
  const [queryParams, setQueryParams] = useState<KeyValuePair[]>(
    initialDraft?.queryParams || [],
  );
  const [body, setBody] = useState(initialDraft?.body || '');
  const [timeoutMs, setTimeoutMs] = useState(initialDraft?.timeoutMs || 10000);
  const [followRedirects, setFollowRedirects] = useState(
    initialDraft?.followRedirects ?? true,
  );
  const [assertions, setAssertions] = useState<AssertionConfig>(
    initialDraft?.assertions || {
      expectedStatus: '2xx',
      maxLatencyMs: 2500,
      bodyContains: '',
      jsonPath: '',
      jsonExpectedValue: '',
      checkSsl: true,
    },
  );

  const [requestTab, setRequestTab] = useState<RequestTab>('assertions');
  const [loading, setLoading] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [result, setResult] = useState<ProbeResult | null>(null);

  function buildPayload(): ProbeRequestPayload {
    return {
      url: url.trim(),
      method,
      headers: headers
        .filter((h) => h.enabled && h.key.trim())
        .map((h) => ({ key: h.key.trim(), value: h.value })),
      queryParams: queryParams
        .filter((q) => q.enabled && q.key.trim())
        .map((q) => ({ key: q.key.trim(), value: q.value })),
      body,
      timeoutMs,
      followRedirects,
      assertions,
    };
  }

  async function handleRunCheck(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!url.trim() || loading) return;

    setLoading(true);
    setRequestError(null);
    const payload = buildPayload();

    try {
      const response = await fetch('/api/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || `Server returned ${response.status}`);
      }
      setResult(data as ProbeResult);
      if (onProbeComplete) {
        onProbeComplete(data as ProbeResult, payload);
      }
    } catch (err) {
      setRequestError(
        err instanceof Error ? err.message : 'Failed to execute probe.',
      );
    } finally {
      setLoading(false);
    }
  }

  function applyPreset(preset: QuickPreset) {
    setMethod(preset.method);
    setUrl(preset.url);
    setHeaders(preset.headers);
    setQueryParams(preset.queryParams);
    setBody(preset.body);
    setAssertions(preset.assertions);
    setRequestError(null);
  }

  function addPair(setter: React.Dispatch<React.SetStateAction<KeyValuePair[]>>) {
    setter((prev) => [
      ...prev,
      { id: crypto.randomUUID(), key: '', value: '', enabled: true },
    ]);
  }

  function updatePair(
    setter: React.Dispatch<React.SetStateAction<KeyValuePair[]>>,
    id: string,
    patch: Partial<KeyValuePair>,
  ) {
    setter((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function removePair(
    setter: React.Dispatch<React.SetStateAction<KeyValuePair[]>>,
    id: string,
  ) {
    setter((prev) => prev.filter((p) => p.id !== id));
  }

  function handleFormatJsonBody() {
    try {
      const parsed = JSON.parse(body);
      setBody(JSON.stringify(parsed, null, 2));
    } catch {
      // Leave as-is if not JSON
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Quick Presets */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Quick Endpoint Check
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Verify any public URL or REST API with real server-side HTTP, TLS, and payload assertions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
            Test Presets:
          </span>
          {QUICK_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              title={preset.description}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Request Builder Card */}
      <form
        onSubmit={handleRunCheck}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
      >
        {/* URL Bar */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <select
            aria-label="HTTP Method"
            value={method}
            onChange={(e) => setMethod(e.target.value as HttpMethod)}
            className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 shrink-0"
          >
            {HTTP_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <input
            type="text"
            aria-label="Target URL"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://api.example.com/v1/health"
            className="h-10 flex-1 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-0"
          />

          <button
            type="submit"
            disabled={loading || !url.trim()}
            className="h-10 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4" />
            {loading ? 'Checking...' : 'Run Check'}
          </button>
        </div>

        {/* Config Tabs */}
        <div className="px-4 pt-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-6 overflow-x-auto bg-slate-50/50 dark:bg-slate-900/50">
          {(
            [
              { id: 'assertions', label: 'Assertions' },
              {
                id: 'headers',
                label: `Headers (${headers.filter((h) => h.enabled && h.key).length})`,
              },
              {
                id: 'params',
                label: `Query Params (${queryParams.filter((q) => q.enabled && q.key).length})`,
              },
              { id: 'body', label: 'Request Body' },
              { id: 'options', label: 'Options' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRequestTab(tab.id)}
              className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                requestTab === tab.id
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Config Body */}
        <div className="p-4">
          {requestTab === 'assertions' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Expected HTTP Status
                </label>
                <input
                  type="text"
                  value={assertions.expectedStatus}
                  onChange={(e) =>
                    setAssertions((a) => ({ ...a, expectedStatus: e.target.value }))
                  }
                  placeholder="2xx, 200, or 200,204"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Max Latency Threshold (ms)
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
                  placeholder="2500"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Response Body Contains
                </label>
                <input
                  type="text"
                  value={assertions.bodyContains}
                  onChange={(e) =>
                    setAssertions((a) => ({ ...a, bodyContains: e.target.value }))
                  }
                  placeholder='e.g. "ok" or status string'
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  JSON Path (Dot Notation)
                </label>
                <input
                  type="text"
                  value={assertions.jsonPath}
                  onChange={(e) =>
                    setAssertions((a) => ({ ...a, jsonPath: e.target.value }))
                  }
                  placeholder="e.g. data.status or items.0.id"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Expected JSON Value (Optional)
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
                  placeholder="Leave blank to check key exists"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assertions.checkSsl}
                    onChange={(e) =>
                      setAssertions((a) => ({ ...a, checkSsl: e.target.checked }))
                    }
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  Verify TLS/SSL Certificate Validity
                </label>
              </div>
            </div>
          )}

          {requestTab === 'headers' && (
            <div className="space-y-2.5">
              {headers.map((h) => (
                <div key={h.id} className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={h.enabled}
                    onChange={(e) =>
                      updatePair(setHeaders, h.id, { enabled: e.target.checked })
                    }
                    aria-label="Enable header"
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                  />
                  <input
                    type="text"
                    value={h.key}
                    onChange={(e) =>
                      updatePair(setHeaders, h.id, { key: e.target.value })
                    }
                    placeholder="Header name (e.g. Authorization)"
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={h.value}
                    onChange={(e) =>
                      updatePair(setHeaders, h.id, { value: e.target.value })
                    }
                    placeholder="Value"
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => removePair(setHeaders, h.id)}
                    aria-label="Remove header"
                    className="p-2 text-slate-400 hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => addPair(setHeaders)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-md transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Header
              </button>
            </div>
          )}

          {requestTab === 'params' && (
            <div className="space-y-2.5">
              {queryParams.map((q) => (
                <div key={q.id} className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={q.enabled}
                    onChange={(e) =>
                      updatePair(setQueryParams, q.id, { enabled: e.target.checked })
                    }
                    aria-label="Enable parameter"
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                  />
                  <input
                    type="text"
                    value={q.key}
                    onChange={(e) =>
                      updatePair(setQueryParams, q.id, { key: e.target.value })
                    }
                    placeholder="Parameter key"
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={q.value}
                    onChange={(e) =>
                      updatePair(setQueryParams, q.id, { value: e.target.value })
                    }
                    placeholder="Value"
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => removePair(setQueryParams, q.id)}
                    aria-label="Remove parameter"
                    className="p-2 text-slate-400 hover:text-red-600 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => addPair(setQueryParams)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-md transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Query Parameter
              </button>
            </div>
          )}

          {requestTab === 'body' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {method === 'GET' || method === 'HEAD'
                    ? `Request bodies are omitted for ${method} requests.`
                    : 'Send JSON or plain text payload with your request.'}
                </span>
                <button
                  type="button"
                  onClick={handleFormatJsonBody}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Format JSON
                </button>
              </div>
              <textarea
                rows={5}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                disabled={method === 'GET' || method === 'HEAD'}
                placeholder='{"key": "value"}'
                className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          {requestTab === 'options' && (
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Timeout (ms)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={25000}
                  step={500}
                  value={timeoutMs}
                  onChange={(e) => setTimeoutMs(Number(e.target.value) || 10000)}
                  className="w-36 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <label className="inline-flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer pt-5">
                <input
                  type="checkbox"
                  checked={followRedirects}
                  onChange={(e) => setFollowRedirects(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600"
                />
                Follow HTTP Redirects (up to 8 hops)
              </label>
            </div>
          )}
        </div>
      </form>

      {/* Request Error */}
      {requestError && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300">
          {requestError}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 animate-pulse">
          <div className="flex items-center justify-between">
            <div className="h-5 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
            <div className="h-8 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
          </div>
          <div className="grid grid-cols-3 lg:grid-cols-6 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-12 bg-slate-100 dark:bg-slate-800/80 rounded" />
            ))}
          </div>
          <div className="h-32 bg-slate-100 dark:bg-slate-800/60 rounded" />
        </div>
      )}

      {/* Response Panel */}
      {!loading && result && (
        <ProbeResponsePanel
          result={result}
          onSaveAsMonitor={() => onSaveAsMonitor(buildPayload())}
        />
      )}

      {/* Empty Initial State */}
      {!loading && !result && !requestError && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <Activity className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Ready to verify an endpoint
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Enter any URL or API endpoint above and click Run Check to inspect HTTP status, DNS &amp; TLS timing, response headers, and JSON assertions.
          </p>
        </div>
      )}
    </div>
  );
}
