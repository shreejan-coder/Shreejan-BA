import { computeRaceStandings } from '../src/multiplayer/protocol';
import type {
  RaceStandingsItem,
  RoomPlayerSnapshot,
  VehicleStatePacket,
} from '../src/multiplayer/types';

export class RaceManager {
  public recordPlayerFinish(params: {
    players: RoomPlayerSnapshot[];
    states: Map<string, VehicleStatePacket>;
    playerId: string;
    finishTimeSec: number;
    currentS: number;
    checkpointIndex: number;
    raceStartAtMs: number | null;
    serverNowMs: number;
  }): {
    standings: RaceStandingsItem[];
    allConnectedFinished: boolean;
    validatedFinishSec: number;
  } {
    const player = params.players.find((p) => p.playerId === params.playerId);
    if (!player) {
      return {
        standings: computeRaceStandings(params.players, params.states),
        allConnectedFinished: false,
        validatedFinishSec: params.finishTimeSec,
      };
    }

    const elapsedServerSec =
      params.raceStartAtMs && params.serverNowMs > params.raceStartAtMs
        ? (params.serverNowMs - params.raceStartAtMs) / 1000
        : params.finishTimeSec;

    // Guard against forged unrealistically low finish times (allow 1.2s tolerance for client clock)
    const minPlausible = Math.max(2, elapsedServerSec - 1.5);
    const validatedFinishSec =
      player.finishTimeSec ?? Math.max(minPlausible, Number(params.finishTimeSec.toFixed(3)));

    player.raceStatus = 'finished';
    player.finishTimeSec = validatedFinishSec;

    const existingState = params.states.get(params.playerId);
    if (existingState) {
      existingState.finished = true;
      existingState.finishTimeSec = validatedFinishSec;
      existingState.raceStatus = 'finished';
      existingState.currentS = Math.max(existingState.currentS, params.currentS);
      existingState.checkpointIndex = Math.max(
        existingState.checkpointIndex,
        params.checkpointIndex
      );
    }

    const standings = computeRaceStandings(params.players, params.states);
    const activeConnected = params.players.filter(
      (p) => p.connected && p.raceStatus !== 'retired' && p.raceStatus !== 'disconnected'
    );
    const allConnectedFinished =
      activeConnected.length > 0 &&
      activeConnected.every((p) => p.raceStatus === 'finished');

    return {
      standings,
      allConnectedFinished,
      validatedFinishSec,
    };
  }
}
