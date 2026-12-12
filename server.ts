import 'dotenv/config';
import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import type {
  AssertionConfig,
  AssertionResult,
  HealthStatus,
  HttpMethod,
  ProbeRequestPayload,
  ProbeResult,
  RedirectHop,
  SslInfo,
} from './src/types/probe.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_METHODS = new Set<HttpMethod>([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]);

const FORBIDDEN_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

const FORBIDDEN_REQUEST_HEADERS = new Set([
  'host',
  'content-length',
  'connection',
  'transfer-encoding',
  'upgrade',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
]);

const MAX_RESPONSE_BYTES = 512 * 1024;
const MAX_BODY_PREVIEW_CHARS = 60000;
const MAX_REDIRECTS = 8;

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (net.isIPv6(ip)) {
    const clean = ip.split('%')[0];
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrReservedIpv4(mapped);
    }
    if (clean.startsWith('fe80:') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    if (clean.startsWith('fc') || clean.startsWith('fd')) {
      return true; // unique local fc00::/7
    }
    if (clean.startsWith('ff')) {
      return true; // multicast
    }
    return false;
  }
  return true;
}

async function validateAndResolveTarget(rawUrl: string): Promise<{
  parsedUrl: URL;
  dnsMs: number;
  resolvedAddress: string;
}> {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw new Error('URL is required.');
  }
  if (rawUrl.length > 2048) {
    throw new Error('URL exceeds maximum length of 2048 characters.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format. Include http:// or https://.');
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error(`Unsupported protocol "${parsedUrl.protocol}". Only http:// and https:// are permitted.`);
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new Error('Embedded credentials in URLs are not permitted.');
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  if (
    FORBIDDEN_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local and internal hostnames cannot be probed.');
  }

  const bareHost = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;

  const dnsStart = performance.now();
  if (net.isIP(bareHost)) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new Error('Private, loopback, and link-local IP addresses cannot be probed.');
    }
    return { parsedUrl, dnsMs: 0, resolvedAddress: bareHost };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(bareHost, { all: true });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code || 'DNS_ERROR';
    throw new Error(`DNS resolution failed for ${bareHost} (${code}).`);
  }
  const dnsMs = Math.round((performance.now() - dnsStart) * 10) / 10;

  if (!records || records.length === 0) {
    throw new Error(`No DNS records found for ${bareHost}.`);
  }

  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error(`Blocked resolved IP address in private or reserved range for ${bareHost}.`);
    }
  }

  return { parsedUrl, dnsMs, resolvedAddress: records[0].address };
}

async function inspectSslCertificate(hostname: string, port: number): Promise<{ ssl: SslInfo; tlsMs: number }> {
  const start = performance.now();
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ssl: SslInfo) => {
      if (settled) return;
      settled = true;
      const tlsMs = Math.round((performance.now() - start) * 10) / 10;
      resolve({ ssl, tlsMs });
    };

    const socket = tls.connect(
      {
        host: hostname,
        port,
        servername: hostname,
        rejectUnauthorized: false,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          const authError = socket.authorizationError ? String(socket.authorizationError) : undefined;
          const protocol = socket.getProtocol() || 'TLS';
          const validFrom = cert?.valid_from ? new Date(cert.valid_from).toISOString() : '';
          const validTo = cert?.valid_to ? new Date(cert.valid_to).toISOString() : '';
          const daysRemaining = validTo
            ? Math.floor((new Date(validTo).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
            : 0;
          const subject = cert?.subject?.CN
            ? String(cert.subject.CN)
            : hostname;
          const issuer = cert?.issuer?.O
            ? String(cert.issuer.O)
            : cert?.issuer?.CN
              ? String(cert.issuer.CN)
              : 'Unknown Issuer';

          socket.destroy();
          finish({
            valid: authorized && daysRemaining >= 0,
            subject,
            issuer,
            validFrom,
            validTo,
            daysRemaining,
            protocol,
            error: authorized ? undefined : authError || 'Certificate validation failed',
          });
        } catch (err) {
          socket.destroy();
          finish({
            valid: false,
            subject: hostname,
            issuer: 'Unknown',
            validFrom: '',
            validTo: '',
            daysRemaining: 0,
            protocol: 'TLS',
            error: err instanceof Error ? err.message : 'Unable to read certificate',
          });
        }
      },
    );

    socket.setTimeout(3500, () => {
      socket.destroy();
      finish({
        valid: false,
        subject: hostname,
        issuer: 'Unknown',
        validFrom: '',
        validTo: '',
        daysRemaining: 0,
        protocol: 'TLS',
        error: 'TLS handshake timed out',
      });
    });

    socket.on('error', (err) => {
      socket.destroy();
      finish({
        valid: false,
        subject: hostname,
        issuer: 'Unknown',
        validFrom: '',
        validTo: '',
        daysRemaining: 0,
        protocol: 'TLS',
        error: err.message,
      });
    });
  });
}

