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

function hasBalancedParens(expr: string): boolean {
  let depth = 0;
  let inSingle = false;
  let inRegex = false;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    const prev = i > 0 ? expr[i - 1] : '';
    if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
      continue;
    }
    if (inRegex) {
      if (ch === '/' && prev !== '\\') inRegex = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
    } else if (ch === '/' && prev === '(') {
      inRegex = true;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return depth === 0 && !inSingle && !inRegex;
}

function collectRuleExpressions(node: unknown, prefix = 'rules'): Array<{ path: string; expr: string }> {
  const out: Array<{ path: string; expr: string }> = [];
  if (!node || typeof node !== 'object') return out;
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    const nextPath = `${prefix}.${k}`;
    if ((k === '.read' || k === '.write' || k === '.validate') && typeof v === 'string') {
      out.push({ path: nextPath, expr: v });
    } else if (v && typeof v === 'object') {
      out.push(...collectRuleExpressions(v, nextPath));
    }
  }
  return out;
}

test('database.rules.json has balanced rule expressions, no unrestricted global access, and secures private players data', () => {
  const raw = fs.readFileSync(path.resolve(process.cwd(), 'database.rules.json'), 'utf8');
  const parsed = JSON.parse(raw) as {
    rules: {
      '.read': boolean;
      '.write': boolean;
      players: {
        '.read': boolean;
        '.write': boolean;
        '$uid': {
          '.read': string;
          '.write': string;
        };
      };
    };
  };
  assert.equal(parsed.rules['.read'], false);
  assert.equal(parsed.rules['.write'], false);
  assert.equal(parsed.rules.players['.read'], false);
  assert.equal(parsed.rules.players['.write'], false);
  assert.equal(parsed.rules.players['$uid']['.read'], 'auth != null && auth.uid === $uid');
  assert.equal(parsed.rules.players['$uid']['.write'], 'auth != null && auth.uid === $uid && newData.exists()');

  const expressions = collectRuleExpressions(parsed.rules);
  assert.ok(expressions.length > 20);
  for (const { path: rulePath, expr } of expressions) {
    assert.equal(
      hasBalancedParens(expr),
      true,
      `Unbalanced parentheses in ${rulePath}`
    );
    assert.notEqual(expr.trim(), 'true', `Unrestricted rule at ${rulePath}`);
  }
});

