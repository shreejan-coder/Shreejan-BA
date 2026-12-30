import type {
  CheckpointDef,
  EventId,
  PaceNoteTrigger,
  SegmentId,
  SurfaceType,
  TrackData,
  TrackNode,
  TrackSample,
  Vec3,
} from './types';

/**
 * Centripetal Catmull-Rom interpolation (alpha = 0.5) on 3D control points.
 * Guaranteed free of cusps and self-intersection loops even when short bridge
 * transition spans sit next to long straight spans.
 */
function evalCentripetalCatmullRom3(
  p0: Vec3,
  p1: Vec3,
  p2: Vec3,
  p3: Vec3,
  t: number
): Vec3 {
  const alpha = 0.5;
  const tj = (ti: number, a: Vec3, b: Vec3) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    return ti + Math.pow(Math.max(d, 0.001), alpha);
  };
  const t0 = 0;
  const t1 = tj(t0, p0, p1);
  const t2 = tj(t1, p1, p2);
  const t3 = tj(t2, p2, p3);
  const u = t1 + (t2 - t1) * t;

  const lerp3 = (a: Vec3, b: Vec3, s: number): Vec3 => ({
    x: a.x + (b.x - a.x) * s,
    y: a.y + (b.y - a.y) * s,
    z: a.z + (b.z - a.z) * s,
  });

  const safeDiv = (num: number, den: number) => (Math.abs(den) < 1e-6 ? 0 : num / den);
  const a1 = lerp3(p0, p1, safeDiv(u - t0, t1 - t0));
  const a2 = lerp3(p1, p2, safeDiv(u - t1, t2 - t1));
  const a3 = lerp3(p2, p3, safeDiv(u - t2, t3 - t2));
  const b1 = lerp3(a1, a2, safeDiv(u - t0, t2 - t0));
  const b2 = lerp3(a2, a3, safeDiv(u - t1, t3 - t1));
  return lerp3(b1, b2, safeDiv(u - t1, t2 - t1));
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) return { x: 0, y: 0, z: -1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function buildTrackFromNodes(params: {
  id: SegmentId;
  name: string;
  subtitle: string;
  locationLabel: string;
  storyNote: string;
  targetTimeSec: number;
  routeColor: string;
  theme: TrackData['theme'];
  nodes: TrackNode[];
  checkpoints: CheckpointDef[];
  paceNotes: PaceNoteTrigger[];
  bridgeRange?: { startS: number; endS: number };
  riverY?: number;
  isLoop?: boolean;
  isConnector?: boolean;
  connectsFrom?: { segmentId: SegmentId; atEnd: boolean };
  connectsTo?: { segmentId: SegmentId; atEnd: boolean };
}): TrackData {
  const { nodes, isLoop = false } = params;
  const rawSamples: {
    point: Vec3;
    width: number;
    surface: SurfaceType;
    shoulderSurface: SurfaceType;
    banking: number;
    ditchSide: -1 | 1 | 0;
    wallSide: -1 | 1 | 0;
  }[] = [];

  const segCount = isLoop ? nodes.length : nodes.length - 1;
  for (let i = 0; i < segCount; i++) {
    const n0 = isLoop
      ? nodes[(i - 1 + nodes.length) % nodes.length]
      : nodes[Math.max(0, i - 1)];
    const n1 = nodes[i];
    const n2 = isLoop ? nodes[(i + 1) % nodes.length] : nodes[i + 1];
    const n3 = isLoop
      ? nodes[(i + 2) % nodes.length]
      : nodes[Math.min(nodes.length - 1, i + 2)];

    const chordDist = Math.hypot(n2.x - n1.x, n2.y - n1.y, n2.z - n1.z);
    const stepsPerSeg = Math.max(18, Math.min(80, Math.ceil(chordDist / 2.0)));

    const limit =
      !isLoop && i === nodes.length - 2 ? stepsPerSeg : stepsPerSeg - 1;
    // Extrapolate phantom end control points cleanly for open tracks; wrap seamlessly for loops
    const p0: Vec3 =
      !isLoop && i === 0
        ? { x: n1.x * 2 - n2.x, y: n1.y * 2 - n2.y, z: n1.z * 2 - n2.z }
        : { x: n0.x, y: n0.y, z: n0.z };
    const p1: Vec3 = { x: n1.x, y: n1.y, z: n1.z };
    const p2: Vec3 = { x: n2.x, y: n2.y, z: n2.z };
    const p3: Vec3 =
      !isLoop && i === nodes.length - 2
        ? { x: n2.x * 2 - n1.x, y: n2.y * 2 - n1.y, z: n2.z * 2 - n1.z }
        : { x: n3.x, y: n3.y, z: n3.z };

    for (let step = 0; step <= limit; step++) {
      const t = step / stepsPerSeg;
      const pt = evalCentripetalCatmullRom3(p0, p1, p2, p3, t);
      const smoothT = t * t * (3 - 2 * t);
      const width = lerp(n1.width, n2.width, smoothT);
      const banking = lerp(n1.banking ?? 0, n2.banking ?? 0, smoothT);
      const surface = t < 0.5 ? n1.surface : n2.surface;
      const shoulderSurface =
        t < 0.5
          ? (n1.shoulderSurface ?? 'gravel')
          : (n2.shoulderSurface ?? 'gravel');
      const ditchSide = t < 0.5 ? (n1.ditchSide ?? 0) : (n2.ditchSide ?? 0);
      const wallSide = t < 0.5 ? (n1.wallSide ?? 0) : (n2.wallSide ?? 0);

      rawSamples.push({
        point: pt,
        width,
        surface,
        shoulderSurface,
        banking,
        ditchSide,
        wallSide,
      });
    }
  }

  // For closed loops, close the ring by appending an exact copy of sample[0]
  if (isLoop && rawSamples.length > 0) {
    const first = rawSamples[0];
    rawSamples.push({
      ...first,
      point: { ...first.point },
    });
  }

  // Smooth road vertical profile & banking gently so transitions and crests have zero sharp pitch snaps
  if (rawSamples.length > 6) {
    const tmpY = new Float64Array(rawSamples.length);
    const tmpB = new Float64Array(rawSamples.length);
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < rawSamples.length; i++) {
        tmpY[i] = rawSamples[i].point.y;
        tmpB[i] = rawSamples[i].banking;
      }
      if (isLoop) {
        const ringLen = rawSamples.length - 1;
        for (let i = 0; i < ringLen; i++) {
          const pIdx = (i - 1 + ringLen) % ringLen;
          const nIdx = (i + 1) % ringLen;
          if (
            rawSamples[pIdx].surface === 'bridge' ||
            rawSamples[i].surface === 'bridge' ||
            rawSamples[nIdx].surface === 'bridge'
          ) {
            continue;
          }
          const avgY = (tmpY[pIdx] + tmpY[nIdx]) * 0.5;
          rawSamples[i].point.y = tmpY[i] + (avgY - tmpY[i]) * 0.44;
          const avgB = (tmpB[pIdx] + tmpB[nIdx]) * 0.5;
          rawSamples[i].banking = tmpB[i] + (avgB - tmpB[i]) * 0.35;
        }
        rawSamples[ringLen].point.y = rawSamples[0].point.y;
        rawSamples[ringLen].banking = rawSamples[0].banking;
      } else {
        for (let i = 2; i < rawSamples.length - 2; i++) {
          if (
            rawSamples[i - 1].surface === 'bridge' ||
            rawSamples[i].surface === 'bridge' ||
            rawSamples[i + 1].surface === 'bridge'
          ) {
            continue;
          }
          const avgY = (tmpY[i - 1] + tmpY[i + 1]) * 0.5;
          rawSamples[i].point.y = tmpY[i] + (avgY - tmpY[i]) * 0.44;
          const avgB = (tmpB[i - 1] + tmpB[i + 1]) * 0.5;
          rawSamples[i].banking = tmpB[i] + (avgB - tmpB[i]) * 0.35;
        }
      }
    }
  }

  // Compute cumulative arc length and raw curvature
  const rawArc: number[] = [0];
  for (let i = 1; i < rawSamples.length; i++) {
    const a = rawSamples[i - 1].point;
    const b = rawSamples[i].point;
    rawArc.push(rawArc[i - 1] + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z));
  }
  const totalLength = rawArc[rawArc.length - 1];

  const rawCurvature = new Float32Array(rawSamples.length);
  for (let i = 1; i < rawSamples.length - 1; i++) {
    const p0 = rawSamples[i - 1].point;
    const p1 = rawSamples[i].point;
    const p2 = rawSamples[i + 1].point;
    const yaw1 = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    const yaw2 = Math.atan2(p2.x - p1.x, p2.z - p1.z);
    const ds = Math.max(0.5, rawArc[i + 1] - rawArc[i - 1]);
    rawCurvature[i] = Math.abs(angleDiff(yaw1, yaw2)) / (ds * 0.5);
  }

  // Curvature-adaptive resampling: dense (1.5m) on tight hairpins/bends, 3.4m on long straights
  const targetSList: number[] = [0];
  let cursorS = 0;
  let scanIdx = 0;
  while (cursorS < totalLength - 0.5) {
    while (scanIdx < rawArc.length - 2 && rawArc[scanIdx + 1] < cursorS) {
      scanIdx++;
    }
    const localCurv = rawCurvature[scanIdx];
    const step = localCurv > 0.018 ? 1.5 : localCurv > 0.007 ? 2.2 : 3.4;
    cursorS = Math.min(totalLength, cursorS + step);
    targetSList.push(cursorS);
  }
  if (targetSList[targetSList.length - 1] < totalLength) {
    targetSList.push(totalLength);
  }

  const samples: TrackSample[] = [];
  let rawIdx = 0;
  for (let k = 0; k < targetSList.length; k++) {
    const targetS = targetSList[k];
    while (rawIdx < rawArc.length - 2 && rawArc[rawIdx + 1] < targetS) {
      rawIdx++;
    }
    const s0 = rawArc[rawIdx];
    const s1 = rawArc[rawIdx + 1];
    const alpha = s1 > s0 ? (targetS - s0) / (s1 - s0) : 0;
    const a = rawSamples[rawIdx];
    const b = rawSamples[rawIdx + 1];

    samples.push({
      s: targetS,
      point: {
        x: lerp(a.point.x, b.point.x, alpha),
        y: lerp(a.point.y, b.point.y, alpha),
        z: lerp(a.point.z, b.point.z, alpha),
      },
      tangent: { x: 0, y: 0, z: -1 },
      right: { x: 1, y: 0, z: 0 },
      width: lerp(a.width, b.width, alpha),
      surface: alpha < 0.5 ? a.surface : b.surface,
      shoulderSurface: alpha < 0.5 ? a.shoulderSurface : b.shoulderSurface,
      banking: lerp(a.banking, b.banking, alpha),
      slope: 0,
      curvature: rawCurvature[rawIdx],
      ditchSide: alpha < 0.5 ? a.ditchSide : b.ditchSide,
      wallSide: alpha < 0.5 ? a.wallSide : b.wallSide,
    });
  }

  // Compute tangents, horizontal right vector, slope, and signed curvature
  const lastIdx = samples.length - 1;
  for (let i = 0; i < samples.length; i++) {
    const prev = isLoop
      ? samples[(i - 1 + lastIdx) % lastIdx]
      : samples[Math.max(0, i - 1)];
    const next = isLoop
      ? samples[(i + 1) % lastIdx]
      : samples[Math.min(lastIdx, i + 1)];
    const tangent = normalize3({
      x: next.point.x - prev.point.x,
      y: next.point.y - prev.point.y,
      z: next.point.z - prev.point.z,
    });
    const horizLen = Math.hypot(tangent.x, tangent.z) || 1;
    const right: Vec3 = {
      x: -tangent.z / horizLen,
      y: 0,
      z: tangent.x / horizLen,
    };
    samples[i].tangent = tangent;
    samples[i].right = right;
    samples[i].slope = tangent.y;
  }
  if (isLoop && samples.length > 1) {
    // Guarantee exact start/finish seam continuity in position, tangent, right, slope, width, banking
    samples[lastIdx].point = { ...samples[0].point };
    samples[lastIdx].tangent = { ...samples[0].tangent };
    samples[lastIdx].right = { ...samples[0].right };
    samples[lastIdx].slope = samples[0].slope;
    samples[lastIdx].width = samples[0].width;
    samples[lastIdx].banking = samples[0].banking;
  }

  return {
    id: params.id,
    name: params.name,
    subtitle: params.subtitle,
    locationLabel: params.locationLabel,
    storyNote: params.storyNote,
    targetTimeSec: params.targetTimeSec,
    totalLength,
    samples,
    checkpoints: params.checkpoints,
    paceNotes: params.paceNotes,
    bridgeRange: params.bridgeRange,
    riverY: params.riverY,
    routeColor: params.routeColor,
    theme: params.theme,
    isLoop: isLoop || undefined,
    isConnector: params.isConnector,
    connectsFrom: params.connectsFrom,
    connectsTo: params.connectsTo,
  };
}

