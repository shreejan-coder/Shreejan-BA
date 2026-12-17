import * as THREE from 'three';
import {
  getLandmarkMat,
  getTexLandmarkMat,
  mergeGroupByMaterial,
} from './models';
import type { ProceduralTextureSet } from './textures';

/**
 * Shared rooftop ribbed HDPE water tank (black, green, blue, or yellow) on a steel frame stand.
 */
function addWaterTank(
  g: THREE.Group,
  x: number,
  y: number,
  z: number,
  colorKey: 'black' | 'green' | 'blue' | 'yellow',
  scale = 1.0
): void {
  const colors: Record<typeof colorKey, number> = {
    black: 0x1e2228,
    green: 0x1f8f4e,
    blue: 0x2574b8,
    yellow: 0xe6a119,
  };
  const tankMat = getLandmarkMat(`katunje_tank_${colorKey}`, {
    color: colors[colorKey],
    roughness: 0.42,
    metalness: 0.08,
  });
  const standMat = getLandmarkMat('katunje_tank_stand', {
    color: 0x3b4048,
    roughness: 0.6,
    metalness: 0.35,
  });

  const standH = 0.36 * scale;
  const r = 0.56 * scale;
  const h = 1.18 * scale;

  // Steel stand base + 4 legs + cross rails
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(r * 1.9, 0.06 * scale, r * 1.9),
    standMat
  );
  plate.position.set(x, y + standH, z);
  g.add(plate);

  [-r * 0.72, r * 0.72].forEach((lx) => {
    [-r * 0.72, r * 0.72].forEach((lz) => {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.08 * scale, standH, 0.08 * scale),
        standMat
      );
      leg.position.set(x + lx, y + standH * 0.5, z + lz);
      g.add(leg);
    });
  });

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, h, 12),
    tankMat
  );
  body.position.set(x, y + standH + h * 0.5, z);
  body.castShadow = true;
  g.add(body);

  // Molded horizontal ribs + top cap lid
  [0.25, 0.55, 0.8].forEach((frac) => {
    const rib = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.045, r * 1.045, 0.065 * scale, 12),
      tankMat
    );
    rib.position.set(x, y + standH + h * frac, z);
    g.add(rib);
  });

  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 0.45, r * 0.48, 0.1 * scale, 10),
    tankMat
  );
  lid.position.set(x, y + standH + h + 0.05 * scale, z);
  g.add(lid);
}

/**
 * Ground-floor corrugated rolling shutter with side jambs, recessed hood box, slat ribs, and concrete threshold step.
 */
function addRollingShutter(
  g: THREE.Group,
  x: number,
  baseY: number,
  z: number,
  w: number,
  h: number,
  shutterKey: string,
  shutterHex: number,
  hoodHex = 0x454d58,
  withStep = true
): void {
  const mat = getLandmarkMat(`katunje_shutter_${shutterKey}`, {
    color: shutterHex,
    roughness: 0.46,
    metalness: 0.4,
  });
  const slatMat = getLandmarkMat(`katunje_shutter_slat_${shutterKey}`, {
    color: new THREE.Color(shutterHex).multiplyScalar(0.84).getHex(),
    roughness: 0.5,
    metalness: 0.42,
  });
  const hoodMat = getLandmarkMat(`katunje_shutter_hood_${hoodHex.toString(16)}`, {
    color: hoodHex,
    roughness: 0.55,
    metalness: 0.35,
  });

  const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), mat);
  panel.position.set(x, baseY + h * 0.5, z);
  g.add(panel);

  const slatCount = Math.max(6, Math.round(h / 0.24));
  for (let i = 1; i < slatCount; i++) {
    const sy = baseY + (i / slatCount) * h;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.04, 0.105), slatMat);
    rib.position.set(x, sy, z + 0.005);
    g.add(rib);
  }

  // Side guide channels
  [-w * 0.5 - 0.03, w * 0.5 + 0.03].forEach((jx) => {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.08, h + 0.08, 0.14), hoodMat);
    jamb.position.set(x + jx, baseY + h * 0.5, z + 0.02);
    g.add(jamb);
  });

  const hood = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.24, 0.24), hoodMat);
  hood.position.set(x, baseY + h + 0.1, z + 0.06);
  hood.castShadow = true;
  g.add(hood);

  if (withStep) {
    const stepMat = getLandmarkMat('katunje_step_concrete', {
      color: 0x8d8982,
      roughness: 0.88,
    });
    const step = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.14, 0.42), stepMat);
    step.position.set(x, baseY + 0.06, z + 0.2);
    step.receiveShadow = true;
    g.add(step);
  }
}

/**
 * Framed modern window with recessed warm/dark pane, mullions, projecting sill, and top lintel trim.
 */
function addModernWindow(
  g: THREE.Group,
  cx: number,
  cy: number,
  cz: number,
  ww: number,
  wh: number,
  cols: number,
  frameKey: string,
  frameHex: number,
  glassKey: 'warm' | 'dark' | 'blue' = 'warm',
  rotY = 0
): void {
  const frameMat = getLandmarkMat(`katunje_winframe_${frameKey}`, {
    color: frameHex,
    roughness: 0.56,
    metalness: 0.15,
  });
  const sillMat = getLandmarkMat('katunje_winsill', {
    color: 0xd9d4ca,
    roughness: 0.8,
  });
  const glassColors: Record<typeof glassKey, { color: number; emissive: number }> = {
    warm: { color: 0x453b26, emissive: 0x6b511e },
    dark: { color: 0x1e2936, emissive: 0x0b121c },
    blue: { color: 0x1e6ea6, emissive: 0x0c3452 },
  };
  const gc = glassColors[glassKey];
  const glassMat = getLandmarkMat(`katunje_winglass_${glassKey}`, {
    color: gc.color,
    roughness: 0.18,
    metalness: 0.26,
    emissive: gc.emissive,
    emissiveIntensity: 0.24,
  });

  const wg = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, 0.1), frameMat);
  wg.add(outer);

  const pane = new THREE.Mesh(
    new THREE.BoxGeometry(ww - 0.14, wh - 0.14, 0.115),
    glassMat
  );
  wg.add(pane);

  for (let c = 1; c < cols; c++) {
    const mx = -ww * 0.5 + (c / cols) * ww;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, wh - 0.04, 0.13), frameMat);
    bar.position.x = mx;
    wg.add(bar);
  }
  const midBar = new THREE.Mesh(new THREE.BoxGeometry(ww - 0.04, 0.05, 0.13), frameMat);
  midBar.position.y = wh * 0.12;
  wg.add(midBar);

  // Subtle projecting sill & lintel bar
  const sill = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.14, 0.07, 0.18), sillMat);
  sill.position.set(0, -wh * 0.5 - 0.02, 0.04);
  wg.add(sill);

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.1, 0.06, 0.15), sillMat);
  lintel.position.set(0, wh * 0.5 + 0.02, 0.03);
  wg.add(lintel);

  wg.position.set(cx, cy, cz);
  wg.rotation.y = rotY;
  g.add(wg);
}

/**
 * Metal balcony railing with horizontal bars and vertical balusters.
 */
function addMetalRail(
  g: THREE.Group,
  x1: number,
  x2: number,
  z: number,
  baseY: number,
  h: number,
  railKey: string,
  railHex: number,
  zBack?: number
): void {
  const mat = getLandmarkMat(`katunje_rail_${railKey}`, {
    color: railHex,
    roughness: 0.5,
    metalness: 0.35,
  });
  const span = Math.abs(x2 - x1);
  const midX = (x1 + x2) * 0.5;
  const rows = h > 0.85 ? [0.12, 0.52, h] : [0.38, h];
  for (const ry of rows) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(span, 0.048, 0.048), mat);
    bar.position.set(midX, baseY + ry, z);
    g.add(bar);
  }
  const balusters = Math.max(3, Math.round(span / 0.36) + 1);
  for (let i = 0; i < balusters; i++) {
    const px = x1 + (i / (balusters - 1)) * (x2 - x1);
    const isMajor = i === 0 || i === balusters - 1 || i % 3 === 0;
    const thick = isMajor ? 0.055 : 0.03;
    const post = new THREE.Mesh(new THREE.BoxGeometry(thick, h, thick), mat);
    post.position.set(px, baseY + h * 0.5, z);
    g.add(post);
  }

  if (typeof zBack === 'number') {
    const sideLen = Math.abs(z - zBack);
    const midZ = (z + zBack) * 0.5;
    for (const sx of [x1, x2]) {
      for (const ry of rows) {
        const sbar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, sideLen), mat);
        sbar.position.set(sx, baseY + ry, midZ);
        g.add(sbar);
      }
      const midSide = new THREE.Mesh(new THREE.BoxGeometry(0.032, h, 0.032), mat);
      midSide.position.set(sx, baseY + h * 0.5, midZ);
      g.add(midSide);
    }
  }
}

/**
 * Nepali balcony with solid lower dwarf parapet wall and upper metal balustrade.
 */
function addDetailedBalustrade(
  g: THREE.Group,
  x1: number,
  x2: number,
  z: number,
  baseY: number,
  solidH: number,
  railH: number,
  wallMat: THREE.Material,
  capMat: THREE.Material,
  railKey: string,
  railHex: number,
  zBack: number
): void {
  const span = Math.abs(x2 - x1);
  const midX = (x1 + x2) * 0.5;
  const sideLen = Math.abs(z - zBack);
  const midZ = (z + zBack) * 0.5;

  const frontDwarf = new THREE.Mesh(new THREE.BoxGeometry(span, solidH, 0.14), wallMat);
  frontDwarf.position.set(midX, baseY + solidH * 0.5, z);
  frontDwarf.castShadow = true;
  g.add(frontDwarf);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(span + 0.08, 0.06, 0.18), capMat);
  cap.position.set(midX, baseY + solidH + 0.02, z);
  g.add(cap);

  for (const sx of [x1 + 0.06, x2 - 0.06]) {
    const sideDwarf = new THREE.Mesh(new THREE.BoxGeometry(0.12, solidH, sideLen), wallMat);
    sideDwarf.position.set(sx, baseY + solidH * 0.5, midZ);
    g.add(sideDwarf);
  }

  addMetalRail(g, x1 + 0.06, x2 - 0.06, z, baseY + solidH, railH, railKey, railHex, zBack);
}

/**
 * Segmented concrete sidewalk curb blocks along a building apron.
 */
function addSidewalkCurbs(
  g: THREE.Group,
  width: number,
  curbZ: number,
  baseY = 0
): void {
  const curbMat = getLandmarkMat('katunje_curb_block', {
    color: 0x98928a,
    roughness: 0.92,
  });
  const count = Math.max(6, Math.round(width / 1.05));
  const slot = width / count;
  for (let i = 0; i < count; i++) {
    const cx = -width * 0.5 + (i + 0.5) * slot;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(slot - 0.04, 0.19, 0.24), curbMat);
    curb.position.set(cx, baseY + 0.095, curbZ);
    curb.receiveShadow = true;
    g.add(curb);
  }
}

