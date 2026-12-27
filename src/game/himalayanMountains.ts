import * as THREE from 'three';
import { domainWarpedFbm, fbm, ridgedFbm, smoothNoise } from './terrainHeight';

export interface MountainLayerSpec {
  id: 'inner_foothills' | 'mid_ridges' | 'far_himalayas';
  name: string;
  radiusInner: number;
  radiusOuter: number;
  arcStart: number;
  arcEnd: number;
  radialSegs: number;
  arcSegs: number;
  baseY: number;
  minHeight: number;
  maxHeight: number;
  xStretch: number;
  zStretch: number;
  seedOffset: number;
  snowLineFrac: number; // 0..1 of peak height (use >1.2 for no snow)
  baseFogMix: number; // subtle atmospheric perspective baked cleanly into layer palette
}

/**
 * Pure deterministic Himalayan heightfield sampler for a layered mountain ring.
 * Combines asymmetrical multi-peak envelopes, ridged multifractal ridges,
 * domain-warped valleys, and erosion-style gullies — zero cones or pyramids.
 */
export function sampleMountainRingHeight(
  angle: number,
  radialT: number, // 0 = inner skirt, 1 = outer skirt
  spec: MountainLayerSpec
): { height: number; ridgeFactor: number; gullyFactor: number } {
  // Smooth arch profile from inner base -> crest (~0.48) -> outer slope
  const skewedT = Math.pow(radialT, 0.88);
  const crossProfile = Math.sin(skewedT * Math.PI);
  // Slight organic wobble on ridge crest radial position
  const px = Math.cos(angle) * 2.1 + spec.seedOffset;
  const pz = Math.sin(angle) * 2.1 - spec.seedOffset * 0.65;

  // Low-frequency massif silhouette (interconnected ranges & broad valleys)
  const macroEnvelope = 0.42 + 0.58 * domainWarpedFbm(px * 0.85, pz * 0.85);

  // Asymmetrical angular peak cadence inspired by Annapurna / Langtang massifs
  const waveA = 0.5 + 0.5 * Math.sin(angle * 5.0 + spec.seedOffset * 1.7 + smoothNoise(px * 0.7, pz * 0.7) * 1.6);
  const waveB = 0.5 + 0.5 * Math.cos(angle * 11.0 - spec.seedOffset * 0.9);
  const massifPeaks = Math.pow(waveA * 0.68 + waveB * 0.32, 1.35);

  // Crisp ridged multifractal crests & secondary shoulder spurs
  const wx = Math.cos(angle) * (3.6 + radialT * 1.4) + spec.seedOffset * 2.1;
  const wz = Math.sin(angle) * (3.6 + radialT * 1.4) - spec.seedOffset * 1.3;
  const ridgePrimary = ridgedFbm(wx * 0.95, wz * 0.95, 4);
  const ridgeSecondary = ridgedFbm(wx * 2.15 + 7.3, wz * 2.15 - 4.1, 3);
  const ridgeFactor = ridgePrimary * 0.72 + ridgeSecondary * 0.28;

  // Erosion-inspired vertical gullies carved down steeper faces
  const gullyRaw = Math.abs(fbm(wx * 3.1 + radialT * 2.4, wz * 3.1 - radialT * 1.8) - 0.5) * 2.0;
  const gullyFactor = Math.min(1, Math.pow(1 - gullyRaw, 1.8));

  // Taper slightly on sides so northern Himalayan range rises tallest & grandest
  const northBias = spec.id === 'far_himalayas'
    ? 0.55 + 0.45 * Math.max(0, -Math.sin(angle))
    : 0.78 + 0.22 * Math.max(0, -Math.sin(angle));

  const combined =
    (macroEnvelope * 0.38 + massifPeaks * 0.26 + ridgeFactor * 0.36) *
    (1 - gullyFactor * 0.16 * (1 - Math.abs(radialT - 0.48) * 1.4));

  const normalized = Math.max(0, Math.min(1.25, combined * northBias));
  const rawHeight =
    spec.minHeight +
    (spec.maxHeight - spec.minHeight) * normalized * Math.pow(crossProfile, 0.78);

  return {
    height: Math.max(0, rawHeight),
    ridgeFactor,
    gullyFactor,
  };
}

/**
 * Pure slope + height + windward snow vertex color evaluator giving each
 * Himalayan layer soft painterly anime shading with zero neon or stark white blocks.
 */
