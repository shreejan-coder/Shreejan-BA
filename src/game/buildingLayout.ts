import { getSampleAtS, getSegmentData } from './tracks';
import type { SegmentId } from './types';

export type BuildingKind =
  | 'workshop'
  | 'tea_shop'
  | 'ochre_farmhouse'
  | 'stone_cottage'
  | 'two_storey_home'
  | 'village_house'
  | 'mustang_house'
  | 'pagoda_temple'
  | 'stupa_chorten'
  | 'chautara'
  | 'roadside_pasal'
  | 'shrijan_house'
  | 'katunje_row_house'
  | 'katunje_blue_glass'
  | 'katunje_white_villa'
  | 'katunje_salmon_house'
  | 'katunje_farm_plot'
  | 'katunje_blue_shed'
  | 'distant_cluster'
  | 'distant_house';

export interface BuildingPlacement {
  id: string;
  kind: BuildingKind;
  variant: number;
  withScooter: boolean;
  x: number;
  z: number;
  yaw: number;
  padY: number;
  padRadius: number;
  skirtRadius: number;
  exclusionRadius: number;
}

interface RawSpec {
  id: string;
  kind: BuildingKind;
  variant?: number;
  withScooter?: boolean;
  x: number;
  z: number;
  yaw: number;
  yOffset: number;
  padRadius: number;
  skirtRadius: number;
  exclusionRadius: number;
  roadAnchorY?: number;
  roadLat?: number;
  clampToRoadFloor?: boolean;
}

const CELL_SIZE = 32;
let cachedPlacements: BuildingPlacement[] | null = null;
let cachedHash: Map<number, BuildingPlacement[]> | null = null;
let cachedExclusions: { x: number; z: number; r: number }[] | null = null;
let cachedExclusionHash: Map<number, { x: number; z: number; r: number }[]> | null = null;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function cellKey(cx: number, cz: number): number {
  return (cx + 512) * 1024 + (cz + 512);
}

function getFootprintForKind(kind: BuildingKind): {
  padRadius: number;
  skirtRadius: number;
  exclusionRadius: number;
} {
  switch (kind) {
    case 'workshop':
      return { padRadius: 8.2, skirtRadius: 15.5, exclusionRadius: 11.8 };
    case 'tea_shop':
      return { padRadius: 6.2, skirtRadius: 13.0, exclusionRadius: 9.4 };
    case 'pagoda_temple':
      return { padRadius: 6.2, skirtRadius: 13.5, exclusionRadius: 9.8 };
    case 'two_storey_home':
    case 'ochre_farmhouse':
      return { padRadius: 6.0, skirtRadius: 13.2, exclusionRadius: 9.2 };
    case 'shrijan_house':
      return { padRadius: 9.5, skirtRadius: 18.5, exclusionRadius: 12.2 };
    case 'katunje_row_house':
      return { padRadius: 6.4, skirtRadius: 13.8, exclusionRadius: 9.6 };
    case 'katunje_blue_glass':
      return { padRadius: 7.8, skirtRadius: 15.2, exclusionRadius: 10.6 };
    case 'katunje_white_villa':
      return { padRadius: 7.8, skirtRadius: 15.5, exclusionRadius: 11.0 };
    case 'katunje_salmon_house':
      return { padRadius: 7.2, skirtRadius: 14.5, exclusionRadius: 10.2 };
    case 'katunje_farm_plot':
      return { padRadius: 8.2, skirtRadius: 16.5, exclusionRadius: 10.8 };
    case 'katunje_blue_shed':
      return { padRadius: 4.5, skirtRadius: 9.5, exclusionRadius: 6.2 };
    case 'stone_cottage':
    case 'village_house':
    case 'mustang_house':
      return { padRadius: 5.4, skirtRadius: 12.2, exclusionRadius: 8.5 };
    case 'stupa_chorten':
    case 'chautara':
    case 'roadside_pasal':
      return { padRadius: 5.2, skirtRadius: 11.8, exclusionRadius: 8.0 };
    case 'distant_cluster':
      return { padRadius: 11.0, skirtRadius: 19.0, exclusionRadius: 14.5 };
    case 'distant_house':
      return { padRadius: 5.0, skirtRadius: 11.5, exclusionRadius: 8.4 };
  }
}

