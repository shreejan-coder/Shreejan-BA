import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  type Analytics,
} from 'firebase/analytics';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  AUTH_REDIRECT_PENDING_KEY,
  isEmbeddedInIframe,
  isWithinRedirectLoopGuard,
  normalizeAuthErrorMessage,
  parsePendingRedirect,
  resolveFirebaseAuthDomain,
  serializePendingRedirect,
  shouldFallbackToRedirect,
} from './authFlow';
import { getDatabase, onValue, ref, type Database } from 'firebase/database';
import {
  doc,
  getDocFromServer,
  getFirestore,
  runTransaction,
  serverTimestamp,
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

  const defaultAuthDomain =
    (fileMod?.authDomain ?? env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim() ||
    `${projectId}.firebaseapp.com`;
  const authDomain = resolveFirebaseAuthDomain({
    defaultAuthDomain,
    hostname: getCurrentAppHostname(),
    useAuthProxyFlag: env.VITE_FIREBASE_USE_AUTH_PROXY,
  });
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
    if (typeof window !== 'undefined') {
      void setPersistence(cachedAuth, browserLocalPersistence).catch(() => {});
    }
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
  return normalizeAuthErrorMessage(error, getCurrentAppHostname());
}

function readPendingRedirectRaw(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(AUTH_REDIRECT_PENDING_KEY);
  } catch {
    return null;
  }
}

function writePendingRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    const hostname = getCurrentAppHostname() ?? '';
    window.sessionStorage.setItem(
      AUTH_REDIRECT_PENDING_KEY,
      serializePendingRedirect(hostname, Date.now())
    );
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

function clearPendingRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(AUTH_REDIRECT_PENDING_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function createGoogleAuthProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

export interface RedirectResultOutcome {
  user: User | null;
  hadPendingRedirect: boolean;
  error: unknown | null;
}

let cachedRedirectOutcomePromise: Promise<RedirectResultOutcome> | null = null;

/**
 * Resolves a pending Google redirect sign-in exactly once per page load
 * so React StrictMode double-mounts never trigger duplicate redirect reads.
 */
export function consumeGoogleRedirectResult(): Promise<RedirectResultOutcome> {
  if (cachedRedirectOutcomePromise) return cachedRedirectOutcomePromise;
  cachedRedirectOutcomePromise = (async (): Promise<RedirectResultOutcome> => {
    const auth = getFirebaseAuth();
    const pendingRaw = readPendingRedirectRaw();
    const hadPendingRedirect = Boolean(
      parsePendingRedirect(pendingRaw, Date.now())
    );
    if (!auth) {
      if (hadPendingRedirect) clearPendingRedirect();
      return { user: null, hadPendingRedirect: false, error: null };
    }
    try {
      const result = await getRedirectResult(auth, browserPopupRedirectResolver);
      clearPendingRedirect();
      return {
        user: result?.user ?? null,
        hadPendingRedirect,
        error: null,
      };
    } catch (err) {
      clearPendingRedirect();
      return {
        user: null,
        hadPendingRedirect,
        error: err,
      };
    }
  })();
  return cachedRedirectOutcomePromise;
}

export type GoogleSignInOutcome =
  | { status: 'signed_in'; user: User }
  | { status: 'redirecting' }
  | { status: 'popup_blocked'; message: string; error: unknown }
  | { status: 'error'; message: string; error: unknown };

/**
 * Triggers Google Sign-In directly from a click handler without awaiting anything
 * beforehand so browsers preserve the user-activation gesture for popups.
 * Automatically falls back to signInWithRedirect when popups are blocked/unsupported
 * (outside cross-origin iframes and protected against redirect loops).
 */
export function startGoogleSignIn(options?: {
  preferRedirect?: boolean;
}): Promise<GoogleSignInOutcome> {
  const auth = getFirebaseAuth();
  if (!auth) {
    const message =
      'Firebase Authentication is not configured yet. Please configure Firebase settings first.';
    return Promise.resolve({
      status: 'error',
      message,
      error: new Error(message),
    });
  }

  const provider = createGoogleAuthProvider();
  const hostname = getCurrentAppHostname() ?? '';

  if (options?.preferRedirect) {
    writePendingRedirect();
    return signInWithRedirect(auth, provider, browserPopupRedirectResolver).then(
      () => ({ status: 'redirecting' as const }),
      (err: unknown) => {
        clearPendingRedirect();
        return {
          status: 'error' as const,
          message: normalizeAuthError(err),
          error: err,
        };
      }
    );
  }

  // Call signInWithPopup synchronously inside the click event turn.
  return signInWithPopup(auth, provider, browserPopupRedirectResolver).then(
    (cred) => {
      clearPendingRedirect();
      return { status: 'signed_in' as const, user: cred.user };
    },
    async (err: unknown): Promise<GoogleSignInOutcome> => {
      if (shouldFallbackToRedirect(err)) {
        const pending = parsePendingRedirect(readPendingRedirectRaw(), Date.now());
        const recentlyRedirected = isWithinRedirectLoopGuard(
          pending,
          hostname,
          Date.now()
        );
        const embedded = isEmbeddedInIframe();

        if (!recentlyRedirected && !embedded) {
          try {
            writePendingRedirect();
            await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
            return { status: 'redirecting' };
          } catch (redirectErr) {
            clearPendingRedirect();
            return {
              status: 'popup_blocked',
              message: normalizeAuthError(redirectErr),
              error: redirectErr,
            };
          }
        }

        const msg = embedded
          ? 'This embedded preview blocked the Google sign-in popup. Try "Sign In via Redirect" below or open the app in its own browser tab.'
          : recentlyRedirected
            ? 'Popup was blocked and a redirect was already attempted recently. Click "Sign In via Redirect" below to try again.'
            : normalizeAuthError(err);
        return {
          status: 'popup_blocked',
          message: msg,
          error: err,
        };
      }

      return {
        status: 'error',
        message: normalizeAuthError(err),
        error: err,
      };
    }
  );
}

export async function signInWithGooglePopup(): Promise<User> {
  const outcome = await startGoogleSignIn();
  if (outcome.status === 'signed_in') {
    return outcome.user;
  }
  if (outcome.status === 'redirecting') {
    throw new Error('Redirecting to Google sign-in...');
  }
  throw outcome.error instanceof Error ? outcome.error : new Error(outcome.message);
}

export async function signOutFirebaseUser(): Promise<void> {
  clearPendingRedirect();
  const auth = getFirebaseAuth();
  if (!auth) return;
  await signOut(auth);
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
}

export function validateUsernameInput(raw: string): {
  valid: boolean;
  clean: string;
  normalized: string;
  error: string | null;
} {
  const clean = raw.trim().replace(/\s+/g, ' ');
  const normalized = clean.toLowerCase().replace(/[^a-z0-9_]/g, '');
  if (clean.length < 3) {
    return {
      valid: false,
      clean,
      normalized,
      error: 'Username must be at least 3 characters.',
    };
  }
  if (clean.length > 20) {
    return {
      valid: false,
      clean,
      normalized,
      error: 'Username must be 20 characters or fewer.',
    };
  }
  if (!/^[a-zA-Z0-9_]+$/.test(clean)) {
    return {
      valid: false,
      clean,
      normalized,
      error: 'Use only letters, numbers, and underscores.',
    };
  }
  return { valid: true, clean, normalized, error: null };
}

/**
 * Atomically reserves a unique username in Firestore under `usernames/{normalized}`.
 * Gracefully allows continuing with the display name if rules/offline prevent reservation.
 */
export async function reserveUniqueUsername(
  uid: string,
  rawUsername: string
): Promise<{ ok: boolean; displayName: string; error: string | null }> {
  const check = validateUsernameInput(rawUsername);
  if (!check.valid) {
    return { ok: false, displayName: check.clean, error: check.error };
  }
  const db = getFirebaseDb();
  if (!db) {
    return { ok: true, displayName: check.clean, error: null };
  }
  try {
    const usernameRef = doc(db, 'usernames', check.normalized);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(usernameRef);
      if (snap.exists()) {
        const ownerUid = snap.data()?.uid as string | undefined;
        if (ownerUid && ownerUid !== uid) {
          throw new Error('USERNAME_TAKEN');
        }
      }
      tx.set(usernameRef, {
        uid,
        username: check.clean,
        updatedAt: serverTimestamp(),
      });
    });
    return { ok: true, displayName: check.clean, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'USERNAME_TAKEN') {
      return {
        ok: false,
        displayName: check.clean,
        error: `Username "${check.clean}" is already taken.`,
      };
    }
    // Non-fatal fallback if Firestore rules/network don't yet permit `usernames` writes
    return { ok: true, displayName: check.clean, error: null };
  }
}

export async function signInWithEmailAccount(
  email: string,
  password: string
): Promise<User> {
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error('Firebase Authentication is not configured yet.');
  }
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function createEmailAccount(params: {
  email: string;
  password: string;
  username?: string;
}): Promise<User> {
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error('Firebase Authentication is not configured yet.');
  }
  const trimmedUsername = params.username?.trim() ?? '';
  if (trimmedUsername) {
    const check = validateUsernameInput(trimmedUsername);
    if (!check.valid) {
      throw new Error(check.error ?? 'Invalid username.');
    }
  }
  const cred = await createUserWithEmailAndPassword(
    auth,
    params.email.trim(),
    params.password
  );
  if (trimmedUsername) {
    await updateProfile(cred.user, { displayName: trimmedUsername }).catch(() => {});
    await reserveUniqueUsername(cred.user.uid, trimmedUsername).catch(() => {});
  }
  return cred.user;
}

export async function sendAccountPasswordReset(email: string): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error('Firebase Authentication is not configured yet.');
  }
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signInAsGuestAccount(): Promise<User> {
  const auth = getFirebaseAuth();
  if (!auth) {
    throw new Error('Firebase Authentication is not configured yet.');
  }
  const cred = await signInAnonymously(auth);
  return cred.user;
}

