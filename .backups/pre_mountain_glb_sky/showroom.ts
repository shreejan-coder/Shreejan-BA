import * as THREE from 'three';
import {
  evaluateMountainVertexColor,
  sampleMountainRingHeight,
  type MountainLayerSpec,
} from './himalayanMountains';
import type { ProceduralTextureSet } from './textures';
import type { EvaluatedTimeLighting } from './timeCycle';

export interface BuiltShowroom {
  root: THREE.Group;
  updateAtmosphere: (lighting: EvaluatedTimeLighting) => void;
  dispose: () => void;
}

function createBrickWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#252932';
  ctx.fillRect(0, 0, w, h);

  const rows = 16;
  const cols = 8;
  const brickH = h / rows;
  const brickW = w / cols;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : brickW * 0.5;
    for (let c = -1; c <= cols; c++) {
      const bx = c * brickW + offset;
      const by = r * brickH;
      const shade = 46 + Math.floor(rand() * 24);
      const warm = Math.floor(rand() * 14);
      const blueTint = Math.floor(rand() * 10);
      ctx.fillStyle = `rgb(${shade + warm}, ${shade + 2}, ${shade + blueTint})`;
      ctx.fillRect(bx + 2, by + 2, brickW - 4, brickH - 4);

      ctx.fillStyle = `rgba(255, 255, 255, ${0.03 + rand() * 0.04})`;
      ctx.fillRect(bx + 2, by + 2, brickW - 4, 2);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.12 + rand() * 0.14})`;
      ctx.fillRect(bx + 2, by + brickH - 5, brickW - 4, 3);
    }
  }

  const bottomGrad = ctx.createLinearGradient(0, h * 0.65, 0, h);
  bottomGrad.addColorStop(0, 'rgba(12, 14, 18, 0)');
  bottomGrad.addColorStop(1, 'rgba(12, 14, 18, 0.55)');
  ctx.fillStyle = bottomGrad;
  ctx.fillRect(0, h * 0.65, w, h * 0.35);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.2, 1.4);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function createShowroomFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    24,
    size * 0.5,
    size * 0.5,
    size * 0.56
  );
  grad.addColorStop(0, '#27303d');
  grad.addColorStop(0.55, '#19202b');
  grad.addColorStop(1, '#10141c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.24)';
  ctx.lineWidth = 4;
  ctx.strokeRect(108, 92, size - 216, size - 184);

  const sheenGrad = ctx.createLinearGradient(size * 0.2, 0, size * 0.85, size);
  sheenGrad.addColorStop(0, 'rgba(180, 215, 255, 0)');
  sheenGrad.addColorStop(0.45, 'rgba(180, 215, 255, 0.055)');
  sheenGrad.addColorStop(0.65, 'rgba(180, 215, 255, 0.025)');
  sheenGrad.addColorStop(1, 'rgba(180, 215, 255, 0)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/**
 * Smooth procedural Himalayan ridge strip for the garage bay backdrop (zero cones/pyramids).
 */
function createShowroomRidgeGeometry(
  spec: MountainLayerSpec,
  width: number,
  depth: number,
  zCenter: number,
  yScale: number,
  yOffset: number
): THREE.BufferGeometry {
  const segX = 48;
  const segZ = 8;
  const cols = segX + 1;
  const rows = segZ + 1;
  const vertCount = cols * rows;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const ridgeCache = new Float32Array(vertCount);
  const gullyCache = new Float32Array(vertCount);
  const hFracCache = new Float32Array(vertCount);
  const noiseCache = new Float32Array(vertCount);

  for (let r = 0; r < rows; r++) {
    const radialT = r / segZ;
    const z = zCenter + (radialT - 0.5) * depth;
    for (let c = 0; c < cols; c++) {
      const u = c / segX;
      const x = (u - 0.5) * width + 6;
      const angle = -Math.PI * 0.92 + u * (Math.PI * 0.84);
      const sample = sampleMountainRingHeight(angle, radialT, spec);
      const i = r * cols + c;
      positions[i * 3] = x;
      positions[i * 3 + 1] = yOffset + sample.height * yScale;
      positions[i * 3 + 2] = z;
      ridgeCache[i] = sample.ridgeFactor;
      gullyCache[i] = sample.gullyFactor;
      hFracCache[i] = Math.max(0, Math.min(1, sample.height / spec.maxHeight));
      noiseCache[i] = Math.max(
        0,
        Math.min(1, 0.5 + 0.35 * Math.sin(angle * 7.3 + radialT * 5.1) + 0.15 * Math.cos(angle * 13.7))
      );
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < segZ; r++) {
    for (let c = 0; c < segX; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const normAttr = geo.attributes.normal;
  const linCol = new THREE.Color();
  for (let i = 0; i < vertCount; i++) {
    const slope = Math.max(0, Math.min(1, 1 - Math.abs(normAttr.getY(i))));
    const [cr, cg, cb] = evaluateMountainVertexColor({
      layerId: spec.id,
      hFrac: hFracCache[i],
      slope,
      ridgeFactor: ridgeCache[i],
      gullyFactor: gullyCache[i],
      noiseVal: noiseCache[i],
    });
    linCol.setRGB(cr, cg, cb, THREE.SRGBColorSpace);
    colors[i * 3] = linCol.r;
    colors[i * 3 + 1] = linCol.g;
    colors[i * 3 + 2] = linCol.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

export function buildShowroomWorld(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
  maxAnisotropy = 4
): BuiltShowroom {
  const root = new THREE.Group();
  root.name = 'car-showroom-world';

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTex: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const brickTex = createBrickWallTexture(maxAnisotropy);
  const floorTex = createShowroomFloorTexture(maxAnisotropy);
  ownedTex.push(brickTex, floorTex);

  // 1. Sleek satin charcoal epoxy showroom floor so real & contact shadows pop cleanly
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.44,
      metalness: 0.16,
      envMapIntensity: 0.65,
    })
  );
  const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(34, 28)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(1.0, -0.002, 0.5);
  floor.receiveShadow = true;
  root.add(floor);

  // Outdoor bay apron terrace beyond z = 14 so the edge never floats in sky
  const apronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b222d,
      roughness: 0.85,
      metalness: 0.12,
    })
  );
  const apron = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(42, 16)), apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(3.0, -0.025, 22.0);
  root.add(apron);

  const parapet = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(36, 0.48, 0.42)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x2a3240, roughness: 0.72 }))
  );
  parapet.position.set(3.5, 0.22, 22.6);
  root.add(parapet);

  // Flush floor bay ring (no raised pedestal, matching reference)
  const bayRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.26,
    })
  );
  const bayRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(2.55, 2.63, 48)),
    bayRingMat
  );
  bayRing.rotation.x = -Math.PI / 2;
  bayRing.position.set(0, 0.005, 0);
  root.add(bayRing);

  const bayGlowDisc = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(5.6, 5.6)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        color: 0x04060a,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
      })
    )
  );
  bayGlowDisc.rotation.x = -Math.PI / 2;
  bayGlowDisc.position.set(0, 0.002, 0);
  root.add(bayGlowDisc);

  // 2. Industrial Brick Right Wall (-X = -11.5)
  const brickMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: brickTex,
      roughness: 0.86,
      metalness: 0.06,
    })
  );
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x333a46,
      roughness: 0.88,
      metalness: 0.08,
    })
  );
  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b2029,
      roughness: 0.45,
      metalness: 0.68,
    })
  );

  const brickWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 6.2, 24.4)), brickMat);
  brickWall.position.set(-11.5, 3.1, 2.0);
  brickWall.receiveShadow = true;
  root.add(brickWall);

  const brickBaseboard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.6, 0.65, 24.4)),
    concreteMat
  );
  brickBaseboard.position.set(-11.35, 0.32, 2.0);
  root.add(brickBaseboard);

  for (let z = -8; z <= 12; z += 5) {
    const col = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 6.2, 0.32)), darkSteelMat);
    col.position.set(-11.15, 3.1, z);
    root.add(col);
  }

  // 3. Back industrial concrete wall (+Z = 14) with panoramic Himalayan bay opening (-5.2..+14.2)
  const backLeftWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(6.6, 6.2, 0.45)),
    concreteMat
  );
  backLeftWall.position.set(-8.5, 3.1, 14.0);
  root.add(backLeftWall);

  // Upper lintel beam spanning cleanly over the panoramic bay without protruding beams
  const lintelBeam = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(19.8, 1.15, 0.55)),
    darkSteelMat
  );
  lintelBeam.position.set(4.5, 5.25, 14.0);
  root.add(lintelBeam);

  // Far-left structural pillar framing the open Himalayan bay
  const farColumn = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.9, 6.2, 0.9)),
    darkSteelMat
  );
  farColumn.position.set(14.0, 3.1, 14.0);
  root.add(farColumn);

  // Far-left outer side wall enclosing the garage left flank behind the pillar
  const farLeftWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.5, 6.2, 24.4)),
    concreteMat
  );
  farLeftWall.position.set(14.3, 3.1, 2.0);
  root.add(farLeftWall);

  // Teal fluorescent strip lamp on back concrete wall
  const tealStripMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
    })
  );
  const tealLamp = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.5, 0.08, 0.1)),
    tealStripMat
  );
  tealLamp.position.set(-7.6, 3.55, 13.72);
  root.add(tealLamp);

  // Industrial wall shelving & crates in rear corner
  const rackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x78350f,
      roughness: 0.72,
      metalness: 0.25,
    })
  );
  const shelfFrame = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.8, 2.2, 0.72)),
    darkSteelMat
  );
  shelfFrame.position.set(-9.4, 1.1, 13.25);
  root.add(shelfFrame);
  for (let sy = 0.6; sy <= 1.85; sy += 0.62) {
    const crate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 0.34, 0.6)), rackMat);
    crate.position.set(-9.4, sy, 13.25);
    root.add(crate);
  }

  // Stacked spare rally wheels & tool cabinet
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.88 })
  );
  const alloyMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.32, metalness: 0.78 })
  );
  const tireGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 16));
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 12));

  const stackPositions: [number, number, number][] = [
    [-10.4, 0.12, 5.2],
    [-10.35, 0.36, 5.25],
    [-10.42, 0.6, 5.18],
    [-10.4, 0.12, 6.1],
    [-10.36, 0.36, 6.12],
    [-10.5, 0.12, 12.7],
    [-10.48, 0.36, 12.72],
  ];
  for (const [tx, ty, tz] of stackPositions) {
    const tire = new THREE.Mesh(tireGeo, rubberMat);
    tire.position.set(tx, ty, tz);
    root.add(tire);
    const rim = new THREE.Mesh(hubGeo, alloyMat);
    rim.position.set(tx, ty, tz);
    root.add(rim);
  }

  const toolChest = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.45, 1.1, 0.7)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        roughness: 0.36,
        metalness: 0.45,
      })
    )
  );
  toolChest.position.set(-6.4, 0.55, 13.2);
  root.add(toolChest);

  // Floor safety stripe
  const stripeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.32,
    })
  );
  const floorStripeA = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.14, 12)), stripeMat);
  floorStripeA.rotation.x = -Math.PI / 2;
  floorStripeA.position.set(-7.6, 0.005, 5.0);
  root.add(floorStripeA);

  // 4. Clean Flush Industrial Ceiling + Non-Overlapping Girder Bays & Skylights (strictly bounded inside z <= 13.7)
  const ceilingGroup = new THREE.Group();
  ceilingGroup.position.set(1.4, 5.38, 1.9);
  root.add(ceilingGroup);

  const ceilingDeck = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(25.6, 23.6)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x202630,
        roughness: 0.82,
        metalness: 0.28,
        side: THREE.DoubleSide,
      })
    )
  );
  ceilingDeck.rotation.x = Math.PI / 2;
  ceilingDeck.position.y = 0.28;
  ceilingGroup.add(ceilingDeck);

  // Transverse girders cleanly spaced above rafters (local y = +0.12)
  const zGrid = [-9.2, -4.6, 0.0, 4.6, 9.2];
  for (const gz of zGrid) {
    const crossBeam = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(25.4, 0.18, 0.24)),
      darkSteelMat
    );
    crossBeam.position.set(0, 0.13, gz);
    ceilingGroup.add(crossBeam);
  }

  // Longitudinal steel rafters strictly bounded inside z = -11.5..+11.5 (ends cleanly behind lintel at world z = 13.4!)
  const xGrid = [-10.0, -5.0, 0.0, 5.0, 10.0];
  for (const gx of xGrid) {
    const truss = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.22, 23.0)),
      darkSteelMat
    );
    truss.position.set(gx, -0.05, 0);
    ceilingGroup.add(truss);
  }

  // Skylight bright rectangular panels seated strictly inside bay cells (no overlapping girders/z-fighting)
  const skylightMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf0f7ff,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const skylightGeo = trackGeo(new THREE.PlaneGeometry(3.8, 3.5));
  for (let xi = 0; xi < xGrid.length - 1; xi++) {
    for (let zi = 0; zi < zGrid.length - 1; zi++) {
      const sx = (xGrid[xi] + xGrid[xi + 1]) * 0.5;
      const sz = (zGrid[zi] + zGrid[zi + 1]) * 0.5;
      const panel = new THREE.Mesh(skylightGeo, skylightMat);
      panel.rotation.x = Math.PI / 2;
      panel.position.set(sx, 0.24, sz);
      ceilingGroup.add(panel);
    }
  }

  // 5. Layered procedural Himalayan mountain skyline outside the garage bay (zero pyramid cones)
  const mountainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.06,
      flatShading: false,
      side: THREE.DoubleSide,
    })
  );

  const midRidgeSpec: MountainLayerSpec = {
    id: 'mid_ridges',
    name: 'Showroom_Mid_Ridges',
    radiusInner: 3580,
    radiusOuter: 4680,
    arcStart: -Math.PI,
    arcEnd: 0,
    radialSegs: 8,
    arcSegs: 48,
    baseY: 0,
    minHeight: 220,
    maxHeight: 740,
    xStretch: 1.1,
    zStretch: 0.9,
    seedOffset: 4.8,
    snowLineFrac: 0.85,
    baseFogMix: 0.45,
  };
  const farPeakSpec: MountainLayerSpec = {
    id: 'far_himalayas',
    name: 'Showroom_Far_Himalayas',
    radiusInner: 4050,
    radiusOuter: 5050,
    arcStart: -Math.PI,
    arcEnd: 0,
    radialSegs: 8,
    arcSegs: 48,
    baseY: 0,
    minHeight: 380,
    maxHeight: 1520,
    xStretch: 1.1,
    zStretch: 0.9,
    seedOffset: 9.2,
    snowLineFrac: 0.54,
    baseFogMix: 0.65,
  };
  root.add(
    new THREE.Mesh(
      trackGeo(createShowroomRidgeGeometry(midRidgeSpec, 92, 16, 42, 0.015, -3.5)),
      mountainMat
    )
  );
  root.add(
    new THREE.Mesh(
      trackGeo(createShowroomRidgeGeometry(farPeakSpec, 108, 18, 54, 0.015, -2.5)),
      mountainMat
    )
  );

  // 6. Dedicated showroom key & rim illumination with real shadow map casting onto bay floor
  const overheadSpot = new THREE.SpotLight(0xfff5e4, 72, 26, Math.PI * 0.28, 0.65, 1.1);
  overheadSpot.position.set(2.1, 4.95, -2.1);
  overheadSpot.target.position.set(0, 0.35, 0);
  overheadSpot.castShadow = true;
  overheadSpot.shadow.mapSize.set(isSoftwareGl ? 512 : 1024, isSoftwareGl ? 512 : 1024);
  overheadSpot.shadow.camera.near = 1.2;
  overheadSpot.shadow.camera.far = 14;
  overheadSpot.shadow.camera.fov = 52;
  overheadSpot.shadow.bias = -0.0005;
  overheadSpot.shadow.normalBias = 0.015;
  overheadSpot.shadow.radius = 3;
  root.add(overheadSpot);
  root.add(overheadSpot.target);

  const coolFill = new THREE.PointLight(0x7dd3fc, 22, 22, 1.3);
  coolFill.position.set(-5.8, 3.2, 10.5);
  root.add(coolFill);

  const warmSideFill = new THREE.PointLight(0xffcf87, 18, 18, 1.35);
  warmSideFill.position.set(4.5, 2.2, -3.5);
  root.add(warmSideFill);

  const updateAtmosphere = (lighting: EvaluatedTimeLighting) => {
    const isNight = lighting.activePhaseId === 'night';
    const isGolden = lighting.activePhaseId === 'golden_hour';

    skylightMat.color.setHex(
      isNight ? 0x60a5fa : isGolden ? 0xffdfb8 : 0xf4f8ff
    );
    overheadSpot.intensity = isNight ? 88 : 68;
    coolFill.intensity = isNight ? 28 : 20;
    warmSideFill.color.setHex(isGolden ? 0xffb36b : 0xffdfab);
    warmSideFill.intensity = isNight ? 22 : isGolden ? 26 : 16;

    mountainMat.color.setHex(
      isNight ? 0x3b4860 : isGolden ? 0xffe4c4 : 0xffffff
    );
  };

  return {
    root,
    updateAtmosphere,
    dispose: () => {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTex) t.dispose();
    },
  };
}
