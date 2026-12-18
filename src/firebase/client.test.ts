import assert from 'node:assert/strict';
import test from 'node:test';
import { getCurrentAppHostname, normalizeAuthError } from './client';

test('getCurrentAppHostname reads window.location.hostname cleanly', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  try {
    (globalThis as { window?: unknown }).window = undefined;
    assert.equal(getCurrentAppHostname(), null);

    (globalThis as { window?: unknown }).window = {
      location: { hostname: 'ais-dev-example.asia-southeast1.run.app' },
    };
    assert.equal(
      getCurrentAppHostname(),
      'ais-dev-example.asia-southeast1.run.app'
    );
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('normalizeAuthError surfaces actual window.location.hostname for auth/unauthorized-domain', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  try {
    (globalThis as { window?: unknown }).window = {
      location: { hostname: 'ais-pre-example.asia-southeast1.run.app' },
    };
    const msg = normalizeAuthError(
      new Error('Firebase: Error (auth/unauthorized-domain).')
    );
    assert.ok(msg.includes('ais-pre-example.asia-southeast1.run.app'));
    assert.ok(msg.includes('Authorized domains'));
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});
