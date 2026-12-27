import { applyBuildingTerraceHeight } from './buildingLayout';
import { getAllSegments } from './tracks';
import type { SegmentId, TrackSample } from './types';

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, z: number): number {
  return (
    smoothNoise(x, z) * 0.58 +
    smoothNoise(x * 2.1 + 17.3, z * 2.1 - 9.1) * 0.28 +
    smoothNoise(x * 4.4 - 5.2, z * 4.4 + 21.7) * 0.14
  );
}

/**
 * Deterministic ridged multifractal FBM (0..1) producing crisp alpine crestlines
 * and layered rock ridges for off-road terrain and vertex shading.
 */
export function ridgedFbm(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1.0;
  let norm = 0;
  let prev = 1.0;
  for (let i = 0; i < octaves; i++) {
    const n = smoothNoise(x * freq + i * 13.7, z * freq - i * 9.3) * 2.0 - 1.0;
    const ridge = 1.0 - Math.abs(n);
    const sharp = ridge * ridge * prev;
    prev = Math.min(1.0, Math.max(0.25, sharp * 1.6));
    sum += sharp * amp;
    norm += amp;
    freq *= 2.07;
    amp *= 0.48;
  }
  return norm > 0 ? Math.max(0, Math.min(1, sum / norm)) : 0;
}

/**
 * Deterministic domain-warped FBM (0..1) for organic painterly soil/strata bands.
 */
export function domainWarpedFbm(x: number, z: number): number {
  const wx = (fbm(x + 3.1, z + 1.7) - 0.5) * 1.35;
  const wz = (fbm(x - 4.8, z + 6.3) - 0.5) * 1.35;
  return fbm(x + wx, z + wz);
}

export function terraceQuantize(h: number, stepH: number, sharpness = 0.68): number {
  const scaled = h / stepH;
  const floorVal = Math.floor(scaled);
  const frac = scaled - floorVal;
  const smoothT = Math.min(1, frac / (1 - sharpness));
  const tread = smoothT * smoothT * (3 - 2 * smoothT);
  return (floorVal + tread) * stepH;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export interface RiverPoint {
  x: number;
  y: number;
  z: number;
  halfWidth: number;
  isBraided: boolean;
}

const RIVER_ANCHORS: RiverPoint[] = [
  // Braided Mustang valley riverbed (flows SW down Wind Valley alongside Wind Valley route)
  { x: -110, y: 50.0, z: -1460, halfWidth: 55, isBraided: true },
  { x: -165, y: 49.0, z: -1160, halfWidth: 72, isBraided: true },
  { x: -460, y: 47.0, z: -960, halfWidth: 92, isBraided: true },
  { x: -860, y: 45.0, z: -760, halfWidth: 105, isBraided: true },
  { x: -1290, y: 43.0, z: -580, halfWidth: 110, isBraided: true },
  { x: -1680, y: 41.0, z: -420, halfWidth: 95, isBraided: true },
  { x: -1580, y: 37.0, z: -140, halfWidth: 68, isBraided: true },
  // Central river gorge carving SE under the Ridge Road steel bridge (+240, +1140)
  { x: -1180, y: 32.0, z: 120, halfWidth: 42, isBraided: false },
  { x: -720, y: 27.0, z: 390, halfWidth: 38, isBraided: false },
  { x: -240, y: 22.0, z: 680, halfWidth: 36, isBraided: false },
  { x: 110, y: 18.0, z: 930, halfWidth: 34, isBraided: false },
  { x: 240, y: 16.0, z: 1140, halfWidth: 34, isBraided: false }, // right beneath steel bridge!
  { x: 380, y: 14.0, z: 1420, halfWidth: 38, isBraided: false },
  { x: 560, y: 11.5, z: 1760, halfWidth: 42, isBraided: false },
  { x: 740, y: 9.5, z: 2100, halfWidth: 46, isBraided: false },
];

let denseRiverCache: RiverPoint[] | null = null;

export function getRiverSpinePoints(): RiverPoint[] {
  if (denseRiverCache) return denseRiverCache;
  const pts: RiverPoint[] = [];
  for (let i = 0; i < RIVER_ANCHORS.length - 1; i++) {
    const a = RIVER_ANCHORS[i];
    const b = RIVER_ANCHORS[i + 1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(4, Math.ceil(dist / 45));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      pts.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
        halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * t,
        isBraided: t < 0.5 ? a.isBraided : b.isBraided,
      });
    }
  }
  pts.push(RIVER_ANCHORS[RIVER_ANCHORS.length - 1]);
  denseRiverCache = pts;
  return pts;
}