export function evaluateMountainVertexColor(params: {
  layerId: MountainLayerSpec['id'];
  hFrac: number; // 0..1 relative to layer max height
  slope: number; // 0 flat .. 1 vertical cliff
  ridgeFactor: number;
  gullyFactor: number;
  noiseVal: number;
}): [number, number, number] {
  const { layerId, hFrac, slope, ridgeFactor, gullyFactor, noiseVal } = params;

  const lerpC = (
    a: [number, number, number],
    b: [number, number, number],
    t: number
  ): [number, number, number] => {
    const k = Math.max(0, Math.min(1, t));
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  };

  if (layerId === 'inner_foothills') {
    // Detailed forested foothills transitioning naturally from meadow green -> pine -> rocky crag
    const grassCol: [number, number, number] = [0.30, 0.46, 0.26];
    const forestCol: [number, number, number] = [0.22, 0.37, 0.24];
    const rockCol: [number, number, number] = [0.39, 0.41, 0.39];
    const mistCol: [number, number, number] = [0.46, 0.56, 0.58];

    let col = lerpC(grassCol, forestCol, Math.min(1, hFrac * 1.15 + noiseVal * 0.25));
    const rockMask = Math.max(0, Math.min(1, (slope - 0.34) * 2.5 + (ridgeFactor - 0.62) * 0.9));
    col = lerpC(col, rockCol, rockMask * 0.85);
    col = lerpC(col, mistCol, 0.14 + (1 - hFrac) * 0.18);
    return col;
  }

  if (layerId === 'mid_ridges') {
    // Mid-distance mountain ranges: muted pine-sage slopes, slate cliffs, gentle atmospheric haze (#8CABB9 tint)
    const lowerSage: [number, number, number] = [0.34, 0.47, 0.42];
    const upperSlate: [number, number, number] = [0.38, 0.48, 0.54];
    const rockCliff: [number, number, number] = [0.42, 0.46, 0.50];
    const hazeTint: [number, number, number] = [0.55, 0.67, 0.73]; // #8CABB9

    let col = lerpC(lowerSage, upperSlate, Math.min(1, hFrac * 1.1 + noiseVal * 0.2));
    const rockMask = Math.max(0, Math.min(1, (slope - 0.32) * 2.2));
    col = lerpC(col, rockCliff, rockMask * 0.7);
    // Subtle high ridge dusting above ~82% height
    const dustMask = Math.max(0, Math.min(1, (hFrac - 0.78 + noiseVal * 0.1 - slope * 0.22) * 4.0));
    col = lerpC(col, [0.82, 0.88, 0.91], dustMask * 0.52);
    col = lerpC(col, hazeTint, 0.36 + (1 - hFrac) * 0.2);
    return col;
  }

  // Far Himalayan snow-covered massifs: soft blue-grey rock (#8CABB9 / slate) + organic snow accumulation (#F3F5F3)
  const baseHaze: [number, number, number] = [0.55, 0.67, 0.73]; // #8CABB9
  const alpineRock: [number, number, number] = [0.45, 0.53, 0.61];
  const shadowSnow: [number, number, number] = [0.76, 0.83, 0.89];
  const sunlitSnow: [number, number, number] = [0.95, 0.96, 0.95]; // #F3F5F3

  let col = lerpC(baseHaze, alpineRock, Math.min(1, hFrac * 1.25));
  // Natural snow accumulation driven by altitude, flatter shelf slope, ridges & gullies (never flat white dip-dye!)
  const snowScore =
    hFrac * 1.18 +
    (0.45 - slope) * 0.65 +
    gullyFactor * 0.22 +
    (noiseVal - 0.5) * 0.28 -
    0.58;
  const snowMask = Math.max(0, Math.min(1, snowScore * 3.1));
  const snowTone = lerpC(shadowSnow, sunlitSnow, Math.max(0, Math.min(1, 0.45 + ridgeFactor * 0.55 - gullyFactor * 0.25)));
  col = lerpC(col, snowTone, snowMask);
  // Keep valley bases melted smoothly into atmospheric blue-grey horizon haze
  const baseBlend = Math.max(0, Math.min(1, (0.34 - hFrac) * 2.5));
  col = lerpC(col, baseHaze, baseBlend * 0.72);
  return col;
}

/**
 * Generates the 3 layered continuous Himalayan mountain range BufferGeometries.
 * Returns static, vertex-colored, smoothly shaded meshes built once at world load.
 */
