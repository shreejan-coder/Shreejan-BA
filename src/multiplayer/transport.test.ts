import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NetworkManager } from './NetworkManager';
import { normalizeRtdbError } from './RtdbTransport';
import { verifyFirebaseIdToken } from '../../server/firebaseTokenVerifier';

test('NetworkManager uses Firebase RTDB exclusively across all environments', () => {
  const nm = new NetworkManager();
  assert.equal(nm.getTransportMode(), 'rtdb');
  nm.dispose();
});

test('Client multiplayer, UI components, and .env.example never require VITE_MULTIPLAYER_SERVER_URL or WebSocket transport', () => {
  const filesToCheck = [
    '.env.example',
    'src/multiplayer/NetworkManager.ts',
    'src/multiplayer/ConnectionManager.ts',
    'src/multiplayer/RtdbTransport.ts',
    'src/components/MultiplayerModal.tsx',
    'src/components/SettingsModal.tsx',
    'src/App.tsx',
  ];
  for (const rel of filesToCheck) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.equal(
      content.includes('VITE_MULTIPLAYER_SERVER_URL'),
      false,
      `${rel} must not reference VITE_MULTIPLAYER_SERVER_URL`
    );
    assert.equal(
      content.includes('socket.io-client'),
      false,
      `${rel} must not import socket.io-client`
    );
    assert.equal(
      content.includes('probeSameOriginSocketIoBackend'),
      false,
      `${rel} must not probe a same-origin Socket.IO backend`
    );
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

test('RtdbTransport uses atomic leaf multi-path update on createRoom instead of denied parent lobby set()', () => {
  const src = fs.readFileSync(path.resolve(process.cwd(), 'src/multiplayer/RtdbTransport.ts'), 'utf8');
  assert.equal(/set\(ref\(rtdb,\s*`lobbies\/\$\{roomCode\}`\)/.test(src), false);
  assert.ok(src.includes('await update(ref(rtdb), roomPayload);'));
  assert.ok(src.includes('`publicRooms/${roomCode}`'));
});