function addPottedShrub(g: THREE.Group, x: number, baseY: number, z: number, scale = 1.0): void {
  const potMat = getLandmarkMat('katunje_pot', { color: 0xc2653c, roughness: 0.8 });
  const leafMat = getLandmarkMat('katunje_pot_leaf', {
    color: 0x529b31,
    roughness: 0.74,
    flatShading: true,
  });
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22 * scale, 0.16 * scale, 0.34 * scale, 8),
    potMat
  );
  pot.position.set(x, baseY + 0.17 * scale, z);
  g.add(pot);
  const bush = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.3 * scale, 0),
    leafMat
  );
  bush.position.set(x, baseY + 0.48 * scale, z);
  g.add(bush);
}

/**
 * Colorful 2–4 storey modern urban Nepali shophouses matching the Katunje row
 * (mustard yellow, coral peach, steel blue, terracotta brick, mint teal, yellow shop, sky blue).
 */
export function createKatunjeRowShophouse(
  textures: ProceduralTextureSet,
  variant = 0
): THREE.Group {
  const g = new THREE.Group();

  const configs = [
    // 0: Mustard yellow 3-storey with grey lower floors, stepped 2nd-floor terrace & front compound gate
    {
      w: 7.6,
      d: 6.4,
      floors: 3,
      wallHex: 0xf1bf3a,
      trimHex: 0xe6decb,
      groundHex: 0x767c85,
      shutterHex: 0x5d6775,
      railHex: 0x3b3532,
      frameHex: 0x4f3928,
      stairHex: 0xf1bf3a,
      tankA: 'green' as const,
      tankB: null,
      withAwning: false,
      awningHex: 0x2a8e82,
    },
    // 1: Coral-peach 3-storey with recessed left stairwell bay & crisp peach slab cornices
    {
      w: 7.4,
      d: 6.2,
      floors: 3,
      wallHex: 0xed8e72,
      trimHex: 0xf5c8b8,
      groundHex: 0xed8e72,
      shutterHex: 0x526b84,
      railHex: 0x383a40,
      frameHex: 0x4b3324,
      stairHex: 0xe27b60,
      tankA: 'green' as const,
      tankB: null,
      withAwning: false,
      awningHex: 0x2d8a8a,
    },
    // 2: Steel-blue 4-storey split-bay shophouse with cantilevered balconies & rooftop pergola rail
    {
      w: 8.0,
      d: 6.6,
      floors: 4,
      wallHex: 0x5989b5,
      trimHex: 0xe9eef4,
      groundHex: 0x5989b5,
      shutterHex: 0x2e7d67,
      railHex: 0x2d3a49,
      frameHex: 0x5e4129,
      stairHex: 0x6f9bc3,
      tankA: 'green' as const,
      tankB: 'black' as const,
      withAwning: false,
      awningHex: 0x2e7d67,
    },
    // 3: Terracotta brick 4-storey with twin shutters, full balconies & stepped top terrace + rooftop stair
    {
      w: 8.2,
      d: 6.6,
      floors: 4,
      wallHex: 0xb95b40,
      trimHex: 0xdf8265,
      groundHex: 0xc26548,
      shutterHex: 0x743c2c,
      railHex: 0x4c2b20,
      frameHex: 0x3f291c,
      stairHex: 0xe47463,
      tankA: 'black' as const,
      tankB: 'black' as const,
      withAwning: false,
      awningHex: 0xb95b40,
    },
    // 4: Mint-teal 3.5-storey with teal shop awning & twin black tanks
    {
      w: 7.6,
      d: 6.4,
      floors: 3,
      wallHex: 0x64c2b2,
      trimHex: 0xedf6f4,
      groundHex: 0x54b2a2,
      shutterHex: 0x346a8e,
      railHex: 0x2a4541,
      frameHex: 0x553b27,
      stairHex: 0x64c2b2,
      tankA: 'black' as const,
      tankB: 'black' as const,
      withAwning: true,
      awningHex: 0x158f7d,
    },
    // 5: Compact bright-yellow 2-storey corner shop
    {
      w: 6.8,
      d: 6.2,
      floors: 2,
      wallHex: 0xf4be26,
      trimHex: 0x8c929a,
      groundHex: 0xf4be26,
      shutterHex: 0x6a432b,
      railHex: 0x454a52,
      frameHex: 0x3e2d20,
      stairHex: 0x8c929a,
      tankA: 'black' as const,
      tankB: null,
      withAwning: true,
      awningHex: 0xd9483b,
    },
    // 6: Sky-blue 3-storey with crisp white horizontal slabs & cyan shutter
    {
      w: 8.4,
      d: 6.6,
      floors: 3,
      wallHex: 0x77bbe6,
      trimHex: 0xf6f8fa,
      groundHex: 0x77bbe6,
      shutterHex: 0x1e8ec6,
      railHex: 0xdbe7f2,
      frameHex: 0x5c3c24,
      stairHex: 0x88c5eb,
      tankA: 'blue' as const,
      tankB: null,
      withAwning: false,
      awningHex: 0x1e8ec6,
    },
    // 7: Sage-green & warm cream 3-storey hillside house with pitched charcoal-slate gable roof & flat terrace bay
    {
      w: 7.8,
      d: 6.4,
      floors: 3,
      wallHex: 0x8eb897,
      trimHex: 0xf4f0e6,
      groundHex: 0xe6dfd0,
      shutterHex: 0x3b6352,
      railHex: 0x334038,
      frameHex: 0x4c3422,
      stairHex: 0x4a5866,
      tankA: 'yellow' as const,
      tankB: null,
      withAwning: false,
      awningHex: 0x3b6352,
    },
    // 8: Ivory-cream & slate-teal 3-storey residence with right-side stairwell tower & terracotta-red sloped canopy
    {
      w: 7.4,
      d: 6.2,
      floors: 3,
      wallHex: 0xf0e8d6,
      trimHex: 0xd46d4c,
      groundHex: 0xded3be,
      shutterHex: 0x5c4738,
      railHex: 0x38302c,
      frameHex: 0x4a3121,
      stairHex: 0x567c8a,
      tankA: 'black' as const,
      tankB: null,
      withAwning: false,
      awningHex: 0xd46d4c,
    },
  ];

  const vIdx = ((variant % configs.length) + configs.length) % configs.length;
  const cfg = configs[vIdx];
  const { w, d, floors } = cfg;
  const halfW = w * 0.5;
  const halfD = d * 0.5;
  const floorH = 2.85;
  const groundY = 0.16;
  const roofY = groundY + floors * floorH;

  const stoneMat = getTexLandmarkMat(textures, 'stone_wall', {
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const wallMat = getLandmarkMat(`katunje_row_wall_${vIdx}`, {
    color: cfg.wallHex,
    roughness: 0.85,
  });
  const groundMat = getLandmarkMat(`katunje_row_ground_${vIdx}`, {
    color: cfg.groundHex,
    roughness: 0.86,
  });
  const trimMat = getLandmarkMat(`katunje_row_trim_${vIdx}`, {
    color: cfg.trimHex,
    roughness: 0.78,
  });
  const concreteMat = getLandmarkMat('katunje_concrete', {
    color: 0xa6a29c,
    roughness: 0.9,
  });
  const doorMat = getLandmarkMat('katunje_wood_door', {
    color: 0x5d3b24,
    roughness: 0.78,
  });
  const stairMat = getLandmarkMat(`katunje_row_stair_${vIdx}`, {
    color: cfg.stairHex,
    roughness: 0.85,
  });

  // Foundation plinth + front concrete apron + segmented curbs
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 1.2, 7.6, d + 2.2),
    stoneMat
  );
  plinth.position.set(0, -3.82, 0.55);
  plinth.receiveShadow = true;
  g.add(plinth);

  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.7, groundY, 1.4),
    concreteMat
  );
  apron.position.set(0, groundY * 0.5, halfD + 0.65);
  apron.receiveShadow = true;
  g.add(apron);
  addSidewalkCurbs(g, w + 0.7, halfD + 1.32, 0);

  if (vIdx === 0) {
    // --- Variant 0: Mustard yellow 3-storey with grey ground+1st floors, stepped 2nd-floor terrace & left compound gate ---
    const lowerH = floorH * 2;
    const lowerMass = new THREE.Mesh(
      new THREE.BoxGeometry(w, lowerH, d),
      groundMat
    );
    lowerMass.position.set(0, groundY + lowerH * 0.5, 0);
    lowerMass.castShadow = true;
    lowerMass.receiveShadow = true;
    g.add(lowerMass);

    // 1st-floor & 2nd-floor slab cornices
    [1, 2].forEach((f) => {
      const sy = groundY + f * floorH;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.24, 0.18, d + 0.48),
        trimMat
      );
      slab.position.set(0, sy, 0.14);
      slab.castShadow = true;
      g.add(slab);
    });

    // Recessed right entry door + left rolling shutter with threshold step
    addRollingShutter(g, -1.25, groundY, halfD + 0.03, 3.1, 2.22, 'v0_main', cfg.shutterHex);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.04, 2.24, 0.1), doorMat);
    door.position.set(halfW - 1.25, groundY + 1.12, halfD + 0.03);
    g.add(door);

    // Left-front mustard compound boundary wall + twin gate piers + dark slatted gate (imag_a1fe6bb0 bottom-left)
    [-halfW + 0.28, -halfW + 3.45].forEach((gx) => {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.38, 0.36), wallMat);
      pier.position.set(gx, groundY + 0.69, halfD + 1.02);
      pier.castShadow = true;
      g.add(pier);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.44), trimMat);
      cap.position.set(gx, groundY + 1.4, halfD + 1.02);
      g.add(cap);
    });
    const gateLeaf = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.12, 0.09), doorMat);
    gateLeaf.position.set(-halfW + 1.86, groundY + 0.58, halfD + 1.02);
    gateLeaf.castShadow = true;
    g.add(gateLeaf);
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.22, 1.02), wallMat);
    sideWall.position.set(-halfW + 0.22, groundY + 0.61, halfD + 0.52);
    g.add(sideWall);

    // 1st-floor cantilevered balcony with dark wood/iron rail + golden window & balcony door
    const f1Y = groundY + floorH;
    const balDeck = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.14, 0.92), trimMat);
    balDeck.position.set(-halfW + w * 0.28 + 0.35, f1Y + 0.02, halfD + 0.45);
    g.add(balDeck);
    addMetalRail(
      g,
      -halfW + 0.38,
      -halfW + w * 0.56 + 0.32,
      halfD + 0.86,
      f1Y + 0.08,
      0.88,
      'v0_bal',
      cfg.railHex,
      halfD + 0.04
    );
    addModernWindow(g, -1.25, f1Y + 1.48, halfD + 0.02, 2.7, 1.72, 3, 'v0_w1', cfg.frameHex, 'warm');
    addModernWindow(g, halfW - 1.3, f1Y + 1.48, halfD + 0.02, 1.5, 1.45, 2, 'v0_w1b', cfg.frameHex, 'warm');

    // Stepped-back 2nd floor mustard volume + front open terrace & solid mustard parapet
    const setback = 1.75;
    const topD = d - setback;
    const f2Y = groundY + floorH * 2;
    const topRoom = new THREE.Mesh(new THREE.BoxGeometry(w, floorH, topD), wallMat);
    topRoom.position.set(0, f2Y + floorH * 0.5, -setback * 0.5);
    topRoom.castShadow = true;
    topRoom.receiveShadow = true;
    g.add(topRoom);

    const topRoofSlab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.18, topD + 0.4), wallMat);
    topRoofSlab.position.set(0, roofY, -setback * 0.5 + 0.1);
    topRoofSlab.castShadow = true;
    g.add(topRoofSlab);

    const terracePar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, 0.18), wallMat);
    terracePar.position.set(0, f2Y + 0.36, halfD - 0.08);
    g.add(terracePar);
    const terraceCap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.08, 0.24), trimMat);
    terraceCap.position.set(0, f2Y + 0.74, halfD - 0.08);
    g.add(terraceCap);
    [-halfW + 0.09, halfW - 0.09].forEach((px) => {
      const sideTerr = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, setback + 0.1), wallMat);
      sideTerr.position.set(px, f2Y + 0.36, halfD - setback * 0.5);
      g.add(sideTerr);
    });
    addModernWindow(g, -1.2, f2Y + 1.42, halfD - setback + 0.02, 2.3, 1.55, 3, 'v0_w2', cfg.frameHex, 'warm');
    addModernWindow(g, halfW - 1.45, f2Y + 1.42, halfD - setback + 0.02, 1.45, 1.42, 2, 'v0_w2b', cfg.frameHex, 'warm');
    addPottedShrub(g, -halfW + 0.75, f2Y + 0.08, halfD - 0.55, 0.85);
    addPottedShrub(g, halfW - 0.75, f2Y + 0.08, halfD - 0.55, 0.85);

    // Rooftop parapet & mustard stair bulkhead + green water tank on raised stand
    const parH = 0.68;
    const fPar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, parH, 0.18), wallMat);
    fPar.position.set(0, roofY + parH * 0.5, halfD - setback - 0.08);
    g.add(fPar);
    const bPar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, parH, 0.18), wallMat);
    bPar.position.set(0, roofY + parH * 0.5, -halfD + 0.09);
    g.add(bPar);
    [-halfW + 0.09, halfW - 0.09].forEach((px) => {
      const sPar = new THREE.Mesh(new THREE.BoxGeometry(0.18, parH, topD), wallMat);
      sPar.position.set(px, roofY + parH * 0.5, -setback * 0.5);
      g.add(sPar);
    });
  } else if (vIdx === 1) {
    // --- Variant 1: Coral-peach 3-storey with recessed left entry stairwell bay & clean projecting peach bays ---
    const recessW = 2.15;
    const mainW = w - recessW; // 5.25
    const mainCx = halfW - mainW * 0.5;
    const recCx = -halfW + recessW * 0.5;
    const recBack = 0.95;

    const stairAlcoveMat = getLandmarkMat('katunje_v1_alcove', { color: 0xd46d52, roughness: 0.86 });
    const recMass = new THREE.Mesh(
      new THREE.BoxGeometry(recessW, floors * floorH, d - recBack),
      stairAlcoveMat
    );
    recMass.position.set(recCx, groundY + floors * floorH * 0.5, -recBack * 0.5);
    recMass.castShadow = true;
    recMass.receiveShadow = true;
    g.add(recMass);

    const mainMass = new THREE.Mesh(
      new THREE.BoxGeometry(mainW, floors * floorH, d),
      wallMat
    );
    mainMass.position.set(mainCx, groundY + floors * floorH * 0.5, 0);
    mainMass.castShadow = true;
    mainMass.receiveShadow = true;
    g.add(mainMass);

    // Crisp horizontal coral-peach slab cornices
    for (let f = 1; f <= floors; f++) {
      const sy = groundY + f * floorH;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(mainW + 0.28, 0.2, d + 0.45),
        trimMat
      );
      slab.position.set(mainCx, sy, 0.14);
      slab.castShadow = true;
      g.add(slab);

      const recSlab = new THREE.Mesh(
        new THREE.BoxGeometry(recessW + 0.1, 0.16, d - recBack + 0.25),
        stairAlcoveMat
      );
      recSlab.position.set(recCx, sy, -recBack * 0.5 + 0.08);
      g.add(recSlab);
    }

    // Recessed entry steps + wooden door + stacked vertical stairwell windows
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.02, 2.22, 0.1), doorMat);
    door.position.set(recCx, groundY + 1.11, halfD - recBack + 0.03);
    g.add(door);
    addRollingShutter(g, mainCx, groundY, halfD + 0.03, mainW - 1.1, 2.25, 'v1_shop', cfg.shutterHex);

    for (let f = 1; f < floors; f++) {
      const fy = groundY + f * floorH;
      addModernWindow(g, mainCx, fy + 1.48, halfD + 0.02, 3.05, 1.56, 3, 'v1_main', cfg.frameHex, 'warm');
      addModernWindow(g, recCx, fy + 1.48, halfD - recBack + 0.02, 1.15, 1.45, 2, 'v1_stair', cfg.frameHex, 'warm');
      if (f === 1) {
        addMetalRail(
          g,
          -halfW + 0.12,
          -halfW + recessW - 0.1,
          halfD - 0.12,
          fy + 0.08,
          0.86,
          'v1_rail',
          cfg.railHex,
          halfD - recBack
        );
      }
    }

    // Rooftop parapet walls
    const parH = 0.72;
    const fPar = new THREE.Mesh(new THREE.BoxGeometry(mainW + 0.1, parH, 0.18), wallMat);
    fPar.position.set(mainCx, roofY + parH * 0.5, halfD - 0.09);
    g.add(fPar);
    const bPar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, parH, 0.18), wallMat);
    bPar.position.set(0, roofY + parH * 0.5, -halfD + 0.09);
    g.add(bPar);
    [-halfW + 0.09, halfW - 0.09].forEach((px) => {
      const sPar = new THREE.Mesh(new THREE.BoxGeometry(0.18, parH, d), wallMat);
      sPar.position.set(px, roofY + parH * 0.5, 0);
      g.add(sPar);
    });
  } else if (vIdx === 2) {
    // --- Variant 2: Steel-blue 4-storey split-bay shophouse with cantilevered balconies & rooftop pergola ---
    const leftW = 5.45;
    const rightW = w - leftW; // 2.55
    const leftCx = -halfW + leftW * 0.5;
    const rightCx = halfW - rightW * 0.5;

    const leftMass = new THREE.Mesh(new THREE.BoxGeometry(leftW, floors * floorH, d), wallMat);
    leftMass.position.set(leftCx, groundY + floors * floorH * 0.5, 0);
    leftMass.castShadow = true;
    leftMass.receiveShadow = true;
    g.add(leftMass);

    const stairBayMat = getLandmarkMat('katunje_v2_stair_bay', { color: 0x4c79a4, roughness: 0.85 });
    const rightMass = new THREE.Mesh(
      new THREE.BoxGeometry(rightW, floors * floorH, d - 0.4),
      stairBayMat
    );
    rightMass.position.set(rightCx, groundY + floors * floorH * 0.5, -0.2);
    rightMass.castShadow = true;
    g.add(rightMass);

    for (let f = 1; f <= floors; f++) {
      const sy = groundY + f * floorH;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.24, 0.18, d + 0.42),
        trimMat
      );
      slab.position.set(0, sy, 0.12);
      slab.castShadow = true;
      g.add(slab);
    }

    // Twin ground shutters (left deep green main shop, right smaller teal-blue shutter)
    addRollingShutter(g, leftCx, groundY, halfD + 0.03, leftW - 0.9, 2.25, 'v2_main', cfg.shutterHex);
    addRollingShutter(g, rightCx, groundY, halfD - 0.17, rightW - 0.75, 2.15, 'v2_sub', 0x3b6f93);

    // Floors 1..3 cantilevered balconies with solid steel-blue lower parapet + dark metal upper rail
    for (let f = 1; f < floors; f++) {
      const fy = groundY + f * floorH;
      const balDeck = new THREE.Mesh(new THREE.BoxGeometry(leftW - 0.35, 0.14, 0.92), trimMat);
      balDeck.position.set(leftCx, fy + 0.02, halfD + 0.45);
      balDeck.castShadow = true;
      g.add(balDeck);

      addDetailedBalustrade(
        g,
        -halfW + 0.22,
        -halfW + leftW - 0.22,
        halfD + 0.85,
        fy + 0.08,
        0.34,
        0.54,
        wallMat,
        trimMat,
        'v2_bal',
        cfg.railHex,
        halfD + 0.04
      );
      addModernWindow(g, leftCx - 0.7, fy + 1.48, halfD + 0.02, 2.25, 1.72, 2, 'v2_w', cfg.frameHex, 'warm');
      addModernWindow(g, leftCx + 1.3, fy + 1.48, halfD + 0.02, 1.15, 1.72, 1, 'v2_door', cfg.frameHex, 'warm');
      addModernWindow(g, rightCx, fy + 1.48, halfD - 0.18, 1.45, 1.38, 2, 'v2_st', cfg.frameHex, 'warm');
    }

    // Rooftop solid lower parapet + timber balustrade rail + planter
    const parH = 0.56;
    const fPar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, parH, 0.18), wallMat);
    fPar.position.set(0, roofY + parH * 0.5, halfD - 0.09);
    g.add(fPar);
    const bPar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, parH, 0.18), wallMat);
    bPar.position.set(0, roofY + parH * 0.5, -halfD + 0.09);
    g.add(bPar);
    [-halfW + 0.09, halfW - 0.09].forEach((px) => {
      const sPar = new THREE.Mesh(new THREE.BoxGeometry(0.18, parH, d), wallMat);
      sPar.position.set(px, roofY + parH * 0.5, 0);
      g.add(sPar);
    });
    addMetalRail(g, -halfW + 0.18, halfW - 0.18, halfD - 0.09, roofY + parH, 0.48, 'v2_roof', 0x6b4528);
  } else if (vIdx === 3) {
    // --- Variant 3: Terracotta brick 4-storey with twin shutters, full balconies & stepped 3rd-floor terrace + rooftop stair ---
    const lowerH = floorH * 3;
    const lowerMass = new THREE.Mesh(new THREE.BoxGeometry(w, lowerH, d), wallMat);
    lowerMass.position.set(0, groundY + lowerH * 0.5, 0);
    lowerMass.castShadow = true;
    lowerMass.receiveShadow = true;
    g.add(lowerMass);

    for (let f = 1; f <= 3; f++) {
      const sy = groundY + f * floorH;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.26, 0.2, d + 0.55),
        trimMat
      );
      slab.position.set(0, sy, 0.16);
      slab.castShadow = true;
      g.add(slab);
    }

    // Twin ground shutters (maroon-rust left, slate-blue right) under projecting terracotta canopy
    addRollingShutter(g, -1.95, groundY, halfD + 0.03, 3.25, 2.24, 'v3_left', cfg.shutterHex);
    addRollingShutter(g, 1.95, groundY, halfD + 0.03, 3.25, 2.24, 'v3_right', 0x456b8e);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.16, 0.92), trimMat);
    canopy.position.set(0, groundY + 2.58, halfD + 0.44);
    canopy.castShadow = true;
    g.add(canopy);

    // Floors 1 & 2 full-width cantilevered balconies with solid terracotta parapet + wood/iron upper rail
    [1, 2].forEach((f) => {
      const fy = groundY + f * floorH;
      const balDeck = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.14, 0.94), trimMat);
      balDeck.position.set(0, fy + 0.02, halfD + 0.46);
      balDeck.castShadow = true;
      g.add(balDeck);
      addDetailedBalustrade(
        g,
        -halfW + 0.24,
        halfW - 0.24,
        halfD + 0.88,
        fy + 0.08,
        0.34,
        0.54,
        wallMat,
        trimMat,
        'v3_bal',
        cfg.railHex,
        halfD + 0.04
      );
      addModernWindow(g, -2.35, fy + 1.48, halfD + 0.02, 2.15, 1.56, 2, 'v3_wL', cfg.frameHex, 'warm');
      addModernWindow(g, 0.0, fy + 1.48, halfD + 0.02, 1.25, 1.78, 1, 'v3_dC', cfg.frameHex, 'warm');
      addModernWindow(g, 2.35, fy + 1.48, halfD + 0.02, 2.15, 1.56, 2, 'v3_wR', cfg.frameHex, 'warm');
      addPottedShrub(g, -halfW + 0.65, fy + 0.08, halfD + 0.55, 0.72);
    });

    // Stepped-back 3rd floor coral-terracotta penthouse + open 3rd-floor front roof terrace & exterior stair
    const setback = 1.9;
    const f3Y = groundY + floorH * 3;
    const topD = d - setback;
    const pent = new THREE.Mesh(new THREE.BoxGeometry(w - 0.8, floorH, topD), stairMat);
    pent.position.set(-0.4, f3Y + floorH * 0.5, -setback * 0.5);
    pent.castShadow = true;
    g.add(pent);

    const pentRoof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.18, topD + 0.35), trimMat);
    pentRoof.position.set(-0.2, roofY, -setback * 0.5 + 0.1);
    pentRoof.castShadow = true;
    g.add(pentRoof);

    // Open terrace balustrade across front edge at floor 3
    addDetailedBalustrade(
      g,
      -halfW + 0.2,
      halfW - 0.2,
      halfD - 0.12,
      f3Y + 0.08,
      0.38,
      0.52,
      stairMat,
      trimMat,
      'v3_terrace',
      cfg.railHex,
      halfD - setback
    );
    addModernWindow(g, -2.15, f3Y + 1.44, halfD - setback + 0.02, 1.65, 1.42, 2, 'v3_p1', cfg.frameHex, 'warm');
    addModernWindow(g, 1.15, f3Y + 1.44, halfD - setback + 0.02, 1.65, 1.42, 2, 'v3_p2', cfg.frameHex, 'warm');
    const pentDoor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.85, 0.1), doorMat);
    pentDoor.position.set(-0.45, f3Y + 0.94, halfD - setback + 0.02);
    g.add(pentDoor);

    // Exterior stepped staircase climbing up the right side of the top penthouse to the roof deck!
    for (let st = 0; st < 7; st++) {
      const tread = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.22, 0.52), trimMat);
      tread.position.set(
        halfW - 0.42,
        f3Y + 0.25 + st * 0.38,
        halfD - setback + 0.2 - st * 0.46
      );
      tread.castShadow = true;
      g.add(tread);
    }

    const parH = 0.62;
    const fPar = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, parH, 0.18), stairMat);
    fPar.position.set(-0.2, roofY + parH * 0.5, halfD - setback - 0.08);
    g.add(fPar);
    const bPar = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, parH, 0.18), stairMat);
    bPar.position.set(-0.2, roofY + parH * 0.5, -halfD + 0.09);
    g.add(bPar);
  } else {
    // --- Variants 4, 5, 6 (including compact 2-storey yellow shop v5) ---
    const groundMass = new THREE.Mesh(new THREE.BoxGeometry(w, floorH, d), groundMat);
    groundMass.position.set(0, groundY + floorH * 0.5, 0);
    groundMass.castShadow = true;
    groundMass.receiveShadow = true;
    g.add(groundMass);

    if (floors > 1) {
      const upperH = (floors - 1) * floorH;
      const upperMass = new THREE.Mesh(new THREE.BoxGeometry(w, upperH, d), wallMat);
      upperMass.position.set(0, groundY + floorH + upperH * 0.5, 0);
      upperMass.castShadow = true;
      upperMass.receiveShadow = true;
      g.add(upperMass);
    }

    for (let f = 1; f <= floors; f++) {
      const sy = groundY + f * floorH;
      const isRoof = f === floors;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.24, 0.18, d + (isRoof ? 0.55 : 0.45)),
        trimMat
      );
      slab.position.set(0, sy, isRoof ? 0.16 : 0.14);
      slab.castShadow = true;
      g.add(slab);
    }

    const shutterW = w * 0.44;
    addRollingShutter(
      g,
      -halfW + shutterW * 0.5 + 0.55,
      groundY,
      halfD + 0.03,
      shutterW,
      2.25,
      `row_${vIdx}`,
      cfg.shutterHex
    );

    const doorX = halfW - 1.45;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.06, 2.24, 0.1), doorMat);
    door.position.set(doorX, groundY + 1.12, halfD + 0.03);
    g.add(door);

    if (cfg.withAwning) {
      const awMat = getLandmarkMat(`katunje_awning_${vIdx}`, {
        color: cfg.awningHex,
        roughness: 0.72,
      });
      const awning = new THREE.Mesh(new THREE.BoxGeometry(w - 0.5, 0.12, 0.98), awMat);
      awning.position.set(0, groundY + 2.48, halfD + 0.48);
      awning.rotation.x = 0.22;
      awning.castShadow = true;
      g.add(awning);
    }

    for (let f = 1; f < floors; f++) {
      const fy = groundY + f * floorH;
      const hasBalcony = f >= 1 && (vIdx !== 5 || f === 1);
      if (hasBalcony) {
        const balW = w * 0.46;
        const balX = -halfW + balW * 0.5 + 0.35;
        const balDeck = new THREE.Mesh(new THREE.BoxGeometry(balW, 0.14, 0.9), trimMat);
        balDeck.position.set(balX, fy + 0.02, halfD + 0.44);
        balDeck.castShadow = true;
        g.add(balDeck);

        addMetalRail(
          g,
          balX - balW * 0.48,
          balX + balW * 0.48,
          halfD + 0.85,
          fy + 0.08,
          0.92,
          `row_${vIdx}`,
          cfg.railHex,
          halfD + 0.04
        );

        addModernWindow(g, balX, fy + 1.45, halfD + 0.02, balW * 0.72, 1.78, 2, `row_${vIdx}`, cfg.frameHex, 'warm');
        addModernWindow(g, halfW - w * 0.24, fy + 1.5, halfD + 0.02, 1.65, 1.42, 2, `row_${vIdx}`, cfg.frameHex, 'warm');
      } else {
        addModernWindow(g, -w * 0.22, fy + 1.45, halfD + 0.02, 1.75, 1.42, 2, `row_${vIdx}`, cfg.frameHex, 'warm');
        addModernWindow(g, w * 0.22, fy + 1.45, halfD + 0.02, 1.75, 1.42, 2, `row_${vIdx}`, cfg.frameHex, 'warm');
      }
    }

    const parH = 0.78;
    const parThick = 0.18;
    const frontPar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, parH, parThick), wallMat);
    frontPar.position.set(0, roofY + parH * 0.5, halfD - parThick * 0.5);
    g.add(frontPar);
    const parCap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.22, 0.1, parThick + 0.08), trimMat);
    parCap.position.set(0, roofY + parH + 0.04, halfD - parThick * 0.5);
    g.add(parCap);
    const rearPar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, parH, parThick), wallMat);
    rearPar.position.set(0, roofY + parH * 0.5, -halfD + parThick * 0.5);
    g.add(rearPar);
    [-halfW + parThick * 0.5, halfW - parThick * 0.5].forEach((px) => {
      const sidePar = new THREE.Mesh(new THREE.BoxGeometry(parThick, parH, d), wallMat);
      sidePar.position.set(px, roofY + parH * 0.5, 0);
      g.add(sidePar);
    });
  }

  if (vIdx === 7) {
    // Replace flat box feel on variant 7 by adding a distinct pitched slate-grey roof over the left/center bays
    // while keeping a flat right-side terrace deck for the yellow water tank.
    const slateRoofMat = getLandmarkMat('katunje_v7_slate_roof', {
      color: 0x455360,
      roughness: 0.65,
      metalness: 0.15,
    });
    const ridgeCapMat = getLandmarkMat('katunje_v7_ridge', {
      color: 0xb8563c,
      roughness: 0.7,
    });
    const gableW = w * 0.66; // 5.15m
    const gableCx = -halfW + gableW * 0.5;
    const slopeRun = d * 0.54;
    [-1, 1].forEach((side) => {
      const slope = new THREE.Mesh(
        new THREE.BoxGeometry(gableW + 0.5, 0.14, slopeRun),
        slateRoofMat
      );
      slope.position.set(gableCx, roofY + 1.05, side * (d * 0.25));
      slope.rotation.x = side * 0.38;
      slope.castShadow = true;
      g.add(slope);
    });
    // Stepped gable attic fill under roof ridge
    const atticBase = new THREE.Mesh(new THREE.BoxGeometry(gableW - 0.1, 0.68, d * 0.68), wallMat);
    atticBase.position.set(gableCx, roofY + 0.34, 0);
    g.add(atticBase);
    const atticMid = new THREE.Mesh(new THREE.BoxGeometry(gableW - 0.1, 0.65, d * 0.34), wallMat);
    atticMid.position.set(gableCx, roofY + 0.96, 0);
    g.add(atticMid);
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(gableW + 0.58, 0.16, 0.3), ridgeCapMat);
    ridge.position.set(gableCx, roofY + 1.66, 0);
    g.add(ridge);
  } else if (vIdx === 8) {
    // Variant 8 distinct right-side slate-teal stair tower & sloped terracotta penthouse canopy on top
    const towerW = 2.25;
    const towerCx = halfW - towerW * 0.5;
    const towerH = floors * floorH + 2.15;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(towerW, towerH, d * 0.62), stairMat);
    tower.position.set(towerCx, groundY + towerH * 0.5, -d * 0.19);
    tower.castShadow = true;
    tower.receiveShadow = true;
    g.add(tower);
    const towerCap = new THREE.Mesh(new THREE.BoxGeometry(towerW + 0.36, 0.16, d * 0.62 + 0.36), trimMat);
    towerCap.position.set(towerCx, groundY + towerH + 0.08, -d * 0.19);
    g.add(towerCap);
    const towerWin = new THREE.BoxGeometry(1.15, 1.35, 0.12);
    const tWinMat = getLandmarkMat('katunje_v8_tw', { color: 0x22303c, roughness: 0.25 });
    const tWin = new THREE.Mesh(towerWin, tWinMat);
    tWin.position.set(towerCx, roofY + 1.05, -d * 0.19 + d * 0.31 + 0.02);
    g.add(tWin);

    // Sloped terracotta-red shed canopy over left front roof terrace
    const shedCanopy = new THREE.Mesh(new THREE.BoxGeometry(w - towerW - 0.3, 0.14, d * 0.58), trimMat);
    shedCanopy.position.set(-towerW * 0.5, roofY + 1.25, 0.1);
    shedCanopy.rotation.x = 0.24;
    shedCanopy.castShadow = true;
    g.add(shedCanopy);
    [-halfW + 0.3, halfW - towerW - 0.3].forEach((px) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 0.14), stairMat);
      post.position.set(px, roofY + 0.6, d * 0.26);
      g.add(post);
    });
  }

  // Side & rear windows across lower + upper floors
  const sideFloorLimit = vIdx === 3 ? 3 : floors;
  for (let f = 1; f < sideFloorLimit; f++) {
    const fy = groundY + f * floorH;
    // Variant 0's top floor (f === 2) is recessed by 1.75m (z in [-3.2, +1.45]),
    // so place its side windows strictly inside the recessed wall instead of protruding past +1.45.
    const isV0RecessedTop = vIdx === 0 && f === 2;
    const rightSideZs = isV0RecessedTop ? [-1.9, 0.18] : [-1.45, 1.35];
    const leftSideZs = isV0RecessedTop
      ? [-1.9, 0.18]
      : vIdx === 1
        ? [-1.55, 0.9]
        : [-1.45, 1.35];
    const leftWinW = isV0RecessedTop ? 1.12 : vIdx === 1 ? 1.2 : 1.35;
    const rightWinW = isV0RecessedTop ? 1.12 : 1.35;

    leftSideZs.forEach((wz) => {
      addModernWindow(g, -halfW - 0.02, fy + 1.48, wz, leftWinW, 1.35, 2, `row_${vIdx}`, cfg.frameHex, 'dark', -Math.PI / 2);
    });
    rightSideZs.forEach((wz) => {
      addModernWindow(g, halfW + 0.02, fy + 1.48, wz, rightWinW, 1.35, 2, `row_${vIdx}`, cfg.frameHex, 'dark', Math.PI / 2);
    });
    addModernWindow(g, 0, fy + 1.48, -halfD - 0.02, 1.8, 1.35, 2, `row_${vIdx}`, cfg.frameHex, 'dark', Math.PI);
  }

  // Stair tower bulkhead + door (skip variants that define custom roof silhouettes)
  if (vIdx !== 3 && vIdx !== 7 && vIdx !== 8) {
    const stairW = 2.4;
    const stairH = 2.15;
    const stairZ = vIdx === 0 ? -halfD + 1.35 : -halfD + 1.45;
    const stair = new THREE.Mesh(new THREE.BoxGeometry(stairW, stairH, 2.5), stairMat);
    stair.position.set(-halfW + stairW * 0.5 + 0.4, roofY + stairH * 0.5, stairZ);
    stair.castShadow = true;
    g.add(stair);
    const stairDoor = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.75, 0.1), doorMat);
    stairDoor.position.set(-halfW + stairW * 0.5 + 0.4, roofY + 0.88, stairZ + 1.26);
    g.add(stairDoor);
    const stairCap = new THREE.Mesh(new THREE.BoxGeometry(stairW + 0.35, 0.14, 2.85), trimMat);
    stairCap.position.set(-halfW + stairW * 0.5 + 0.4, roofY + stairH + 0.06, stairZ);
    g.add(stairCap);
  }

  const tankX = vIdx === 7 ? halfW - 1.2 : vIdx === 8 ? -halfW + 1.4 : halfW - 1.55;
  const tankZ = vIdx === 0 || vIdx === 3 ? -1.45 : vIdx === 8 ? -1.55 : -0.45;
  addWaterTank(g, tankX, roofY + 0.08, tankZ, cfg.tankA, 0.96);
  if (cfg.tankB) {
    addWaterTank(g, halfW - 2.95, roofY + 0.08, tankZ, cfg.tankB, 0.92);
  }

  addPottedShrub(g, halfW - 0.55, groundY, halfD + 0.92);

  return mergeGroupByMaterial(g);
}

