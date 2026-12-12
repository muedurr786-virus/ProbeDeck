export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS';

export interface KeyValuePair {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export interface AssertionConfig {
  expectedStatus: string;
  maxLatencyMs: number | null;
  bodyContains: string;
  jsonPath: string;
  jsonExpectedValue: string;
  checkSsl: boolean;
}

export interface ProbeRequestPayload {
  url: string;
  method: HttpMethod;
  headers: Array<{ key: string; value: string }>;
  queryParams: Array<{ key: string; value: string }>;
  body: string;
  timeoutMs: number;
  followRedirects: boolean;
  assertions: AssertionConfig;
}

export interface RedirectHop {
  url: string;
  status: number;
  durationMs: number;
}

export interface SslInfo {
  valid: boolean;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  daysRemaining: number;
  protocol: string;
  error?: string;
}

export interface AssertionResult {
  id: string;
  label: string;
  passed: boolean;
  actual: string;
  expected: string;
  severity: 'critical' | 'warning';
}

export type HealthStatus = 'healthy' | 'degraded' | 'down';

export interface ProbeTimings {
  dnsMs: number;
  connectMs: number;
  ttfbMs: number;
  totalMs: number;
}

export interface ProbeResult {
  id: string;
  url: string;
  finalUrl: string;
  method: HttpMethod;
  checkedAt: string;
  healthStatus: HealthStatus;
  ok: boolean;
  status: number | null;
  statusText: string;
  error?: string;
  errorCode?: string;
  timings: ProbeTimings;
  redirectChain: RedirectHop[];
  headers: Record<string, string>;
  contentType: string;
  contentLengthBytes: number;
  bodyPreview: string;
  isJson: boolean;
  ssl: SslInfo | null;
  assertions: AssertionResult[];
}

export interface MonitorEndpoint {
  id: string;
  ownerId: string;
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
  lastStatus: HealthStatus | 'pending';
  lastHttpCode: number | null;
  lastLatencyMs: number | null;
  lastCheckedAt: string | null;
  totalChecks: number;
  passedChecks: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CheckRunRecord {
  id: string;
  ownerId: string;
  monitorId: string;
  monitorName: string;
  url: string;
  method: HttpMethod;
  healthStatus: HealthStatus;
  status: number | null;
  statusText: string;
  totalMs: number;
  assertionsPassed: number;
  assertionsTotal: number;
  error: string | null;
  checkedAt: string;
  createdAt?: unknown;
}