function getJsonValueByPath(obj: unknown, dotPath: string): { found: boolean; value: unknown } {
  const parts = dotPath.split('.').map((p) => p.trim()).filter(Boolean);
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined) {
      return { found: false, value: undefined };
    }
    if (Array.isArray(current)) {
      const idx = Number.parseInt(part, 10);
      if (Number.isNaN(idx) || idx < 0 || idx >= current.length) {
        return { found: false, value: undefined };
      }
      current = current[idx];
    } else if (typeof current === 'object') {
      if (!(part in (current as Record<string, unknown>))) {
        return { found: false, value: undefined };
      }
      current = (current as Record<string, unknown>)[part];
    } else {
      return { found: false, value: undefined };
    }
  }
  return { found: true, value: current };
}

function matchesExpectedStatus(actual: number, expectedSpec: string): boolean {
  const spec = (expectedSpec || '2xx').trim().toLowerCase();
  if (spec === 'any') return true;
  if (spec === '2xx') return actual >= 200 && actual < 300;
  if (spec === '3xx') return actual >= 300 && actual < 400;
  if (spec === '4xx') return actual >= 400 && actual < 500;
  if (spec === '5xx') return actual >= 500 && actual < 600;
  const codes = spec
    .split(',')
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => !Number.isNaN(n));
  if (codes.length === 0) return actual >= 200 && actual < 300;
  return codes.includes(actual);
}

async function readLimitedText(response: Response): Promise<{ text: string; bytesRead: number }> {
  if (!response.body) {
    return { text: '', bytesRead: 0 };
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytesRead = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      if (bytesRead + value.byteLength > MAX_RESPONSE_BYTES) {
        const remaining = MAX_RESPONSE_BYTES - bytesRead;
        if (remaining > 0) {
          chunks.push(value.subarray(0, remaining));
          bytesRead += remaining;
        }
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      bytesRead += value.byteLength;
    }
  }

  const merged = new Uint8Array(bytesRead);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  const text = new TextDecoder('utf-8', { fatal: false }).decode(merged);
  return { text, bytesRead };
}

function buildTargetUrlWithParams(rawUrl: string, queryParams: Array<{ key: string; value: string }>): string {
  const parsed = new URL(rawUrl.trim());
  for (const param of queryParams) {
    const k = param.key.trim();
    if (k) {
      parsed.searchParams.append(k, param.value ?? '');
    }
  }
  return parsed.toString();
}

