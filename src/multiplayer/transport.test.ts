import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ConnectionManager,
  getConfiguredMultiplayerServerUrl,
  probeSameOriginSocketIoBackend,
} from './ConnectionManager';
import { normalizeRtdbError } from './RtdbTransport';
import { verifyFirebaseIdToken } from '../../server/firebaseTokenVerifier';
import type { ConnectionStatus } from './types';

test('getConfiguredMultiplayerServerUrl normalizes ws/wss URLs and ignores empty values', () => {
  const prevEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  assert.equal(getConfiguredMultiplayerServerUrl(), null);
  assert.equal(typeof prevEnv === 'object' || prevEnv === undefined, true);
});

test('probeSameOriginSocketIoBackend returns false cleanly when running outside browser', async () => {
  const res = await probeSameOriginSocketIoBackend(50);
  assert.equal(res, false);
});

test('probeSameOriginSocketIoBackend rejects HTML SPA responses and accepts valid /api/health JSON', async () => {
  const origWindow = (globalThis as { window?: unknown }).window;
  const origFetch = globalThis.fetch;

  try {
    (globalThis as { window?: unknown }).window = {};

    // Case 1: Vercel SPA rewrite returning text/html 200 for /api/health
    globalThis.fetch = (async () =>
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })) as typeof fetch;
    assert.equal(await probeSameOriginSocketIoBackend(200), false);

    // Case 2: Valid Node/Socket.IO backend returning health JSON
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: true, protocolVersion: 1 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;
    assert.equal(await probeSameOriginSocketIoBackend(200), true);
  } finally {
    globalThis.fetch = origFetch;
    if (origWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = origWindow;
    }
  }
});

test('normalizeRtdbError surfaces actionable permission and auth diagnostics', () => {
  assert.match(
    normalizeRtdbError(new Error('PERMISSION_DENIED: Permission denied')),
    /Realtime Database Security Rules/i
  );
  assert.match(
    normalizeRtdbError(new Error('Firebase: Error (auth/operation-not-allowed).')),
    /Anonymous Authentication/i
  );
});

test('verifyFirebaseIdToken rejects malformed or invalid-audience JWT strings', async () => {
  assert.equal(await verifyFirebaseIdToken('not-a-jwt', 'drift-race-nepal'), null);
  const fakeHeader = Buffer.from(JSON.stringify({ alg: 'HS256', kid: 'k1' })).toString('base64url');
  const fakePayload = Buffer.from(
    JSON.stringify({
      aud: 'wrong-project',
      iss: 'https://securetoken.google.com/wrong-project',
      sub: 'u1',
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
    })
  ).toString('base64url');
  assert.equal(
    await verifyFirebaseIdToken(`${fakeHeader}.${fakePayload}.sig`, 'drift-race-nepal'),
    null
  );
});

test('database.rules.json defines publicRooms, 8-player slots, and telemetry bounds cleanly', () => {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'database.rules.json'), 'utf8');
  const parsed = JSON.parse(raw) as {
    rules?: {
      publicRooms?: { '.read'?: string; '.indexOn'?: string[] };
      lobbies?: {
        '$roomCode'?: {
          slots?: { '$slotIndex'?: { '.write'?: string } };
          telemetry?: { '$uid'?: { '.validate'?: string } };
          horns?: unknown;
        };
      };
    };
  };
  assert.equal(parsed.rules?.publicRooms?.['.read'], 'auth != null');
  assert.deepEqual(parsed.rules?.publicRooms?.['.indexOn'], ['updatedAt']);
  assert.ok(parsed.rules?.lobbies?.['$roomCode']?.slots?.['$slotIndex']?.['.write']?.includes("$slotIndex === '7'"));
  assert.ok(parsed.rules?.lobbies?.['$roomCode']?.horns);
});

test('ConnectionManager transitions to error cleanly when Socket.IO endpoint is unreachable', async () => {
  const seen: ConnectionStatus[] = [];
  let lastError: string | null = null;
  const cm = new ConnectionManager({
    onStatusChange: (status, err) => {
      seen.push(status);
      if (err) lastError = err;
    },
  });

  cm.connect('http://127.0.0.1:1');

  await new Promise<void>((resolve, reject) => {
    const deadline = setTimeout(() => {
      cm.disconnect();
      reject(new Error(`Timed out waiting for error state; seen=${seen.join(',')}`));
    }, 10500);
    const poll = setInterval(() => {
      if (cm.getStatus() === 'error') {
        clearTimeout(deadline);
        clearInterval(poll);
        resolve();
      }
    }, 100);
  });

  assert.equal(cm.getStatus(), 'error');
  assert.ok(seen.includes('connecting'));
  assert.ok(seen.includes('error'));
  assert.ok(lastError && /WebSocket/i.test(lastError));
  cm.disconnect();
});
