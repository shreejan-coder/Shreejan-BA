import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractAuthErrorCode,
  isCredentialAlreadyInUseError,
  isIframeBlockedAuthMessage,
  isLocalOrPreviewHost,
  isMobileAuthEnvironment,
  isPopupRelatedErrorMessage,
  isSafariBrowser,
  isWithinRedirectLoopGuard,
  normalizeAuthErrorMessage,
  parsePendingRedirect,
  REDIRECT_LOOP_GUARD_MS,
  REDIRECT_STALE_MS,
  resolveFirebaseAuthDomain,
  serializePendingRedirect,
  shouldAttemptGuestAccountLink,
  shouldAttemptRedirectFallback,
  shouldFallbackToRedirect,
  shouldPreferRedirectForGoogle,
  shouldReportRedirectFailure,
} from './authFlow.ts';

test('extractAuthErrorCode extracts Firebase auth error codes from objects and strings', () => {
  assert.equal(extractAuthErrorCode({ code: 'auth/popup-blocked' }), 'auth/popup-blocked');
  assert.equal(
    extractAuthErrorCode(new Error('Firebase: Error (auth/unauthorized-domain).')),
    'auth/unauthorized-domain'
  );
  assert.equal(extractAuthErrorCode(new Error('Plain failure')), null);
});

test('shouldFallbackToRedirect triggers only for popup-blocked or unsupported popup environments', () => {
  assert.equal(shouldFallbackToRedirect({ code: 'auth/popup-blocked' }), true);
  assert.equal(
    shouldFallbackToRedirect({ code: 'auth/operation-not-supported-in-this-environment' }),
    true
  );
  assert.equal(shouldFallbackToRedirect({ code: 'auth/popup-closed-by-user' }), false);
  assert.equal(shouldFallbackToRedirect({ code: 'auth/cancelled-popup-request' }), false);
  assert.equal(shouldFallbackToRedirect({ code: 'auth/unauthorized-domain' }), false);
});

test('guest linking only runs when anonymous guest has meaningful progress and detects credential-already-in-use', () => {
  assert.equal(
    isCredentialAlreadyInUseError({ code: 'auth/credential-already-in-use' }),
    true
  );
  assert.equal(isCredentialAlreadyInUseError({ code: 'auth/popup-blocked' }), false);

  assert.equal(
    shouldAttemptGuestAccountLink({
      isAnonymous: true,
      isLinkingGuest: true,
      hasMeaningfulGuestProgress: true,
    }),
    true
  );
  assert.equal(
    shouldAttemptGuestAccountLink({
      isAnonymous: true,
      isLinkingGuest: true,
      hasMeaningfulGuestProgress: false,
    }),
    false
  );
  assert.equal(
    shouldAttemptGuestAccountLink({
      isAnonymous: false,
      isLinkingGuest: true,
      hasMeaningfulGuestProgress: true,
    }),
    false
  );
});

test('shouldPreferRedirectForGoogle avoids cross-site redirects on mobile/Safari to prevent sign-in loops', () => {
  const iosSafari =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
  const androidChrome =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
  const desktopChrome =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

  assert.equal(isMobileAuthEnvironment(iosSafari), true);
  assert.equal(isMobileAuthEnvironment(androidChrome), true);
  assert.equal(isMobileAuthEnvironment(desktopChrome), false);
  assert.equal(isSafariBrowser(iosSafari), true);
  assert.equal(isSafariBrowser(desktopChrome), false);

  // Cross-origin: always use popup (never loop via third-party redirect)
  assert.equal(
    shouldPreferRedirectForGoogle({
      userAgent: iosSafari,
      isEmbeddedIframe: false,
      isFirstPartyAuthDomain: false,
    }),
    false
  );
  assert.equal(
    shouldPreferRedirectForGoogle({
      userAgent: androidChrome,
      isEmbeddedIframe: false,
      isFirstPartyAuthDomain: false,
    }),
    false
  );

  // First-party auth domain (e.g. Vercel /__/auth proxy): mobile may use redirect
  assert.equal(
    shouldPreferRedirectForGoogle({
      userAgent: iosSafari,
      isEmbeddedIframe: false,
      isFirstPartyAuthDomain: true,
    }),
    true
  );
  assert.equal(
    shouldPreferRedirectForGoogle({
      userAgent: androidChrome,
      isEmbeddedIframe: false,
      isFirstPartyAuthDomain: true,
    }),
    true
  );
  assert.equal(
    shouldPreferRedirectForGoogle({
      userAgent: iosSafari,
      isEmbeddedIframe: true,
      isFirstPartyAuthDomain: true,
    }),
    false
  );
  assert.equal(
    shouldPreferRedirectForGoogle({
      userAgent: desktopChrome,
      isEmbeddedIframe: false,
      isFirstPartyAuthDomain: true,
    }),
    false
  );

  // Redirect fallback blocked on cross-origin Safari, allowed on first-party
  assert.equal(
    shouldAttemptRedirectFallback({
      error: { code: 'auth/popup-blocked' },
      isEmbeddedIframe: false,
      isFirstPartyAuthDomain: false,
      recentlyRedirected: false,
      userAgent: iosSafari,
    }),
    false
  );
  assert.equal(
    shouldAttemptRedirectFallback({
      error: { code: 'auth/popup-blocked' },
      isEmbeddedIframe: false,
      isFirstPartyAuthDomain: true,
      recentlyRedirected: false,
      userAgent: iosSafari,
    }),
    true
  );
});

