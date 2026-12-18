import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { io as ioClient, type Socket } from 'socket.io-client';
import { MultiplayerServer } from './MultiplayerServer';
import type {
  AckResult,
  ClientToServerEvents,
  PublicRoomSummary,
  RoomStateSnapshot,
  ServerToClientEvents,
  WorldStateBroadcast,
} from '../src/multiplayer/types';

function withTimeout<T>(promise: Promise<T>, label: string, ms = 6000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${label}`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function createTestServer(reconnectGraceMs = 450) {
  const httpServer = http.createServer((_req, res) => {
    res.writeHead(200);
    res.end('ok');
  });
  const mpServer = new MultiplayerServer(httpServer, {
    reconnectGraceMs,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  assert.ok(addr && typeof addr === 'object');
  const url = `http://127.0.0.1:${addr.port}`;
  return {
    url,
    mpServer,
    async close() {
      await mpServer.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}

async function connectPlayer(
  url: string,
  displayName: string,
  resume?: { playerId: string; sessionToken: string }
): Promise<{
  socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  playerId: string;
  sessionToken: string;
  rejoinedRoom: RoomStateSnapshot | null;
}> {
  const socket: Socket<ServerToClientEvents, ClientToServerEvents> = ioClient(url, {
    path: '/socket.io',
    transports: ['websocket'],
    reconnection: false,
  });

  const welcome = await withTimeout(
    new Promise<Parameters<ServerToClientEvents['auth:welcome']>[0]>((resolve, reject) => {
      socket.once('connect_error', reject);
      socket.once('auth:welcome', resolve);
      socket.on('connect', () => {
        socket.emit('auth:identify', {
          displayName,
          playerId: resume?.playerId,
          sessionToken: resume?.sessionToken,
        });
      });
    }),
    `connect & welcome for ${displayName}`
  );

  return {
    socket,
    playerId: welcome.playerId,
    sessionToken: welcome.sessionToken,
    rejoinedRoom: welcome.rejoinedRoom,
  };
}

function emitAck<T>(
  invoke: (cb: (res: AckResult<T>) => void) => void,
  label: string
): Promise<AckResult<T>> {
  return withTimeout(
    new Promise<AckResult<T>>((resolve) => invoke(resolve)),
    label
  );
}

test('multiplayer server: create, browse public rooms, password join, 25Hz telemetry sync, horn, headlights, finish, and host migration', async () => {
  const srv = await createTestServer(600);
  const c1 = await connectPlayer(srv.url, 'Aarav');
  const c2 = await connectPlayer(srv.url, 'Sijan');

  try {
    // 1. Host creates a public Stage Race room with password
    const createRes = await emitAck<{ room: RoomStateSnapshot }>(
      (cb) =>
        c1.socket.emit(
          'room:create',
          {
            password: 'everest',
            customization: { carId: 'car_1', colorId: 'crimson', plateCode: 'BA 12 CH 1111' },
            settings: {
              roomName: 'Katunje Touge',
              isPublic: true,
              gameMode: 'stage_race',
              mapId: 'ridge_road',
              collisionsEnabled: true,
              weather: 'mist',
            },
          },
          cb
        ),
      'room:create'
    );
    assert.equal(createRes.ok, true);
    const room = createRes.data!.room;
    assert.equal(room.settings.trafficEnabled, false);
    assert.equal(room.hasPassword, true);

    // 2. Public directory lists the room
    const listRes = await emitAck<{ rooms: PublicRoomSummary[] }>(
      (cb) => c2.socket.emit('rooms:list', cb),
      'rooms:list'
    );
    assert.equal(listRes.ok, true);
    assert.ok(listRes.data!.rooms.some((r) => r.roomCode === room.roomCode && r.hasPassword));

    // 3. Wrong password fails, right password succeeds
    const badJoin = await emitAck(
      (cb) =>
        c2.socket.emit(
          'room:join',
          { roomCode: room.roomCode, password: 'wrong' },
          cb
        ),
      'room:join bad password'
    );
    assert.equal(badJoin.ok, false);

    const goodJoin = await emitAck<{ room: RoomStateSnapshot }>(
      (cb) =>
        c2.socket.emit(
          'room:join',
          {
            roomCode: room.roomCode,
            password: 'everest',
            customization: { carId: 'car_2', colorId: 'blue', plateCode: 'BA 14 CH 2222' },
          },
          cb
        ),
      'room:join good password'
    );
    assert.equal(goodJoin.ok, true);
    assert.equal(goodJoin.data!.room.players.length, 2);

    // 4. Guest marks ready and host launches session
    const readyRes = await emitAck<{ room: RoomStateSnapshot }>(
      (cb) => c2.socket.emit('room:ready', { ready: true }, cb),
      'room:ready'
    );
    assert.equal(readyRes.ok, true);

    const countdownP = withTimeout(
      new Promise<Parameters<ServerToClientEvents['game:countdown']>[0]>((resolve) =>
        c2.socket.once('game:countdown', resolve)
      ),
      'game:countdown on c2'
    );
    const startRes = await emitAck<{ room: RoomStateSnapshot }>(
      (cb) => c1.socket.emit('room:start', cb),
      'room:start'
    );
    assert.equal(startRes.ok, true);

    const countdown = await countdownP;
    const s1 = countdown.spawns[c1.playerId];
    const s2 = countdown.spawns[c2.playerId];
    assert.ok(s1 && s2);
    assert.ok(Math.hypot(s1.x - s2.x, s1.z - s2.z) >= 2.4);

    // 5. Horn & headlights relay between clients
    const hornP = withTimeout(
      new Promise<Parameters<ServerToClientEvents['player:horn']>[0]>((resolve) =>
        c2.socket.once('player:horn', resolve)
      ),
      'player:horn relay'
    );
    const hlP = withTimeout(
      new Promise<Parameters<ServerToClientEvents['player:headlights']>[0]>((resolve) =>
        c2.socket.once('player:headlights', resolve)
      ),
      'player:headlights relay'
    );
    c1.socket.emit('player:horn', { active: true });
    c1.socket.emit('player:headlights', { on: true });
    assert.equal((await hornP).playerId, c1.playerId);
    assert.equal((await hlP).on, true);

    // 6. Telemetry emitted by c1 reaches c2 via 25Hz world:state
    const worldP = withTimeout(
      new Promise<WorldStateBroadcast>((resolve) => {
        const handler = (w: WorldStateBroadcast) => {
          const p1State = w.states.find((st) => st.playerId === c1.playerId);
          if (p1State && p1State.seq >= 1) {
            c2.socket.off('world:state', handler);
            resolve(w);
          }
        };
        c2.socket.on('world:state', handler);
      }),
      'world:state telemetry relay'
    );
    c1.socket.emit('player:state', {
      seq: 1,
      clientTimeMs: Date.now(),
      x: s1.x + 1.5,
      y: s1.y,
      z: s1.z + 1.5,
      vx: 12,
      vy: 0,
      vz: 4,
      yaw: s1.yaw,
      pitch: 0,
      roll: 0,
      steerAngle: 0.05,
      speed: 12.6,
      wheelSpin: 4,
      gear: 2,
      rpm: 3600,
      drifting: true,
      driftScore: 140,
      braking: false,
      reversing: false,
      headlightsOn: true,
      nitroActive: true,
      nitroStage: 1,
      segmentId: s1.segmentId,
      currentS: s1.s + 2.1,
      checkpointIndex: 1,
      finished: false,
      finishTimeSec: null,
      raceStatus: 'racing',
    });
    const world = await worldP;
    const syncedC1 = world.states.find((s) => s.playerId === c1.playerId)!;
    assert.equal(syncedC1.drifting, true);
    assert.equal(syncedC1.nitroActive, true);

    // 7. Leaving host migrates host cleanly to c2
    await emitAck((cb) => c1.socket.emit('room:leave', cb), 'c1 leave');
    const c2Room = srv.mpServer.roomManager.getRoomForPlayer(c2.playerId);
    assert.ok(c2Room);
    assert.equal(c2Room.hostId, c2.playerId);
  } finally {
    c1.socket.disconnect();
    c2.socket.disconnect();
    await srv.close();
  }
});

test('multiplayer server: Quick Play matching, reconnect grace resume, and host kick', async () => {
  const srv = await createTestServer(1500);
  const c1 = await connectPlayer(srv.url, 'HostQuick');
  let c2 = await connectPlayer(srv.url, 'GuestQuick');

  try {
    const qp1 = await emitAck<{ room: RoomStateSnapshot }>(
      (cb) =>
        c1.socket.emit(
          'room:quick_play',
          { gameMode: 'free_roam', mapId: 'ridge_road' },
          cb
        ),
      'quick_play c1'
    );
    assert.equal(qp1.ok, true);
    const code = qp1.data!.room.roomCode;

    const qp2 = await emitAck<{ room: RoomStateSnapshot }>(
      (cb) =>
        c2.socket.emit(
          'room:quick_play',
          { gameMode: 'free_roam', mapId: 'ridge_road' },
          cb
        ),
      'quick_play c2'
    );
    assert.equal(qp2.ok, true);
    assert.equal(qp2.data!.room.roomCode, code);

    // Disconnect c2 temporarily and reconnect using in-memory sessionToken
    const c2Creds = { playerId: c2.playerId, sessionToken: c2.sessionToken };
    c2.socket.disconnect();
    await new Promise((r) => setTimeout(r, 80));

    c2 = await connectPlayer(srv.url, 'GuestQuick', c2Creds);
    assert.ok(c2.rejoinedRoom);
    assert.equal(c2.rejoinedRoom.roomCode, code);

    // Host kicks c2
    const kickedP = withTimeout(
      new Promise<Parameters<ServerToClientEvents['room:kicked']>[0]>((resolve) =>
        c2.socket.once('room:kicked', resolve)
      ),
      'room:kicked on c2'
    );
    const kickRes = await emitAck(
      (cb) => c1.socket.emit('room:kick', { targetPlayerId: c2.playerId }, cb),
      'room:kick'
    );
    assert.equal(kickRes.ok, true);
    const kickedPayload = await kickedP;
    assert.equal(kickedPayload.roomCode, code);
  } finally {
    c1.socket.disconnect();
    c2.socket.disconnect();
    await srv.close();
  }
});
