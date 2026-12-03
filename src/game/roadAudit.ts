import {
  getNearestRoadDistance,
  getNearbyRoadSamples,
  getRoadSurfaceY,
  sampleRiverDistance,
  terrainHeightAt,
} from './terrainHeight';
import { getAllSegments } from './tracks';
import { RALLY_TUNING } from './tuning';
import type { SegmentId, TrackSample } from './types';

export const MACRO_WIDTH = 6600;
export const MACRO_DEPTH = 4600;
export const MACRO_SEGS_X = 132;
export const MACRO_SEGS_Z = 92;

export interface RoadIntrusionIssue {
  segmentId: SegmentId;
  s: number;
  lateralOffset: number;
  x: number;
  z: number;
  roadY: number;
  terrainPointY: number;
  chunkTriY: number;
  macroTriY: number;
  clearance: number;
  macroClearance: number;
}

export interface BridgeClearanceReport {
  minGorgeClearance: number;
  approachStartGap: number;
  approachEndGap: number;
}

export interface HairpinSeparationReport {
  minVerticalSeparation: number;
  upperLowerPairCount: number;
}

export interface RoadAuditSummary {
  totalCheckedPoints: number;
  intrusionCount: number;
  macroIntrusionCount: number;
  worstClearance: number;
  worstMacroClearance: number;
  worstIssues: RoadIntrusionIssue[];
  worstMacroIssues: RoadIntrusionIssue[];
  bridgeReport: BridgeClearanceReport;
  hairpinReport: HairpinSeparationReport;
}

/**
 * Exact shared vertex height evaluation used by ChunkManager terrain tiles
 * (both desktop segs=44 and low-quality segs=32, and across any 250m chunk border).
 */
export function evaluateChunkTerrainVertexY(wx: number, wz: number, segs: number): number {
  let hy = terrainHeightAt(wx, wz);

  // Any grid triangle intersecting a road edge has vertices within sqrt(2) * gridStep of the road edge.
  const gridStep = RALLY_TUNING.chunkSize / segs;
  const checkRadius = gridStep * 1.48 + 7.5;
  const nearby = getNearbyRoadSamples(wx, wz, checkRadius);

  let ceiling = Infinity;
  for (let i = 0; i < nearby.length; i++) {
    const samp = nearby[i].sample;
    if (samp.surface === 'bridge') continue;
    const dx = wx - samp.point.x;
    const dz = wz - samp.point.z;
    const lat = dx * samp.right.x + dz * samp.right.z;
    const halfW = samp.width * 0.5;
    const roadEdgeClear = halfW + gridStep * 1.45 + 0.55;
    const d = Math.hypot(dx, dz);
    if (d <= roadEdgeClear) {
      const surfY = getRoadSurfaceY(samp, lat);
      const margin = d <= halfW + 2.8 ? 0.34 : 0.22;
      const maxAllow = surfY - margin;
      if (maxAllow < ceiling) {
        ceiling = maxAllow;
      }
    }
  }
  if (ceiling < Infinity) {
    hy = Math.min(hy, ceiling);
  }
  return hy;
}

/**
 * Shared vertex height evaluator for the distant coarse macroMesh skirt in worldBuilder.ts.
 * Guarantees no coarse 50m macro triangle can ever poke through any road, shoulder,
 * bridge gorge, river ribbon, or loaded chunk tile anywhere on the 6 km x 4 km map.
 */
export function evaluateMacroMeshVertexY(wx: number, wz: number): number {
  const stepX = MACRO_WIDTH / MACRO_SEGS_X;
  const stepZ = MACRO_DEPTH / MACRO_SEGS_Z;
  const diagSpan = Math.hypot(stepX, stepZ);

  const nearRoad = getNearestRoadDistance(wx, wz, 190);
  const riv = sampleRiverDistance(wx, wz);
  const sink = nearRoad < 160 || riv.dist < riv.halfWidth + 100 ? 18.0 : 5.5;
  let hy = terrainHeightAt(wx, wz) - sink;

  // Clamp strictly below any road sample whose macro triangle could overlap or border it
  const checkRadius = diagSpan * 1.35 + 24;
  const nearby = getNearbyRoadSamples(wx, wz, checkRadius);
  let ceiling = Infinity;
  for (let i = 0; i < nearby.length; i++) {
    const samp = nearby[i].sample;
    const dx = wx - samp.point.x;
    const dz = wz - samp.point.z;
    const lat = dx * samp.right.x + dz * samp.right.z;
    const surfY = getRoadSurfaceY(samp, lat);
    const margin = samp.surface === 'bridge' ? 14.0 : 5.0;
    const maxAllow = surfY - margin;
    if (maxAllow < ceiling) {
      ceiling = maxAllow;
    }
  }

  if (riv.dist < riv.halfWidth + diagSpan + 14) {
    ceiling = Math.min(ceiling, riv.riverY - 3.8);
  }

  if (ceiling < Infinity) {
    hy = Math.min(hy, ceiling);
  }
  return hy;
}