export function sampleRiverDistance(
  x: number,
  z: number
): { dist: number; riverY: number; halfWidth: number; isBraided: boolean } {
  const spine = getRiverSpinePoints();
  let bestDistSq = Infinity;
  let best = spine[0];
  for (let i = 0; i < spine.length; i++) {
    const p = spine[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      best = p;
    }
  }
  return {
    dist: Math.sqrt(bestDistSq),
    riverY: best.y,
    halfWidth: best.halfWidth,
    isBraided: best.isBraided,
  };
}

export interface IndexedRoadSample {
  segmentId: SegmentId;
  index: number;
  sample: TrackSample;
}

const HASH_CELL_SIZE = 24;
let roadSpatialHash: Map<number, IndexedRoadSample[]> | null = null;

function cellKey(cx: number, cz: number): number {
  return (cx + 512) * 1024 + (cz + 512);
}

function ensureRoadHash(): Map<number, IndexedRoadSample[]> {
  if (roadSpatialHash) return roadSpatialHash;
  const map = new Map<number, IndexedRoadSample[]>();
  const segments = getAllSegments();
  for (const seg of segments) {
    for (let i = 0; i < seg.samples.length; i++) {
      const samp = seg.samples[i];
      const cx = Math.floor(samp.point.x / HASH_CELL_SIZE);
      const cz = Math.floor(samp.point.z / HASH_CELL_SIZE);
      const key = cellKey(cx, cz);
      let bucket = map.get(key);
      if (!bucket) {
        bucket = [];
        map.set(key, bucket);
      }
      bucket.push({ segmentId: seg.id, index: i, sample: samp });
    }
  }
  roadSpatialHash = map;
  return map;
}

/**
 * Authoritative road driving surface elevation at a sample and signed lateral offset.
 * Shared across visible road geometry, terrain carving, and vehicle wheel collision.
 */
export function getRoadSurfaceY(sample: TrackSample, lateralOffset: number): number {
  const halfW = sample.width * 0.5;
  const clampedLat = clamp(lateralOffset, -halfW, halfW);
  return sample.point.y + clampedLat * Math.tan(sample.banking);
}

export function getNearbyRoadSamples(
  x: number,
  z: number,
  radius: number
): IndexedRoadSample[] {
  const hash = ensureRoadHash();
  const cellR = Math.ceil(radius / HASH_CELL_SIZE);
  const cx = Math.floor(x / HASH_CELL_SIZE);
  const cz = Math.floor(z / HASH_CELL_SIZE);
  const r2 = radius * radius;
  const out: IndexedRoadSample[] = [];

  for (let ox = -cellR; ox <= cellR; ox++) {
    for (let oz = -cellR; oz <= cellR; oz++) {
      const bucket = hash.get(cellKey(cx + ox, cz + oz));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const entry = bucket[i];
        const p = entry.sample.point;
        const dx = x - p.x;
        const dz = z - p.z;
        if (dx * dx + dz * dz <= r2) {
          out.push(entry);
        }
      }
    }
  }
  return out;
}

export interface RegionalWeights {
  mustang: number;
  ridge: number;
  rain: number;
  gorgeDist: number;
  riverY: number;
  riverHalfW: number;
}

