import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMultiplayerStandings,
  canAwardMultiplayerResult,
  canStartMultiplayerRace,
  computeSyncedCountdownRemainingSec,
  findAvailableSlotIndex,
  generateRoomCode,
  interpolateTelemetrySample,
  isLobbyExpired,
  ROOM_CODE_ALPHABET,
  selectNextHostUid,
  validateRoomCode,
} from './multiplayerPure';
import type { CompactTelemetryPayload, LobbyMeta, LobbyPlayer } from './multiplayerTypes';

function makeMeta(overrides: Partial<LobbyMeta> = {}): LobbyMeta {
  return {
    roomCode: 'ABCD23',
    hostUid: 'u1',
    eventId: 'ridge_road',
    difficulty: 'medium',
    maxPlayers: 6,
    status: 'waiting',
    runId: 'mp_run_1',
    countdownStartAt: null,
    raceStartAt: null,
    createdAt: 100000,
    updatedAt: 100000,
    ...overrides,
  };
}

function makePlayer(uid: string, overrides: Partial<LobbyPlayer> = {}): LobbyPlayer {
  return {
    uid,
    displayName: `Player ${uid}`,
    carId: 'car_1',
    slotIndex: 0,
    ready: true,
    connected: true,
    joinedAt: 100000,
    lastSeen: 100000,
    sessionId: `sess_${uid}`,
    raceStatus: 'grid',
    finishTimeSec: null,
    ...overrides,
  };
}

test('room code generation & validation avoid confusing characters O, 0, I, 1', () => {
  for (let i = 0; i < 40; i++) {
    const code = generateRoomCode();
    assert.equal(code.length, 6);
    assert.equal(/[O0I1]/.test(code), false);
    for (const ch of code) {
      assert.ok(ROOM_CODE_ALPHABET.includes(ch));
    }
    assert.equal(validateRoomCode(code).valid, true);
  }
  assert.equal(validateRoomCode('AB01CD').valid, false);
  assert.equal(validateRoomCode('ABC').valid, false);
  assert.equal(validateRoomCode('').valid, false);
});

test('start gate requires host, waiting status, >= 2 connected players, and all ready', () => {
  const meta = makeMeta();
  const p1 = makePlayer('u1', { ready: true, connected: true, slotIndex: 0 });
  const p2 = makePlayer('u2', { ready: false, connected: true, slotIndex: 1 });

  assert.equal(canStartMultiplayerRace(meta, { u1: p1 }, 'u1').canStart, false);
  assert.equal(canStartMultiplayerRace(meta, { u1: p1, u2: p2 }, 'u2').canStart, false);
  assert.equal(canStartMultiplayerRace(meta, { u1: p1, u2: p2 }, 'u1').canStart, false);

  const p2Ready = makePlayer('u2', { ready: true, connected: true, slotIndex: 1 });
  assert.equal(canStartMultiplayerRace(meta, { u1: p1, u2: p2Ready }, 'u1').canStart, true);
});

test('selectNextHostUid picks earliest connected player and findAvailableSlotIndex respects maxPlayers', () => {
  const players = {
    u1: makePlayer('u1', { connected: false, joinedAt: 10 }),
    u3: makePlayer('u3', { connected: true, joinedAt: 30 }),
    u2: makePlayer('u2', { connected: true, joinedAt: 20 }),
  };
  assert.equal(selectNextHostUid(players, 'u1'), 'u2');
  assert.equal(findAvailableSlotIndex({ '0': 'u1', '1': 'u2' }, 3), 2);
  assert.equal(findAvailableSlotIndex({ '0': 'u1', '1': 'u2' }, 2), null);
});

test('lobby expiration detects empty abandoned rooms', () => {
  const meta = makeMeta({ updatedAt: 1000, createdAt: 1000 });
  assert.equal(isLobbyExpired(meta, { u1: makePlayer('u1', { connected: false }) }, 1000 + 6 * 60 * 1000), true);
  assert.equal(isLobbyExpired(meta, { u1: makePlayer('u1', { connected: true }) }, 1000 + 6 * 60 * 1000), false);
});

test('synced countdown, standings order, disconnect exclusion, and anti-duplicate rewards', () => {
  assert.equal(computeSyncedCountdownRemainingSec(10300, 7300), 3);
  assert.equal(computeSyncedCountdownRemainingSec(10300, 11000), 0);

  const standings = buildMultiplayerStandings({
    localUid: 'u1',
    localDisplayName: 'Alice',
    localCarId: 'car_2',
    localSlotIndex: 0,
    localX: 10,
    localZ: 20,
    localS: 500,
    localFinished: false,
    localFinishTimeSec: null,
    localRaceStatus: 'racing',
    remoteRacers: [
      {
        uid: 'u2',
        displayName: 'Bob',
        carId: 'car_1',
        slotIndex: 1,
        connected: true,
        raceStatus: 'finished',
        finishTimeSec: 91.5,
        telemetry: null,
      },
      {
        uid: 'u3',
        displayName: 'Charlie',
        carId: 'car_4',
        slotIndex: 2,
        connected: false,
        raceStatus: 'disconnected',
        finishTimeSec: null,
        telemetry: {
          uid: 'u3',
          x: 0,
          y: 0,
          z: 0,
          yaw: 0,
          vx: 0,
          vz: 0,
          speed: 0,
          steerAngle: 0,
          brake: false,
          nitroActive: false,
          nitroStage: 0,
          currentS: 900, // ahead before disconnecting, must still rank below active racers
          checkpointIndex: 2,
          finished: false,
          finishTimeSec: null,
          raceStatus: 'disconnected',
          updatedAt: 5000,
        },
      },
    ],
  });

  assert.deepEqual(
    standings.standings.map((s) => s.uid),
    ['u2', 'u1', 'u3']
  );
  assert.equal(standings.localPosition, 2);

  assert.equal(
    canAwardMultiplayerResult({
      finished: false,
      finishTimeSec: null,
      raceStatus: 'disconnected',
      runId: 'mp_run_1',
      awardedRunIds: [],
    }),
    false
  );
  assert.equal(
    canAwardMultiplayerResult({
      finished: true,
      finishTimeSec: 94.2,
      raceStatus: 'finished',
      runId: 'mp_run_1',
      awardedRunIds: [],
    }),
    true
  );
  assert.equal(
    canAwardMultiplayerResult({
      finished: true,
      finishTimeSec: 94.2,
      raceStatus: 'finished',
      runId: 'mp_run_1',
      awardedRunIds: ['mp_run_1'],
    }),
    false
  );
});

test('interpolateTelemetrySample smoothly blends position and shortest yaw arc', () => {
  const prev: CompactTelemetryPayload = {
    uid: 'u2',
    x: 0,
    y: 10,
    z: 0,
    yaw: 0,
    vx: 10,
    vz: 0,
    speed: 10,
    steerAngle: 0,
    brake: false,
    nitroActive: false,
    nitroStage: 0,
    currentS: 10,
    checkpointIndex: 0,
    finished: false,
    finishTimeSec: null,
    raceStatus: 'racing',
    updatedAt: 1000,
  };
  const curr: CompactTelemetryPayload = {
    ...prev,
    x: 10,
    y: 12,
    yaw: Math.PI / 2,
    updatedAt: 1100,
  };
  const mid = interpolateTelemetrySample(prev, curr, 1050);
  assert.ok(Math.abs(mid.x - 5) < 0.01);
  assert.ok(Math.abs(mid.y - 11) < 0.01);
  assert.ok(Math.abs(mid.yaw - Math.PI / 4) < 0.01);
});
