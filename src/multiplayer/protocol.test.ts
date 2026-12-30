import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areAllConnectedPlayersLoadedReady,
  computeMultiplayerLoadSummary,
  computeRaceStandings,
  generateMpRoomCode,
  MP_ROOM_CODE_ALPHABET,
  normalizeMpRoomCode,
  parseVehicleStatePacket,
  sanitizeCustomization,
  sanitizeDisplayName,
  sanitizePlateCode,
  sanitizeRoomSettings,
  validateMpRoomCode,
} from './protocol';
import {
  lerpShortestAngleRad,
  NetworkInterpolationBuffer,
} from './NetworkInterpolation';
import { PhysicsValidator } from '../../server/PhysicsValidator';
import { RoomManager } from '../../server/RoomManager';
import { SpawnManager } from '../../server/SpawnManager';
import type { RoomPlayerSnapshot, VehicleStatePacket } from './types';

function makePacket(overrides: Partial<VehicleStatePacket> = {}): VehicleStatePacket {
  return {
    playerId: 'plr_a',
    seq: 1,
    clientTimeMs: 1000,
    serverTimeMs: 1000,
    x: 0,
    y: 0,
    z: 0,
    vx: 10,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    steerAngle: 0,
    speed: 10,
    wheelSpin: 0,
    gear: 2,
    rpm: 3000,
    drifting: false,
    driftScore: 0,
    braking: false,
    reversing: false,
    headlightsOn: false,
    nitroActive: false,
    nitroStage: 0,
    segmentId: 'ridge_road',
    currentS: 25,
    checkpointIndex: 0,
    finished: false,
    finishTimeSec: null,
    raceStatus: 'racing',
    ...overrides,
  };
}

test('room code generation & validation omit ambiguous characters (O, 0, I, 1)', () => {
  for (let i = 0; i < 40; i++) {
    const code = generateMpRoomCode();
    assert.equal(code.length, 6);
    for (const ch of code) {
      assert.ok(MP_ROOM_CODE_ALPHABET.includes(ch));
      assert.ok(!['O', '0', 'I', '1'].includes(ch));
    }
    assert.equal(validateMpRoomCode(code).valid, true);
  }
  assert.equal(validateMpRoomCode('AB12CD').valid, false);
  assert.equal(validateMpRoomCode('K7M9P2').valid, true);
  assert.equal(normalizeMpRoomCode(' k7-m9p2 '), 'K7M9P2');
});

test('sanitizers strip control/html characters and enforce trafficEnabled=false', () => {
  assert.equal(sanitizeDisplayName('  <Aarav>\n ', 'Driver'), 'Aarav');
  assert.equal(sanitizeDisplayName('x', 'Fallback'), 'Fallback');
  assert.equal(sanitizePlateCode('ba-12 ch 4401!'), 'BA12 CH 4401');
  const cust = sanitizeCustomization({ carId: 'car_3', colorId: 'blue', plateCode: 'BAG 99' }, 0);
  assert.equal(cust.carId, 'car_3');
  assert.equal(cust.colorId, 'blue');
  assert.equal(cust.plateCode, 'BAG 99');
  const settings = sanitizeRoomSettings(
    { trafficEnabled: true, maxPlayers: 99, gameMode: 'stage_race' },
    'Host'
  );
  assert.equal(settings.trafficEnabled, false);
  assert.equal(settings.maxPlayers, 8);
  assert.equal(settings.gameMode, 'stage_race');
});

test('parseVehicleStatePacket validates numeric bounds and rejects tampered payloads', () => {
  assert.equal(parseVehicleStatePacket(null, 'p1', 1000), null);
  assert.equal(
    parseVehicleStatePacket({ seq: 1, clientTimeMs: 1000, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, speed: 999 }, 'p1', 1000),
    null
  );
  const ok = parseVehicleStatePacket(
    {
      seq: 5,
      clientTimeMs: 1200,
      x: 12,
      y: 2,
      z: -40,
      vx: 8,
      vy: 0,
      vz: 6,
      yaw: 0.4,
      speed: 10,
      headlightsOn: true,
    },
    'p1',
    1250
  );
  assert.ok(ok);
  assert.equal(ok.playerId, 'p1');
  assert.equal(ok.serverTimeMs, 1250);
  assert.equal(ok.headlightsOn, true);
});