function interpolateGridHeight(
  x: number,
  z: number,
  minX: number,
  minZ: number,
  stepX: number,
  stepZ: number,
  segsX: number,
  segsZ: number,
  evalVertex: (vx: number, vz: number) => number
): number {
  const fx = (x - minX) / stepX;
  const fz = (z - minZ) / stepZ;
  const ix = Math.max(0, Math.min(segsX - 1, Math.floor(fx)));
  const iz = Math.max(0, Math.min(segsZ - 1, Math.floor(fz)));
  const u = Math.max(0, Math.min(1, fx - ix));
  const v = Math.max(0, Math.min(1, fz - iz));

  const x0 = minX + ix * stepX;
  const x1 = minX + (ix + 1) * stepX;
  const z0 = minZ + iz * stepZ;
  const z1 = minZ + (iz + 1) * stepZ;

  // PlaneGeometry splits quad along diagonal (x0, z1) -> (x1, z0) (u + v <= 1 vs u + v > 1)
  const h00 = evalVertex(x0, z0);
  const h01 = evalVertex(x0, z1);
  const h10 = evalVertex(x1, z0);
  const h11 = evalVertex(x1, z1);

  if (u + v <= 1) {
    return h00 + u * (h10 - h00) + v * (h01 - h00);
  } else {
    const au = 1 - u;
    const av = 1 - v;
    return h11 + au * (h01 - h11) + av * (h10 - h11);
  }
}

/**
 * Evaluates the actual interpolated PlaneGeometry triangle height at world (x, z)
 * for a given 250m chunk subdivision count, simulating chunk load/unload.
 */
export function sampleChunkTriangleHeightAt(x: number, z: number, segs: number): number {
  const chunkSize = RALLY_TUNING.chunkSize;
  const cx = Math.floor(x / chunkSize);
  const cz = Math.floor(z / chunkSize);
  const minX = cx * chunkSize;
  const minZ = cz * chunkSize;
  const step = chunkSize / segs;

  return interpolateGridHeight(x, z, minX, minZ, step, step, segs, segs, (vx, vz) =>
    evaluateChunkTerrainVertexY(vx, vz, segs)
  );
}

/**
 * Evaluates the actual interpolated PlaneGeometry triangle height of the coarse macroMesh at world (x, z).
 */
export function sampleMacroMeshTriangleHeightAt(x: number, z: number): number {
  const stepX = MACRO_WIDTH / MACRO_SEGS_X;
  const stepZ = MACRO_DEPTH / MACRO_SEGS_Z;
  return interpolateGridHeight(
    x,
    z,
    -MACRO_WIDTH * 0.5,
    -MACRO_DEPTH * 0.5,
    stepX,
    stepZ,
    MACRO_SEGS_X,
    MACRO_SEGS_Z,
    evaluateMacroMeshVertexY
  );
}

