import { useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { ProbeResult } from '../types/probe';
import { formatBytes, formatLatency, StatusLabel } from './StatusIndicator';

type InspectorTab = 'assertions' | 'body' | 'headers' | 'network';

interface ProbeResponsePanelProps {
  result: ProbeResult;
  onSaveAsMonitor?: () => void;
}

export function ProbeResponsePanel({
  result,
  onSaveAsMonitor,
}: ProbeResponsePanelProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('assertions');
  const [copiedBody, setCopiedBody] = useState(false);

  const headerEntries = Object.entries(result.headers || {});
  const passedCount = result.assertions.filter((a) => a.passed).length;

  const totalForBar = Math.max(result.timings.totalMs, 1);
  const dnsPct = Math.min(100, Math.round((result.timings.dnsMs / totalForBar) * 100));
  const tlsPct = Math.min(
    100 - dnsPct,
    Math.round((result.timings.connectMs / totalForBar) * 100),
  );
  const ttfbRemainder = Math.max(0, result.timings.ttfbMs - result.timings.dnsMs);
  const waitPct = Math.min(
    100 - dnsPct - tlsPct,
    Math.round((ttfbRemainder / totalForBar) * 100),
  );
  const downloadPct = Math.max(0, 100 - dnsPct - tlsPct - waitPct);

  async function handleCopyBody() {
    if (!result.bodyPreview) return;
    try {
      await navigator.clipboard.writeText(result.bodyPreview);
      setCopiedBody(true);
      setTimeout(() => setCopiedBody(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Top Diagnostic Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <StatusLabel status={result.healthStatus} />
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              /
            </span>
            <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {result.status !== null
                ? `${result.status} ${result.statusText}`
                : result.statusText || 'Connection Failed'}
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {passedCount}/{result.assertions.length} assertions passed
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
            <span className="font-mono truncate">{result.finalUrl || result.url}</span>
            {result.finalUrl && (
              <a
                href={result.finalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 shrink-0"
                title="Open URL in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        {onSaveAsMonitor && (
          <button
            type="button"
            onClick={onSaveAsMonitor}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            Save as Monitor
          </button>
        )}
      </div>

      {/* Error Banner if request failed */}
      {result.error && (
        <div className="px-5 py-3 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900/60 flex items-start gap-2.5 text-sm text-red-800 dark:text-red-300">
          <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <span className="font-medium">Diagnostic Error: </span>
            <span className="break-words">{result.error}</span>
          </div>
        </div>
      )}

      {/* Network Timing Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Time</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {formatLatency(result.timings.totalMs)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">TTFB</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {formatLatency(result.timings.ttfbMs)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">DNS Lookup</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {formatLatency(result.timings.dnsMs)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">TLS Handshake</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {result.ssl ? formatLatency(result.timings.connectMs) : 'N/A'}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">Payload Size</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {formatBytes(result.contentLengthBytes)}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">SSL Expiry</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
            {result.ssl
              ? result.ssl.valid
                ? `${result.ssl.daysRemaining}d`
                : 'Invalid'
              : 'Plain HTTP'}
          </div>
        </div>
      </div>

      {/* Timing Waterfall Bar */}
      <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-4">
        <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
          Timing Breakdown
        </span>
        <div className="flex-1 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
          {dnsPct > 0 && (
            <div
              className="bg-sky-500 h-full"
              style={{ width: `${dnsPct}%` }}
              title={`DNS: ${result.timings.dnsMs} ms`}
            />
          )}
          {tlsPct > 0 && (
            <div
              className="bg-indigo-500 h-full"
              style={{ width: `${tlsPct}%` }}
              title={`TLS: ${result.timings.connectMs} ms`}
            />
          )}
          {waitPct > 0 && (
            <div
              className="bg-blue-600 h-full"
              style={{ width: `${waitPct}%` }}
              title={`Server Wait (TTFB): ${result.timings.ttfbMs} ms`}
            />
          )}
          {downloadPct > 0 && (
            <div
              className="bg-emerald-500 h-full"
              style={{ width: `${downloadPct}%` }}
              title="Body Transfer"
            />
          )}
        </div>
        <div className="hidden md:flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
          <span>DNS</span>
          <span aria-hidden="true">·</span>
          <span>TLS</span>
          <span aria-hidden="true">·</span>
          <span>TTFB</span>
          <span aria-hidden="true">·</span>
          <span>Transfer</span>
        </div>
      </div>

      {/* Inspector Tabs */}
      <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-6 overflow-x-auto">
        {(
          [
            { id: 'assertions', label: `Assertions (${passedCount}/${result.assertions.length})` },
            { id: 'body', label: result.isJson ? 'Response Body (JSON)' : 'Response Body' },
            { id: 'headers', label: `Headers (${headerEntries.length})` },
            {
              id: 'network',
              label: `Redirects & TLS (${result.redirectChain.length})`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`pb-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="p-5">
        {activeTab === 'assertions' && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {result.assertions.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                No assertions configured for this check.
              </p>
            ) : (
              result.assertions.map((item) => (
                <div
                  key={item.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : item.severity === 'warning' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                    )}
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">
                      Expected: <span className="text-slate-700 dark:text-slate-300">{item.expected}</span>
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      |
                    </span>
                    <span
                      className={
                        item.passed
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : item.severity === 'warning'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-700 dark:text-red-400'
                      }
                    >
                      Actual: {item.actual}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'body' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                {result.contentType || 'No Content-Type header'}
              </div>
              {result.bodyPreview && (
                <button
                  type="button"
                  onClick={handleCopyBody}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedBody ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedBody ? 'Copied' : 'Copy Body'}
                </button>
              )}
            </div>
            {result.bodyPreview ? (
              <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-96 leading-relaxed">
                {result.bodyPreview}
              </pre>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                Empty response body returned by server.
              </p>
            )}
          </div>
        )}

        {activeTab === 'headers' && (
          <div>
            {headerEntries.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                No response headers received.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 w-1/3">Header</th>
                      <th className="py-2">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs font-mono">
                    {headerEntries.map(([key, val]) => (
                      <tr key={key}>
                        <td className="py-2 pr-4 font-medium text-slate-700 dark:text-slate-300 align-top">
                          {key}
                        </td>
                        <td className="py-2 text-slate-600 dark:text-slate-400 break-all">
                          {val}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'network' && (
          <div className="space-y-6">
            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
                TLS / SSL Certificate
              </h4>
              {result.ssl ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Status</div>
                    <div className="mt-1 flex items-center gap-1.5 text-sm font-medium">
                      {result.ssl.valid ? (
                        <>
                          <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Trusted ({result.ssl.protocol})
                          </span>
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                          <span className="text-red-700 dark:text-red-400">
                            {result.ssl.error || 'Untrusted'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Subject</div>
                    <div className="mt-1 font-mono text-xs text-slate-900 dark:text-slate-100 truncate">
                      {result.ssl.subject}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Issuer</div>
                    <div className="mt-1 font-mono text-xs text-slate-900 dark:text-slate-100 truncate">
                      {result.ssl.issuer}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Validity</div>
                    <div className="mt-1 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100">
                      {result.ssl.daysRemaining} days left
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Not an HTTPS endpoint — no TLS certificate negotiated.
                </p>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
                Redirect Trace
              </h4>
              {result.redirectChain.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Direct response with 0 redirects.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {result.redirectChain.map((hop, idx) => (
                    <div
                      key={`${hop.url}-${idx}`}
                      className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs font-mono"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-slate-400 tabular-nums shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="font-semibold text-amber-700 dark:text-amber-400 shrink-0">
                          {hop.status}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300 truncate">
                          {hop.url}
                        </span>
                      </div>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {Math.round(hop.durationMs)} ms
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