function buildRawSpecs(): RawSpec[] {
  const specs: RawSpec[] = [];
  let seq = 0;

  const pushSeg = (
    segId: SegmentId,
    kind: BuildingKind,
    s: number,
    lat: number,
    rotOffset: number,
    yOffset = 0.04,
      options?: {
      variant?: number;
      withScooter?: boolean;
      clampToRoadFloor?: boolean;
      exactS?: boolean;
    }
  ) => {
    const seg = getSegmentData(segId);
    const samp = options?.exactS
      ? getSampleAtS(seg, s)
      : (seg.samples.find((p) => p.s >= s) ?? seg.samples[0]);
    // Preserve each building's original roadside clearance when roads widen by 30%
    const extraHalfW = samp.width * 0.5 * (1 - 1 / 1.3);
    const adjLat = lat + Math.sign(lat || 1) * (0.9 + extraHalfW);
    const wx = samp.point.x + samp.right.x * adjLat;
    const wz = samp.point.z + samp.right.z * adjLat;
    const yaw = Math.atan2(-samp.tangent.x, -samp.tangent.z) + rotOffset;
    const fp = getFootprintForKind(kind);

    specs.push({
      id: `${segId}_${kind}_${seq++}`,
      kind,
      variant: options?.variant ?? 0,
      withScooter: options?.withScooter ?? false,
      x: wx,
      z: wz,
      yaw,
      yOffset,
      padRadius: fp.padRadius,
      skirtRadius: fp.skirtRadius,
      exclusionRadius: fp.exclusionRadius,
      roadAnchorY: samp.point.y,
      roadLat: Math.abs(adjLat),
      clampToRoadFloor: options?.clampToRoadFloor ?? false,
    });
  };

  // A. Ridge Road Towns, Temples, Lookout Towers & Hillside Settlement Belt
  // 1) Katunje Town Start — exact layout matching user Blender screenshots
  pushSeg('ridge_road', 'workshop', 12, -10.1, 0, 0.02, { clampToRoadFloor: true });

  // Right-side urban Katunje street row (+lat facing road, matched against poles, lamps, and bollards)
  pushSeg('ridge_road', 'katunje_white_villa', 82.0, 14.25, -Math.PI / 2, 0.12, { variant: 1, clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_white_villa', 94.3, 14.25, -Math.PI / 2, 0.12, { variant: 1, clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_white_villa', 108.1, 11.72, -Math.PI / 2, 0.14, { variant: 0, clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'shrijan_house', 119.85, 11.42, -Math.PI / 2, 0.14, { clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_blue_glass', 131.15, 13.7, -Math.PI / 2, 0.12, { variant: 0, clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_row_house', 140.7, 10.75, -Math.PI / 2, 0.12, { variant: 5, clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_blue_glass', 150.2, 13.7, -Math.PI / 2, 0.12, { variant: 1, clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_row_house', 160.3, 13.45, -Math.PI / 2, 0.12, { variant: 3, clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_row_house', 169.75, 13.45, -Math.PI / 2, 0.12, { variant: 2, clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_row_house', 178.8, 13.25, -Math.PI / 2, 0.12, { variant: 1, clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_row_house', 187.65, 13.35, -Math.PI / 2, 0.12, { variant: 0, clampToRoadFloor: true, exactS: true });

  // Second-tier hillside urban buildings behind the main Katunje row
  pushSeg('ridge_road', 'katunje_salmon_house', 108.0, 23.2, -Math.PI / 2, 0.16, { exactS: true });
  pushSeg('ridge_road', 'katunje_row_house', 164.8, 23.2, -Math.PI / 2, 0.16, { variant: 7, exactS: true });
  pushSeg('ridge_road', 'katunje_row_house', 183.2, 23.2, -Math.PI / 2, 0.16, { variant: 8, exactS: true });

  // Left-side Katunje structures: roadside salmon house, standalone blue-roofed tin shed, and polytunnel farm plot
  pushSeg('ridge_road', 'katunje_salmon_house', 70.5, -13.2, Math.PI / 2, 0.12, { clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_blue_shed', 116.5, -8.7, Math.PI / 2, 0.02, { clampToRoadFloor: true, exactS: true });
  pushSeg('ridge_road', 'katunje_farm_plot', 178.0, -14.2, Math.PI / 2, 0.04, { variant: 1, clampToRoadFloor: true, exactS: true });

  // 1b) Ridge Lower Climb Residences & Shrines
  pushSeg('ridge_road', 'ochre_farmhouse', 315, 13.8, -Math.PI / 2, 0.12);
  pushSeg('ridge_road', 'roadside_pasal', 392, 11.8, -Math.PI / 2, 0.08, { variant: 2 });
  pushSeg('ridge_road', 'village_house', 438, -13.2, Math.PI / 2, 0.1, { variant: 2 });
  pushSeg('ridge_road', 'stone_cottage', 485, 13.4, -Math.PI / 2, 0.1);
  pushSeg('ridge_road', 'chautara', 518, -12.0, Math.PI / 2, 0.06);

  // 2) Kafaldanda Mid-Climb Terrace Bazaar & Pagoda Mandir
  pushSeg('ridge_road', 'roadside_pasal', 560, -11.4, Math.PI / 2, 0.08, { variant: 1 });
  pushSeg('ridge_road', 'village_house', 578, -18.2, Math.PI / 2, 0.14, { variant: 0 });
  pushSeg('ridge_road', 'ochre_farmhouse', 595, 12.6, -Math.PI / 2, 0.1);
  pushSeg('ridge_road', 'chautara', 630, -11.6, Math.PI / 2, 0.06);
  pushSeg('ridge_road', 'pagoda_temple', 648, 15.2, -Math.PI / 2, 0.08, { variant: 1 });
  pushSeg('ridge_road', 'stone_cottage', 665, 13.0, -Math.PI / 2, 0.12);
  pushSeg('ridge_road', 'village_house', 686, 18.6, -Math.PI / 2, 0.15, { variant: 2 });
  pushSeg('ridge_road', 'two_storey_home', 708, -13.4, Math.PI / 2, 0.1, { withScooter: true, clampToRoadFloor: true });
  pushSeg('ridge_road', 'roadside_pasal', 735, -11.6, Math.PI / 2, 0.08, { variant: 2 });
  pushSeg('ridge_road', 'village_house', 745, 13.4, -Math.PI / 2, 0.1, { variant: 1 });

  // 2b) Upper Pine Ridge Houses
  pushSeg('ridge_road', 'stone_cottage', 835, -13.2, Math.PI / 2, 0.1);
  pushSeg('ridge_road', 'roadside_pasal', 915, 12.2, -Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('ridge_road', 'ochre_farmhouse', 1045, 13.5, -Math.PI / 2, 0.1);
  pushSeg('ridge_road', 'village_house', 1105, -13.0, Math.PI / 2, 0.1, { variant: 3 });

  // 3) Ridge Crest Summit Pass Temple Complex
  pushSeg('ridge_road', 'stupa_chorten', 1175, -12.4, Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('ridge_road', 'pagoda_temple', 1196, 15.5, -Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('ridge_road', 'chautara', 1218, -12.4, Math.PI / 2, 0.08);
  pushSeg('ridge_road', 'roadside_pasal', 1235, -11.4, Math.PI / 2, 0.08, { variant: 2 });

  // 4) Lower Hairpin Overlook Hamlet
  pushSeg('ridge_road', 'stone_cottage', 1345, -13.2, Math.PI / 2, 0.1);
  pushSeg('ridge_road', 'ochre_farmhouse', 1410, -13.6, Math.PI / 2, 0.1);
  pushSeg('ridge_road', 'chautara', 1470, 12.6, -Math.PI / 2, 0.08);
  pushSeg('ridge_road', 'roadside_pasal', 1495, 11.6, -Math.PI / 2, 0.08, { variant: 2 });
  pushSeg('ridge_road', 'village_house', 1645, 13.4, -Math.PI / 2, 0.1, { variant: 0 });
  pushSeg('ridge_road', 'two_storey_home', 1735, -12.6, Math.PI / 2, 0.1);
  pushSeg('ridge_road', 'ochre_farmhouse', 1772, 12.6, -Math.PI / 2, 0.12);
  pushSeg('ridge_road', 'pagoda_temple', 1796, -15.6, Math.PI / 2, 0.1, { variant: 1 });
  pushSeg('ridge_road', 'stone_cottage', 1815, 13.4, -Math.PI / 2, 0.12);
  pushSeg('ridge_road', 'roadside_pasal', 1858, -11.4, Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('ridge_road', 'ochre_farmhouse', 1898, 13.8, -Math.PI / 2, 0.1);

  // 4b) Gorge Approach Cottages
  pushSeg('ridge_road', 'village_house', 2030, -13.2, Math.PI / 2, 0.1, { variant: 2 });
  pushSeg('ridge_road', 'roadside_pasal', 2140, 12.0, -Math.PI / 2, 0.08, { variant: 1 });
  pushSeg('ridge_road', 'stone_cottage', 2260, -13.4, Math.PI / 2, 0.1);
  pushSeg('ridge_road', 'ochre_farmhouse', 2485, -13.2, Math.PI / 2, 0.1);

  // 5) Pulbazaar Riverfront Bridge Town & Pagoda Temple
  pushSeg('ridge_road', 'two_storey_home', 2588, 13.4, -Math.PI / 2, 0.1, { withScooter: false, clampToRoadFloor: true });
  pushSeg('ridge_road', 'chautara', 2610, -11.8, Math.PI / 2, 0.06);
  pushSeg('ridge_road', 'ochre_farmhouse', 2645, 12.8, -Math.PI / 2, 0.1);
  pushSeg('ridge_road', 'village_house', 2665, 18.6, -Math.PI / 2, 0.14, { variant: 2 });
  pushSeg('ridge_road', 'roadside_pasal', 2685, -11.4, Math.PI / 2, 0.08, { variant: 1 });
  pushSeg('ridge_road', 'pagoda_temple', 2708, -15.4, Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('ridge_road', 'two_storey_home', 2730, 12.4, -Math.PI / 2, 0.08, { withScooter: true });
  pushSeg('ridge_road', 'stone_cottage', 2754, 18.4, -Math.PI / 2, 0.14);
  pushSeg('ridge_road', 'tea_shop', 2775, -11.2, Math.PI, 0.08);
  pushSeg('ridge_road', 'village_house', 2798, -17.8, Math.PI / 2, 0.14, { variant: 0 });
  pushSeg('ridge_road', 'stone_cottage', 2820, 12.8, -Math.PI / 2, 0.1);

  pushSeg('ridge_road', 'stupa_chorten', 3175, -12.0, Math.PI / 2, 0.06, { variant: 1 });
  pushSeg('ridge_road', 'roadside_pasal', 3220, 11.4, -Math.PI / 2, 0.06, { variant: 2 });
  pushSeg('ridge_road', 'village_house', 3242, 18.2, -Math.PI / 2, 0.12, { variant: 1 });
  pushSeg('ridge_road', 'ochre_farmhouse', 3265, -13.4, Math.PI / 2, 0.12, { clampToRoadFloor: true });
  pushSeg('ridge_road', 'ochre_farmhouse', 3315, 12.8, -Math.PI / 2, 0.08);
  pushSeg('ridge_road', 'village_house', 3340, -18.0, Math.PI / 2, 0.12, { variant: 3 });
  pushSeg('ridge_road', 'stone_cottage', 3365, -12.4, Math.PI / 2, 0.08);
  pushSeg('ridge_road', 'roadside_pasal', 3392, 11.6, -Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('ridge_road', 'tea_shop', 3415, 10.8, 0, 0.08);

  // Distant hillside village clusters & scenic overlooks
  const distantClusters = [
    { x: 375, z: 610, rot: -1.1, seed: 0 },
    { x: 435, z: 685, rot: -1.3, seed: 2 },
    { x: -120, z: 520, rot: 0.4, seed: 1 },
    { x: -460, z: 750, rot: 0.8, seed: 3 },
    { x: -640, z: 1290, rot: -0.5, seed: 0 },
    { x: -140, z: 1380, rot: 0.3, seed: 2 },
    { x: 485, z: 960, rot: -1.6, seed: 1 },
    { x: 640, z: 860, rot: -1.1, seed: 3 },
    { x: 1320, z: 420, rot: 0.7, seed: 0 },
    { x: 1620, z: -120, rot: -0.9, seed: 2 },
    { x: 2040, z: -480, rot: 0.5, seed: 1 },
    { x: 520, z: -980, rot: 1.2, seed: 3 },
    { x: -1620, z: 760, rot: 0.2, seed: 0 },
    { x: -1880, z: 1260, rot: -0.6, seed: 2 },
    { x: -745, z: 845, rot: -0.7, seed: 1 },
    { x: -720, z: 740, rot: 0.4, seed: 3 },
    { x: -2060, z: 960, rot: -0.5, seed: 1 },
    { x: -1950, z: 1180, rot: 0.8, seed: 3 },
    { x: -1480, z: 1120, rot: -0.3, seed: 2 },
    { x: -1150, z: 620, rot: 0.9, seed: 0 },
    { x: -320, z: 940, rot: -0.8, seed: 1 },
    { x: 365, z: 980, rot: 0.4, seed: 2 },
    { x: 960, z: 1150, rot: -1.2, seed: 0 },
    { x: 1120, z: 240, rot: 0.6, seed: 3 },
    { x: 1450, z: -640, rot: -0.4, seed: 1 },
  ];
  for (const dc of distantClusters) {
    const fp = getFootprintForKind('distant_cluster');
    specs.push({
      id: `distant_cluster_${seq++}`,
      kind: 'distant_cluster',
      variant: dc.seed,
      withScooter: false,
      x: dc.x,
      z: dc.z,
      yaw: dc.rot,
      yOffset: 0.08,
      padRadius: fp.padRadius,
      skirtRadius: fp.skirtRadius,
      exclusionRadius: fp.exclusionRadius,
    });
  }

  const soloDistant = [
    { x: 480, z: 580, rot: -0.9, v: 3 },
    { x: -75, z: 545, rot: 0.6, v: 1 },
    { x: -820, z: 1240, rot: 0.2, v: 0 },
    { x: 920, z: 820, rot: -0.8, v: 2 },
    { x: -1990, z: 995, rot: 0.5, v: 0 },
    { x: -1760, z: 890, rot: -0.4, v: 2 },
  ];
  for (const dh of soloDistant) {
    const fp = getFootprintForKind('distant_house');
    specs.push({
      id: `distant_house_${seq++}`,
      kind: 'distant_house',
      variant: dh.v,
      withScooter: false,
      x: dh.x,
      z: dh.z,
      yaw: dh.rot,
      yOffset: 0.08,
      padRadius: fp.padRadius,
      skirtRadius: fp.skirtRadius,
      exclusionRadius: fp.exclusionRadius,
    });
  }

  const hilltopLandmarks = [
    { x: -1725, z: 950, rot: -0.4, v: 0 },
    { x: -580, z: 980, rot: -0.6, v: 1 },
    { x: 840, z: 680, rot: 0.4, v: 0 },
    { x: 1780, z: -420, rot: 0.3, v: 1 },
  ];
  for (const hl of hilltopLandmarks) {
    const fp = getFootprintForKind('pagoda_temple');
    specs.push({
      id: `hilltop_temple_${seq++}`,
      kind: 'pagoda_temple',
      variant: hl.v,
      withScooter: false,
      x: hl.x,
      z: hl.z,
      yaw: hl.rot,
      yOffset: 0.08,
      padRadius: fp.padRadius,
      skirtRadius: fp.skirtRadius,
      exclusionRadius: fp.exclusionRadius,
    });
  }

  // B. Pakhobari & Eastern Monsoon Ridge Towns (After the Rain)
  const rain = getSegmentData('after_the_rain');
  pushSeg('after_the_rain', 'stupa_chorten', 22, 11.4, -Math.PI / 2, 0.06, { variant: 0 });
  pushSeg('after_the_rain', 'village_house', 36, -10.8, Math.PI / 2, 0.08, { variant: 1 });
  pushSeg('after_the_rain', 'roadside_pasal', 75, 11.2, -Math.PI / 2, 0.06, { variant: 0 });
  pushSeg('after_the_rain', 'chautara', 125, -11.4, Math.PI / 2, 0.05);
  pushSeg('after_the_rain', 'ochre_farmhouse', 245, 13.0, -Math.PI / 2, 0.1);
  pushSeg('after_the_rain', 'stone_cottage', 445, 12.6, -Math.PI / 2, 0.1);

  const rainVillageSpots = [
    { s: rain.totalLength * 0.28, lat: -12.0, rot: Math.PI / 2, v: 2 },
    { s: rain.totalLength * 0.31, lat: -18.0, rot: Math.PI / 2 - 0.1, v: 0 },
    { s: rain.totalLength * 0.35, lat: 12.6, rot: -Math.PI / 2, v: 1 },
    { s: rain.totalLength * 0.38, lat: 18.2, rot: -Math.PI / 2 + 0.15, v: 3 },
    { s: rain.totalLength * 0.41, lat: -18.4, rot: Math.PI / 2, v: 3 },
    { s: rain.totalLength * 0.42, lat: -13.0, rot: Math.PI / 2, v: 1 },
    { s: rain.totalLength * 0.46, lat: 13.5, rot: -Math.PI / 2, v: 0 },
    { s: rain.totalLength * 0.49, lat: 18.8, rot: -Math.PI / 2, v: 2 },
    { s: rain.totalLength * 0.50, lat: -12.4, rot: Math.PI / 2 - 0.12, v: 2 },
    { s: rain.totalLength * 0.54, lat: 12.8, rot: -Math.PI / 2, v: 3 },
    { s: rain.totalLength * 0.68, lat: -12.6, rot: Math.PI / 2, v: 0 },
    { s: rain.totalLength * 0.75, lat: 12.4, rot: -Math.PI / 2, v: 2 },
    { s: rain.totalLength * 0.84, lat: -12.4, rot: Math.PI / 2, v: 0 },
    { s: rain.totalLength * 0.86, lat: -18.2, rot: Math.PI / 2, v: 1 },
    { s: rain.totalLength * 0.89, lat: 12.2, rot: -Math.PI / 2, v: 1 },
    { s: rain.totalLength * 0.92, lat: 18.0, rot: -Math.PI / 2, v: 0 },
    { s: rain.totalLength * 0.94, lat: 11.4, rot: -Math.PI / 2, v: 3 },
    { s: rain.totalLength * 0.97, lat: -11.6, rot: Math.PI / 2, v: 2 },
  ];
  for (const rv of rainVillageSpots) {
    pushSeg('after_the_rain', 'village_house', rv.s, rv.lat, rv.rot, 0.08, { variant: rv.v });
  }
  pushSeg('after_the_rain', 'tea_shop', rain.totalLength * 0.4, 11.6, 0, 0.08);
  pushSeg('after_the_rain', 'pagoda_temple', rain.totalLength * 0.43, -15.8, Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('after_the_rain', 'chautara', rain.totalLength * 0.44, -11.8, Math.PI / 2, 0.05);
  pushSeg('after_the_rain', 'roadside_pasal', rain.totalLength * 0.48, 11.4, -Math.PI / 2, 0.06, { variant: 2 });
  pushSeg('after_the_rain', 'roadside_pasal', rain.totalLength * 0.88, -11.4, Math.PI / 2, 0.06, { variant: 1 });
  pushSeg('after_the_rain', 'stupa_chorten', rain.totalLength * 0.91, -12.0, Math.PI / 2, 0.06, { variant: 1 });

  // C. Hawakhola & Mustang Valley Towns & Monasteries (Wind Valley)
  const wind = getSegmentData('wind_valley');
  const mustangSpots = [
    { s: 18, lat: -11.6, rot: Math.PI / 2, v: 0 },
    { s: 32, lat: -18.0, rot: Math.PI / 2, v: 2 },
    { s: 44, lat: 11.2, rot: -Math.PI / 2, v: 1 },
    { s: 60, lat: 17.8, rot: -Math.PI / 2, v: 0 },
    { s: 68, lat: -11.8, rot: Math.PI / 2, v: 2 },
    { s: 86, lat: -18.2, rot: Math.PI / 2, v: 1 },
    { s: 94, lat: 11.6, rot: -Math.PI / 2, v: 0 },
    { s: 122, lat: -12.2, rot: Math.PI / 2, v: 1 },
    { s: 138, lat: 18.2, rot: -Math.PI / 2, v: 2 },
    { s: 152, lat: 12.4, rot: -Math.PI / 2, v: 2 },
    { s: 420, lat: -12.6, rot: Math.PI / 2, v: 0 },
    { s: 780, lat: 12.6, rot: -Math.PI / 2, v: 1 },
    { s: 1135, lat: 12.2, rot: -Math.PI / 2, v: 0 },
    { s: 1152, lat: 18.4, rot: -Math.PI / 2, v: 2 },
    { s: 1190, lat: 13.0, rot: -Math.PI / 2, v: 1 },
    { s: 1540, lat: -12.6, rot: Math.PI / 2, v: 2 },
    { s: 1860, lat: 12.4, rot: -Math.PI / 2, v: 0 },
    { s: wind.totalLength - 220, lat: -11.8, rot: Math.PI / 2, v: 2 },
    { s: wind.totalLength - 190, lat: -18.0, rot: Math.PI / 2, v: 0 },
    { s: wind.totalLength - 165, lat: 11.6, rot: -Math.PI / 2, v: 0 },
    { s: wind.totalLength - 140, lat: 18.0, rot: -Math.PI / 2, v: 1 },
    { s: wind.totalLength - 115, lat: -11.4, rot: Math.PI / 2, v: 1 },
    { s: wind.totalLength - 65, lat: 11.4, rot: -Math.PI / 2, v: 2 },
    { s: wind.totalLength - 35, lat: -11.0, rot: Math.PI / 2, v: 0 },
  ];
  for (const ms of mustangSpots) {
    pushSeg('wind_valley', 'mustang_house', ms.s, ms.lat, ms.rot, 0.06, { variant: ms.v });
  }
  pushSeg('wind_valley', 'pagoda_temple', 158, -15.6, Math.PI / 2, 0.08, { variant: 1 });
  pushSeg('wind_valley', 'stupa_chorten', 178, -12.2, Math.PI / 2, 0.06, { variant: 0 });
  pushSeg('wind_valley', 'roadside_pasal', 196, 11.6, -Math.PI / 2, 0.08, { variant: 1 });
  pushSeg('wind_valley', 'stupa_chorten', 1160, -12.4, Math.PI / 2, 0.06, { variant: 1 });
  pushSeg('wind_valley', 'pagoda_temple', 1175, 15.6, -Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('wind_valley', 'roadside_pasal', 1215, -11.4, Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('wind_valley', 'stupa_chorten', wind.totalLength - 90, 12.2, -Math.PI / 2, 0.06, { variant: 0 });

  // D. Connector Transfer Roads
  const connSouth = getSegmentData('connector_south');
  pushSeg('connector_south', 'roadside_pasal', connSouth.totalLength * 0.25, -11.4, Math.PI / 2, 0.08, { variant: 1 });
  pushSeg('connector_south', 'stone_cottage', connSouth.totalLength * 0.28, 12.4, -Math.PI / 2, 0.1);
  pushSeg('connector_south', 'pagoda_temple', connSouth.totalLength * 0.49, 15.6, -Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('connector_south', 'chautara', connSouth.totalLength * 0.52, -11.8, Math.PI / 2, 0.05);
  pushSeg('connector_south', 'ochre_farmhouse', connSouth.totalLength * 0.55, 12.6, -Math.PI / 2, 0.1);
  pushSeg('connector_south', 'roadside_pasal', connSouth.totalLength * 0.78, -11.4, Math.PI / 2, 0.08, { variant: 2 });
  pushSeg('connector_south', 'two_storey_home', connSouth.totalLength * 0.81, 12.4, -Math.PI / 2, 0.1);

  const connNorth = getSegmentData('connector_north');
  pushSeg('connector_north', 'mustang_house', connNorth.totalLength * 0.22, -12.0, Math.PI / 2, 0.06, { variant: 1 });
  pushSeg('connector_north', 'stupa_chorten', connNorth.totalLength * 0.48, -12.2, Math.PI / 2, 0.06, { variant: 0 });
  pushSeg('connector_north', 'roadside_pasal', connNorth.totalLength * 0.51, 11.4, -Math.PI / 2, 0.08, { variant: 0 });
  pushSeg('connector_north', 'pagoda_temple', connNorth.totalLength * 0.64, 15.4, -Math.PI / 2, 0.08, { variant: 1 });
  pushSeg('connector_north', 'stone_cottage', connNorth.totalLength * 0.78, -12.0, Math.PI / 2, 0.1);
  pushSeg('connector_north', 'chautara', connNorth.totalLength * 0.81, 12.2, -Math.PI / 2, 0.06);

  // E. Katunje Ridge Circuit (bazaar straight, hilltop temple, chautara)
  const katunjeBazaar: { s: number; lat: number; rot: number; kind: BuildingKind; v?: number }[] = [
    { s: 32, lat: -16.5, rot: Math.PI / 2, kind: 'roadside_pasal', v: 0 },
    { s: 64, lat: 16.8, rot: -Math.PI / 2, kind: 'two_storey_home', v: 1 },
    { s: 96, lat: -16.8, rot: Math.PI / 2, kind: 'stone_cottage', v: 0 },
    { s: 132, lat: 17.0, rot: -Math.PI / 2, kind: 'roadside_pasal', v: 2 },
    { s: 168, lat: -16.5, rot: Math.PI / 2, kind: 'two_storey_home', v: 0 },
    { s: 204, lat: 16.5, rot: -Math.PI / 2, kind: 'ochre_farmhouse', v: 0 },
    // Hilltop temple & chorten overlooking terraced climb
    { s: 440, lat: -19.0, rot: Math.PI / 2, kind: 'pagoda_temple', v: 0 },
    { s: 468, lat: -16.2, rot: Math.PI / 2, kind: 'stupa_chorten', v: 1 },
    { s: 492, lat: 16.6, rot: -Math.PI / 2, kind: 'chautara', v: 0 },
    // Return approach into Katunje bazaar
    { s: 1475, lat: -17.0, rot: Math.PI / 2, kind: 'stone_cottage', v: 1 },
    { s: 1515, lat: 16.8, rot: -Math.PI / 2, kind: 'roadside_pasal', v: 1 },
    { s: 1555, lat: -16.5, rot: Math.PI / 2, kind: 'two_storey_home', v: 2 },
  ];
  for (const kb of katunjeBazaar) {
    pushSeg('katunje_ridge', kb.kind, kb.s, kb.lat, kb.rot, 0.08, { variant: kb.v ?? 0 });
  }

  return specs;
}

export function ensureBuildingLayout(
  sampleNaturalHeight: (x: number, z: number) => number
): BuildingPlacement[] {
  if (cachedPlacements) return cachedPlacements;

  const rawSpecs = buildRawSpecs();
  const list: BuildingPlacement[] = [];
  const padHash = new Map<number, BuildingPlacement[]>();
  const exList: { x: number; z: number; r: number }[] = [];
  const exHash = new Map<number, { x: number; z: number; r: number }[]>();

  for (const spec of rawSpecs) {
    const rawH = sampleNaturalHeight(spec.x, spec.z);
    let padY: number;
    if (typeof spec.roadAnchorY === 'number') {
      if (spec.clampToRoadFloor || (spec.roadLat ?? 0) <= 16.2) {
        // Roadside houses/shops sit flush with the roadside shoulder terrace so plinths & steps never overhang cut slopes
        padY = clamp(rawH, spec.roadAnchorY - 0.16, spec.roadAnchorY + 0.08) + spec.yOffset;
      } else {
        // Set-back hillside cottages/temples sit on a grounded upper terrace without cliff gaps
        padY = clamp(rawH, spec.roadAnchorY - 0.35, spec.roadAnchorY + 0.65) + spec.yOffset;
      }
    } else {
      padY = rawH + spec.yOffset;
    }

    const placement: BuildingPlacement = {
      id: spec.id,
      kind: spec.kind,
      variant: spec.variant ?? 0,
      withScooter: spec.withScooter ?? false,
      x: spec.x,
      z: spec.z,
      yaw: spec.yaw,
      padY,
      padRadius: spec.padRadius,
      skirtRadius: spec.skirtRadius,
      exclusionRadius: spec.exclusionRadius,
    };
    list.push(placement);

    // Index over full skirtRadius so terrain blending is O(1)
    const minCx = Math.floor((placement.x - placement.skirtRadius) / CELL_SIZE);
    const maxCx = Math.floor((placement.x + placement.skirtRadius) / CELL_SIZE);
    const minCz = Math.floor((placement.z - placement.skirtRadius) / CELL_SIZE);
    const maxCz = Math.floor((placement.z + placement.skirtRadius) / CELL_SIZE);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = cellKey(cx, cz);
        let bucket = padHash.get(key);
        if (!bucket) {
          bucket = [];
          padHash.set(key, bucket);
        }
        bucket.push(placement);
      }
    }

    const ex = { x: placement.x, z: placement.z, r: placement.exclusionRadius };
    exList.push(ex);
    const exMinCx = Math.floor((ex.x - ex.r - 4) / CELL_SIZE);
    const exMaxCx = Math.floor((ex.x + ex.r + 4) / CELL_SIZE);
    const exMinCz = Math.floor((ex.z - ex.r - 4) / CELL_SIZE);
    const exMaxCz = Math.floor((ex.z + ex.r + 4) / CELL_SIZE);
    for (let cx = exMinCx; cx <= exMaxCx; cx++) {
      for (let cz = exMinCz; cz <= exMaxCz; cz++) {
        const key = cellKey(cx, cz);
        let bucket = exHash.get(key);
        if (!bucket) {
          bucket = [];
          exHash.set(key, bucket);
        }
        bucket.push(ex);
      }
    }
  }

  // Also exclude rocks/trees immediately around the iconic hairpin flowering tree at (-1020, 876)
  const hpEx = { x: -1020, z: 876, r: 7.5 };
  exList.push(hpEx);
  const hpCx = Math.floor(hpEx.x / CELL_SIZE);
  const hpCz = Math.floor(hpEx.z / CELL_SIZE);
  for (let cx = hpCx - 1; cx <= hpCx + 1; cx++) {
    for (let cz = hpCz - 1; cz <= hpCz + 1; cz++) {
      const key = cellKey(cx, cz);
      const bucket = exHash.get(key) ?? [];
      bucket.push(hpEx);
      exHash.set(key, bucket);
    }
  }

  cachedPlacements = list;
  cachedHash = padHash;
  cachedExclusions = exList;
  cachedExclusionHash = exHash;
  return list;
}

/**
 * Levels terrain beneath building footprints & steps cleanly to each building's terrace elevation
 * and blends smoothly back into the surrounding hillside across skirtRadius.
 */
export function applyBuildingTerraceHeight(
  wx: number,
  wz: number,
  currentH: number,
  sampleNaturalHeight: (x: number, z: number) => number
): number {
  ensureBuildingLayout(sampleNaturalHeight);
  if (!cachedHash) return currentH;

  const cx = Math.floor(wx / CELL_SIZE);
  const cz = Math.floor(wz / CELL_SIZE);
  const bucket = cachedHash.get(cellKey(cx, cz));
  if (!bucket || bucket.length === 0) return currentH;

  let weightedTarget = 0;
  let maxInfluence = 0;
  let weightSum = 0;

  for (let i = 0; i < bucket.length; i++) {
    const b = bucket[i];
    const dx = wx - b.x;
    const dz = wz - b.z;
    const dist = Math.hypot(dx, dz);
    if (dist >= b.skirtRadius) continue;

    // Slight non-circular box-aware expansion along local building footprint axes
    const influence =
      dist <= b.padRadius
        ? 1.0
        : 1.0 - smoothstep(b.padRadius, b.skirtRadius, dist);
    if (influence <= 0) continue;

    // Tiny -0.02 recess so the plinth top stays crisp without z-fighting steps
    const targetPad = b.padY - 0.02;
    weightedTarget += targetPad * influence;
    weightSum += influence;
    if (influence > maxInfluence) {
      maxInfluence = influence;
    }
  }

  if (weightSum <= 1e-5) return currentH;
  const avgPad = weightedTarget / weightSum;
  return currentH * (1 - maxInfluence) + avgPad * maxInfluence;
}

export function isNearBuildingExclusion(
  wx: number,
  wz: number,
  sampleNaturalHeight: (x: number, z: number) => number,
  extraRadius = 0
): boolean {
  ensureBuildingLayout(sampleNaturalHeight);
  if (!cachedExclusionHash || !cachedExclusions) return false;

  const cx = Math.floor(wx / CELL_SIZE);
  const cz = Math.floor(wz / CELL_SIZE);
  const bucket = cachedExclusionHash.get(cellKey(cx, cz));
  if (!bucket) return false;

  for (let i = 0; i < bucket.length; i++) {
    const ex = bucket[i];
    const r = ex.r + extraRadius;
    const dx = wx - ex.x;
    const dz = wz - ex.z;
    if (dx * dx + dz * dz <= r * r) {
      return true;
    }
  }
  return false;
}