/**
 * 4-Storey Katunje Commercial Blue-Glass Building matching center of 6475203c.jpeg (variant 0)
 * and the brick-tile + orange soffit building in 213540 (variant 1).
 */
export function createKatunjeBlueGlassBuilding(
  textures: ProceduralTextureSet,
  variant = 0
): THREE.Group {
  const g = new THREE.Group();
  const isBrickVariant = variant % 2 === 1;

  const w = 9.2;
  const d = 6.8;
  const halfW = w * 0.5;
  const halfD = d * 0.5;
  const groundY = 0.18;
  const floorH = 2.95;
  const floors = 4;
  const roofY = groundY + floors * floorH; // ~11.98m

  const stoneMat = getTexLandmarkMat(textures, 'stone_wall', {
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const mainWallMat = getLandmarkMat(
    isBrickVariant ? 'katunje_bg_brick_wall' : 'katunje_bg_white_wall',
    {
      color: isBrickVariant ? 0xb58d82 : 0xf4f1eb,
      roughness: 0.84,
    }
  );
  const trimMat = getLandmarkMat(
    isBrickVariant ? 'katunje_bg_orange_trim' : 'katunje_bg_cream_trim',
    {
      color: isBrickVariant ? 0xd96b38 : 0xeae5dc,
      roughness: 0.78,
    }
  );
  const curtainGlassMat = getLandmarkMat('katunje_curtain_blue_glass', {
    color: 0x1d75b0,
    roughness: 0.14,
    metalness: 0.28,
    emissive: 0x0b3454,
    emissiveIntensity: 0.22,
  });
  const mullionMat = getLandmarkMat('katunje_curtain_mullion', {
    color: 0x26323e,
    roughness: 0.42,
    metalness: 0.35,
  });
  const concreteMat = getLandmarkMat('katunje_concrete', {
    color: 0xa6a29c,
    roughness: 0.9,
  });
  const doorMat = getLandmarkMat('katunje_wood_door', {
    color: 0x5d3b24,
    roughness: 0.78,
  });

  // Plinth & sidewalk apron
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 1.3, 7.6, d + 2.4),
    stoneMat
  );
  plinth.position.set(0, -3.82, 0.6);
  plinth.receiveShadow = true;
  g.add(plinth);

  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.8, groundY, 1.55),
    concreteMat
  );
  apron.position.set(0, groundY * 0.5, halfD + 0.72);
  apron.receiveShadow = true;
  g.add(apron);
  addSidewalkCurbs(g, w + 0.8, halfD + 1.44, 0);

  // Main rear/side shell
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, roofY - groundY, d - 0.35),
    mainWallMat
  );
  body.position.set(0, (groundY + roofY) * 0.5, -0.175);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Left & Right front structural corner piers + center pier
  [-halfW + 0.28, -0.18, halfW - 0.28].forEach((px) => {
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, roofY - groundY, 0.55),
      mainWallMat
    );
    pier.position.set(px, (groundY + roofY) * 0.5, halfD - 0.1);
    pier.castShadow = true;
    g.add(pier);
  });

  // Horizontal slab cornices per floor
  for (let f = 1; f <= floors; f++) {
    const sy = groundY + f * floorH;
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.28, 0.2, d + 0.36),
      mainWallMat
    );
    slab.position.set(0, sy, 0.08);
    slab.castShadow = true;
    g.add(slab);

    if (isBrickVariant && f < floors) {
      const soffit = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.44, 0.08, 0.6),
        trimMat
      );
      soffit.position.set(-halfW * 0.52, sy - 0.11, halfD - 0.05);
      g.add(soffit);
    }
  }

  // Ground floor shutters (left teal/brown, right brown/shop) with threshold steps
  addRollingShutter(
    g,
    -2.32,
    groundY,
    halfD - 0.02,
    3.45,
    2.4,
    `bg_l_${variant}`,
    isBrickVariant ? 0x8a4b32 : 0x267477,
    isBrickVariant ? 0x1d4e89 : 0x454d58
  );
  addRollingShutter(
    g,
    2.22,
    groundY,
    halfD - 0.02,
    3.55,
    2.4,
    `bg_r_${variant}`,
    isBrickVariant ? 0x8a4b32 : 0x5c4230,
    isBrickVariant ? 0x1d4e89 : 0x454d58
  );

  // Left upper recessed balconies (floors 1..3) with dense vertical balusters
  for (let f = 1; f < floors; f++) {
    const fy = groundY + f * floorH;
    const balDeck = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.14, 0.72),
      mainWallMat
    );
    balDeck.position.set(-2.3, fy + 0.02, halfD + 0.24);
    g.add(balDeck);

    addMetalRail(
      g,
      -4.05,
      -0.55,
      halfD + 0.52,
      fy + 0.08,
      0.92,
      isBrickVariant ? 'bg_steel' : 'bg_terracotta',
      isBrickVariant ? 0x2e343d : 0xc0523c,
      halfD - 0.02
    );

    addModernWindow(
      g,
      -2.3,
      fy + 1.48,
      halfD - 0.26,
      2.65,
      1.9,
      3,
      'bg_left',
      0x4e3729,
      'dark'
    );
  }

  // Right upper 3-floor Blue Glass Curtain Wall Bay
  const cwW = 3.72;
  const cwH = floors * floorH - floorH - 0.2;
  const cwBottom = groundY + floorH + 0.1;
  const cwX = 2.22;
  const glassPane = new THREE.Mesh(
    new THREE.BoxGeometry(cwW, cwH, 0.16),
    curtainGlassMat
  );
  glassPane.position.set(cwX, cwBottom + cwH * 0.5, halfD + 0.02);
  g.add(glassPane);

  // Vertical & horizontal glass mullions
  for (let i = 0; i <= 3; i++) {
    const mx = cwX - cwW * 0.5 + (i / 3) * cwW;
    const vBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, cwH + 0.06, 0.22),
      mullionMat
    );
    vBar.position.set(mx, cwBottom + cwH * 0.5, halfD + 0.04);
    g.add(vBar);
  }
  const hDivs = 6;
  for (let r = 0; r <= hDivs; r++) {
    const my = cwBottom + (r / hDivs) * cwH;
    const hBar = new THREE.Mesh(
      new THREE.BoxGeometry(cwW + 0.06, 0.06, 0.22),
      mullionMat
    );
    hBar.position.set(cwX, my, halfD + 0.04);
    g.add(hBar);
  }

  // Delicate scalloped toran bunting under top cornice of curtain bay (no bulky thick tube)
  if (!isBrickVariant) {
    const bannerMat = getLandmarkMat('katunje_yellow_drape', {
      color: 0xf4c41c,
      roughness: 0.68,
    });
    const curvePts = [
      new THREE.Vector3(cwX - 1.72, roofY - 0.14, halfD + 0.14),
      new THREE.Vector3(cwX - 0.85, roofY - 0.52, halfD + 0.18),
      new THREE.Vector3(cwX, roofY - 0.66, halfD + 0.19),
      new THREE.Vector3(cwX + 0.85, roofY - 0.52, halfD + 0.18),
      new THREE.Vector3(cwX + 1.72, roofY - 0.14, halfD + 0.14),
    ];
    const drapeCurve = new THREE.CatmullRomCurve3(curvePts);
    const drapeGeo = new THREE.TubeGeometry(drapeCurve, 14, 0.055, 6, false);
    const drape = new THREE.Mesh(drapeGeo, bannerMat);
    g.add(drape);
    for (let t = -3; t <= 3; t++) {
      const u = (t + 4) / 8;
      const pt = drapeCurve.getPoint(u);
      const drop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.05), bannerMat);
      drop.position.set(pt.x, pt.y - 0.12, pt.z);
      g.add(drop);
    }
  }

  // Side & rear windows
  for (let f = 1; f < floors; f++) {
    const fy = groundY + f * floorH;
    addModernWindow(
      g,
      -halfW - 0.02,
      fy + 1.5,
      -0.4,
      1.6,
      1.4,
      2,
      'bg_side',
      0x4e3729,
      'blue',
      -Math.PI / 2
    );
    addModernWindow(
      g,
      halfW + 0.02,
      fy + 1.5,
      -0.4,
      1.6,
      1.4,
      2,
      'bg_side',
      0x4e3729,
      'blue',
      Math.PI / 2
    );
    addModernWindow(
      g,
      -2.0,
      fy + 1.5,
      -halfD - 0.02,
      1.7,
      1.4,
      2,
      'bg_side',
      0x4e3729,
      'dark',
      Math.PI
    );
    addModernWindow(
      g,
      2.0,
      fy + 1.5,
      -halfD - 0.02,
      1.7,
      1.4,
      2,
      'bg_side',
      0x4e3729,
      'dark',
      Math.PI
    );
  }

  // Roof parapet, stair bulkhead & yellow + green water tanks
  const parH = 0.92;
  const fPar = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.1, parH, 0.2),
    mainWallMat
  );
  fPar.position.set(0, roofY + parH * 0.5, halfD - 0.1);
  g.add(fPar);
  const bPar = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.1, parH, 0.2),
    mainWallMat
  );
  bPar.position.set(0, roofY + parH * 0.5, -halfD + 0.1);
  g.add(bPar);
  [-halfW + 0.1, halfW - 0.1].forEach((px) => {
    const sPar = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, parH, d),
      mainWallMat
    );
    sPar.position.set(px, roofY + parH * 0.5, 0);
    g.add(sPar);
  });

  const stair = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 2.35, 2.8),
    mainWallMat
  );
  stair.position.set(-halfW + 1.7, roofY + 1.18, -halfD + 1.65);
  stair.castShadow = true;
  g.add(stair);
  const stairDoor = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 1.85, 0.12),
    doorMat
  );
  stairDoor.position.set(-halfW + 1.7, roofY + 0.94, -halfD + 3.06);
  g.add(stairDoor);

  addWaterTank(g, 1.1, roofY + 0.08, -0.5, 'yellow', 1.0);
  addWaterTank(g, 2.65, roofY + 0.08, -0.5, 'green', 0.96);

  addPottedShrub(g, -halfW + 0.55, groundY, halfD + 0.95);
  addPottedShrub(g, halfW - 0.55, groundY, halfD + 0.95);

  return mergeGroupByMaterial(g);
}