// Landmark coordinates matching "Danda Rally — Nepal Highlands" 6 km x 4 km map:
// Map pixel (px, py) -> x = (px - 0.5) * 6000, z = (py - 0.5) * 4000
export const MAP_LANDMARKS = {
  ridgeStart: { x: -2220, y: 66, z: 1120 }, // (13%, 78%)
  ridgeHairpinTree: { x: -1020, y: 84, z: 880 }, // (33%, 72%)
  ridgeBridgeCenter: { x: 240, y: 46, z: 1140 }, // (54%, 78.5%)
  ridgeFinish: { x: 720, y: 46, z: 1160 }, // (62%, 79%)
  rainStart: { x: 1080, y: 118, z: -600 }, // (68%, 35%)
  rainVillageCenter: { x: 1740, y: 86, z: -320 }, // (79%, 42%)
  rainFinish: { x: 2580, y: 74, z: 120 }, // (93%, 53%)
  windStart: { x: -2400, y: 72, z: -600 }, // (10%, 35%)
  windFinish: { x: -120, y: 84, z: -1240 }, // (48%, 19%)
} as const;

function buildRidgeRoadTrack(): TrackData {
  // Starts at workshop (-2220, +1120), short paved village straight with first gravel bend in sight,
  // terraced sweepers climbing to crest revealing valley, downhill LEFT hairpin around (-1020, +880)
  // with lower terrace visible below, steel truss bridge across central gorge, finish well past bridge at (+720, +1160).
  const nodes: TrackNode[] = [
    // Short paved village straight outside family workshop ("ग्यारेज") -> tea shop ("चिया पसल")
    { x: -2220, y: 66.0, z: 1120, width: 12.2, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: -2140, y: 66.8, z: 1120, width: 12.2, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: -2065, y: 68.4, z: 1116, width: 12.0, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: -1, wallSide: 0 },

    // First gravel bend visible directly ahead from the start! (Smooth S-sweeper through terraced fields)
    { x: -1958, y: 71.8, z: 1090, width: 12.0, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.035, ditchSide: -1, wallSide: 1 },
    { x: -1832, y: 76.2, z: 1024, width: 12.2, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.038, ditchSide: -1, wallSide: 1 },
    { x: -1678, y: 81.4, z: 1018, width: 12.2, surface: 'gravel', shoulderSurface: 'gravel', banking: -0.035, ditchSide: -1, wallSide: 1 },
    { x: -1512, y: 88.0, z: 1048, width: 12.2, surface: 'gravel', shoulderSurface: 'gravel', banking: -0.035, ditchSide: -1, wallSide: 1 },

    // Second gravel sweeper climbing up terraced ridge toward the crest
    { x: -1348, y: 95.5, z: 974, width: 12.0, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.035, ditchSide: -1, wallSide: 1 },
    { x: -1245, y: 103.0, z: 850, width: 12.0, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.025, ditchSide: -1, wallSide: 1 },

    // Ridge Crest revealing the valley, terraced hills, gorge, and distant Himalayan snow peaks!
    { x: -1155, y: 108.0, z: 755, width: 12.0, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: -1025, y: 104.5, z: 758, width: 12.2, surface: 'gravel', shoulderSurface: 'gravel', banking: -0.025, ditchSide: 1, wallSide: -1 },

    // Upper approach cut into hillside (smoothly rounded outer switchback so road, shoulder, and barriers never fold!)
    { x: -956, y: 101.0, z: 770, width: 12.4, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.022, ditchSide: 1, wallSide: -1 },
    { x: -932, y: 98.2, z: 800, width: 12.6, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.032, ditchSide: 1, wallSide: -1 },
    { x: -966, y: 95.2, z: 828, width: 12.8, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.036, ditchSide: 1, wallSide: -1 },
    { x: -1028, y: 92.0, z: 838, width: 13.0, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.04, ditchSide: 1, wallSide: -1 },

    // Signature wide downhill LEFT hairpin wrapping smoothly around the large spreading flowering tree at (-1020, 876)
    { x: -1104, y: 88.6, z: 852, width: 13.6, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.048, ditchSide: 1, wallSide: -1 },
    { x: -1122, y: 84.0, z: 904, width: 14.0, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.052, ditchSide: 1, wallSide: 0 },
    { x: -1042, y: 79.4, z: 932, width: 13.4, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.042, ditchSide: -1, wallSide: 1 },

    // Lower exit terrace visibly tucked directly beneath the upper approach & stone retaining wall!
    { x: -938, y: 75.4, z: 918, width: 12.4, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.025, ditchSide: -1, wallSide: 1 },
    { x: -798, y: 70.6, z: 974, width: 12.0, surface: 'gravel', shoulderSurface: 'gravel', banking: -0.025, ditchSide: -1, wallSide: 1 },

    // Descending valley S-sweepers toward the river gorge
    { x: -610, y: 63.8, z: 1066, width: 12.2, surface: 'gravel', shoulderSurface: 'gravel', banking: -0.035, ditchSide: -1, wallSide: 1 },
    { x: -395, y: 56.5, z: 1090, width: 12.0, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.025, ditchSide: -1, wallSide: 1 },
    { x: -165, y: 49.8, z: 1122, width: 12.0, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: 0 },

    // Clean straight alignment onto the steel truss bridge above the turquoise river gorge
    { x: 45, y: 46.2, z: 1138, width: 11.4, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 154, y: 46.0, z: 1140, width: 11.0, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 166, y: 46.0, z: 1140, width: 11.0, surface: 'bridge', shoulderSurface: 'bridge', ditchSide: 0, wallSide: 0 },
    { x: 314, y: 46.0, z: 1142, width: 11.0, surface: 'bridge', shoulderSurface: 'bridge', ditchSide: 0, wallSide: 0 },
    { x: 326, y: 46.0, z: 1142, width: 11.0, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },

    // Clear road straight well beyond the far bridge abutment to finish at (62%, 79%) = (+720, +1160)
    { x: 430, y: 46.0, z: 1146, width: 11.4, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 580, y: 46.0, z: 1154, width: 11.7, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 720, y: 46.0, z: 1160, width: 12.0, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
  ];

  const base = buildTrackFromNodes({
    id: 'ridge_road',
    name: 'Bhaktapur',
    subtitle: 'Katunje Town · Terraced Hairpin · Gorge Bridge',
    locationLabel: 'Bhaktapur Ridge, Nepal Highlands',
    storyNote:
      'Roll out past the rally workshop through Katunje town at sunrise. Climb the terraced fields to the Himalayan crest, dive through the stacked downhill hairpin around the flowering tree, and cross the steel river bridge.',
    targetTimeSec: 124,
    routeColor: '#e59a24',
    theme: 'morning_hills',
    nodes,
    checkpoints: [],
    paceNotes: [],
    riverY: 16.0,
  });

  const L = base.totalLength;
  const bridgeStartS = base.samples.find((s) => s.surface === 'bridge')?.s ?? L - 560;
  const bridgeEndS =
    [...base.samples].reverse().find((s) => s.surface === 'bridge')?.s ?? L - 410;

  base.bridgeRange = { startS: bridgeStartS, endS: bridgeEndS };
  base.checkpoints = [
    { index: 1, s: 230, label: 'Katunje Exit' },
    { index: 2, s: L * 0.24, label: 'Terrace Climb' },
    { index: 3, s: L * 0.40, label: 'Ridge Crest' },
    { index: 4, s: L * 0.51, label: 'Hairpin Apex' },
    { index: 5, s: L * 0.62, label: 'Lower Terrace' },
    { index: 6, s: bridgeStartS - 45, label: 'Gorge Bridge' },
    { index: 7, s: L - 36, label: 'Stage Finish' },
  ];

  base.paceNotes = [
    {
      id: 'rr_village_exit',
      s: 110,
      text: 'Paved village out, gravel sweeper left into terraces',
      sign: 'sweeper_left',
      durationSec: 3.6,
    },
    {
      id: 'rr_terrace_climb',
      s: L * 0.25,
      text: 'Sweeping terraces climbing toward ridge crest',
      sign: 'sweeper_right',
      durationSec: 3.6,
    },
    {
      id: 'rr_crest_hairpin',
      s: L * 0.38,
      text: 'Crest, then hairpin left downhill',
      sign: 'hairpin_left',
      durationSec: 4.8,
    },
    {
      id: 'rr_gorge_bridge',
      s: bridgeStartS - 230,
      text: 'Fast valley sweepers, align straight for steel bridge',
      sign: 'bridge',
      durationSec: 4.0,
    },
  ];

  return base;
}

function buildAfterTheRainTrack(): TrackData {
  // Starts high on forested eastern hillside (68%, 35%) = (+1080, -600).
  // Tight wet asphalt bends enclosed by trees, brief open view across eastern village slate roofs,
  // muddy shoulders & uphill drainage ditch, finishes with one tightening uphill bend at (93%, 53%) = (+2580, +120).
  const nodes: TrackNode[] = [
    { x: 1080, y: 118.0, z: -600, width: 12.0, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: -1, wallSide: -1 },
    { x: 1210, y: 114.5, z: -620, width: 11.7, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: -1, wallSide: -1 },
    { x: 1348, y: 110.0, z: -576, width: 11.7, surface: 'wet_pavement', shoulderSurface: 'mud', banking: 0.032, ditchSide: -1, wallSide: -1 },

    // Smooth forest-enclosed wet S-bends with extra corner room for multi-car drifting
    { x: 1492, y: 104.5, z: -504, width: 11.8, surface: 'wet_pavement', shoulderSurface: 'mud', banking: -0.035, ditchSide: -1, wallSide: -1 },
    { x: 1438, y: 98.5, z: -404, width: 12.2, surface: 'wet_pavement', shoulderSurface: 'mud', banking: 0.045, ditchSide: 1, wallSide: 1 },
    { x: 1572, y: 93.0, z: -360, width: 12.0, surface: 'wet_pavement', shoulderSurface: 'mud', banking: -0.035, ditchSide: -1, wallSide: -1 },

    // Brief opening overlooking wet slate roofs of the eastern village!
    { x: 1702, y: 88.5, z: -355, width: 12.0, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: -1, wallSide: 0 },
    { x: 1864, y: 83.0, z: -302, width: 12.0, surface: 'wet_pavement', shoulderSurface: 'mud', banking: 0.035, ditchSide: -1, wallSide: -1 },
    { x: 1802, y: 76.5, z: -194, width: 12.2, surface: 'wet_pavement', shoulderSurface: 'mud', banking: 0.045, ditchSide: 1, wallSide: 1 },

    // Wet valley drainage section & flowing run into the tightening uphill corner
    { x: 1945, y: 70.5, z: -146, width: 11.8, surface: 'wet_pavement', shoulderSurface: 'mud', banking: -0.032, ditchSide: -1, wallSide: -1 },
    { x: 2118, y: 64.5, z: -116, width: 11.7, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: -1, wallSide: -1 },
    { x: 2265, y: 60.5, z: -20, width: 11.7, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: -1, wallSide: -1 },

    // Signature wide tightening uphill bend testing braking & traction on wet asphalt
    { x: 2348, y: 59.5, z: 120, width: 12.4, surface: 'wet_pavement', shoulderSurface: 'mud', banking: 0.035, ditchSide: 1, wallSide: 1 },
    { x: 2438, y: 62.5, z: 196, width: 13.0, surface: 'wet_pavement', shoulderSurface: 'mud', banking: 0.055, ditchSide: 1, wallSide: 1 },
    { x: 2524, y: 67.8, z: 180, width: 12.6, surface: 'wet_pavement', shoulderSurface: 'mud', banking: 0.045, ditchSide: 1, wallSide: 1 },
    { x: 2580, y: 74.0, z: 120, width: 12.2, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: 1, wallSide: 1 },
  ];

  const base = buildTrackFromNodes({
    id: 'after_the_rain',
    name: 'Pokhara',
    subtitle: 'Monsoon Forest Bends & Uphill Village Climb',
    locationLabel: 'Pokhara Ridge, Nepal Highlands',
    storyNote:
      'Fresh monsoon rain leaves dark slick asphalt, muddy shoulders, and active roadside drains. Thread the tight tree-lined bends past the slate-roofed hillside village and nail traction through the tightening uphill finish.',
    targetTimeSec: 94,
    routeColor: '#0e9488',
    theme: 'rain_hills',
    nodes,
    checkpoints: [],
    paceNotes: [],
  });

  const L = base.totalLength;
  base.checkpoints = [
    { index: 1, s: L * 0.16, label: 'Forest Canopy' },
    { index: 2, s: L * 0.34, label: 'Slate Overlook' },
    { index: 3, s: L * 0.52, label: 'Eastern Village' },
    { index: 4, s: L * 0.72, label: 'Monsoon Dip' },
    { index: 5, s: L * 0.87, label: 'Tightening Uphill' },
    { index: 6, s: L - 30, label: 'Ridge Finish' },
  ];

  base.paceNotes = [
    {
      id: 'atr_forest_s',
      s: 120,
      text: 'Tight wet forest S-bends, watch muddy shoulders',
      sign: 'sweeper_right',
      durationSec: 3.6,
    },
    {
      id: 'atr_village_open',
      s: L * 0.33,
      text: 'Opens across slate village roofs, slick braking',
      sign: 'sweeper_left',
      durationSec: 3.8,
    },
    {
      id: 'atr_tighten_uphill',
      s: L * 0.72,
      text: 'Brake early — tightening left climbing uphill',
      sign: 'tightens_left',
      durationSec: 4.5,
    },
  ];

  return base;
}

function buildWindValleyTrack(): TrackData {
  // Starts beside flat-roofed Mustang settlement at (10%, 35%) = (-2400, -600).
  // Broad pale gravel open sweepers parallel to wide braided riverbed gaining elevation,
  // sparse shrubs, decreasing-radius turn visible early from afar, clear view of river & snow peaks at (48%, 19%) = (-120, -1240).
  const nodes: TrackNode[] = [
    { x: -2400, y: 72.0, z: -600, width: 13.0, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: -2225, y: 63.0, z: -592, width: 13.0, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: -2020, y: 54.5, z: -565, width: 13.5, surface: 'gravel', shoulderSurface: 'gravel', banking: -0.025, ditchSide: 0, wallSide: 0 },

    // Broad open S-sweepers running parallel to the wide braided riverbed, gradually gaining elevation
    { x: -1790, y: 55.5, z: -638, width: 14.3, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.028, ditchSide: 0, wallSide: 0 },
    { x: -1556, y: 57.0, z: -668, width: 14.6, surface: 'gravel', shoulderSurface: 'gravel', banking: -0.028, ditchSide: 0, wallSide: 0 },
    { x: -1330, y: 59.5, z: -776, width: 14.6, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.028, ditchSide: 0, wallSide: 0 },
    { x: -1084, y: 62.5, z: -852, width: 14.6, surface: 'gravel', shoulderSurface: 'gravel', banking: -0.025, ditchSide: 0, wallSide: 0 },

    // Long fast gravel approach — decreasing-radius turn clearly visible ahead across the riverbed!
    { x: -822, y: 66.0, z: -974, width: 14.3, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: -560, y: 69.8, z: -1060, width: 14.0, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },

    // Wide decreasing-radius canyon gravel corner (sweeping entry tightening cleanly toward the northern finish!)
    { x: -378, y: 74.0, z: -1112, width: 13.8, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.045, ditchSide: -1, wallSide: -1 },
    { x: -290, y: 78.0, z: -1196, width: 13.6, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.055, ditchSide: -1, wallSide: -1 },
    { x: -206, y: 81.5, z: -1245, width: 13.2, surface: 'gravel', shoulderSurface: 'gravel', banking: 0.035, ditchSide: -1, wallSide: -1 },
    { x: -120, y: 84.0, z: -1240, width: 12.7, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
  ];

  const base = buildTrackFromNodes({
    id: 'wind_valley',
    name: 'Mustang',
    subtitle: 'Braided Riverbed & Canyon Turn',
    locationLabel: 'Mustang Valley, Nepal Highlands',
    storyNote:
      'Leave the flat-roofed mud-brick settlement behind and open the throttle across broad pale gravel sweepers beside the braided riverbed. Spot the tightening turn early against the northern peaks.',
    targetTimeSec: 86,
    routeColor: '#dc2626',
    theme: 'mustang_valley',
    nodes,
    checkpoints: [],
    paceNotes: [],
    riverY: 48.0,
  });

  const L = base.totalLength;
  base.checkpoints = [
    { index: 1, s: L * 0.14, label: 'Settlement Exit' },
    { index: 2, s: L * 0.34, label: 'Braided Flats' },
    { index: 3, s: L * 0.56, label: 'Valley Sweepers' },
    { index: 4, s: L * 0.74, label: 'Braking Approach' },
    { index: 5, s: L * 0.88, label: 'Tightening Turn' },
    { index: 6, s: L - 30, label: 'Peak Outpost' },
  ];

  base.paceNotes = [
    {
      id: 'wv_river_flats',
      s: 165,
      text: 'Drop onto pale gravel flats beside braided river',
      sign: 'sweeper_left',
      durationSec: 3.6,
    },
    {
      id: 'wv_long_approach',
      s: L * 0.50,
      text: 'Fast open sweepers, sight tightening turn ahead',
      sign: 'tightens_left',
      durationSec: 4.5,
    },
    {
      id: 'wv_canyon_tighten',
      s: L * 0.72,
      text: 'Decreasing-radius left, pitch car early on gravel',
      sign: 'hairpin_left',
      durationSec: 4.0,
    },
  ];

  return base;
}

function buildConnectorSouthTrack(): TrackData {
  // Cream two-way transfer road linking Bhaktapur finish (+720, +1160) -> Pokhara finish (+2580, +120)
  // Matches both neighbor endpoint tangents collinearly and transitions surface smoothly away from junctions
  const nodes: TrackNode[] = [
    { x: 720, y: 46.0, z: 1160, width: 12.0, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 745, y: 46.0, z: 1161.07, width: 12.0, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 785, y: 46.2, z: 1160.0, width: 11.7, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 890, y: 47.0, z: 1125, width: 11.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 965, y: 52.0, z: 950, width: 11.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 1090, y: 58.0, z: 720, width: 11.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 1460, y: 63.0, z: 540, width: 11.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 1860, y: 66.5, z: 430, width: 11.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 2240, y: 69.5, z: 335, width: 11.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 2490, y: 71.5, z: 315, width: 11.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 2635, y: 73.2, z: 225, width: 11.7, surface: 'wet_pavement', shoulderSurface: 'gravel', ditchSide: 1, wallSide: 1 },
    { x: 2658, y: 74.1, z: 120, width: 11.8, surface: 'wet_pavement', shoulderSurface: 'gravel', ditchSide: 1, wallSide: 1 },
    { x: 2642, y: 74.4, z: 76, width: 12.0, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: 1, wallSide: 1 },
    { x: 2613.6, y: 74.35, z: 82.97, width: 12.1, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: 1, wallSide: 1 },
    { x: 2596.8, y: 74.2, z: 101.49, width: 12.2, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: 1, wallSide: 1 },
    { x: 2580, y: 74.0, z: 120, width: 12.2, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: 1, wallSide: 1 },
  ];

  return buildTrackFromNodes({
    id: 'connector_south',
    name: 'East Gorge Transfer',
    subtitle: 'Two-Way Highland Liaison Road',
    locationLabel: 'Bhaktapur-to-Pokhara Link',
    storyNote: 'Cream liaison road linking Bhaktapur finish to Pokhara.',
    targetTimeSec: 100,
    routeColor: '#efe4c4',
    theme: 'morning_hills',
    nodes,
    checkpoints: [],
    paceNotes: [],
    isConnector: true,
    connectsFrom: { segmentId: 'ridge_road', atEnd: true },
    connectsTo: { segmentId: 'after_the_rain', atEnd: true },
  });
}

function buildConnectorNorthTrack(): TrackData {
  // Cream two-way transfer road linking Mustang finish (-120, -1240) -> Pokhara start (+1080, -600)
  // Matches both neighbor endpoint tangents collinearly and transitions surface smoothly away from junctions
  const nodes: TrackNode[] = [
    { x: -120, y: 84.0, z: -1240, width: 12.7, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: -95.02, y: 84.73, z: -1239.08, width: 12.6, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: -70.03, y: 85.45, z: -1238.16, width: 12.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 10, y: 86.9, z: -1232, width: 12.0, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 115, y: 89.2, z: -1216, width: 11.6, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 350, y: 95.0, z: -1145, width: 11.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 475, y: 101.0, z: -975, width: 11.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 645, y: 107.0, z: -835, width: 11.4, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 875, y: 113.5, z: -725, width: 11.7, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 965, y: 115.4, z: -610, width: 11.8, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: -1, wallSide: -1 },
    { x: 1030.75, y: 116.7, z: -591.39, width: 12.0, surface: 'gravel', shoulderSurface: 'mud', ditchSide: -1, wallSide: -1 },
    { x: 1055.37, y: 117.35, z: -595.69, width: 12.0, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: -1, wallSide: -1 },
    { x: 1080, y: 118.0, z: -600, width: 12.0, surface: 'wet_pavement', shoulderSurface: 'mud', ditchSide: -1, wallSide: -1 },
  ];

  return buildTrackFromNodes({
    id: 'connector_north',
    name: 'High Pass Transfer',
    subtitle: 'Two-Way Highland Liaison Road',
    locationLabel: 'Mustang-to-Pokhara Pass',
    storyNote: 'Cream liaison road linking Mustang finish to Pokhara start.',
    targetTimeSec: 90,
    routeColor: '#efe4c4',
    theme: 'morning_hills',
    nodes,
    checkpoints: [],
    paceNotes: [],
    isConnector: true,
    connectsFrom: { segmentId: 'wind_valley', atEnd: true },
    connectsTo: { segmentId: 'after_the_rain', atEnd: false },
  });
}

/**
 * Katunje Ridge Circuit — Closed ~1.6 km wide drift-friendly loop for Attack,
 * Free Roam, and Stage Race. Placed in its own clean world quadrant so it never
 * overlaps existing Nepal campaign roads.
 */
function buildKatunjeRidgeTrack(): TrackData {
  // Exact ~1.60 km closed loop centered around (3800, 2400) with 18.4-20.0 m width
  const rawNodes: TrackNode[] = [
    // 0–220 m: Katunje Bazaar straight (paved, 20 m wide, first box group near 110 m)
    { x: 3560, y: 38.0, z: 2515, width: 20.0, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 3560, y: 38.0, z: 2405, width: 20.0, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    { x: 3560, y: 39.0, z: 2295, width: 19.6, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    // 220–500 m: Terraced fields + sweeping uphill right + hilltop temple
    { x: 3600, y: 43.5, z: 2185, width: 19.2, surface: 'dry_pavement', shoulderSurface: 'gravel', banking: -0.028, ditchSide: -1, wallSide: 0 },
    { x: 3705, y: 50.0, z: 2105, width: 19.0, surface: 'dry_pavement', shoulderSurface: 'gravel', banking: -0.032, ditchSide: -1, wallSide: 0 },
    { x: 3840, y: 55.0, z: 2095, width: 18.8, surface: 'dry_pavement', shoulderSurface: 'gravel', banking: -0.022, ditchSide: 0, wallSide: 0 },
    // 500–790 m: Red-earth hillside + gravel section
    { x: 3975, y: 53.5, z: 2145, width: 19.0, surface: 'gravel', shoulderSurface: 'gravel', banking: -0.02, ditchSide: -1, wallSide: 0 },
    { x: 4075, y: 49.5, z: 2250, width: 19.0, surface: 'gravel', shoulderSurface: 'gravel', banking: -0.02, ditchSide: 0, wallSide: 0 },
    { x: 4105, y: 47.0, z: 2380, width: 18.8, surface: 'gravel', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
    // 790–1060 m: Wide steel bridge beside waterfall (guardrails, flat elevation)
    { x: 4085, y: 47.0, z: 2510, width: 18.4, surface: 'bridge', shoulderSurface: 'bridge', ditchSide: 0, wallSide: 0 },
    { x: 4025, y: 47.0, z: 2635, width: 18.4, surface: 'bridge', shoulderSurface: 'bridge', ditchSide: 0, wallSide: 0 },
    // 1060–1380 m: Pine forest S-bends + cherry blossom section
    { x: 3920, y: 45.0, z: 2705, width: 19.2, surface: 'dry_pavement', shoulderSurface: 'gravel', banking: 0.02, ditchSide: 0, wallSide: 0 },
    { x: 3795, y: 43.0, z: 2665, width: 19.4, surface: 'dry_pavement', shoulderSurface: 'gravel', banking: -0.025, ditchSide: 0, wallSide: 0 },
    { x: 3695, y: 41.5, z: 2705, width: 19.4, surface: 'dry_pavement', shoulderSurface: 'gravel', banking: 0.02, ditchSide: 0, wallSide: 0 },
    // 1380–1600 m: Downhill sweep returning to Katunje bazaar (last box near 1430 m, final 100 m clear)
    { x: 3595, y: 39.8, z: 2645, width: 19.8, surface: 'dry_pavement', shoulderSurface: 'gravel', banking: -0.015, ditchSide: 0, wallSide: 0 },
    { x: 3560, y: 38.4, z: 2580, width: 20.0, surface: 'dry_pavement', shoulderSurface: 'gravel', ditchSide: 0, wallSide: 0 },
  ];
  const scale = 1600 / 1936.2;
  const cx = 3800;
  const cz = 2400;
  const nodes: TrackNode[] = rawNodes.map((n) => ({
    ...n,
    x: cx + (n.x - cx) * scale,
    z: cz + (n.z - cz) * scale,
  }));

  const track = buildTrackFromNodes({
    id: 'katunje_ridge',
    name: 'Katunje Ridge Circuit',
    subtitle: 'Bazaar, Temple Terraces & Waterfall Bridge Loop',
    locationLabel: 'Katunje Ridge',
    storyNote:
      'Wide closed-loop circuit starting through Katunje bazaar, climbing past hilltop prayer flags onto red-earth gravel, crossing the steel waterfall bridge, and sweeping through pine S-bends back home.',
    targetTimeSec: 44,
    routeColor: '#38bdf8',
    theme: 'morning_hills',
    nodes,
    isLoop: true,
    checkpoints: [
      { index: 0, s: 260, label: 'Terrace Climb' },
      { index: 1, s: 560, label: 'Red-Earth Gravel' },
      { index: 2, s: 860, label: 'Waterfall Bridge' },
      { index: 3, s: 1200, label: 'Pine S-Bends' },
      { index: 4, s: 1580, label: 'Katunje Finish' },
    ],
    paceNotes: [
      { id: 'kr_1', s: 180, text: 'Sweeping uphill right · Temple crest', sign: 'sweeper_right', durationSec: 3.0 },
      { id: 'kr_2', s: 470, text: 'Gravel transition · Red-earth hillside', sign: 'sweeper_right', durationSec: 3.0 },
      { id: 'kr_3', s: 760, text: 'Wide steel bridge · Waterfall right', sign: 'bridge', durationSec: 3.2 },
      { id: 'kr_4', s: 1080, text: 'Pine forest S-bends ahead', sign: 'tightens_left', durationSec: 3.2 },
      { id: 'kr_5', s: 1360, text: 'Downhill sweep to Katunje bazaar', sign: 'sweeper_right', durationSec: 2.8 },
    ],
    bridgeRange: { startS: 790, endS: 1060 },
    riverY: 28,
  });

  // Snap finish checkpoint accurately to the loop end seam
  if (track.checkpoints.length > 0) {
    track.checkpoints[track.checkpoints.length - 1].s = Math.max(100, track.totalLength - 4);
  }
  return track;
}

export const ALL_SEGMENT_IDS: SegmentId[] = [
  'ridge_road',
  'after_the_rain',
  'wind_valley',
  'katunje_ridge',
  'connector_south',
  'connector_north',
];

export const STAGE_EVENT_IDS: EventId[] = [
  'ridge_road',
  'after_the_rain',
  'wind_valley',
  'katunje_ridge',
];

const SEGMENT_CACHE: Partial<Record<SegmentId, TrackData>> = {};

export function getSegmentData(id: SegmentId): TrackData {
  if (!SEGMENT_CACHE[id]) {
    if (id === 'ridge_road') SEGMENT_CACHE[id] = buildRidgeRoadTrack();
    else if (id === 'after_the_rain') SEGMENT_CACHE[id] = buildAfterTheRainTrack();
    else if (id === 'wind_valley') SEGMENT_CACHE[id] = buildWindValleyTrack();
    else if (id === 'katunje_ridge') SEGMENT_CACHE[id] = buildKatunjeRidgeTrack();
    else if (id === 'connector_south') SEGMENT_CACHE[id] = buildConnectorSouthTrack();
    else SEGMENT_CACHE[id] = buildConnectorNorthTrack();
  }
  return SEGMENT_CACHE[id]!;
}

export function getTrackData(id: EventId): TrackData {
  return getSegmentData(id);
}

export function getAllSegments(): TrackData[] {
  return ALL_SEGMENT_IDS.map((id) => getSegmentData(id));
}

export function getSampleAtS(track: TrackData, s: number): TrackSample {
  const samples = track.samples;
  if (track.isLoop && track.totalLength > 0) {
    let wrapped = s % track.totalLength;
    if (wrapped < 0) wrapped += track.totalLength;
    s = wrapped;
  } else {
    if (s <= 0) return samples[0];
    if (s >= track.totalLength) return samples[samples.length - 1];
  }

  // Binary search on monotonic s (handles curvature-adaptive variable spacing cleanly)
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].s <= s) lo = mid;
    else hi = mid;
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = b.s - a.s;
  const alpha = span > 1e-5 ? (s - a.s) / span : 0;

  const tangent = normalize3({
    x: lerp(a.tangent.x, b.tangent.x, alpha),
    y: lerp(a.tangent.y, b.tangent.y, alpha),
    z: lerp(a.tangent.z, b.tangent.z, alpha),
  });
  const horizLen = Math.hypot(tangent.x, tangent.z) || 1;
  const right: Vec3 = {
    x: -tangent.z / horizLen,
    y: 0,
    z: tangent.x / horizLen,
  };

  return {
    s: lerp(a.s, b.s, alpha),
    point: {
      x: lerp(a.point.x, b.point.x, alpha),
      y: lerp(a.point.y, b.point.y, alpha),
      z: lerp(a.point.z, b.point.z, alpha),
    },
    tangent,
    right,
    width: lerp(a.width, b.width, alpha),
    surface: alpha < 0.5 ? a.surface : b.surface,
    shoulderSurface: alpha < 0.5 ? a.shoulderSurface : b.shoulderSurface,
    banking: lerp(a.banking, b.banking, alpha),
    slope: tangent.y,
    curvature: lerp(a.curvature, b.curvature, alpha),
    ditchSide: alpha < 0.5 ? a.ditchSide : b.ditchSide,
    wallSide: alpha < 0.5 ? a.wallSide : b.wallSide,
  };
}

/**
 * Finds the nearest point along a track spline near `hintS`.
 * Using `hintS` with a local arc-length window guarantees stacked hairpins
 * (such as Ridge Road's upper/lower terrace) never cross-snap.
 */
export function sampleTrackAtWorld(
  track: TrackData,
  x: number,
  z: number,
  hintS?: number,
  windowRadius = 75
): {
  sample: TrackSample;
  lateralOffset: number;
  distSq: number;
} {
  const samples = track.samples;
  let minIdx = 0;
  let maxIdx = samples.length - 1;

  if (typeof hintS === 'number') {
    const minS = Math.max(0, hintS - windowRadius);
    const maxS = Math.min(track.totalLength, hintS + windowRadius);

    // Binary search for minIdx and maxIdx
    let lo = 0;
    let hi = samples.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].s < minS) lo = mid + 1;
      else hi = mid;
    }
    minIdx = lo;

    lo = minIdx;
    hi = samples.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (samples[mid].s > maxS) hi = mid - 1;
      else lo = mid;
    }
    maxIdx = lo;
  }

  let bestIdx = minIdx;
  let bestDistSq = Infinity;
  for (let i = minIdx; i <= maxIdx; i++) {
    const p = samples[i].point;
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }

  const centerSample = samples[bestIdx];
  const dx = x - centerSample.point.x;
  const dz = z - centerSample.point.z;
  const horizTangentX = centerSample.tangent.x;
  const horizTangentZ = centerSample.tangent.z;
  const horizLen = Math.hypot(horizTangentX, horizTangentZ) || 1;
  const along = (dx * horizTangentX + dz * horizTangentZ) / horizLen;
  let refinedS = centerSample.s + along;
  if (track.isLoop && track.totalLength > 0) {
    refinedS = ((refinedS % track.totalLength) + track.totalLength) % track.totalLength;
  } else {
    refinedS = Math.max(0, Math.min(track.totalLength, refinedS));
  }
  const refined = getSampleAtS(track, refinedS);

  const rx = x - refined.point.x;
  const rz = z - refined.point.z;
  const lateralOffset = rx * refined.right.x + rz * refined.right.z;

  return {
    sample: refined,
    lateralOffset,
    distSq: rx * rx + rz * rz,
  };
}

