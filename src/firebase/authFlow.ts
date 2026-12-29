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

export function isCredentialAlreadyInUseError(error: unknown): boolean {
  return extractAuthErrorCode(error) === 'auth/credential-already-in-use';
}

export function shouldAttemptGuestAccountLink(params: {
  isAnonymous: boolean;
  isLinkingGuest: boolean;
  hasMeaningfulGuestProgress: boolean;
}): boolean {
  return (
    params.isAnonymous &&
    params.isLinkingGuest &&
    params.hasMeaningfulGuestProgress
  );
}

export function isMobileAuthEnvironment(userAgent?: string | null): boolean {
  const ua = (
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  ).toLowerCase();
  if (!ua) return false;
  return /iphone|ipad|ipod|android|mobile|blackberry|iemobile|opera mini/.test(ua);
}

export function isSafariBrowser(userAgent?: string | null): boolean {
  const ua = (
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  ).toLowerCase();
  if (!ua) return false;
  const isWebKitSafari =
    ua.includes('safari') &&
    !ua.includes('chrome') &&
    !ua.includes('crios') &&
    !ua.includes('fxios') &&
    !ua.includes('edgios') &&
    !ua.includes('android');
  const isIosBrowser = /iphone|ipad|ipod/.test(ua);
  return isWebKitSafari || isIosBrowser;
}

export function shouldPreferRedirectForGoogle(params: {
  userAgent?: string | null;
  isEmbeddedIframe: boolean;
  isFirstPartyAuthDomain?: boolean;
}): boolean {
  // Never initiate full-page redirect inside a cross-origin embedded iframe
  if (params.isEmbeddedIframe) return false;
  // On Safari / mobile browsers, cross-site signInWithRedirect drops the session due to
  // third-party storage partitioning (ITP) and loops back to the Sign In screen.
  // Only prefer redirect on mobile when the authDomain is first-party (e.g. /__/auth proxy on Vercel).
  if (!params.isFirstPartyAuthDomain) return false;
  return isMobileAuthEnvironment(params.userAgent);
}

export function shouldAttemptRedirectFallback(params: {
  error: unknown;
  isEmbeddedIframe: boolean;
  isFirstPartyAuthDomain: boolean;
  recentlyRedirected: boolean;
  userAgent?: string | null;
}): boolean {
  if (!shouldFallbackToRedirect(params.error)) return false;
  if (params.isEmbeddedIframe || params.recentlyRedirected) return false;
  // Avoid triggering a broken cross-site redirect loop on Safari / iOS browsers
  if (!params.isFirstPartyAuthDomain && isSafariBrowser(params.userAgent)) {
    return false;
  }
  return true;
}

export function shouldReportRedirectFailure(params: {
  hadPendingRedirect: boolean;
  redirectUserPresent: boolean;
  restoredSignedInUserPresent: boolean;
  redirectError: unknown | null;
}): boolean {
  if (params.redirectError) {
    const code = extractAuthErrorCode(params.redirectError);
    if (code === 'auth/redirect-cancelled-by-user') return false;
    return true;
  }
  // A null getRedirectResult() does NOT mean failure if onAuthStateChanged restored the user.
  if (params.redirectUserPresent || params.restoredSignedInUserPresent) {
    return false;
  }
  return params.hadPendingRedirect;
}

export function isPopupRelatedErrorMessage(message: string | null): boolean {
  if (!message) return false;
  return /popup|redirect|third-party|browser storage|cookies|in-app|embedded preview/i.test(
    message
  );
}

export function isIframeBlockedAuthMessage(message: string | null): boolean {
  if (!message) return false;
  return /embedded (preview|window)|browser tab|popup was blocked|open the game in your browser/i.test(
    message
  );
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
 * When `VITE_FIREBASE_USE_AUTH_PROXY=true` is enabled on a deployed non-preview
 * host (like Vercel), returns that host so `/__/auth/*` runs first-party and avoids
 * Safari / mobile cross-site storage partitioning.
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
      return 'Google sign-in was cancelled before finishing. Tap "Continue with Google" to try again.';
    case 'auth/cancelled-popup-request':
      return 'A sign-in window is already open. Complete it or try again.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in window. Allow popups for this site or open the game in a normal browser tab.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Google sign-in is not supported in this embedded window. Open the game in your browser to continue.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage is unavailable in this browsing mode. Exit strict private mode or open the game in a normal browser tab.';
    case 'auth/unauthorized-domain':
      if (detectedDomain) {
        return `This domain ("${detectedDomain}") is not authorized yet in Firebase Authentication. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.`;
      }
      return 'This app domain is not yet added to Firebase Auth Authorized Domains in Firebase Console.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled yet in Firebase Console -> Authentication -> Sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error during sign-in. Check your connection and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Sign in with that method instead.';
    case 'auth/credential-already-in-use':
      return 'This account is already registered. Switch to Sign In to access it directly.';
    case 'auth/provider-already-linked':
      return 'This sign-in method is already connected to your account.';
    case 'auth/redirect-cancelled-by-user':
      return 'Google sign-in was cancelled before finishing.';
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
    case 'auth/requires-recent-login':
      return 'Please sign in again to complete this action.';
    default:
      if (/Firebase:|auth\//i.test(raw)) {
        return 'Sign-in could not be completed. Please try again.';
      }
      return raw || 'Sign-in failed. Please try again.';
  }
}