/**
 * 3-Storey White Nepali Neighborhood Houses:
 * - variant 0: Exact neighbor next to Shrijan Kirana Store in 213529 & 213548 (recessed open carport/veranda,
 *   light grey rolling shutter, patterned grey/white top parapet frieze, cream-gold compound sliding gate).
 * - variant 1: White gated 3-storey suburban villa from right side of 6475203c.jpeg.
 */
export function createKatunjeWhiteVilla(
  textures: ProceduralTextureSet,
  variant = 0
): THREE.Group {
  const g = new THREE.Group();
  const isSuburbanVilla = variant % 2 === 1;

  const w = isSuburbanVilla ? 9.8 : 10.2;
  const d = isSuburbanVilla ? 7.0 : 7.2;
  const halfW = w * 0.5;
  const halfD = d * 0.5;
  const groundY = 0.18;
  const floor1Y = groundY + 3.05;
  const floor2Y = floor1Y + 2.95;
  const roofY = floor2Y + 2.8;

  const stoneMat = getTexLandmarkMat(textures, 'stone_wall', {
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const whiteMat = getLandmarkMat('katunje_white_plaster', {
    color: 0xf4f1ea,
    roughness: 0.84,
  });
  const soffitMat = getLandmarkMat('katunje_pale_blue_soffit', {
    color: 0xc8d4de,
    roughness: 0.8,
  });
  const innerShadeMat = getLandmarkMat('katunje_veranda_shade', {
    color: 0xd4ccb8,
    roughness: 0.86,
  });
  const greyTrimMat = getLandmarkMat('katunje_grey_frieze', {
    color: 0x7b8590,
    roughness: 0.82,
  });
  const concreteMat = getLandmarkMat('katunje_concrete', {
    color: 0xa6a29c,
    roughness: 0.9,
  });

  // Plinth & sidewalk apron
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 1.4, 7.6, d + 2.8),
    stoneMat
  );
  plinth.position.set(0, -3.82, 0.72);
  plinth.receiveShadow = true;
  g.add(plinth);

  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.9, groundY, 2.0),
    concreteMat
  );
  apron.position.set(0, groundY * 0.5, halfD + 0.95);
  apron.receiveShadow = true;
  g.add(apron);
  addSidewalkCurbs(g, w + 0.9, halfD + 1.92, 0);

  if (!isSuburbanVilla) {
    // Variant 0: White house right next to Shrijan Kirana (213529 & 213548)
    // Left closed residential/shop block (-halfW .. +2.1), Right open veranda columns (+2.1 .. +halfW)
    const blockW = 7.2;
    const blockCx = -halfW + blockW * 0.5; // -1.5

    const groundMain = new THREE.Mesh(
      new THREE.BoxGeometry(blockW, floor1Y - groundY, d),
      whiteMat
    );
    groundMain.position.set(blockCx, (groundY + floor1Y) * 0.5, 0);
    groundMain.castShadow = true;
    groundMain.receiveShadow = true;
    g.add(groundMain);

    const floor1Main = new THREE.Mesh(
      new THREE.BoxGeometry(blockW, floor2Y - floor1Y, d),
      whiteMat
    );
    floor1Main.position.set(blockCx, (floor1Y + floor2Y) * 0.5, 0);
    floor1Main.castShadow = true;
    g.add(floor1Main);

    // Open corner veranda recess on right (+2.1 .. +5.1) for ground + 1st floor
    const openBack = new THREE.Mesh(
      new THREE.BoxGeometry(3.0, floor2Y - groundY, d - 2.8),
      innerShadeMat
    );
    openBack.position.set(halfW - 1.5, (groundY + floor2Y) * 0.5, -1.4);
    openBack.castShadow = true;
    g.add(openBack);

    // Corner + mid concrete columns supporting open veranda
    [
      [halfW - 0.24, halfD - 0.24],
      [halfW - 0.24, 0.45],
      [2.15, halfD - 0.24],
    ].forEach(([cx, cz]) => {
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, floor2Y - groundY, 0.36),
        whiteMat
      );
      col.position.set(cx, (groundY + floor2Y) * 0.5, cz);
      col.castShadow = true;
      g.add(col);
    });

    // Low concrete carport curb wall + 1st-floor steel veranda rail
    const lowWall = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.72, 0.22),
      concreteMat
    );
    lowWall.position.set(3.55, groundY + 0.36, halfD - 0.15);
    g.add(lowWall);

    addMetalRail(
      g,
      2.3,
      halfW - 0.3,
      halfD - 0.18,
      floor1Y + 0.08,
      0.92,
      'white_villa',
      0x9aa4b0
    );

    // Continuous pale blue-grey floor slabs overhanging slightly
    [floor1Y, floor2Y].forEach((sy) => {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.5, 0.2, d + 0.6),
        soffitMat
      );
      slab.position.set(0, sy, 0.16);
      slab.castShadow = true;
      g.add(slab);
    });

    // Ground window (left) + light-grey rolling shutter (center-left)
    addModernWindow(
      g,
      -3.75,
      groundY + 1.48,
      halfD + 0.02,
      1.65,
      1.38,
      2,
      'wv_brown',
      0x6b3e26,
      'dark'
    );
    addRollingShutter(
      g,
      -0.3,
      groundY,
      halfD + 0.03,
      3.1,
      2.35,
      'wv_grey',
      0x9ea9b4,
      0x7c8691
    );

    // 1st floor twin brown-framed windows
    addModernWindow(
      g,
      -3.45,
      floor1Y + 1.54,
      halfD + 0.02,
      2.05,
      1.48,
      3,
      'wv_brown',
      0x6b3e26,
      'warm'
    );
    addModernWindow(
      g,
      -0.45,
      floor1Y + 1.54,
      halfD + 0.02,
      2.05,
      1.48,
      3,
      'wv_brown',
      0x6b3e26,
      'warm'
    );

    // 2nd floor set-back penthouse room + patterned grey-white parapet frieze
    const topRoom = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.62, roofY - floor2Y, d - 2.1),
      whiteMat
    );
    topRoom.position.set(-halfW + w * 0.31 + 0.4, (floor2Y + roofY) * 0.5, -0.95);
    topRoom.castShadow = true;
    g.add(topRoom);

    const topRoof = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.62 + 0.5, 0.18, d - 1.6),
      soffitMat
    );
    topRoof.position.set(-halfW + w * 0.31 + 0.4, roofY, -0.85);
    g.add(topRoof);

    addModernWindow(
      g,
      -2.2,
      floor2Y + 1.38,
      halfD - 2.0,
      2.1,
      1.35,
      3,
      'wv_brown',
      0x6b3e26,
      'warm'
    );

    // Distinctive patterned grey-and-white parapet frieze at floor2Y terrace edge
    const friezeH = 0.68;
    const friezeBase = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.3, friezeH, 0.2),
      whiteMat
    );
    friezeBase.position.set(0, floor2Y + friezeH * 0.5, halfD + 0.32);
    g.add(friezeBase);
    for (let px = -halfW + 0.4; px <= halfW - 0.4; px += 1.05) {
      const accent = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, friezeH - 0.16, 0.24),
        greyTrimMat
      );
      accent.position.set(px, floor2Y + friezeH * 0.5, halfD + 0.32);
      g.add(accent);
    }
    addMetalRail(
      g,
      -halfW,
      halfW,
      halfD + 0.34,
      floor2Y + friezeH,
      0.48,
      'white_villa_top',
      0x9aa4b0
    );

    addPottedShrub(g, 1.15, groundY, halfD + 1.4, 0.85);

    addWaterTank(g, 2.2, roofY + 0.08, -0.9, 'blue', 0.95);
  } else {
    // Variant 1: Stepped white 3-storey suburban villa (right side of 6475203c.jpeg)
    const lowerMass = new THREE.Mesh(
      new THREE.BoxGeometry(w, floor2Y - groundY, d),
      whiteMat
    );
    lowerMass.position.set(0, (groundY + floor2Y) * 0.5, 0);
    lowerMass.castShadow = true;
    lowerMass.receiveShadow = true;
    g.add(lowerMass);

    const upperStep = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.58, roofY - floor2Y, d - 1.2),
      whiteMat
    );
    upperStep.position.set(-halfW * 0.35, (floor2Y + roofY) * 0.5, -0.5);
    upperStep.castShadow = true;
    g.add(upperStep);

    [floor1Y, floor2Y].forEach((sy) => {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.45, 0.2, d + 0.5),
        soffitMat
      );
      slab.position.set(0, sy, 0.14);
      slab.castShadow = true;
      g.add(slab);
    });

    const topRoof = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.58 + 0.45, 0.2, d - 0.8),
      soffitMat
    );
    topRoof.position.set(-halfW * 0.35, roofY, -0.45);
    g.add(topRoof);

    // Front projecting balcony on 1st floor
    const bal = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.16, 1.05),
      whiteMat
    );
    bal.position.set(0.8, floor1Y + 0.02, halfD + 0.48);
    g.add(bal);
    addMetalRail(
      g,
      -1.05,
      2.65,
      halfD + 0.95,
      floor1Y + 0.08,
      0.88,
      'villa_dark',
      0x343840,
      halfD + 0.04
    );

    // Windows across front & sides
    [-2.7, 0.6, 3.2].forEach((wx) => {
      addModernWindow(
        g,
        wx,
        groundY + 1.5,
        halfD + 0.02,
        1.65,
        1.42,
        2,
        'wv_dark',
        0x362a22,
        'dark'
      );
      addModernWindow(
        g,
        wx,
        floor1Y + 1.48,
        halfD + 0.02,
        1.65,
        1.42,
        2,
        'wv_dark',
        0x362a22,
        'warm'
      );
    });
    addModernWindow(
      g,
      -1.8,
      floor2Y + 1.38,
      halfD - 1.1,
      1.85,
      1.32,
      2,
      'wv_dark',
      0x362a22,
      'warm'
    );

    // Perimeter stone dwarf wall + open dark wrought-iron picket fence & gate piers
    for (let px = -halfW; px <= halfW; px += 3.2) {
      const pier = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 1.55, 0.4),
        stoneMat
      );
      pier.position.set(px, groundY + 0.77, halfD + 1.45);
      g.add(pier);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 0.48), soffitMat);
      cap.position.set(px, groundY + 1.56, halfD + 1.45);
      g.add(cap);
    }
    const fenceBase = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.2, 0.34, 0.18),
      stoneMat
    );
    fenceBase.position.set(0, groundY + 0.17, halfD + 1.45);
    g.add(fenceBase);
    addMetalRail(
      g,
      -halfW + 0.22,
      halfW - 0.22,
      halfD + 1.45,
      groundY + 0.34,
      0.86,
      'villa_fence',
      0x2d3138
    );
    addPottedShrub(g, 0.85, floor1Y + 0.08, halfD + 0.55, 0.72);

    addWaterTank(g, 2.2, floor2Y + 0.14, -0.5, 'green', 0.92);
    addWaterTank(g, -2.5, roofY + 0.12, -0.6, 'black', 0.95);
    addWaterTank(g, -1.1, roofY + 0.12, -0.6, 'black', 0.92);
  }

  // Side & rear windows on both variants
  [groundY + 1.48, floor1Y + 1.48].forEach((wy) => {
    addModernWindow(
      g,
      -halfW - 0.02,
      wy,
      -0.8,
      1.55,
      1.36,
      2,
      'wv_brown',
      0x6b3e26,
      'dark',
      -Math.PI / 2
    );
    addModernWindow(
      g,
      halfW + 0.02,
      wy,
      -1.1,
      1.55,
      1.36,
      2,
      'wv_brown',
      0x6b3e26,
      'dark',
      Math.PI / 2
    );
    addModernWindow(
      g,
      -2.2,
      wy,
      -halfD - 0.02,
      1.7,
      1.36,
      2,
      'wv_brown',
      0x6b3e26,
      'dark',
      Math.PI
    );
    addModernWindow(
      g,
      2.2,
      wy,
      -halfD - 0.02,
      1.7,
      1.36,
      2,
      'wv_brown',
      0x6b3e26,
      'dark',
      Math.PI
    );
  });

  return mergeGroupByMaterial(g);
}