export function auditAllRoadsAndChunks(segs = 44): RoadAuditSummary {
  const segments = getAllSegments();
  const issues: RoadIntrusionIssue[] = [];
  const macroIssues: RoadIntrusionIssue[] = [];
  let totalCheckedPoints = 0;
  let worstClearance = Infinity;
  let worstMacroClearance = Infinity;

  let minBridgeGorgeClearance = Infinity;
  let approachStartGap = 0;
  let approachEndGap = 0;

  let minHairpinSep = Infinity;
  let upperLowerPairCount = 0;

  for (const seg of segments) {
    const samples = seg.samples;
    for (let i = 0; i < samples.length; i++) {
      const samp: TrackSample = samples[i];
      const nextSamp: TrackSample | undefined = samples[i + 1];
      const halfW = samp.width * 0.5;

      // Check across full width including wheel paths, road edges, and gravel shoulders
      const checkPoints: { s: number; point: TrackSample['point']; right: TrackSample['right']; yAt: (lat: number) => number; isBridge: boolean }[] = [
        {
          s: samp.s,
          point: samp.point,
          right: samp.right,
          yAt: (lat) => getRoadSurfaceY(samp, lat),
          isBridge: samp.surface === 'bridge',
        },
      ];

      if (nextSamp && samp.surface !== 'bridge' && nextSamp.surface !== 'bridge') {
        checkPoints.push({
          s: (samp.s + nextSamp.s) * 0.5,
          point: {
            x: (samp.point.x + nextSamp.point.x) * 0.5,
            y: (samp.point.y + nextSamp.point.y) * 0.5,
            z: (samp.point.z + nextSamp.point.z) * 0.5,
          },
          right: {
            x: (samp.right.x + nextSamp.right.x) * 0.5,
            y: 0,
            z: (samp.right.z + nextSamp.right.z) * 0.5,
          },
          yAt: (lat) => (getRoadSurfaceY(samp, lat) + getRoadSurfaceY(nextSamp, lat)) * 0.5,
          isBridge: false,
        });
      }

      for (const cp of checkPoints) {
        if (cp.isBridge) {
          const terrY = terrainHeightAt(cp.point.x, cp.point.z);
          const triY = sampleChunkTriangleHeightAt(cp.point.x, cp.point.z, segs);
          const macroTriY = sampleMacroMeshTriangleHeightAt(cp.point.x, cp.point.z);
          const deckClear = cp.point.y - Math.max(terrY, triY);
          const macroClear = cp.point.y - macroTriY;
          if (macroClear < worstMacroClearance) worstMacroClearance = macroClear;

          if (deckClear < 0.25) {
            issues.push({
              segmentId: seg.id,
              s: cp.s,
              lateralOffset: 0,
              x: cp.point.x,
              z: cp.point.z,
              roadY: cp.point.y,
              terrainPointY: terrY,
              chunkTriY: triY,
              macroTriY,
              clearance: deckClear,
              macroClearance: macroClear,
            });
          }
          if (macroClear < 1.5) {
            macroIssues.push({
              segmentId: seg.id,
              s: cp.s,
              lateralOffset: 0,
              x: cp.point.x,
              z: cp.point.z,
              roadY: cp.point.y,
              terrainPointY: terrY,
              chunkTriY: triY,
              macroTriY,
              clearance: deckClear,
              macroClearance: macroClear,
            });
          }
          if (Math.abs(cp.point.x - 240) < 42) {
            if (deckClear < minBridgeGorgeClearance) {
              minBridgeGorgeClearance = deckClear;
            }
          }
          continue;
        }

        const lateralOffsets = [-halfW - 1.2, -halfW, -halfW * 0.5, 0, halfW * 0.5, halfW, halfW + 1.2];
        for (const lat of lateralOffsets) {
          const wx = cp.point.x + cp.right.x * lat;
          const wz = cp.point.z + cp.right.z * lat;
          const clampedLat = Math.max(-halfW, Math.min(halfW, lat));
          const isShoulder = Math.abs(lat) > halfW + 0.05;
          const roadY = cp.yAt(clampedLat) - (isShoulder ? 0.08 : 0);
          const terrY = terrainHeightAt(wx, wz);
          const triY = sampleChunkTriangleHeightAt(wx, wz, segs);
          const macroTriY = sampleMacroMeshTriangleHeightAt(wx, wz);

          const clearance = roadY - Math.max(terrY, triY);
          const macroClear = roadY - macroTriY;
          totalCheckedPoints++;

          if (clearance < worstClearance) worstClearance = clearance;
          if (macroClear < worstMacroClearance) worstMacroClearance = macroClear;

          const minReq = isShoulder ? -0.02 : 0.04;
          if (clearance < minReq) {
            issues.push({
              segmentId: seg.id,
              s: cp.s,
              lateralOffset: lat,
              x: wx,
              z: wz,
              roadY,
              terrainPointY: terrY,
              chunkTriY: triY,
              macroTriY,
              clearance,
              macroClearance: macroClear,
            });
          }
          if (macroClear < 1.5) {
            macroIssues.push({
              segmentId: seg.id,
              s: cp.s,
              lateralOffset: lat,
              x: wx,
              z: wz,
              roadY,
              terrainPointY: terrY,
              chunkTriY: triY,
              macroTriY,
              clearance,
              macroClearance: macroClear,
            });
          }
        }
      }
    }

    // Check flush bridge approach transitions and stacked hairpin vertical separation on Ridge Road
    if (seg.id === 'ridge_road' && seg.bridgeRange) {
      const firstBridgeIdx = samples.findIndex((s) => s.surface === 'bridge');
      const lastBridgeIdx =
        samples.length - 1 - [...samples].reverse().findIndex((s) => s.surface === 'bridge');
      if (firstBridgeIdx > 0) {
        approachStartGap = Math.abs(
          samples[firstBridgeIdx].point.y - samples[firstBridgeIdx - 1].point.y
        );
      }
      if (lastBridgeIdx < samples.length - 1) {
        approachEndGap = Math.abs(
          samples[lastBridgeIdx + 1].point.y - samples[lastBridgeIdx].point.y
        );
      }

      for (let i = 0; i < samples.length; i++) {
        const a = samples[i];
        if (Math.hypot(a.point.x + 1020, a.point.z - 876) > 130) continue;
        for (let j = i + 1; j < samples.length; j++) {
          const b = samples[j];
          if (Math.abs(b.s - a.s) < 120) continue;
          const horiz = Math.hypot(b.point.x - a.point.x, b.point.z - a.point.z);
          if (horiz < 68) {
            const vSep = Math.abs(a.point.y - b.point.y);
            upperLowerPairCount++;
            if (vSep < minHairpinSep) minHairpinSep = vSep;
          }
        }
      }
    }
  }

  issues.sort((a, b) => a.clearance - b.clearance);
  macroIssues.sort((a, b) => a.macroClearance - b.macroClearance);

  return {
    totalCheckedPoints,
    intrusionCount: issues.length,
    macroIntrusionCount: macroIssues.length,
    worstClearance,
    worstMacroClearance,
    worstIssues: issues.slice(0, 12),
    worstMacroIssues: macroIssues.slice(0, 12),
    bridgeReport: {
      minGorgeClearance: minBridgeGorgeClearance,
      approachStartGap,
      approachEndGap,
    },
    hairpinReport: {
      minVerticalSeparation: minHairpinSep,
      upperLowerPairCount,
    },
  };
}
