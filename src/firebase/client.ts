import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  type Analytics,
} from 'firebase/analytics';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { getDatabase, onValue, ref, type Database } from 'firebase/database';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';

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

export interface FirebaseRuntimeConfig extends FirebaseOptions {
  firestoreDatabaseId?: string;
}

export interface FirebaseAvailability {
  configured: boolean;
  firestoreAvailable: boolean;
  rtdbAvailable: boolean;
  offline: boolean;
  reason: string | null;
  projectId: string | null;
}

let configModules: Record<
  string,
  { default?: Partial<FirebaseRuntimeConfig> }
> = {};
try {
  // Vite statically expands import.meta.glob at bundle/dev time; Node tsx skips cleanly via catch.
  configModules = import.meta.glob('/firebase-applet-config.json', {
    eager: true,
  }) as Record<string, { default?: Partial<FirebaseRuntimeConfig> }>;
} catch {
  configModules = {};
}

function readRuntimeFirebaseConfig(): FirebaseRuntimeConfig | null {
  const fileMod = configModules['/firebase-applet-config.json']?.default;
  const env =
    ((import.meta as unknown as { env?: Record<string, string | undefined> })
      ?.env as Record<string, string | undefined> | undefined) ?? {};

  const apiKey = (fileMod?.apiKey ?? env.VITE_FIREBASE_API_KEY ?? '').trim();
  const projectId = (fileMod?.projectId ?? env.VITE_FIREBASE_PROJECT_ID ?? '').trim();

  if (!apiKey || !projectId || projectId === 'remixed-project-id') {
    return null;
  }

  const authDomain =
    (fileMod?.authDomain ?? env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim() ||
    `${projectId}.firebaseapp.com`;
  const databaseURL = (
    fileMod?.databaseURL ??
    env.VITE_FIREBASE_DATABASE_URL ??
    ''
  ).trim();
  const storageBucket = (
    fileMod?.storageBucket ??
    env.VITE_FIREBASE_STORAGE_BUCKET ??
    ''
  ).trim();
  const messagingSenderId = (
    fileMod?.messagingSenderId ??
    env.VITE_FIREBASE_MESSAGING_SENDER_ID ??
    ''
  ).trim();
  const appId = (fileMod?.appId ?? env.VITE_FIREBASE_APP_ID ?? '').trim();
  const measurementId = (
    fileMod?.measurementId ??
    env.VITE_FIREBASE_MEASUREMENT_ID ??
    ''
  ).trim();
  const firestoreDatabaseId = (
    fileMod?.firestoreDatabaseId ??
    env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ??
    ''
  ).trim();

  return {
    apiKey,
    authDomain,
    projectId,
    ...(databaseURL ? { databaseURL } : {}),
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
    ...(appId ? { appId } : {}),
    ...(measurementId ? { measurementId } : {}),
    ...(firestoreDatabaseId ? { firestoreDatabaseId } : {}),
  };
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedRtdb: Database | null = null;
let cachedAnalytics: Analytics | null = null;
let cachedConfig: FirebaseRuntimeConfig | null = null;
let initialized = false;
let initErrorReason: string | null = null;
let firestoreOffline = false;
let connectionTested = false;

function ensureInitialized(): void {
  if (initialized) return;
  initialized = true;
  cachedConfig = readRuntimeFirebaseConfig();
  if (!cachedConfig) {
    initErrorReason =
      'Firebase is not configured yet. Configure Authentication, Firestore, and Realtime Database in Firebase Console and set VITE_FIREBASE_* secrets (or firebase-applet-config.json).';
    return;
  }

  try {
    cachedApp = initializeApp(cachedConfig);
    cachedAuth = getAuth(cachedApp);
    cachedDb = cachedConfig.firestoreDatabaseId
      ? getFirestore(cachedApp, cachedConfig.firestoreDatabaseId)
      : getFirestore(cachedApp);
    if (cachedConfig.databaseURL) {
      cachedRtdb = getDatabase(cachedApp, cachedConfig.databaseURL);
    }
    if (typeof window !== 'undefined' && cachedConfig.measurementId) {
      void isAnalyticsSupported()
        .then((supported) => {
          if (supported && cachedApp && !cachedAnalytics) {
            cachedAnalytics = getAnalytics(cachedApp);
          }
        })
        .catch(() => {});
    }
    void testFirestoreConnection();
  } catch (err) {
    initErrorReason =
      err instanceof Error ? err.message : 'Unable to initialize Firebase services.';
  }
}

export async function testFirestoreConnection(): Promise<boolean> {
  if (!cachedDb) return false;
  if (connectionTested && !firestoreOffline) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(cachedDb, 'test', 'connection'));
    firestoreOffline = false;
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('offline') || msg.toLowerCase().includes('unavailable')) {
      firestoreOffline = true;
      return false;
    }
    // Missing test/connection doc or permission-denied still indicates server reachability
    firestoreOffline = false;
    return true;
  }
}