export function getRegionalWeights(x: number, z: number): RegionalWeights {
  // Mustang dry northwest region: x < -80, z < -120
  const mustangX = 1 - smoothstep(-280, 120, x);
  const mustangZ = 1 - smoothstep(-260, 80, z);
  const mustang = mustangX * mustangZ;

  // Eastern monsoon hills (After the Rain): x > 180 or NE quadrant
  const rain = smoothstep(80, 560, x) * (1 - smoothstep(460, 960, z) * 0.45);

  // Mid-hills terraced Ridge Road area (SW & south-center)
  const ridge = Math.max(0, 1 - mustang - rain * 0.85);

  const riv = sampleRiverDistance(x, z);
  return {
    mustang,
    ridge,
    rain,
    gorgeDist: riv.dist,
    riverY: riv.riverY,
    riverHalfW: riv.halfWidth,
  };
}

export function getNearestRoadDistance(x: number, z: number, maxRadius = 150): number {
  const hash = ensureRoadHash();
  const cellR = Math.ceil(maxRadius / HASH_CELL_SIZE);
  const cx = Math.floor(x / HASH_CELL_SIZE);
  const cz = Math.floor(z / HASH_CELL_SIZE);
  let minD2 = Infinity;
  for (let ox = -cellR; ox <= cellR; ox++) {
    for (let oz = -cellR; oz <= cellR; oz++) {
      const bucket = hash.get(cellKey(cx + ox, cz + oz));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const p = bucket[i].sample.point;
        const dx = x - p.x;
        const dz = z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < minD2) minD2 = d2;
      }
    }
  }
  return Math.sqrt(minD2);
}

/**
 * Computes natural hillside height (before road cut/fill carving) for 3 readable depth layers:
 * sculpted terraced ridges in Ridge Road, steep wooded spurs in After the Rain,
 * and broad valley flats with tall canyon walls in Wind Valley.
 */
