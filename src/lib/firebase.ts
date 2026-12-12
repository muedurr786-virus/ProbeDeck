import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CheckRunRecord, MonitorEndpoint, ProbeResult } from '../types/probe';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  return cleaned || `id-${Date.now()}`;
}

function sanitizeAssertions(a: MonitorEndpoint['assertions']) {
  return {
    expectedStatus: (a.expectedStatus || '2xx').slice(0, 40),
    maxLatencyMs:
      a.maxLatencyMs !== null && a.maxLatencyMs !== undefined && !Number.isNaN(Number(a.maxLatencyMs))
        ? Math.min(60000, Math.max(0, Math.round(Number(a.maxLatencyMs))))
        : null,
    bodyContains: (a.bodyContains || '').slice(0, 500),
    jsonPath: (a.jsonPath || '').slice(0, 200),
    jsonExpectedValue: (a.jsonExpectedValue || '').slice(0, 200),
    checkSsl: Boolean(a.checkSsl),
  };
}

export async function createMonitorInFirestore(
  uid: string,
  monitor: Omit<MonitorEndpoint, 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const id = sanitizeId(monitor.id);
  const path = `monitors/${id}`;
  try {
    await setDoc(doc(db, 'monitors', id), {
      ownerId: uid,
      name: monitor.name.trim().slice(0, 120) || 'Untitled Endpoint',
      group: monitor.group.trim().slice(0, 60) || 'General',
      url: monitor.url.trim().slice(0, 2048),
      method: monitor.method,
      headers: monitor.headers.slice(0, 25),
      queryParams: monitor.queryParams.slice(0, 25),
      body: (monitor.body || '').slice(0, 32768),
      timeoutMs: Math.min(25000, Math.max(1000, Math.round(Number(monitor.timeoutMs) || 10000))),
      followRedirects: Boolean(monitor.followRedirects),
      assertions: sanitizeAssertions(monitor.assertions),
      lastStatus: monitor.lastStatus || 'pending',
      lastHttpCode: monitor.lastHttpCode ?? null,
      lastLatencyMs: monitor.lastLatencyMs ?? null,
      lastCheckedAt: monitor.lastCheckedAt ?? null,
      totalChecks: Math.max(0, Math.round(monitor.totalChecks || 0)),
      passedChecks: Math.max(0, Math.round(monitor.passedChecks || 0)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMonitorConfigInFirestore(
  monitor: MonitorEndpoint,
): Promise<void> {
  const id = sanitizeId(monitor.id);
  const path = `monitors/${id}`;
  try {
    await updateDoc(doc(db, 'monitors', id), {
      name: monitor.name.trim().slice(0, 120) || 'Untitled Endpoint',
      group: monitor.group.trim().slice(0, 60) || 'General',
      url: monitor.url.trim().slice(0, 2048),
      method: monitor.method,
      headers: monitor.headers.slice(0, 25),
      queryParams: monitor.queryParams.slice(0, 25),
      body: (monitor.body || '').slice(0, 32768),
      timeoutMs: Math.min(25000, Math.max(1000, Math.round(Number(monitor.timeoutMs) || 10000))),
      followRedirects: Boolean(monitor.followRedirects),
      assertions: sanitizeAssertions(monitor.assertions),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMonitorCheckStatsInFirestore(
  monitor: MonitorEndpoint,
  result: ProbeResult,
): Promise<void> {
  const id = sanitizeId(monitor.id);
  const path = `monitors/${id}`;
  const isPass = result.healthStatus !== 'down';
  try {
    await updateDoc(doc(db, 'monitors', id), {
      lastStatus: result.healthStatus,
      lastHttpCode: result.status,
      lastLatencyMs: result.timings.totalMs,
      lastCheckedAt: result.checkedAt.slice(0, 64),
      totalChecks: (monitor.totalChecks || 0) + 1,
      passedChecks: (monitor.passedChecks || 0) + (isPass ? 1 : 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMonitorInFirestore(monitorId: string): Promise<void> {
  const id = sanitizeId(monitorId);
  const path = `monitors/${id}`;
  try {
    await deleteDoc(doc(db, 'monitors', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordCheckRunInFirestore(
  uid: string,
  run: Omit<CheckRunRecord, 'ownerId' | 'createdAt'>,
): Promise<void> {
  const id = sanitizeId(run.id);
  const path = `checkRuns/${id}`;
  try {
    await setDoc(doc(db, 'checkRuns', id), {
      ownerId: uid,
      monitorId: sanitizeId(run.monitorId),
      monitorName: run.monitorName.trim().slice(0, 120) || 'Endpoint Check',
      url: run.url.trim().slice(0, 2048),
      method: run.method,
      healthStatus: run.healthStatus,
      status: run.status ?? null,
      statusText: (run.statusText || '').slice(0, 120),
      totalMs: Math.max(0, Number(run.totalMs) || 0),
      assertionsPassed: Math.max(0, Math.round(run.assertionsPassed || 0)),
      assertionsTotal: Math.max(0, Math.round(run.assertionsTotal || 0)),
      error: run.error ? run.error.slice(0, 1000) : null,
      checkedAt: run.checkedAt.slice(0, 64),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCheckRunInFirestore(runId: string): Promise<void> {
  const id = sanitizeId(runId);
  const path = `checkRuns/${id}`;
  try {
    await deleteDoc(doc(db, 'checkRuns', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function monitorsCollectionRef() {
  return collection(db, 'monitors');
}

export function checkRunsCollectionRef() {
  return collection(db, 'checkRuns');
}
