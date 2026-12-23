import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractAuthErrorCode,
  isLocalOrPreviewHost,
  isPopupRelatedErrorMessage,
  isWithinRedirectLoopGuard,
  normalizeAuthErrorMessage,
  parsePendingRedirect,
  REDIRECT_LOOP_GUARD_MS,
  REDIRECT_STALE_MS,
  resolveFirebaseAuthDomain,
  serializePendingRedirect,
  shouldFallbackToRedirect,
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

test('normalizeAuthErrorMessage gives clear actionable copy and keeps unauthorized-domain hostname', () => {
  const unauth = normalizeAuthErrorMessage(
    { code: 'auth/unauthorized-domain' },
    'shreejan-ba.vercel.app'
  );
  assert.match(unauth, /shreejan-ba\.vercel\.app/);
  assert.match(unauth, /Authorized domains/i);

  const blocked = normalizeAuthErrorMessage({ code: 'auth/popup-blocked' }, 'shreejan-ba.vercel.app');
  assert.equal(isPopupRelatedErrorMessage(blocked), true);
  assert.match(blocked, /redirect/i);

  const cancelled = normalizeAuthErrorMessage(
    { code: 'auth/cancelled-popup-request' },
    'shreejan-ba.vercel.app'
  );
  assert.match(cancelled, /already open/i);
});