/**
 * 3-Storey Salmon-Pink Nepali Standalone House visible across the green vegetable fields
 * in 213548 & 213615.
 */
export function createKatunjeSalmonHouse(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const w = 9.0;
  const d = 6.6;
  const halfW = w * 0.5;
  const halfD = d * 0.5;
  const groundY = 0.18;
  const floorH = 2.9;
  const floors = 3;
  const roofY = groundY + floors * floorH;

  const stoneMat = getTexLandmarkMat(textures, 'stone_wall', {
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const salmonMat = getLandmarkMat('katunje_salmon_plaster', {
    color: 0xd98d82,
    roughness: 0.85,
  });
  const whiteTrimMat = getLandmarkMat('katunje_white_plaster', {
    color: 0xf4f1ea,
    roughness: 0.82,
  });

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 1.3, 7.6, d + 2.2),
    stoneMat
  );
  plinth.position.set(0, -3.82, 0.35);
  plinth.receiveShadow = true;
  g.add(plinth);

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, roofY - groundY, d),
    salmonMat
  );
  body.position.set(0, (groundY + roofY) * 0.5, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  for (let f = 1; f <= floors; f++) {
    const sy = groundY + f * floorH;
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.45, 0.18, d + 0.45),
      whiteTrimMat
    );
    slab.position.set(0, sy, 0);
    slab.castShadow = true;
    g.add(slab);
  }

  for (let f = 0; f < floors; f++) {
    const fy = groundY + f * floorH;
    [-2.55, 0, 2.55].forEach((wx) => {
      addModernWindow(
        g,
        wx,
        fy + 1.48,
        halfD + 0.02,
        1.55,
        1.26,
        2,
        'salmon_wht',
        0xf3f1ed,
        f === 0 ? 'dark' : 'warm'
      );
      addModernWindow(
        g,
        wx,
        fy + 1.48,
        -halfD - 0.02,
        1.55,
        1.26,
        2,
        'salmon_wht',
        0xf3f1ed,
        'dark',
        Math.PI
      );
    });
    [-1.25, 1.25].forEach((wz) => {
      addModernWindow(
        g,
        -halfW - 0.02,
        fy + 1.48,
        wz,
        1.45,
        1.26,
        2,
        'salmon_wht',
        0xf3f1ed,
        'dark',
        -Math.PI / 2
      );
      addModernWindow(
        g,
        halfW + 0.02,
        fy + 1.48,
        wz,
        1.45,
        1.26,
        2,
        'salmon_wht',
        0xf3f1ed,
        'dark',
        Math.PI / 2
      );
    });
  }

  // Parapet wall + top rail + black water tank
  const parH = 0.65;
  const fPar = new THREE.Mesh(new THREE.BoxGeometry(w, parH, 0.18), salmonMat);
  fPar.position.set(0, roofY + parH * 0.5, halfD - 0.09);
  g.add(fPar);
  const bPar = new THREE.Mesh(new THREE.BoxGeometry(w, parH, 0.18), salmonMat);
  bPar.position.set(0, roofY + parH * 0.5, -halfD + 0.09);
  g.add(bPar);
  addMetalRail(
    g,
    -halfW + 0.1,
    halfW - 0.1,
    halfD - 0.09,
    roofY + parH,
    0.4,
    'salmon_rail',
    0x7e8792
  );
  addWaterTank(g, 1.8, roofY + 0.08, -0.6, 'black', 1.0);

  return mergeGroupByMaterial(g);
}