/**
 * Connected junction map for Free Roam segment transitions.
 */
const CONNECTED_NEIGHBORS: Record<
  SegmentId,
  { atEnd: boolean; targetSegmentId: SegmentId; targetS: number }[]
> = {
  ridge_road: [
    { atEnd: true, targetSegmentId: 'connector_south', targetS: 0 },
  ],
  after_the_rain: [
    { atEnd: false, targetSegmentId: 'connector_north', targetS: Infinity },
    { atEnd: true, targetSegmentId: 'connector_south', targetS: Infinity },
  ],
  wind_valley: [
    { atEnd: true, targetSegmentId: 'connector_north', targetS: 0 },
  ],
  katunje_ridge: [],
  connector_south: [
    { atEnd: false, targetSegmentId: 'ridge_road', targetS: Infinity },
    { atEnd: true, targetSegmentId: 'after_the_rain', targetS: Infinity },
  ],
  connector_north: [
    { atEnd: false, targetSegmentId: 'wind_valley', targetS: Infinity },
    { atEnd: true, targetSegmentId: 'after_the_rain', targetS: 0 },
  ],
};

/**
 * Samples the current road segment in Free Roam and seamlessly transitions across connected
 * junctions when reaching either end of a segment.
 */
export function sampleFreeRoamSegment(
  currentSegmentId: SegmentId,
  x: number,
  z: number,
  hintS: number
): {
  segmentId: SegmentId;
  track: TrackData;
  sample: TrackSample;
  lateralOffset: number;
  distSq: number;
} {
  const track = getSegmentData(currentSegmentId);
  const currentHit = sampleTrackAtWorld(track, x, z, hintS, 75);

  const nearStart = currentHit.sample.s <= 8.0;
  const nearEnd = currentHit.sample.s >= track.totalLength - 8.0;

  if (nearStart || nearEnd) {
    const neighbors = CONNECTED_NEIGHBORS[currentSegmentId];
    for (const nb of neighbors) {
      if ((nb.atEnd && nearEnd) || (!nb.atEnd && nearStart)) {
        const nextTrack = getSegmentData(nb.targetSegmentId);
        const targetStartS = nb.targetS === Infinity ? nextTrack.totalLength : nb.targetS;
        const nextHit = sampleTrackAtWorld(nextTrack, x, z, targetStartS, 35);
        // Hand over smoothly once car crosses past junction into the connected segment
        if (
          nextHit.distSq < currentHit.distSq + 4.0 &&
          nextHit.sample.s > 1.2 &&
          nextHit.sample.s < nextTrack.totalLength - 1.2
        ) {
          return {
            segmentId: nb.targetSegmentId,
            track: nextTrack,
            sample: nextHit.sample,
            lateralOffset: nextHit.lateralOffset,
            distSq: nextHit.distSq,
          };
        }
      }
    }
  }

  return {
    segmentId: currentSegmentId,
    track,
    sample: currentHit.sample,
    lateralOffset: currentHit.lateralOffset,
    distSq: currentHit.distSq,
  };
}

export function findNearbyStageStart(x: number, z: number, radius = 26): EventId | null {
  for (const evId of STAGE_EVENT_IDS) {
    const seg = getSegmentData(evId);
    const startPt = seg.samples[0].point;
    const dx = x - startPt.x;
    const dz = z - startPt.z;
    if (dx * dx + dz * dz <= radius * radius) {
      return evId;
    }
  }
  return null;
}