function naturalLandscapeHeight(
  x: number,
  z: number,
  w: RegionalWeights,
  isFarOffRoad = false
): number {
  const nMacro = (fbm(x * 0.0017, z * 0.0017) - 0.5) * 48;
  const nDetail = (fbm(x * 0.0085 + 11.4, z * 0.0085 - 7.2) - 0.5) * 15;

  // 1. Ridge Road sculpted terraced hills + opposite gorge terrace spur for crest vistas
  const crestDist = Math.hypot((x + 1155) * 0.68, (z - 755) * 1.05);
  const northBackdropRidge =
    smoothstep(760, 260, z) * smoothstep(-2450, -900, x) * 56;
  const eastGorgeTerraceHill =
    Math.exp(-((x - 420) * (x - 420)) / (460 * 460) - ((z - 640) * (z - 640)) / (360 * 360)) *
    72;
  const midValleyHillSpur =
    Math.exp(-((x + 480) * (x + 480)) / (340 * 340) - ((z - 760) * (z - 760)) / (240 * 240)) *
    48;
  const southGorgeKnob =
    Math.exp(-((x + 150) * (x + 150)) / (300 * 300) - ((z - 1420) * (z - 1420)) / (220 * 220)) *
    44;
  const southSlope = smoothstep(1050, 1850, z) * 38;
  const ridgeBase =
    114 -
    clamp(crestDist * 0.036, 0, 44) +
    northBackdropRidge +
    eastGorgeTerraceHill +
    midValleyHillSpur +
    southGorgeKnob +
    southSlope;
  const ridgeRaw = ridgeBase + nMacro * 0.72 + nDetail * 0.78;
  let ridgeH = terraceQuantize(ridgeRaw, 4.0, 0.76);

  // Sculpt hairpin terrace island around (-1020, 876) between upper (93.8m) & lower (79.4m) levels
  const hpDist = Math.hypot(x + 1020, z - 876);
  if (hpDist < 78) {
    const hpTarget = 84.8 + (876 - z) * 0.045;
    const hpBlend = 1 - smoothstep(26, 78, hpDist);
    ridgeH = ridgeH * (1 - hpBlend) + hpTarget * hpBlend;
  }

  // 2. Eastern monsoon forested hills (dramatic spur ridges rising to 165m descending SE toward 58m)
  const rainSlope = clamp((1450 - x) * 0.032 + (-220 - z) * 0.038, -26, 68);
  const spurWave = Math.sin(x * 0.0042 + z * 0.0031) * 20;
  const rainRaw = 90 + rainSlope + spurWave + nMacro * 0.92 + nDetail;
  const rainH = terraceQuantize(rainRaw, 3.6, 0.56);

  // 3. Wind Valley (Mustang dry valley): broad open riverbed floor + dramatic tall canyon walls
  const distFromBed = Math.max(0, w.gorgeDist - (w.riverHalfW + 38));
  const canyonRise = Math.min(188, Math.pow(distFromBed * 0.044, 1.38) * 16);
  const canyonWallMask = w.mustang > 0.08 ? smoothstep(58, 175, distFromBed) : 0;
  const mustangRidgeDetail =
    canyonWallMask > 0.01
      ? (ridgedFbm(x * 0.0046, z * 0.0046, 3) - 0.35) * 26 * canyonWallMask
      : 0;
  let mustangH = w.riverY + 2.2 + canyonRise + nDetail * 0.65 + mustangRidgeDetail;
  const hawaDist = Math.hypot((x + 2320) * 0.65, z + 600);
  if (hawaDist < 190) {
    const hawaBlend = 1 - smoothstep(55, 190, hawaDist);
    const hawaTarget = 71.5 + (fbm(x * 0.02, z * 0.02) - 0.5) * 1.4;
    mustangH = mustangH * (1 - hawaBlend) + hawaTarget * hawaBlend;
  }

  const weightSum = w.mustang + w.ridge + w.rain || 1;
  let baseH = (mustangH * w.mustang + ridgeH * w.ridge + rainH * w.rain) / weightSum;

  // Off-road alpine crest detail applied strictly when caller confirms no nearby road samples
  if (isFarOffRoad) {
    const alpineCrest = (ridgedFbm(x * 0.0038 + 4.1, z * 0.0038 - 2.3, 3) - 0.38) * 14;
    baseH += alpineCrest;
  }

  // Northern far-mountain foothills boost rising steeply toward Himalayan skyline
  if (z < -1250) {
    const northRamp = Math.min(1, (-1250 - z) / 720);
    const himalayanSpurs = (ridgedFbm(x * 0.0029, z * 0.0029, 3) - 0.28) * 42;
    baseH += northRamp * northRamp * 155 + northRamp * himalayanSpurs;
  }

  // Carve the central turquoise river gorge cleanly down to riverbed (keeps >= 24m clearance under bridge!)
  const gorgeCarveRadius = w.riverHalfW + 108;
  if (w.gorgeDist < gorgeCarveRadius) {
    const t = smoothstep(w.riverHalfW * 0.54, gorgeCarveRadius, w.gorgeDist);
    const bedY = w.riverY - 2.4 + (fbm(x * 0.04, z * 0.04) - 0.5) * 0.8;
    baseH = bedY * (1 - t) + baseH * t;
  }

  return baseH;
}

export function sampleNaturalTerrainHeightAt(x: number, z: number): number {
  const w = getRegionalWeights(x, z);
  return naturalLandscapeHeight(x, z, w);
}

/**
 * Deterministic terrain height at any (x, z) in the 6 km x 4 km Nepal Highlands world.
 * Uses cross-segment road shelf cutting with banked cross-section clearance,
 * crisp uphill cut-slopes, downhill retaining shelves, building terrace pads,
 * and multi-level hairpin protection.
 */
