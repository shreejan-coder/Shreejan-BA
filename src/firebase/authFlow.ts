export const AUTH_REDIRECT_PENDING_KEY = 'drn_auth_redirect_pending_v1';
export const REDIRECT_LOOP_GUARD_MS = 30_000;
export const REDIRECT_STALE_MS = 5 * 60_000;

export interface PendingRedirectState {
  startedAt: number;
  hostname: string;
}

export function extractAuthErrorCode(error: unknown): string | null {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.startsWith('auth/')) {
      return code;
    }
  }
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const match = raw.match(/auth\/[a-z0-9-]+/i);
  return match ? match[0].toLowerCase() : null;
}

export function shouldFallbackToRedirect(error: unknown): boolean {
  const code = extractAuthErrorCode(error);
  return (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment'
  );
}

export function isPopupRelatedErrorMessage(message: string | null): boolean {
  if (!message) return false;
  return /popup|redirect|third-party|browser storage|cookies|in-app/i.test(message);
}

export function isLocalOrPreviewHost(hostname: string | null | undefined): boolean {
  if (!hostname) return true;
  const h = hostname.trim().toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.run.app')
  );
}

/**
 * Resolves authDomain for Firebase Auth.
 * Defaults to the Firebase project's authDomain (`drift-race-nepal.firebaseapp.com`)
 * so existing OAuth redirect URIs never fail with `redirect_uri_mismatch`.
 * When `VITE_FIREBASE_USE_AUTH_PROXY=true` is explicitly enabled on a deployed
 * non-preview host (like Vercel), returns that host so `/__/auth/*` runs first-party.
 */
export function resolveFirebaseAuthDomain(params: {
  defaultAuthDomain: string;
  hostname: string | null;
  useAuthProxyFlag: string | undefined;
}): string {
  const flag = (params.useAuthProxyFlag ?? '').trim().toLowerCase();
  if (
    (flag === 'true' || flag === '1') &&
    params.hostname &&
    !isLocalOrPreviewHost(params.hostname)
  ) {
    return params.hostname.trim();
  }
  return params.defaultAuthDomain;
}

export function serializePendingRedirect(hostname: string, nowMs: number): string {
  const payload: PendingRedirectState = {
    startedAt: nowMs,
    hostname: hostname.trim(),
  };
  return JSON.stringify(payload);
}

export function parsePendingRedirect(
  raw: string | null,
  nowMs: number
): PendingRedirectState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingRedirectState>;
    if (
      typeof parsed.startedAt !== 'number' ||
      !Number.isFinite(parsed.startedAt) ||
      typeof parsed.hostname !== 'string'
    ) {
      return null;
    }
    const ageMs = nowMs - parsed.startedAt;
    if (ageMs < 0 || ageMs > REDIRECT_STALE_MS) {
      return null;
    }
    return {
      startedAt: parsed.startedAt,
      hostname: parsed.hostname,
    };
  } catch {
    return null;
  }
}

export function isWithinRedirectLoopGuard(
  pending: PendingRedirectState | null,
  hostname: string,
  nowMs: number
): boolean {
  if (!pending) return false;
  if (pending.hostname !== hostname.trim()) return false;
  const ageMs = nowMs - pending.startedAt;
  return ageMs >= 0 && ageMs < REDIRECT_LOOP_GUARD_MS;
}

export function isEmbeddedInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function normalizeAuthErrorMessage(
  error: unknown,
  detectedDomain: string | null
): string {
  const code = extractAuthErrorCode(error);
  const raw = error instanceof Error ? error.message : String(error ?? '');

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing sign-in. Try again or use redirect sign-in.';
    case 'auth/cancelled-popup-request':
      return 'A sign-in window is already open. Complete it or try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Use redirect sign-in below or allow popups for this site.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Popup sign-in is not supported in this browser. Use redirect sign-in below.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage or cookies are blocked. Enable cookies/storage (or exit strict private mode) to sign in with Google.';
    case 'auth/unauthorized-domain':
      if (detectedDomain) {
        return `Add "${detectedDomain}" to Firebase Auth -> Settings -> Authorized domains in Firebase Console.`;
      }
      return 'This app domain is not yet added to Firebase Auth Authorized Domains in Firebase Console.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled yet in Firebase Console -> Authentication -> Sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error during sign-in. Check your connection and retry.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    case 'auth/redirect-cancelled-by-user':
      return 'Google sign-in was cancelled before completing.';
    case 'auth/user-disabled':
      return 'This account has been disabled in Firebase Authentication.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account already exists for this email. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check your details and try again.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Wait a moment and try again.';
    case 'auth/missing-password':
      return 'Enter your password to continue.';
    default:
      return raw || 'Sign-in failed. Please try again.';
  }
}