/**
 * Katunje Roadside Agricultural Plot & Tin Shed:
 * - variant 0: Blue-roofed roadside tin workshop stall + green vegetable beds + corrugated tin road fence
 *   (matches bottom-center of 6475203c.jpeg and left foreground of 213540).
 * - variant 1: Green vegetable garden terraces + arched white polytunnel greenhouse + corrugated tin road fence
 *   (matches 213529, 213548, 213615 left side + top-right of 6475203c.jpeg).
 */
export function createKatunjeFarmPlot(
  textures: ProceduralTextureSet,
  variant = 0
): THREE.Group {
  const g = new THREE.Group();
  const hasBlueShed = variant % 2 === 0;
  const w = 13.8;
  const d = 10.2;
  const halfW = w * 0.5;
  const halfD = d * 0.5;

  const soilMat = getLandmarkMat('katunje_farm_soil', {
    color: 0x5c4732,
    roughness: 0.96,
  });
  const stoneBorderMat = getTexLandmarkMat(textures, 'stone_wall', {
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const grassEdgeMat = getLandmarkMat('katunje_farm_earth', {
    color: 0x7b7546,
    roughness: 0.95,
  });
  const cropBrightMat = getLandmarkMat('katunje_crop_bright', {
    color: 0x62a832,
    roughness: 0.78,
    flatShading: true,
  });
  const cropDeepMat = getLandmarkMat('katunje_crop_deep', {
    color: 0x3e7d24,
    roughness: 0.82,
    flatShading: true,
  });
  const tinMat = getLandmarkMat('katunje_tin_sheet', {
    color: 0xa4adb7,
    roughness: 0.55,
    metalness: 0.42,
  });
  const tinRibMat = getLandmarkMat('katunje_tin_rib', {
    color: 0x78828d,
    roughness: 0.58,
    metalness: 0.45,
  });
  const rustTinMat = getLandmarkMat('katunje_rust_tin', {
    color: 0x8d634f,
    roughness: 0.72,
    metalness: 0.28,
  });
  const postMat = getLandmarkMat('katunje_fence_post', {
    color: 0x564334,
    roughness: 0.88,
  });
  const blueRoofMat = getLandmarkMat('katunje_shed_blue_roof', {
    color: 0x168fe0,
    roughness: 0.48,
    metalness: 0.25,
  });
  const redCapMat = getLandmarkMat('katunje_shed_red_cap', {
    color: 0xd93b2b,
    roughness: 0.56,
  });
  const shedWallMat = getLandmarkMat('katunje_shed_wall', {
    color: 0xdbe3e6,
    roughness: 0.8,
  });
  const tunnelMat = getLandmarkMat('katunje_polytunnel', {
    color: 0xebf2f7,
    roughness: 0.42,
    metalness: 0.05,
  });

  // Recessed earth foundation + stone retaining curb flush with pad so edges never float as green slabs
  const terraceBase = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.3, 5.2, d - 0.3),
    grassEdgeMat
  );
  terraceBase.position.set(0, -2.66, 0);
  terraceBase.receiveShadow = true;
  g.add(terraceBase);

  const frontRetainingCurb = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.2, 0.48, 0.28),
    stoneBorderMat
  );
  frontRetainingCurb.position.set(0, -0.14, halfD - 0.14);
  frontRetainingCurb.receiveShadow = true;
  g.add(frontRetainingCurb);

  // Continuous corrugated metal fence along the road-facing front (+halfD) with vertical CGI ribs
  const fenceZ = halfD - 0.25;
  const panelCount = 6;
  const panelW = (w - 0.8) / panelCount;
  for (let i = 0; i < panelCount; i++) {
    // Leave one narrow entry path gap on variant 0
    if (hasBlueShed && i === 1) continue;
    const px = -halfW + 0.4 + (i + 0.5) * panelW;
    const mat = i === 4 ? rustTinMat : tinMat;
    const sheet = new THREE.Mesh(
      new THREE.BoxGeometry(panelW - 0.04, 1.05, 0.05),
      mat
    );
    sheet.position.set(px, 0.52, fenceZ);
    sheet.castShadow = true;
    sheet.receiveShadow = true;
    g.add(sheet);

    // Corrugated vertical ribs across each metal sheet
    for (let r = -1; r <= 1; r++) {
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 1.02, 0.085),
        tinRibMat
      );
      rib.position.set(px + r * (panelW * 0.26), 0.52, fenceZ);
      g.add(rib);
    }

    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 1.24, 0.09),
      postMat
    );
    post.position.set(px - panelW * 0.48, 0.62, fenceZ - 0.04);
    g.add(post);
  }
  const endPost = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 1.24, 0.09),
    postMat
  );
  endPost.position.set(halfW - 0.42, 0.62, fenceZ - 0.04);
  g.add(endPost);

  // Soil beds + leafy crop clusters
  const addCropBed = (bx: number, bz: number, bw: number, bd: number, rows: number) => {
    const bed = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.14, bd), soilMat);
    bed.position.set(bx, 0.08, bz);
    bed.receiveShadow = true;
    g.add(bed);

    const cols = Math.max(3, Math.round(bw / 1.05));
    for (let r = 0; r < rows; r++) {
      const rz = bz - bd * 0.36 + (rows > 1 ? (r / (rows - 1)) * (bd * 0.72) : 0);
      for (let c = 0; c < cols; c++) {
        const cx = bx - bw * 0.42 + (c / (cols - 1)) * (bw * 0.84);
        const plantMat = (r + c) % 2 === 0 ? cropBrightMat : cropDeepMat;
        const size = 0.36 + ((r * 3 + c) % 3) * 0.08;
        const bush = new THREE.Mesh(
          new THREE.DodecahedronGeometry(size, 0),
          plantMat
        );
        bush.position.set(cx, 0.34, rz);
        bush.scale.set(1.15, 0.95, 1.15);
        bush.castShadow = true;
        g.add(bush);
      }
    }
  };

  if (hasBlueShed) {
    // Blue-roofed roadside tin shed (left half) + vegetable beds (right half)
    const shedW = 5.4;
    const shedD = 4.6;
    const sx = -halfW + 3.2;
    const sz = halfD - 2.9;

    const concretePad = new THREE.Mesh(
      new THREE.BoxGeometry(shedW + 0.6, 0.14, shedD + 0.9),
      getLandmarkMat('katunje_concrete', { color: 0xa6a29c, roughness: 0.9 })
    );
    concretePad.position.set(sx, 0.07, sz + 0.2);
    concretePad.receiveShadow = true;
    g.add(concretePad);

    const shedBody = new THREE.Mesh(
      new THREE.BoxGeometry(shedW, 2.35, shedD),
      shedWallMat
    );
    shedBody.position.set(sx, 1.24, sz);
    shedBody.castShadow = true;
    shedBody.receiveShadow = true;
    g.add(shedBody);

    // Dual-slope bright blue pitched corrugated roof + red ridge cap
    const slopeW = shedW * 0.56;
    [-1, 1].forEach((side) => {
      const roofSlope = new THREE.Mesh(
        new THREE.BoxGeometry(slopeW, 0.1, shedD + 0.7),
        blueRoofMat
      );
      roofSlope.position.set(sx + side * (slopeW * 0.44), 2.74, sz + 0.1);
      roofSlope.rotation.z = -side * 0.28;
      roofSlope.castShadow = true;
      g.add(roofSlope);
    });

    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.14, shedD + 0.74),
      redCapMat
    );
    ridge.position.set(sx, 3.16, sz + 0.1);
    g.add(ridge);

    // Front open awning posts + counter window
    [-shedW * 0.44, shedW * 0.44].forEach((px) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 0.1), postMat);
      col.position.set(sx + px, 1.2, sz + shedD * 0.5 + 0.24);
      g.add(col);
    });
    addModernWindow(
      g,
      sx,
      1.48,
      sz + shedD * 0.5 + 0.03,
      2.2,
      1.15,
      2,
      'shed_win',
      0x3a424d,
      'dark'
    );

    // Crop plots filling the rest of the parcel
    addCropBed(2.8, 1.6, 5.8, 3.6, 3);
    addCropBed(0.2, -2.8, 11.2, 3.2, 3);
  } else {
    // Variant 1: Arched polytunnel greenhouse + lush tiered vegetable beds
    const tunnelW = 3.8;
    const tunnelL = 6.2;
    const tx = -halfW + 2.8;
    const tz = -1.1;

    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(
        tunnelW * 0.5,
        tunnelW * 0.5,
        tunnelL,
        12,
        1,
        false,
        0,
        Math.PI
      ),
      tunnelMat
    );
    arch.rotation.z = Math.PI * 0.5;
    arch.rotation.y = Math.PI * 0.5;
    arch.position.set(tx, 0.15, tz);
    arch.scale.set(1.0, 1.0, 1.15);
    arch.castShadow = true;
    g.add(arch);

    const tunnelBase = new THREE.Mesh(
      new THREE.BoxGeometry(tunnelW + 0.2, 0.22, tunnelL),
      soilMat
    );
    tunnelBase.position.set(tx, 0.11, tz);
    g.add(tunnelBase);

    // Dense vegetable rows in front & right of polytunnel
    addCropBed(2.4, 1.8, 7.2, 3.6, 3);
    addCropBed(2.4, -2.5, 7.2, 3.4, 3);
    addCropBed(-halfW + 2.8, 2.8, 4.4, 2.2, 2);
  }

  // Keep reference to textures for material key uniqueness if needed
  void textures;
  return mergeGroupByMaterial(g);
}