export function terrainHeightAt(x: number, z: number): number {
  const w = getRegionalWeights(x, z);
  let baseH = naturalLandscapeHeight(x, z, w);

  const nearby = getNearbyRoadSamples(x, z, 46);
  if (nearby.length === 0) {
    return applyBuildingTerraceHeight(x, z, baseH, sampleNaturalTerrainHeightAt);
  }

  // Find primary closest non-bridge road sample + collect all tight-corridor constraints
  let closestEntry: IndexedRoadSample | null = null;
  let closestDist = Infinity;
  let closestLat = 0;
  let nearKatunjeTown = false;

  // Also track nearest sample per distinct road level for stacked hairpins
  let minRoadCeilingY = Infinity;
  let insideAnyCorridor = false;

  for (let i = 0; i < nearby.length; i++) {
    const entry = nearby[i];
    const samp = entry.sample;
    if (samp.surface === 'bridge') continue;

    const dx = x - samp.point.x;
    const dz = z - samp.point.z;
    const d = Math.hypot(dx, dz);

    const lat = dx * samp.right.x + dz * samp.right.z;
    const halfW = samp.width * 0.5;
    const corridorClearRadius = halfW + 2.35;

    if (d < closestDist) {
      closestDist = d;
      closestEntry = entry;
      closestLat = lat;
    }

    if (entry.segmentId === 'ridge_road' && samp.s < 255 && d < 33) {
      nearKatunjeTown = true;
    }

    // Strict corridor ceiling for ANY non-bridge road level within road + ditch width without carving adjacent house pads
    if (d <= corridorClearRadius + 0.6) {
      const surfY = getRoadSurfaceY(samp, lat);
      if (surfY - 0.34 < minRoadCeilingY) {
        minRoadCeilingY = surfY - 0.34;
      }
      if (d <= corridorClearRadius) {
        insideAnyCorridor = true;
      }
    }
  }

  if (closestEntry) {
    const samp = closestEntry.sample;
    const halfW = samp.width * 0.5;
    const roadSurfY = getRoadSurfaceY(samp, closestLat);
    const shelfFloorY = roadSurfY - 0.34;
    const shoulderEdge = halfW + 2.8;

    if (closestDist <= shoulderEdge) {
      // Directly under road or shoulder: pin cleanly below the banked surface
      baseH = Math.min(baseH, shelfFloorY);
      // Avoid deep holes immediately beneath the roadbed
      baseH = Math.max(baseH, roadSurfY - 0.65);
    } else if (nearKatunjeTown && closestDist < 28.5) {
      // Leveled town courtyard shelf beside Katunje & Workshop
      const padBlend = smoothstep(18.0, 28.5, closestDist);
      baseH = shelfFloorY * (1 - padBlend) + baseH * padBlend;
    } else {
      const distOut = closestDist - shoulderEdge;
      if (baseH > roadSurfY) {
        // Uphill cut bank: ease gently past shoulder shelf before climbing sharply so coarse triangles never poke road edge
        const cutAlpha = smoothstep(0.4, 21.0, distOut);
        const maxCutHeight =
          shelfFloorY + (distOut < 3.6 ? distOut * 0.22 : 0.79 + (distOut - 3.6) * 0.95);
        baseH = Math.min(maxCutHeight, shelfFloorY * (1 - cutAlpha) + baseH * cutAlpha);
      } else {
        // Downhill slope: hold retaining shelf right up to wall outer edge, then drop to valley/lower terrace
        const fillAlpha = smoothstep(0.6, 20.0, distOut);
        baseH = shelfFloorY * (1 - fillAlpha) + baseH * fillAlpha;
      }
    }
  }

  // Level flat terrace pads under hillside houses/temples before final road-corridor ceiling safety checks
  baseH = applyBuildingTerraceHeight(x, z, baseH, sampleNaturalTerrainHeightAt);

  // Final multi-level hairpin / junction safety ceiling: terrain can NEVER poke through ANY road surface
  if (minRoadCeilingY < Infinity) {
    if (insideAnyCorridor) {
      baseH = Math.min(baseH, minRoadCeilingY);
    } else {
      baseH = Math.min(baseH, minRoadCeilingY + 0.08);
    }
  }

  return baseH;
}
