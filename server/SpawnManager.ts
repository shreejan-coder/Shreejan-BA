import { yawFromTangent } from '../src/game/physics';
import { getRoadSurfaceY } from '../src/game/terrainHeight';
import { getSampleAtS, getTrackData } from '../src/game/tracks';
import type { EventId, TrackData } from '../src/game/types';
import type { GameModeId, PlayerSpawnPoint } from '../src/multiplayer/types';

interface SlotTemplate {
  s: number;
  lateralOffset: number;
}

// Staggered 2-wide grid slots up to 8 players on open road straightaways (>= 3m apart)
const STAGE_GRID_TEMPLATES: readonly SlotTemplate[] = [
  { s: 28.0, lateralOffset: -1.85 },
  { s: 28.0, lateralOffset: 1.85 },
  { s: 22.0, lateralOffset: -1.85 },
  { s: 22.0, lateralOffset: 1.85 },
  { s: 16.0, lateralOffset: -1.85 },
  { s: 16.0, lateralOffset: 1.85 },
  { s: 10.0, lateralOffset: -1.85 },
  { s: 10.0, lateralOffset: 1.85 },
];

// Free Roam spawns start slightly spaced out on the straight before Katunje/starting gate
const FREE_ROAM_TEMPLATES: readonly SlotTemplate[] = [
  { s: 14.0, lateralOffset: -1.75 },
  { s: 14.0, lateralOffset: 1.75 },
  { s: 21.0, lateralOffset: -1.75 },
  { s: 21.0, lateralOffset: 1.75 },
  { s: 28.0, lateralOffset: -1.75 },
  { s: 28.0, lateralOffset: 1.75 },
  { s: 35.0, lateralOffset: -1.75 },
  { s: 35.0, lateralOffset: 1.75 },
];

export class SpawnManager {
  private trackCache = new Map<EventId, TrackData>();

  private getTrack(mapId: EventId): TrackData {
    let track = this.trackCache.get(mapId);
    if (!track) {
      track = getTrackData(mapId);
      this.trackCache.set(mapId, track);
    }
    return track;
  }

  public getSpawnForSlot(
    mapId: EventId,
    gameMode: GameModeId,
    slotIndex: number
  ): PlayerSpawnPoint {
    const track = this.getTrack(mapId);
    const templates =
      gameMode === 'free_roam' ? FREE_ROAM_TEMPLATES : STAGE_GRID_TEMPLATES;
    const safeSlot = Math.max(0, Math.min(templates.length - 1, Math.floor(slotIndex)));
    const tpl = templates[safeSlot];
    const s = Math.max(4, Math.min(track.totalLength - 40, tpl.s));
    const sample = getSampleAtS(track, s);
    const maxLat = Math.max(0.6, sample.width * 0.5 - 1.15);
    const lat = Math.max(-maxLat, Math.min(maxLat, tpl.lateralOffset));
    const x = sample.point.x + sample.right.x * lat;
    const z = sample.point.z + sample.right.z * lat;
    const y = getRoadSurfaceY(sample, lat);
    const yaw = yawFromTangent(sample.tangent.x, sample.tangent.z);

    return {
      slotIndex: safeSlot,
      x,
      y,
      z,
      yaw,
      s,
      segmentId: mapId,
    };
  }

  public assignSpawns(
    mapId: EventId,
    gameMode: GameModeId,
    players: readonly { playerId: string; slotIndex: number }[]
  ): Record<string, PlayerSpawnPoint> {
    const result: Record<string, PlayerSpawnPoint> = {};
    for (const p of players) {
      result[p.playerId] = this.getSpawnForSlot(mapId, gameMode, p.slotIndex);
    }
    return result;
  }
}