/**
 * Standalone blue-roofed, red-ridge-capped roadside tin shed from Katunje (-lat side),
 * matching the clean isolated shed placement without soil beds or corrugated fence.
 */
export function createKatunjeBlueShed(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const shedW = 5.4;
  const shedD = 4.6;

  const concreteMat = getLandmarkMat('katunje_concrete', {
    color: 0xa6a29c,
    roughness: 0.9,
  });
  const plinthMat = getTexLandmarkMat(textures, 'stone_wall', {
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const shedWallMat = getLandmarkMat('katunje_shed_wall', {
    color: 0xdbe3e6,
    roughness: 0.8,
  });
  const blueRoofMat = getLandmarkMat('katunje_shed_blue_roof', {
    color: 0x3293e0,
    roughness: 0.48,
    metalness: 0.25,
  });
  const redCapMat = getLandmarkMat('katunje_shed_red_cap', {
    color: 0xd93b2b,
    roughness: 0.56,
  });
  const postMat = getLandmarkMat('katunje_fence_post', {
    color: 0x48433e,
    roughness: 0.85,
  });

  // Recessed foundation plinth so shed sits flush without floating on roadside slope
  const foundationSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(shedW + 0.4, 2.8, shedD + 0.5),
    plinthMat
  );
  foundationSkirt.position.set(0, -1.42, 0.1);
  foundationSkirt.receiveShadow = true;
  g.add(foundationSkirt);

  const concretePad = new THREE.Mesh(
    new THREE.BoxGeometry(shedW + 0.6, 0.14, shedD + 0.8),
    concreteMat
  );
  concretePad.position.set(0, 0.07, 0.15);
  concretePad.receiveShadow = true;
  g.add(concretePad);

  const shedBody = new THREE.Mesh(
    new THREE.BoxGeometry(shedW, 2.35, shedD),
    shedWallMat
  );
  shedBody.position.set(0, 1.24, 0);
  shedBody.castShadow = true;
  shedBody.receiveShadow = true;
  g.add(shedBody);

  // Dual-slope bright blue pitched corrugated roof + red ridge cap
  const slopeW = shedW * 0.56;
  [-1, 1].forEach((side) => {
    const roofSlope = new THREE.Mesh(
      new THREE.BoxGeometry(slopeW, 0.1, shedD + 0.7),
      blueRoofMat
    );
    roofSlope.position.set(side * (slopeW * 0.44), 2.74, 0.1);
    roofSlope.rotation.z = -side * 0.28;
    roofSlope.castShadow = true;
    g.add(roofSlope);
  });

  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.14, shedD + 0.74),
    redCapMat
  );
  ridge.position.set(0, 3.16, 0.1);
  g.add(ridge);

  // Front open awning posts + counter window facing the road (+Z)
  [-shedW * 0.44, shedW * 0.44].forEach((px) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 0.1), postMat);
    col.position.set(px, 1.2, shedD * 0.5 + 0.24);
    g.add(col);
  });
  addModernWindow(
    g,
    0,
    1.48,
    shedD * 0.5 + 0.03,
    2.2,
    1.15,
    2,
    'shed_win',
    0x3a424d,
    'dark'
  );

  return mergeGroupByMaterial(g);
}