test('shouldReportRedirectFailure never reports error when onAuthStateChanged restored a user', () => {
  assert.equal(
    shouldReportRedirectFailure({
      hadPendingRedirect: true,
      redirectUserPresent: false,
      restoredSignedInUserPresent: true,
      redirectError: null,
    }),
    false
  );
  assert.equal(
    shouldReportRedirectFailure({
      hadPendingRedirect: true,
      redirectUserPresent: true,
      restoredSignedInUserPresent: false,
      redirectError: null,
    }),
    false
  );
  assert.equal(
    shouldReportRedirectFailure({
      hadPendingRedirect: true,
      redirectUserPresent: false,
      restoredSignedInUserPresent: false,
      redirectError: null,
    }),
    true
  );
  assert.equal(
    shouldReportRedirectFailure({
      hadPendingRedirect: false,
      redirectUserPresent: false,
      restoredSignedInUserPresent: false,
      redirectError: { code: 'auth/redirect-cancelled-by-user' },
    }),
    false
  );
  assert.equal(
    shouldReportRedirectFailure({
      hadPendingRedirect: false,
      redirectUserPresent: false,
      restoredSignedInUserPresent: false,
      redirectError: { code: 'auth/network-request-failed' },
    }),
    true
  );
});

test('resolveFirebaseAuthDomain stays on default Firebase authDomain unless proxy flag is enabled on a deployed host', () => {
  assert.equal(
    resolveFirebaseAuthDomain({
      defaultAuthDomain: 'drift-race-nepal.firebaseapp.com',
      hostname: 'shreejan-ba.vercel.app',
      useAuthProxyFlag: undefined,
    }),
    'drift-race-nepal.firebaseapp.com'
  );
  assert.equal(
    resolveFirebaseAuthDomain({
      defaultAuthDomain: 'drift-race-nepal.firebaseapp.com',
      hostname: 'shreejan-ba.vercel.app',
      useAuthProxyFlag: 'true',
    }),
    'shreejan-ba.vercel.app'
  );
  assert.equal(
    resolveFirebaseAuthDomain({
      defaultAuthDomain: 'drift-race-nepal.firebaseapp.com',
      hostname: 'ais-dev-example.asia-southeast1.run.app',
      useAuthProxyFlag: 'true',
    }),
    'drift-race-nepal.firebaseapp.com'
  );
  assert.equal(
    resolveFirebaseAuthDomain({
      defaultAuthDomain: 'drift-race-nepal.firebaseapp.com',
      hostname: 'localhost',
      useAuthProxyFlag: 'true',
    }),
    'drift-race-nepal.firebaseapp.com'
  );
  assert.equal(isLocalOrPreviewHost('shreejan-ba.vercel.app'), false);
  assert.equal(isLocalOrPreviewHost('127.0.0.1'), true);
});

test('pending redirect serialization and loop guard prevent infinite redirects and ignore stale entries', () => {
  const now = 1_700_000_000_000;
  const raw = serializePendingRedirect('shreejan-ba.vercel.app', now);
  const parsed = parsePendingRedirect(raw, now + 5_000);
  assert.deepEqual(parsed, { startedAt: now, hostname: 'shreejan-ba.vercel.app' });
  assert.equal(isWithinRedirectLoopGuard(parsed, 'shreejan-ba.vercel.app', now + 5_000), true);
  assert.equal(
    isWithinRedirectLoopGuard(parsed, 'shreejan-ba.vercel.app', now + REDIRECT_LOOP_GUARD_MS + 1),
    false
  );
  assert.equal(isWithinRedirectLoopGuard(parsed, 'other-domain.app', now + 5_000), false);
  assert.equal(parsePendingRedirect(raw, now + REDIRECT_STALE_MS + 1), null);
  assert.equal(parsePendingRedirect('{bad-json', now), null);
});

test('normalizeAuthErrorMessage gives clear actionable copy and detects iframe-blocked popups', () => {
  const unauth = normalizeAuthErrorMessage(
    { code: 'auth/unauthorized-domain' },
    'shreejan-ba.vercel.app'
  );
  assert.match(unauth, /shreejan-ba\.vercel\.app/);
  assert.match(unauth, /Authorized domains/i);

  const blocked = normalizeAuthErrorMessage({ code: 'auth/popup-blocked' }, 'shreejan-ba.vercel.app');
  assert.equal(isPopupRelatedErrorMessage(blocked), true);
  assert.equal(isIframeBlockedAuthMessage(blocked), true);
  assert.match(blocked, /browser tab/i);

  const unsupported = normalizeAuthErrorMessage(
    { code: 'auth/operation-not-supported-in-this-environment' },
    'ais-dev.run.app'
  );
  assert.equal(isIframeBlockedAuthMessage(unsupported), true);

  const linked = normalizeAuthErrorMessage(
    { code: 'auth/credential-already-in-use' },
    'shreejan-ba.vercel.app'
  );
  assert.match(linked, /already registered/i);

  const cancelled = normalizeAuthErrorMessage(
    { code: 'auth/cancelled-popup-request' },
    'shreejan-ba.vercel.app'
  );
  assert.match(cancelled, /already open/i);
});