export function buildHimalayanMountainRanges(
  isMobileOrSoftware: boolean
): { group: THREE.Group; disposables: { dispose: () => void }[]; materials: THREE.MeshStandardMaterial[] } {
  const group = new THREE.Group();
  group.name = 'Himalayan_Mountain_Ranges';
  const disposables: { dispose: () => void }[] = [];
  const materials: THREE.MeshStandardMaterial[] = [];

  const arcMult = isMobileOrSoftware ? 0.65 : 1.0;

  const layers: MountainLayerSpec[] = [
    {
      id: 'inner_foothills',
      name: 'Layered_Foothills_Inner',
      radiusInner: 2780,
      radiusOuter: 3780,
      arcStart: 0,
      arcEnd: Math.PI * 2,
      radialSegs: isMobileOrSoftware ? 7 : 10,
      arcSegs: Math.round(96 * arcMult),
      baseY: -45,
      minHeight: 110,
      maxHeight: 380,
      xStretch: 1.18,
      zStretch: 0.96,
      seedOffset: 1.3,
      snowLineFrac: 1.5,
      baseFogMix: 0.22,
    },
    {
      id: 'mid_ridges',
      name: 'Layered_Mountain_Ridges_Mid',
      radiusInner: 3580,
      radiusOuter: 4680,
      arcStart: 0,
      arcEnd: Math.PI * 2,
      radialSegs: isMobileOrSoftware ? 7 : 10,
      arcSegs: Math.round(112 * arcMult),
      baseY: -60,
      minHeight: 240,
      maxHeight: 740,
      xStretch: 1.16,
      zStretch: 0.98,
      seedOffset: 4.8,
      snowLineFrac: 0.85,
      baseFogMix: 0.45,
    },
    {
      id: 'far_himalayas',
      name: 'Layered_Himalayan_Massifs_Far',
      radiusInner: 4050,
      radiusOuter: 5050,
      arcStart: -Math.PI * 1.04,
      arcEnd: Math.PI * 0.04,
      radialSegs: isMobileOrSoftware ? 8 : 12,
      arcSegs: Math.round(108 * arcMult),
      baseY: -20,
      minHeight: 420,
      maxHeight: 1520,
      xStretch: 1.12,
      zStretch: 0.90,
      seedOffset: 9.2,
      snowLineFrac: 0.54,
      baseFogMix: 0.65,
    },
  ];

  for (const spec of layers) {
    const cols = spec.arcSegs + 1;
    const rows = spec.radialSegs + 1;
    const vertCount = cols * rows;
    const isFullLoop = Math.abs(spec.arcEnd - spec.arcStart - Math.PI * 2) < 0.01;

    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const ridgeCache = new Float32Array(vertCount);
    const gullyCache = new Float32Array(vertCount);
    const hFracCache = new Float32Array(vertCount);
    const noiseCache = new Float32Array(vertCount);

    for (let r = 0; r < rows; r++) {
      const radialT = r / spec.radialSegs;
      const radius = spec.radiusInner + (spec.radiusOuter - spec.radiusInner) * radialT;

      for (let a = 0; a < cols; a++) {
        const arcT = a / spec.arcSegs;
        const angle = spec.arcStart + (spec.arcEnd - spec.arcStart) * arcT;
        const sampAngle = isFullLoop && a === spec.arcSegs ? spec.arcStart : angle;

        const sample = sampleMountainRingHeight(sampAngle, radialT, spec);
        // Taper extreme ends of non-looping far massif arc gently into horizon
        let endTaper = 1.0;
        if (!isFullLoop) {
          endTaper = Math.min(1, Math.min(arcT, 1 - arcT) / 0.14);
          endTaper = endTaper * endTaper * (3 - 2 * endTaper);
        }

        const h = sample.height * endTaper;
        const wx = Math.cos(sampAngle) * radius * spec.xStretch;
        const wz = Math.sin(sampAngle) * radius * spec.zStretch;
        const wy = spec.baseY + h;

        const idx = r * cols + a;
        positions[idx * 3] = wx;
        positions[idx * 3 + 1] = wy;
        positions[idx * 3 + 2] = wz;

        uvs[idx * 2] = arcT * 12;
        uvs[idx * 2 + 1] = radialT * 3;

        ridgeCache[idx] = sample.ridgeFactor;
        gullyCache[idx] = sample.gullyFactor;
        hFracCache[idx] = Math.max(0, Math.min(1, h / spec.maxHeight));
        noiseCache[idx] = smoothNoise(wx * 0.0024 + spec.seedOffset, wz * 0.0024 - spec.seedOffset);
      }
    }

    const indices: number[] = [];
    for (let r = 0; r < spec.radialSegs; r++) {
      for (let a = 0; a < spec.arcSegs; a++) {
        const i00 = r * cols + a;
        const i10 = i00 + 1;
        const i01 = (r + 1) * cols + a;
        const i11 = i01 + 1;
        // Outward-facing top normals pointing toward camera basin
        indices.push(i00, i01, i10, i10, i01, i11);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    // Color vertices using true computed triangle slope (ny) for natural rock cliffs & snow shelves
    const normAttr = geo.attributes.normal;
    const linColor = new THREE.Color();
    for (let i = 0; i < vertCount; i++) {
      const ny = Math.abs(normAttr.getY(i));
      const slope = Math.max(0, Math.min(1, 1 - ny));
      const [cr, cg, cb] = evaluateMountainVertexColor({
        layerId: spec.id,
        hFrac: hFracCache[i],
        slope,
        ridgeFactor: ridgeCache[i],
        gullyFactor: gullyCache[i],
        noiseVal: noiseCache[i],
      });
      linColor.setRGB(cr, cg, cb, THREE.SRGBColorSpace);
      colors[i * 3] = linColor.r;
      colors[i * 3 + 1] = linColor.g;
      colors[i * 3 + 2] = linColor.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    disposables.push(geo);

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: spec.id === 'far_himalayas' ? 0.94 : 0.97,
      metalness: 0.0,
      envMapIntensity: 0.06,
      flatShading: false,
      side: THREE.DoubleSide,
      fog: spec.id !== 'far_himalayas',
    });
    materials.push(mat);
    disposables.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = spec.name;
    mesh.userData.exportCategory = 'terrain';
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    group.add(mesh);
  }

  return { group, disposables, materials };
}