async function executeProbe(rawPayload: Partial<ProbeRequestPayload>): Promise<ProbeResult> {
  const checkedAt = new Date().toISOString();
  const id = crypto.randomUUID();
  const method: HttpMethod = ALLOWED_METHODS.has(rawPayload.method as HttpMethod)
    ? (rawPayload.method as HttpMethod)
    : 'GET';
  const timeoutMs = Math.min(25000, Math.max(1000, Number(rawPayload.timeoutMs) || 10000));
  const followRedirects = rawPayload.followRedirects !== false;
  const assertionsConfig: AssertionConfig = {
    expectedStatus: rawPayload.assertions?.expectedStatus || '2xx',
    maxLatencyMs: rawPayload.assertions?.maxLatencyMs ?? 2500,
    bodyContains: rawPayload.assertions?.bodyContains || '',
    jsonPath: rawPayload.assertions?.jsonPath || '',
    jsonExpectedValue: rawPayload.assertions?.jsonExpectedValue || '',
    checkSsl: rawPayload.assertions?.checkSsl !== false,
  };

  let initialUrlString = typeof rawPayload.url === 'string' ? rawPayload.url.trim() : '';
  if (initialUrlString && !/^https?:\/\//i.test(initialUrlString) && !initialUrlString.includes('://')) {
    initialUrlString = `https://${initialUrlString}`;
  }

  let targetUrl: string;
  try {
    const queryParams = Array.isArray(rawPayload.queryParams) ? rawPayload.queryParams : [];
    targetUrl = buildTargetUrlWithParams(initialUrlString, queryParams);
  } catch {
    return {
      id,
      url: rawPayload.url || '',
      finalUrl: rawPayload.url || '',
      method,
      checkedAt,
      healthStatus: 'down',
      ok: false,
      status: null,
      statusText: 'Invalid URL',
      error: 'Please enter a valid http:// or https:// URL.',
      errorCode: 'INVALID_URL',
      timings: { dnsMs: 0, connectMs: 0, ttfbMs: 0, totalMs: 0 },
      redirectChain: [],
      headers: {},
      contentType: '',
      contentLengthBytes: 0,
      bodyPreview: '',
      isJson: false,
      ssl: null,
      assertions: [],
    };
  }

  const sanitizedHeaders = new Headers();
  sanitizedHeaders.set('user-agent', 'ProbeDeck/1.0 (+Endpoint Health Check)');
  sanitizedHeaders.set('accept', '*/*');

  const inputHeaders = Array.isArray(rawPayload.headers) ? rawPayload.headers.slice(0, 25) : [];
  for (const h of inputHeaders) {
    const key = String(h.key || '').trim();
    if (!key || FORBIDDEN_REQUEST_HEADERS.has(key.toLowerCase())) continue;
    sanitizedHeaders.set(key, String(h.value ?? ''));
  }

  const canHaveBody = method !== 'GET' && method !== 'HEAD';
  const requestBody = canHaveBody && typeof rawPayload.body === 'string' && rawPayload.body.length > 0
    ? rawPayload.body
    : undefined;

  if (requestBody && !sanitizedHeaders.has('content-type')) {
    const trimmed = requestBody.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      sanitizedHeaders.set('content-type', 'application/json');
    } else {
      sanitizedHeaders.set('content-type', 'text/plain; charset=utf-8');
    }
  }

  const redirectChain: RedirectHop[] = [];
  let currentUrl = targetUrl;
  let totalDnsMs = 0;
  let connectMs = 0;
  let sslInfo: SslInfo | null = null;
  const overallStart = performance.now();

  try {
    let finalResponse: Response | null = null;
    let ttfbMs = 0;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const { parsedUrl, dnsMs } = await validateAndResolveTarget(currentUrl);
      if (hop === 0) {
        totalDnsMs = dnsMs;
      }

      // Inspect TLS certificate for the initial or final HTTPS host
      if (parsedUrl.protocol === 'https:' && hop === 0) {
        const port = parsedUrl.port ? Number.parseInt(parsedUrl.port, 10) : 443;
        const tlsCheck = await inspectSslCertificate(parsedUrl.hostname, port);
        sslInfo = tlsCheck.ssl;
        connectMs = tlsCheck.tlsMs;
      }

      const controller = new AbortController();
      const remainingBudget = Math.max(1000, timeoutMs - (performance.now() - overallStart));
      const timer = setTimeout(() => controller.abort(), remainingBudget);

      const hopStart = performance.now();
      let res: Response;
      try {
        res = await fetch(parsedUrl.toString(), {
          method: hop === 0 ? method : 'GET',
          headers: sanitizedHeaders,
          body: hop === 0 ? requestBody : undefined,
          redirect: 'manual',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      const hopDuration = Math.round((performance.now() - hopStart) * 10) / 10;
      if (hop === 0) {
        ttfbMs = hopDuration;
      }

      const isRedirect = res.status >= 300 && res.status < 400 && res.headers.has('location');
      if (isRedirect && followRedirects) {
        if (hop === MAX_REDIRECTS) {
          throw new Error(`Exceeded maximum redirect limit (${MAX_REDIRECTS} hops).`);
        }
        const locationHeader = res.headers.get('location') || '';
        const nextUrl = new URL(locationHeader, parsedUrl).toString();
        redirectChain.push({
          url: parsedUrl.toString(),
          status: res.status,
          durationMs: hopDuration,
        });
        await res.body?.cancel().catch(() => {});
        currentUrl = nextUrl;
        continue;
      }

      finalResponse = res;
      break;
    }

    if (!finalResponse) {
      throw new Error('No HTTP response received.');
    }

    const { text: rawBodyText, bytesRead } = await readLimitedText(finalResponse);
    const totalMs = Math.round((performance.now() - overallStart) * 10) / 10;

    const responseHeaders: Record<string, string> = {};
    finalResponse.headers.forEach((value, key) => {
      responseHeaders[key] = value;
    });

    const contentType = finalResponse.headers.get('content-type') || '';
    const headerLength = Number.parseInt(finalResponse.headers.get('content-length') || '', 10);
    const contentLengthBytes = Number.isNaN(headerLength) ? bytesRead : headerLength;

    let bodyPreview = rawBodyText.slice(0, MAX_BODY_PREVIEW_CHARS);
    let parsedJson: unknown = null;
    let isJson = false;

    if (
      contentType.toLowerCase().includes('json') ||
      rawBodyText.trimStart().startsWith('{') ||
      rawBodyText.trimStart().startsWith('[')
    ) {
      try {
        parsedJson = JSON.parse(rawBodyText);
        isJson = true;
        bodyPreview = JSON.stringify(parsedJson, null, 2).slice(0, MAX_BODY_PREVIEW_CHARS);
      } catch {
        isJson = false;
      }
    }

    const assertions: AssertionResult[] = [];

    // 1. Status assertion
    const statusOk = matchesExpectedStatus(finalResponse.status, assertionsConfig.expectedStatus);
    assertions.push({
      id: 'status',
      label: `HTTP status matches ${assertionsConfig.expectedStatus || '2xx'}`,
      passed: statusOk,
      actual: `${finalResponse.status} ${finalResponse.statusText || ''}`.trim(),
      expected: assertionsConfig.expectedStatus || '2xx',
      severity: 'critical',
    });

    // 2. Latency threshold
    if (assertionsConfig.maxLatencyMs && assertionsConfig.maxLatencyMs > 0) {
      assertions.push({
        id: 'latency',
        label: `Response time <= ${assertionsConfig.maxLatencyMs} ms`,
        passed: totalMs <= assertionsConfig.maxLatencyMs,
        actual: `${Math.round(totalMs)} ms`,
        expected: `<= ${assertionsConfig.maxLatencyMs} ms`,
        severity: 'warning',
      });
    }

    // 3. Body contains
    if (assertionsConfig.bodyContains.trim()) {
      const needle = assertionsConfig.bodyContains.trim();
      const found = rawBodyText.includes(needle);
      assertions.push({
        id: 'body_contains',
        label: `Body contains "${needle}"`,
        passed: found,
        actual: found ? 'Match found in payload' : 'Substring not found',
        expected: `Contains "${needle}"`,
        severity: 'critical',
      });
    }

    // 4. JSON path assertion
    if (assertionsConfig.jsonPath.trim()) {
      const jp = assertionsConfig.jsonPath.trim();
      const expectedVal = assertionsConfig.jsonExpectedValue.trim();
      if (!isJson) {
        assertions.push({
          id: 'json_path',
          label: `JSON path "${jp}"`,
          passed: false,
          actual: 'Response is not valid JSON',
          expected: expectedVal ? `${jp} = ${expectedVal}` : `${jp} exists`,
          severity: 'critical',
        });
      } else {
        const lookup = getJsonValueByPath(parsedJson, jp);
        const actualStr = lookup.found ? String(lookup.value) : 'undefined';
        const passed = expectedVal
          ? lookup.found && actualStr === expectedVal
          : lookup.found;
        assertions.push({
          id: 'json_path',
          label: expectedVal ? `JSON ${jp} == ${expectedVal}` : `JSON path "${jp}" exists`,
          passed,
          actual: lookup.found ? actualStr : 'Key missing',
          expected: expectedVal || 'Key present',
          severity: 'critical',
        });
      }
    }

    // 5. SSL assertion
    if (assertionsConfig.checkSsl && sslInfo) {
      const sslValid = sslInfo.valid && sslInfo.daysRemaining >= 0;
      const expiringSoon = sslInfo.valid && sslInfo.daysRemaining <= 14;
      assertions.push({
        id: 'ssl',
        label: 'TLS/SSL certificate valid',
        passed: sslValid && !expiringSoon,
        actual: sslInfo.valid
          ? `${sslInfo.protocol} (${sslInfo.daysRemaining}d remaining)`
          : sslInfo.error || 'Invalid certificate',
        expected: 'Valid & > 14 days remaining',
        severity: sslValid ? 'warning' : 'critical',
      });
    }

    const hasCriticalFailure = assertions.some((a) => !a.passed && a.severity === 'critical');
    const hasWarningFailure = assertions.some((a) => !a.passed && a.severity === 'warning');
    const healthStatus: HealthStatus = hasCriticalFailure
      ? 'down'
      : hasWarningFailure
        ? 'degraded'
        : 'healthy';

    return {
      id,
      url: targetUrl,
      finalUrl: currentUrl,
      method,
      checkedAt,
      healthStatus,
      ok: !hasCriticalFailure,
      status: finalResponse.status,
      statusText: finalResponse.statusText || '',
      timings: {
        dnsMs: totalDnsMs,
        connectMs,
        ttfbMs: Math.round(ttfbMs * 10) / 10,
        totalMs,
      },
      redirectChain,
      headers: responseHeaders,
      contentType,
      contentLengthBytes,
      bodyPreview,
      isJson,
      ssl: sslInfo,
      assertions,
    };
  } catch (err) {
    const totalMs = Math.round((performance.now() - overallStart) * 10) / 10;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const cause = (err as { cause?: NodeJS.ErrnoException })?.cause;
    const errorCode = isAbort
      ? 'TIMEOUT'
      : cause?.code || (err as NodeJS.ErrnoException)?.code || 'NETWORK_ERROR';
    const message = isAbort
      ? `Request timed out after ${timeoutMs} ms.`
      : cause?.message
        ? `${err instanceof Error ? err.message : 'Request failed'}: ${cause.message}`
        : err instanceof Error
          ? err.message
          : 'Unknown network error';

    return {
      id,
      url: targetUrl,
      finalUrl: currentUrl,
      method,
      checkedAt,
      healthStatus: 'down',
      ok: false,
      status: null,
      statusText: errorCode,
      error: message,
      errorCode,
      timings: {
        dnsMs: totalDnsMs,
        connectMs,
        ttfbMs: 0,
        totalMs,
      },
      redirectChain,
      headers: {},
      contentType: '',
      contentLengthBytes: 0,
      bodyPreview: '',
      isJson: false,
      ssl: sslInfo,
      assertions: [
        {
          id: 'connectivity',
          label: 'Endpoint reachable',
          passed: false,
          actual: errorCode,
          expected: `HTTP ${assertionsConfig.expectedStatus || '2xx'}`,
          severity: 'critical',
        },
      ],
    };
  }
}

async function runWithConcurrency<T, R>(
  items: T[],
  limitCount: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from({ length: Math.min(limitCount, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.post('/api/probe', async (req, res) => {
    try {
      const payload = req.body as Partial<ProbeRequestPayload>;
      if (!payload || typeof payload !== 'object') {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
      const result = await executeProbe(payload);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Internal probe error.',
      });
    }
  });

  app.post('/api/probe/batch', async (req, res) => {
    try {
      const probes = req.body?.probes;
      if (!Array.isArray(probes) || probes.length === 0) {
        res.status(400).json({ error: 'Provide a non-empty array of probes.' });
        return;
      }
      if (probes.length > 25) {
        res.status(400).json({ error: 'Batch size is limited to 25 endpoints per run.' });
        return;
      }

      const start = performance.now();
      const results = await runWithConcurrency(probes, 5, (p) => executeProbe(p));
      const elapsedMs = Math.round((performance.now() - start) * 10) / 10;

      const healthy = results.filter((r) => r.healthStatus === 'healthy').length;
      const degraded = results.filter((r) => r.healthStatus === 'degraded').length;
      const down = results.filter((r) => r.healthStatus === 'down').length;
      const avgLatencyMs = results.length
        ? Math.round(results.reduce((acc, r) => acc + r.timings.totalMs, 0) / results.length)
        : 0;

      res.json({
        results,
        summary: {
          total: results.length,
          healthy,
          degraded,
          down,
          avgLatencyMs,
          elapsedMs,
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Batch probe failed.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`ProbeDeck server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
