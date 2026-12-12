import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Activity,
  History,
  Layers,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  Server,
  Sun,
  X,
} from 'lucide-react';
import {
  auth,
  checkRunsCollectionRef,
  createMonitorInFirestore,
  deleteCheckRunInFirestore,
  deleteMonitorInFirestore,
  handleFirestoreError,
  monitorsCollectionRef,
  OperationType,
  recordCheckRunInFirestore,
  signInWithGoogle,
  signOutUser,
  testConnection,
  updateMonitorCheckStatsInFirestore,
  updateMonitorConfigInFirestore,
} from './lib/firebase';
import { createStarterMonitors } from './lib/presets';
import type {
  AssertionConfig,
  CheckRunRecord,
  HttpMethod,
  KeyValuePair,
  MonitorEndpoint,
  ProbeRequestPayload,
  ProbeResult,
} from './types/probe';
import { QuickCheckView } from './components/QuickCheckView';
import { MonitorsView } from './components/MonitorsView';
import { BatchRunnerView } from './components/BatchRunnerView';
import { HistoryView } from './components/HistoryView';
import { MonitorModal } from './components/MonitorModal';
import { StatusLabel } from './components/StatusIndicator';

type ActiveSection = 'quick' | 'monitors' | 'batch' | 'history';

function monitorToPayload(m: MonitorEndpoint): ProbeRequestPayload {
  return {
    url: m.url,
    method: m.method,
    headers: m.headers
      .filter((h) => h.enabled && h.key.trim())
      .map((h) => ({ key: h.key.trim(), value: h.value })),
    queryParams: m.queryParams
      .filter((q) => q.enabled && q.key.trim())
      .map((q) => ({ key: q.key.trim(), value: q.value })),
    body: m.body,
    timeoutMs: m.timeoutMs,
    followRedirects: m.followRedirects,
    assertions: m.assertions,
  };
}

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('probedeck_theme') === 'dark';
  });

  const [activeSection, setActiveSection] = useState<ActiveSection>('quick');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [cloudMonitors, setCloudMonitors] = useState<MonitorEndpoint[]>([]);
  const [cloudRuns, setCloudRuns] = useState<CheckRunRecord[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(false);

  const [localMonitors, setLocalMonitors] = useState<MonitorEndpoint[]>(() =>
    createStarterMonitors('local-session') as MonitorEndpoint[],
  );
  const [localRuns, setLocalRuns] = useState<CheckRunRecord[]>([]);

  const [latestResultsByMonitor, setLatestResultsByMonitor] = useState<
    Record<string, ProbeResult>
  >({});
  const [checkingIds, setCheckingIds] = useState<Record<string, boolean>>({});
  const [batchRunning, setBatchRunning] = useState(false);
  const [lastBatch, setLastBatch] = useState<{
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
  } | null>(null);

  const [modalState, setModalState] = useState<{
    open: boolean;
    editingMonitor?: MonitorEndpoint | null;
    initialPayload?: ProbeRequestPayload | null;
  }>({ open: false });

  const [quickDraftKey, setQuickDraftKey] = useState(0);
  const [quickDraft, setQuickDraft] = useState<{
    method: HttpMethod;
    url: string;
    headers: KeyValuePair[];
    queryParams: KeyValuePair[];
    body: string;
    timeoutMs: number;
    followRedirects: boolean;
    assertions: AssertionConfig;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      window.localStorage.setItem('probedeck_theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('probedeck_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    testConnection();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid;

  useEffect(() => {
    if (!authReady || !uid) {
      setCloudMonitors([]);
      setCloudRuns([]);
      setLoadingCloud(false);
      return;
    }

    setLoadingCloud(true);

    const monitorsQuery = query(
      monitorsCollectionRef(),
      where('ownerId', '==', uid),
      limit(50),
    );
    const unsubMonitors = onSnapshot(
      monitorsQuery,
      (snapshot) => {
        const list: MonitorEndpoint[] = snapshot.docs.map((d) => ({
          ...(d.data() as Omit<MonitorEndpoint, 'id'>),
          id: d.id,
        }));
        list.sort((a, b) => a.name.localeCompare(b.name));
        setCloudMonitors(list);
        setLoadingCloud(false);
      },
      (error) => {
        setLoadingCloud(false);
        handleFirestoreError(error, OperationType.LIST, 'monitors');
      },
    );

    const runsQuery = query(
      checkRunsCollectionRef(),
      where('ownerId', '==', uid),
      limit(100),
    );
    const unsubRuns = onSnapshot(
      runsQuery,
      (snapshot) => {
        const list: CheckRunRecord[] = snapshot.docs.map((d) => ({
          ...(d.data() as Omit<CheckRunRecord, 'id'>),
          id: d.id,
        }));
        list.sort((a, b) => b.checkedAt.localeCompare(a.checkedAt));
        setCloudRuns(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'checkRuns');
      },
    );

    return () => {
      unsubMonitors();
      unsubRuns();
    };
  }, [authReady, uid]);

  const monitors = user ? cloudMonitors : localMonitors;
  const checkRuns = user ? cloudRuns : localRuns;

  const sidebarCounts = useMemo(() => {
    return {
      total: monitors.length,
      healthy: monitors.filter((m) => m.lastStatus === 'healthy').length,
      degraded: monitors.filter((m) => m.lastStatus === 'degraded').length,
      down: monitors.filter((m) => m.lastStatus === 'down').length,
    };
  }, [monitors]);

  async function handleSignIn() {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to complete sign-in.',
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOutUser();
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleQuickProbeComplete(
    result: ProbeResult,
    payload: ProbeRequestPayload,
  ) {
    const runRecord: Omit<CheckRunRecord, 'ownerId' | 'createdAt'> = {
      id: `run-${crypto.randomUUID()}`,
      monitorId: 'quick-check',
      monitorName: (() => {
        try {
          const u = new URL(result.url);
          return `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`.slice(0, 100);
        } catch {
          return payload.url.slice(0, 100) || 'Quick Check';
        }
      })(),
      url: result.url,
      method: result.method,
      healthStatus: result.healthStatus,
      status: result.status,
      statusText: result.statusText,
      totalMs: result.timings.totalMs,
      assertionsPassed: result.assertions.filter((a) => a.passed).length,
      assertionsTotal: result.assertions.length,
      error: result.error ?? null,
      checkedAt: result.checkedAt,
    };

    if (user) {
      await recordCheckRunInFirestore(user.uid, runRecord);
    } else {
      setLocalRuns((prev) => [
        { ...runRecord, ownerId: 'local-session' },
        ...prev.slice(0, 99),
      ]);
    }
  }

  async function handleSaveMonitor(data: {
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
  }) {
    if (user) {
      if (data.id) {
        const existing = monitors.find((m) => m.id === data.id);
        if (!existing) return;
        await updateMonitorConfigInFirestore({
          ...existing,
          ...data,
        });
      } else {
        const id = `mon-${crypto.randomUUID()}`;
        await createMonitorInFirestore(user.uid, {
          id,
          name: data.name,
          group: data.group,
          url: data.url,
          method: data.method,
          headers: data.headers,
          queryParams: data.queryParams,
          body: data.body,
          timeoutMs: data.timeoutMs,
          followRedirects: data.followRedirects,
          assertions: data.assertions,
          lastStatus: 'pending',
          lastHttpCode: null,
          lastLatencyMs: null,
          lastCheckedAt: null,
          totalChecks: 0,
          passedChecks: 0,
        });
      }
      return;
    }

    if (data.id) {
      setLocalMonitors((prev) =>
        prev.map((m) => (m.id === data.id ? { ...m, ...data } : m)),
      );
    } else {
      const newMon: MonitorEndpoint = {
        id: `mon-${crypto.randomUUID()}`,
        ownerId: 'local-session',
        name: data.name,
        group: data.group,
        url: data.url,
        method: data.method,
        headers: data.headers,
        queryParams: data.queryParams,
        body: data.body,
        timeoutMs: data.timeoutMs,
        followRedirects: data.followRedirects,
        assertions: data.assertions,
        lastStatus: 'pending',
        lastHttpCode: null,
        lastLatencyMs: null,
        lastCheckedAt: null,
        totalChecks: 0,
        passedChecks: 0,
      };
      setLocalMonitors((prev) => [newMon, ...prev]);
    }
  }

  async function applyMonitorResult(
    monitor: MonitorEndpoint,
    result: ProbeResult,
  ) {
    setLatestResultsByMonitor((prev) => ({ ...prev, [monitor.id]: result }));
    const isPass = result.healthStatus !== 'down';

    const runRecord: Omit<CheckRunRecord, 'ownerId' | 'createdAt'> = {
      id: `run-${crypto.randomUUID()}`,
      monitorId: monitor.id,
      monitorName: monitor.name,
      url: result.url,
      method: result.method,
      healthStatus: result.healthStatus,
      status: result.status,
      statusText: result.statusText,
      totalMs: result.timings.totalMs,
      assertionsPassed: result.assertions.filter((a) => a.passed).length,
      assertionsTotal: result.assertions.length,
      error: result.error ?? null,
      checkedAt: result.checkedAt,
    };

    if (user) {
      await updateMonitorCheckStatsInFirestore(monitor, result);
      await recordCheckRunInFirestore(user.uid, runRecord);
    } else {
      setLocalMonitors((prev) =>
        prev.map((m) =>
          m.id === monitor.id
            ? {
                ...m,
                lastStatus: result.healthStatus,
                lastHttpCode: result.status,
                lastLatencyMs: result.timings.totalMs,
                lastCheckedAt: result.checkedAt,
                totalChecks: m.totalChecks + 1,
                passedChecks: m.passedChecks + (isPass ? 1 : 0),
              }
            : m,
        ),
      );
      setLocalRuns((prev) => [
        { ...runRecord, ownerId: 'local-session' },
        ...prev.slice(0, 99),
      ]);
    }
  }

  async function handleCheckMonitor(monitor: MonitorEndpoint) {
    setCheckingIds((prev) => ({ ...prev, [monitor.id]: true }));
    try {
      const response = await fetch('/api/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(monitorToPayload(monitor)),
      });
      const result = (await response.json()) as ProbeResult;
      await applyMonitorResult(monitor, result);
    } finally {
      setCheckingIds((prev) => ({ ...prev, [monitor.id]: false }));
    }
  }

  async function handleRunBatch(targetMonitors: MonitorEndpoint[]) {
    if (targetMonitors.length === 0 || batchRunning) return;
    setBatchRunning(true);
    try {
      const slice = targetMonitors.slice(0, 25);
      const response = await fetch('/api/probe/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          probes: slice.map(monitorToPayload),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Batch check failed.');
      }

      const results: ProbeResult[] = data.results || [];
      const paired = slice.map((monitor, idx) => ({
        monitor,
        result: results[idx],
      }));

      setLastBatch({
        results: paired,
        summary: data.summary,
        executedAt: new Date().toISOString(),
      });

      await Promise.all(
        paired.map(({ monitor, result }) => applyMonitorResult(monitor, result)),
      );
    } finally {
      setBatchRunning(false);
    }
  }

  async function handleDeleteMonitor(monitorId: string) {
    if (user) {
      await deleteMonitorInFirestore(monitorId);
    } else {
      setLocalMonitors((prev) => prev.filter((m) => m.id !== monitorId));
    }
  }

  async function handleDeleteRun(runId: string) {
    if (user) {
      await deleteCheckRunInFirestore(runId);
    } else {
      setLocalRuns((prev) => prev.filter((r) => r.id !== runId));
    }
  }

  async function handleLoadStarters() {
    if (user) {
      const starters = createStarterMonitors(user.uid);
      await Promise.all(
        starters.map((s) =>
          createMonitorInFirestore(user.uid, {
            ...s,
            id: `mon-${crypto.randomUUID()}`,
          }),
        ),
      );
    } else {
      setLocalMonitors(createStarterMonitors('local-session') as MonitorEndpoint[]);
    }
  }

  function handleOpenInQuickCheck(monitor: MonitorEndpoint) {
    setQuickDraft({
      method: monitor.method,
      url: monitor.url,
      headers: monitor.headers,
      queryParams: monitor.queryParams,
      body: monitor.body,
      timeoutMs: monitor.timeoutMs,
      followRedirects: monitor.followRedirects,
      assertions: monitor.assertions,
    });
    setQuickDraftKey((k) => k + 1);
    setActiveSection('quick');
  }

  const navItems: Array<{
    id: ActiveSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'quick', label: 'Quick Check', icon: Activity },
    { id: 'monitors', label: 'Monitors', icon: Server },
    { id: 'batch', label: 'Batch Runner', icon: Layers },
    { id: 'history', label: 'History', icon: History },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation drawer"
            className="lg:hidden p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveSection('quick');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            ProbeDeck
          </a>
        </div>

        {/* Zone 2: 4 clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7 h-full">
          {navItems.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`h-full inline-flex items-center text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-blue-600 text-slate-900 dark:text-slate-100 dark:border-blue-400'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setModalState({ open: true })}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Monitor
          </button>
        </div>
      </header>

      {/* Workspace Body: Left Sidebar + Main Viewport */}
      <div className="flex-1 flex relative">
        {/* Sidebar */}
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-y-14 left-0 z-40 flex' : 'hidden'
          } lg:static lg:flex w-64 shrink-0 flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-4`}
        >
          <div className="space-y-6 overflow-y-auto">
            {/* Mobile Section Links */}
            <div className="md:hidden space-y-1 pb-4 border-b border-slate-200 dark:border-slate-800">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Fleet Overview */}
            <div>
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5 px-2">
                Endpoint Summary
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-lg px-3">
                <div className="py-2 flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">Saved</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {sidebarCounts.total}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between text-xs">
                  <span className="text-emerald-700 dark:text-emerald-400">Healthy</span>
                  <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {sidebarCounts.healthy}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between text-xs">
                  <span className="text-amber-700 dark:text-amber-400">Degraded</span>
                  <span className="font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                    {sidebarCounts.degraded}
                  </span>
                </div>
                <div className="py-2 flex items-center justify-between text-xs">
                  <span className="text-red-700 dark:text-red-400">Down</span>
                  <span className="font-mono font-semibold tabular-nums text-red-700 dark:text-red-400">
                    {sidebarCounts.down}
                  </span>
                </div>
              </div>
            </div>

            {/* Recent Monitors Quick List */}
            <div>
              <div className="flex items-center justify-between px-2 mb-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Monitors
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection('monitors');
                    setMobileMenuOpen(false);
                  }}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                >
                  View all
                </button>
              </div>
              {monitors.length === 0 ? (
                <p className="px-2 text-xs text-slate-500 dark:text-slate-400">
                  No monitors saved.
                </p>
              ) : (
                <div className="space-y-1">
                  {monitors.slice(0, 8).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        handleOpenInQuickCheck(m);
                        setMobileMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                        {m.name}
                      </span>
                      <StatusLabel status={m.lastStatus} compact />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sidebar Footer: Account & Appearance */}
          <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            {authError && (
              <p className="text-xs text-red-600 dark:text-red-400 px-1 break-words">
                {authError}
              </p>
            )}

            {user ? (
              <div className="px-2 space-y-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                    {user.displayName || 'Signed In'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleSignOut}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            ) : (
              <div className="px-1 space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Sign in with Google to save monitors and check history to the cloud.
                </p>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleSignIn}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {authBusy ? 'Signing in...' : 'Sign In with Google'}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <span>{darkMode ? 'Dark Mode' : 'Light Mode'}</span>
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {activeSection === 'quick' && (
            <QuickCheckView
              key={quickDraftKey}
              initialDraft={quickDraft}
              onProbeComplete={handleQuickProbeComplete}
              onSaveAsMonitor={(payload) =>
                setModalState({ open: true, initialPayload: payload })
              }
            />
          )}

          {activeSection === 'monitors' && (
            <MonitorsView
              monitors={monitors}
              checkRuns={checkRuns}
              latestResultsByMonitor={latestResultsByMonitor}
              loadingMonitors={Boolean(user && loadingCloud)}
              checkingIds={checkingIds}
              batchRunning={batchRunning}
              onCheckMonitor={handleCheckMonitor}
              onRunAll={() => handleRunBatch(monitors)}
              onEditMonitor={(monitor) =>
                setModalState({ open: true, editingMonitor: monitor })
              }
              onDeleteMonitor={handleDeleteMonitor}
              onNewMonitor={() => setModalState({ open: true })}
              onLoadStarters={handleLoadStarters}
              onOpenInQuickCheck={handleOpenInQuickCheck}
            />
          )}

          {activeSection === 'batch' && (
            <BatchRunnerView
              monitors={monitors}
              running={batchRunning}
              lastBatch={lastBatch}
              onExecuteBatch={handleRunBatch}
            />
          )}

          {activeSection === 'history' && (
            <HistoryView runs={checkRuns} onDeleteRun={handleDeleteRun} />
          )}
        </main>
      </div>

      {/* Create / Edit Monitor Modal */}
      {modalState.open && (
        <MonitorModal
          existingMonitor={modalState.editingMonitor}
          initialPayload={modalState.initialPayload}
          onClose={() => setModalState({ open: false })}
          onSave={handleSaveMonitor}
        />
      )}
    </div>
  );
}