test('database.rules.json supports free_roam, stage_race, attack, all 4 real maps, all 7 attackCarIds paired with their signature abilities, hardened publicRooms, and private room read isolation', async () => {
  const { ATTACK_ABILITY_IDS, ATTACK_CAR_IDS, ATTACK_VEHICLE_ABILITY_MAP } = await import(
    '../game/attackConfig'
  );
  const { resolveAttackLoadout, sanitizeAttackCarId } = await import('./protocol');

  const raw = fs.readFileSync(path.resolve(process.cwd(), 'database.rules.json'), 'utf8');
  const parsed = JSON.parse(raw) as {
    rules: {
      publicRooms: { '$roomCode': { '.write': string; '.validate': string } };
      lobbies: {
        '$roomCode': {
          '.read'?: string;
          meta: { '.read': string; '.write': string; '.validate': string };
          slots: { '.read': string };
          players: {
            '.read': string;
            '$uid': { '.read': string; '.write': string; '.validate': string };
          };
          kicked: { '$uid': { '.read': string } };
          telemetry: { '.read': string };
          horns: { '.read': string };
          attackActions: {
            '.read': string;
            '.write': string;
            '$uid': {
              '.write': string;
              '$actionId': { '.write': string; '.validate': string };
            };
          };
          attackState: { '.read': string; '.write': string; '.validate': string };
        };
      };
    };
  };

  const pubWrite = parsed.rules.publicRooms['$roomCode']['.write'];
  const pubVal = parsed.rules.publicRooms['$roomCode']['.validate'];
  const lobbyNode = parsed.rules.lobbies['$roomCode'];
  const metaVal = lobbyNode.meta['.validate'];
  const playerWrite = lobbyNode.players['$uid']['.write'];
  const playerVal = lobbyNode.players['$uid']['.validate'];
  const actionWrite = lobbyNode.attackActions['$uid']['$actionId']['.write'];
  const actionVal = lobbyNode.attackActions['$uid']['$actionId']['.validate'];
  const stateWrite = lobbyNode.attackState['.write'];
  const stateVal = lobbyNode.attackState['.validate'];

  for (const val of [pubVal, metaVal]) {
    assert.ok(val.includes('free_roam|stage_race|attack'));
    assert.ok(val.includes('race|free_roam'));
    assert.ok(val.includes('ridge_road|after_the_rain|wind_valley|katunje_ridge'));
    assert.ok(val.includes('attackRulesVersion'));
  }

  // Hardened publicRooms: create checks meta/hostUid === auth.uid, update restricts unrelated callers
  assert.ok(pubWrite.includes("!data.exists() && newData.exists()"));
  assert.ok(pubWrite.includes("meta/hostUid').val() === auth.uid"));
  assert.ok(pubWrite.includes("meta/isPublic').val() !== false"));
  assert.ok(pubWrite.includes("data.child('playerCount').val() <= 1"));

  // Private room read isolation: no broad read on lobbies/$roomCode
  assert.equal(lobbyNode['.read'], undefined);
  assert.ok(lobbyNode.players['.read'].includes("players/' + auth.uid).exists()"));
  assert.ok(lobbyNode.players['.read'].includes("meta/isPublic').val() !== false"));
  assert.ok(lobbyNode.players['.read'].includes("meta/hasPassword').val() !== true"));
  assert.ok(lobbyNode.players['$uid']['.read'].includes('auth.uid === $uid'));
  assert.ok(lobbyNode.kicked['$uid']['.read'].includes('auth.uid === $uid'));
  for (const memberOnlyPath of [
    lobbyNode.telemetry['.read'],
    lobbyNode.horns['.read'],
    lobbyNode.attackActions['.read'],
    lobbyNode.attackState['.read'],
  ]) {
    assert.ok(memberOnlyPath.includes("players/' + auth.uid).exists()"));
  }

  // Preserves car_[1-7] and validates all 7 attackCarId + 7 signature ability pairs
  assert.ok(playerVal.includes('^car_[1-7]$'));
  const expectedAttackCarRegex = ATTACK_CAR_IDS.join('|');
  const expectedAbilityRegex = ATTACK_ABILITY_IDS.join('|');
  assert.ok(playerVal.includes(`^(${expectedAttackCarRegex})$`));
  assert.ok(playerVal.includes(`^(${expectedAbilityRegex})$`));
  assert.ok(actionVal.includes(`^(${expectedAbilityRegex})$`));
  for (const oldId of ['quick_shift', 'sand_skipper', 'steel_skin', 'decoy']) {
    assert.equal(raw.includes(oldId), false, `Old ability ${oldId} must not appear in database.rules.json`);
  }
  for (const carId of ATTACK_CAR_IDS) {
    const abId = ATTACK_VEHICLE_ABILITY_MAP[carId];
    assert.ok(
      playerVal.includes(`'${carId}' && newData.child('selectedAbility').val() === '${abId}'`),
      `Missing pairing rule for ${carId} -> ${abId} in players/$uid`
    );
    assert.ok(
      actionVal.includes(`'${carId}' && newData.child('selectedAbility').val() === '${abId}'`),
      `Missing pairing rule for ${carId} -> ${abId} in attackActions`
    );
    assert.equal(sanitizeAttackCarId(carId), carId);
    assert.deepEqual(resolveAttackLoadout(carId, 'afterburner'), {
      attackCarId: carId,
      selectedAbility: abId,
    });
  }
  assert.ok(playerWrite.includes('selectedAbility'));
  assert.ok(playerWrite.includes('attackCarId'));
  assert.equal(sanitizeAttackCarId('attack_invalid'), undefined);
  assert.equal(sanitizeAttackCarId('car_1'), undefined);

  // Attack combat permissions: self-only action submission, host-only attackState
  assert.ok(actionWrite.includes('auth.uid === $uid'));
  assert.ok(actionWrite.includes("meta/gameMode').val() === 'attack'"));
  assert.ok(actionVal.includes('<= 128'));
  assert.ok(actionVal.includes('selectedAbility'));
  assert.ok(actionVal.includes('use_item|discard_item|use_ability|claim_box|respawn_protect'));

  assert.ok(stateWrite.includes("meta/hostUid').val() === auth.uid"));
  assert.ok(stateWrite.includes("meta/gameMode').val() === 'attack'"));
  assert.ok(stateVal.includes('hostGeneration'));
});

test('Firebase auth client waits for initial auth restoration and never overwrites a signed-in account with anonymous sign-in', () => {
  const clientSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/firebase/client.ts'), 'utf8');
  assert.ok(clientSrc.includes('export async function waitForAuthReady'));
  assert.ok(clientSrc.includes('authReadySettled'));

  const guestFnStart = clientSrc.indexOf('export async function signInAsGuestAccount');
  assert.ok(guestFnStart > 0);
  const guestFnBody = clientSrc.slice(guestFnStart, guestFnStart + 420);
  assert.ok(guestFnBody.includes('waitForAuthReady()'));
  assert.equal(guestFnBody.includes('auth.currentUser?.isAnonymous'), false);
  assert.ok(guestFnBody.includes('if (auth.currentUser)'));
});