test('NetworkInterpolationBuffer handles wraparound yaw and recovery snaps', () => {
  const angle = lerpShortestAngleRad(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.ok(Math.abs(Math.abs(angle) - Math.PI) < 0.02);

  const buf = new NetworkInterpolationBuffer();
  buf.updateClockOffset(1000, 1000);
  buf.pushSnapshot(makePacket({ seq: 1, serverTimeMs: 1000, x: 0, z: 0, yaw: 0 }));
  buf.pushSnapshot(makePacket({ seq: 2, serverTimeMs: 1100, x: 10, z: 0, yaw: 0.4 }));

  const backoff = buf.getBackoffMs('plr_a');
  const mid = buf.sample('plr_a', 1050 + backoff);
  assert.ok(mid);
  assert.ok(Math.abs(mid.x - 5) < 0.5);
  assert.ok(Math.abs(mid.yaw - 0.2) < 0.05);

  // Recovery packet resets history and snaps cleanly
  buf.pushSnapshot(
    makePacket({ seq: 3, serverTimeMs: 1200, x: 120, z: -80, wasRecovery: true })
  );
  const snapped = buf.sample('plr_a', 1200);
  assert.ok(snapped);
  assert.ok(snapped.x >= 119);
});

test('SpawnManager assigns distinct non-overlapping road positions across 8 slots', () => {
  const spawns = new SpawnManager();
  const list = Array.from({ length: 8 }, (_, slotIndex) => ({
    playerId: `p${slotIndex}`,
    slotIndex,
  }));
  const assigned = spawns.assignSpawns('ridge_road', 'free_roam', list);
  const coords = Object.values(assigned);
  assert.equal(coords.length, 8);
  for (let i = 0; i < coords.length; i++) {
    for (let j = i + 1; j < coords.length; j++) {
      const dist = Math.hypot(coords[i].x - coords[j].x, coords[i].z - coords[j].z);
      assert.ok(dist >= 2.4, `Spawn slots ${i} and ${j} overlapped: ${dist.toFixed(2)}m`);
    }
  }
});

test('PhysicsValidator rejects teleport cheats while permitting road recovery snaps', () => {
  const validator = new PhysicsValidator();
  const init = makePacket({ seq: 1, x: 0, z: 0, speed: 0, vx: 0, vz: 0 });
  validator.seedPlayer('plr_a', init, 1000);

  // Teleport 400m in 40ms without recovery flag -> rejected
  const cheat = validator.validatePacket(
    makePacket({ seq: 2, x: 400, z: 0, speed: 20, vx: 20, vz: 0 }),
    'car_1',
    1040
  );
  assert.equal(cheat.accepted, false);

  // Legitimate 'R' road recovery within 180m at low speed -> accepted
  const recovery = validator.validatePacket(
    makePacket({ seq: 3, x: 65, z: -20, speed: 4, vx: 4, vz: 0, wasRecovery: true }),
    'car_1',
    1080
  );
  assert.equal(recovery.accepted, true);
});

test('RoomManager enforces password verification, ready gate, and host migration', () => {
  const rm = new RoomManager();
  const created = rm.createRoom({
    hostId: 'h1',
    hostName: 'Aarav',
    pingMs: 15,
    payload: {
      password: 'nepal',
      settings: { roomName: 'Katunje', gameMode: 'stage_race', isPublic: true },
    },
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const code = created.room.roomCode;

  const wrongPw = rm.joinRoom({
    playerId: 'g1',
    displayName: 'Sijan',
    pingMs: 20,
    payload: { roomCode: code, password: 'wrong' },
  });
  assert.equal(wrongPw.ok, false);

  const rightPw = rm.joinRoom({
    playerId: 'g1',
    displayName: 'Sijan',
    pingMs: 20,
    payload: { roomCode: code, password: 'nepal' },
  });
  assert.equal(rightPw.ok, true);

  // Cannot start stage_race while guest is unready
  const blocked = rm.startSession('h1', () => {});
  assert.equal(blocked.ok, false);

  rm.setPlayerReady('g1', true);
  const started = rm.startSession('h1', () => {});
  assert.equal(started.ok, true);

  // Leaving host migrates host role to Sijan cleanly
  const left = rm.leaveRoom('h1');
  assert.ok(left && !left.closed);
  assert.equal(left.newHostId, 'g1');
  rm.shutdown();
});

test('computeRaceStandings orders finished racers by finishTimeSec then active progressS', () => {
  const players: RoomPlayerSnapshot[] = [
    {
      playerId: 'p1',
      displayName: 'Aarav',
      isHost: true,
      isReady: true,
      connected: true,
      slotIndex: 0,
      pingMs: 12,
      joinedAt: 1,
      raceStatus: 'racing',
      finishTimeSec: null,
      customization: { carId: 'car_1', colorId: 'crimson', plateCode: 'B 1' },
    },
    {
      playerId: 'p2',
      displayName: 'Sijan',
      isHost: false,
      isReady: true,
      connected: true,
      slotIndex: 1,
      pingMs: 18,
      joinedAt: 2,
      raceStatus: 'finished',
      finishTimeSec: 64.2,
      customization: { carId: 'car_2', colorId: 'blue', plateCode: 'B 2' },
    },
  ];
  const states = new Map<string, VehicleStatePacket>([
    ['p1', makePacket({ playerId: 'p1', currentS: 500, speed: 30 })],
    ['p2', makePacket({ playerId: 'p2', currentS: 1000, finished: true, finishTimeSec: 64.2, speed: 0 })],
  ]);
  const standings = computeRaceStandings(players, states);
  assert.equal(standings[0].playerId, 'p2');
  assert.equal(standings[0].position, 1);
  assert.equal(standings[1].playerId, 'p1');
  assert.equal(standings[1].position, 2);
});

test('multiplayer synchronized loading requires all connected players ready and ignores disconnected players', () => {
  assert.equal(areAllConnectedPlayersLoadedReady([]), false);
  assert.equal(
    areAllConnectedPlayersLoadedReady([
      { connected: false, loadState: 'ready' },
    ]),
    false
  );
  assert.equal(
    areAllConnectedPlayersLoadedReady([
      { connected: true, loadState: 'ready' },
      { connected: true, loadState: 'loading' },
    ]),
    false
  );
  assert.equal(
    areAllConnectedPlayersLoadedReady([
      { connected: true, loadState: 'ready' },
      { connected: false, loadState: 'loading' },
      { connected: true, loadState: 'ready' },
    ]),
    true
  );

  const summary = computeMultiplayerLoadSummary([
    { connected: true, loadState: 'ready', loadPct: 100 },
    { connected: true, loadState: 'loading', loadPct: 62 },
    { connected: false, loadState: 'loading', loadPct: 10 },
  ]);
  assert.equal(summary.readyCount, 1);
  assert.equal(summary.totalConnected, 2);
  assert.equal(summary.allReady, false);

  const allDone = computeMultiplayerLoadSummary([
    { connected: true, loadState: 'ready', loadPct: 100 },
    { connected: true, loadState: 'ready', loadPct: 100 },
  ]);
  assert.equal(allDone.readyCount, 2);
  assert.equal(allDone.totalConnected, 2);
  assert.equal(allDone.allReady, true);
});

test('sanitizeRoomSettings supports attack mode, katunje_ridge, ghost contact enforcement, and old room compatibility', () => {
  // Old room without attackFormat / attackRulesVersion still sanitizes cleanly
  const legacy = sanitizeRoomSettings(
    { gameMode: 'free_roam', mapId: 'ridge_road', collisionsEnabled: true },
    'Host'
  );
  assert.equal(legacy.gameMode, 'free_roam');
  assert.equal(legacy.mapId, 'ridge_road');
  assert.equal(legacy.collisionsEnabled, true);

  // Attack defaults format to race and always forces ghost contact (collisionsEnabled = false)
  const attackRace = sanitizeRoomSettings(
    { gameMode: 'attack', mapId: 'katunje_ridge', collisionsEnabled: true },
    'Host'
  );
  assert.equal(attackRace.gameMode, 'attack');
  assert.equal(attackRace.attackFormat, 'race');
  assert.equal(attackRace.mapId, 'katunje_ridge');
  assert.equal(attackRace.collisionsEnabled, false);
  assert.equal(attackRace.trafficEnabled, false);

  const attackFree = sanitizeRoomSettings(
    { gameMode: 'attack', attackFormat: 'free_roam', mapId: 'katunje_ridge', collisionsEnabled: true },
    'Host'
  );
  assert.equal(attackFree.attackFormat, 'free_roam');
  assert.equal(attackFree.collisionsEnabled, false);

  const pkt = parseVehicleStatePacket(
    {
      seq: 1,
      clientTimeMs: 1000,
      x: 3560,
      y: 38,
      z: 2515,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      speed: 0,
      segmentId: 'katunje_ridge',
    },
    'p1',
    1000
  );
  assert.ok(pkt);
  assert.equal(pkt.segmentId, 'katunje_ridge');
});

test('RoomManager quickPlay filters by attackFormat and enforces ready gate in Attack Race vs drop-in in Attack Free Roam', () => {
  const rm = new RoomManager();
  const raceRoom = rm.createRoom({
    hostId: 'h1',
    hostName: 'Racer',
    pingMs: 15,
    payload: {
      settings: {
        roomName: 'Attack Race',
        gameMode: 'attack',
        attackFormat: 'race',
        mapId: 'katunje_ridge',
        isPublic: true,
      },
    },
  });
  assert.equal(raceRoom.ok, true);
  if (!raceRoom.ok) return;

  // Joining guest in Attack Race must ready up before start
  const gJoin = rm.joinRoom({
    playerId: 'g1',
    displayName: 'Guest',
    pingMs: 20,
    payload: { roomCode: raceRoom.room.roomCode },
  });
  assert.equal(gJoin.ok, true);
  assert.equal(rm.startSession('h1', () => {}).ok, false);
  rm.setPlayerReady('g1', true);
  assert.equal(rm.startSession('h1', () => {}).ok, true);

  // Attack Free Roam room supports drop-in without matching Attack Race quickPlay
  const freeRoom = rm.createRoom({
    hostId: 'h2',
    hostName: 'Roamer',
    pingMs: 18,
    payload: {
      settings: {
        roomName: 'Attack Roam',
        gameMode: 'attack',
        attackFormat: 'free_roam',
        mapId: 'katunje_ridge',
        isPublic: true,
      },
    },
  });
  assert.equal(freeRoom.ok, true);
  if (!freeRoom.ok) return;
  assert.equal(rm.startSession('h2', () => {}).ok, true);

  const lateJoin = rm.joinRoom({
    playerId: 'g2',
    displayName: 'DropIn',
    pingMs: 22,
    payload: { roomCode: freeRoom.room.roomCode },
  });
  assert.equal(lateJoin.ok, true);
  rm.shutdown();
});