export async function testRtdbConnection(timeoutMs = 5000): Promise<boolean> {
  ensureInitialized();
  if (!cachedRtdb) return false;
  const rtdb = cachedRtdb;
  return new Promise<boolean>((resolve) => {
    let settled = false;
    let unsub: (() => void) | null = null;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      unsub?.();
      resolve(false);
    }, timeoutMs);
    unsub = onValue(ref(rtdb, '.info/connected'), (snap) => {
      if (snap.val() === true && !settled) {
        settled = true;
        clearTimeout(timer);
        unsub?.();
        resolve(true);
      }
    });
  });
}

export function getFirebaseAvailability(): FirebaseAvailability {
  ensureInitialized();
  const configured = Boolean(cachedApp && cachedAuth);
  const rtdbAvailable = Boolean(cachedRtdb);
  let reason = initErrorReason;
  if (configured && !rtdbAvailable) {
    reason =
      'Firebase Realtime Database URL is not set (VITE_FIREBASE_DATABASE_URL). Enable Realtime Database in Firebase Console to host or join multiplayer lobbies.';
  } else if (firestoreOffline) {
    reason = 'Cloud connection appears offline. Single-player continues locally.';
  }
  return {
    configured,
    firestoreAvailable: Boolean(cachedDb),
    rtdbAvailable,
    offline: firestoreOffline,
    reason,
    projectId: cachedConfig?.projectId ?? null,
  };
}

export function getFirebaseAuth(): Auth | null {
  ensureInitialized();
  return cachedAuth;
}

export function getFirebaseDb(): Firestore | null {
  ensureInitialized();
  return cachedDb;
}

export function getFirebaseRtdb(): Database | null {
  ensureInitialized();
  return cachedRtdb;
}

export function getFirebaseAnalytics(): Analytics | null {
  ensureInitialized();
  return cachedAnalytics;
}

export function subscribeToAuth(
  callback: (user: User | null) => void
): () => void {
  const auth = getFirebaseAuth();
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function signInAnonymouslyIfNeeded(): Promise<User> {
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error(
      'Firebase Authentication is not configured yet. Please configure Firebase settings first.'
    );
  }
  if (auth.currentUser) {
    return auth.currentUser;
  }
  const cred = await signInAnonymously(auth);
  return cred.user;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const auth = getFirebaseAuth();
  const currentUser = auth?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getCurrentAppHostname(): string | null {
  if (typeof window === 'undefined') return null;
  const host = window.location?.hostname?.trim() ?? '';
  return host.length > 0 ? host : null;
}

export function normalizeAuthError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing sign-in.';
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'Sign-in popup was blocked by your browser. Allow popups and try again.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    const detectedDomain = getCurrentAppHostname();
    if (detectedDomain) {
      return `Add "${detectedDomain}" to Firebase Auth -> Settings -> Authorized domains in Firebase Console.`;
    }
    return 'This app domain is not yet added to Firebase Auth Authorized Domains in Firebase Console.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'This sign-in provider is not enabled yet in Firebase Console -> Authentication -> Sign-in method.';
  }
  if (raw.includes('auth/network-request-failed')) {
    return 'Network error during sign-in. Check your connection and retry.';
  }
  return raw || 'Google sign-in failed. Please try again.';
}

export async function signInWithGooglePopup(): Promise<User> {
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error(
      'Firebase Authentication is not configured yet. Please configure Firebase settings first.'
    );
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutFirebaseUser(): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) return;
  await signOut(auth);
}
