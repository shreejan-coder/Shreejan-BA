import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

const FUTURA_STACK = 'Futura, "Century Gothic", "Avenir Next", sans-serif';

export interface NepalPlateTexturePair {
  front: THREE.CanvasTexture;
  rear: THREE.CanvasTexture;
  dispose: () => void;
}

function drawSmallNepalFlag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const star = (cx: number, cy: number, outerR: number, innerR: number, rays: number) => {
    ctx.beginPath();
    for (let i = 0; i < rays * 2; i++) {
      const ang = (i * Math.PI) / rays - Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      const px = cx + Math.cos(ang) * r;
      const py = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  };

  // Blue outer pennant border
  ctx.fillStyle = '#003893';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y + h * 0.46);
  ctx.lineTo(x + w * 0.42, y + h * 0.46);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();

  // Crimson inner pennant field
  ctx.fillStyle = '#dc143c';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.12, y + h * 0.12);
  ctx.lineTo(x + w * 0.78, y + h * 0.41);
  ctx.lineTo(x + w * 0.28, y + h * 0.41);
  ctx.lineTo(x + w * 0.82, y + h * 0.92);
  ctx.lineTo(x + w * 0.12, y + h * 0.92);
  ctx.closePath();
  ctx.fill();

  // Upper moon & lower sun
  ctx.fillStyle = '#ffffff';
  star(x + w * 0.34, y + h * 0.33, w * 0.14, w * 0.06, 8);
  star(x + w * 0.35, y + h * 0.72, w * 0.18, w * 0.1, 12);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function renderNepalPlateCanvas(
  plateCode: string,
  layout: 'front' | 'rear'
): HTMLCanvasElement {
  const isRear = layout === 'rear';
  const w = isRear ? 400 : 512;
  const h = isRear ? 150 : 128;
  const [c, ctx] = makeCanvas(w, h);

  // Dark outer backing + metallic silver-white face
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, w, h);

  drawRoundedRectPath(ctx, 4, 4, w - 8, h - 8, isRear ? 10 : 10);
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#eef2f7');
  bg.addColorStop(0.45, '#f8fafc');
  bg.addColorStop(1, '#dce3ee');
  ctx.fillStyle = bg;
  ctx.fill();

  // Crimson red embossed outer border
  drawRoundedRectPath(ctx, 7, 7, w - 14, h - 14, isRear ? 8 : 8);
  ctx.strokeStyle = '#e60012';
  ctx.lineWidth = isRear ? 5 : 5;
  ctx.stroke();

  // Subtle holographic tick dashes along red border (matches Nepal embossed plates)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 10]);
  drawRoundedRectPath(ctx, 7, 7, w - 14, h - 14, isRear ? 8 : 8);
  ctx.stroke();
  ctx.setLineDash([]);

  // Left vertical security strip: Nepal Flag -> "NEP" -> small blue hologram square
  const stripX = isRear ? 22 : 20;
  const flagW = isRear ? 28 : 28;
  const flagH = isRear ? 36 : 38;
  const flagY = isRear ? 18 : 16;
  drawSmallNepalFlag(ctx, stripX, flagY, flagW, flagH);

  ctx.fillStyle = '#0f172a';
  ctx.font = `900 ${isRear ? 14 : 14}px ${FUTURA_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('NEP', stripX + flagW * 0.5, flagY + flagH + (isRear ? 14 : 14));

  const holoSize = isRear ? 22 : 22;
  const holoX = stripX + (flagW - holoSize) * 0.5;
  const holoY = flagY + flagH + (isRear ? 27 : 26);
  const holoGrad = ctx.createLinearGradient(holoX, holoY, holoX + holoSize, holoY + holoSize);
  holoGrad.addColorStop(0, '#38bdf8');
  holoGrad.addColorStop(0.5, '#1d4ed8');
  holoGrad.addColorStop(1, '#60a5fa');
  ctx.fillStyle = holoGrad;
  ctx.fillRect(holoX, holoY, holoSize, holoSize);
  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = 1;
  ctx.strokeRect(holoX, holoY, holoSize, holoSize);

  // Split registration code cleanly into letter block + digits block
  const parts = plateCode.trim().split(/\s+/);
  const topCode = parts.length >= 2 ? parts.slice(0, parts.length - 1).join(' ') : plateCode;
  const numCode = parts.length >= 2 ? parts[parts.length - 1] : '';

  // Top-center vivid red "STATE-1"
  const regCenterX = (w + stripX + flagW) * 0.52;
  ctx.fillStyle = '#e60012';
  ctx.font = `900 ${isRear ? 18 : 20}px ${FUTURA_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STATE-1', regCenterX, isRear ? 24 : 24);

  // Bold embossed vivid red registration letters/digits with deep crimson stroke so numbers pop red
  ctx.shadowColor = 'rgba(80, 0, 8, 0.28)';
  ctx.shadowBlur = 1.5;
  ctx.shadowOffsetX = 1;
  ctx.shadowOffsetY = 1.5;
  ctx.fillStyle = '#f00014';
  ctx.strokeStyle = '#a8000c';
  ctx.lineWidth = isRear ? 2.4 : 2.6;
  ctx.lineJoin = 'round';

  if (isRear) {
    ctx.font = `900 46px ${FUTURA_STACK}`;
    ctx.strokeText(topCode, regCenterX, 62, w - 102);
    ctx.fillText(topCode, regCenterX, 62, w - 102);
    if (numCode) {
      ctx.font = `900 50px ${FUTURA_STACK}`;
      ctx.strokeText(numCode, regCenterX, 112, w - 102);
      ctx.fillText(numCode, regCenterX, 112, w - 102);
    }
  } else {
    const singleLine = numCode ? `${topCode} ${numCode}` : topCode;
    ctx.font = `900 66px ${FUTURA_STACK}`;
    ctx.strokeText(singleLine, regCenterX, 80, w - 88);
    ctx.fillText(singleLine, regCenterX, 80, w - 88);
  }
  ctx.shadowColor = 'transparent';

  // Micro serial tag bottom-right
  ctx.fillStyle = '#475569';
  ctx.font = `700 8px ${FUTURA_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText('0021402', w - 16, h - 14);

  return c;
}

export function createNepalPlateTextures(
  plateCode: string,
  maxAnisotropy = 4
): NepalPlateTexturePair {
  const ani = Math.max(1, Math.min(8, maxAnisotropy));
  const front = finalizeTexture(renderNepalPlateCanvas(plateCode, 'front'), ani, 1, 1);
  front.wrapS = THREE.ClampToEdgeWrapping;
  front.wrapT = THREE.ClampToEdgeWrapping;

  const rear = finalizeTexture(renderNepalPlateCanvas(plateCode, 'rear'), ani, 1, 1);
  rear.wrapS = THREE.ClampToEdgeWrapping;
  rear.wrapT = THREE.ClampToEdgeWrapping;

  return {
    front,
    rear,
    dispose: () => {
      front.dispose();
      rear.dispose();
    },
  };
}

export interface ProceduralTextureSet {
  dryPavement: THREE.CanvasTexture;
  wetPavement: THREE.CanvasTexture;
  gravelRoad: THREE.CanvasTexture;
  mudShoulder: THREE.CanvasTexture;
  bridgeDeck: THREE.CanvasTexture;
  stoneWall: THREE.CanvasTexture;
  garageSign: THREE.CanvasTexture;
  teaShopSign: THREE.CanvasTexture;
  licensePlate: THREE.CanvasTexture;
  doorNumber: THREE.CanvasTexture;
  bollardStripe: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dustPuff: THREE.CanvasTexture;
  tireTrack: THREE.CanvasTexture;
  slateRoof: THREE.CanvasTexture;
  rustyRoof: THREE.CanvasTexture;
  dandagaunBoard: THREE.CanvasTexture;
  pakhobariBoard: THREE.CanvasTexture;
  hawakholaBoard: THREE.CanvasTexture;
  dandagaunGateBanner: THREE.CanvasTexture;
  rallyStartBanner: THREE.CanvasTexture;
  nepalFlag: THREE.CanvasTexture;
  terrainGround: THREE.CanvasTexture;
  riverWater: THREE.CanvasTexture;
  truenoBadge: THREE.CanvasTexture;
  skyCloudLayer: THREE.CanvasTexture;
  moonSurface: THREE.CanvasTexture;
  streetLightPool: THREE.CanvasTexture;
  finishBanner: THREE.CanvasTexture;
  finishRoadStrip: THREE.CanvasTexture;
  shrijanShopSign: THREE.CanvasTexture;
  shrijanGoldGlass: THREE.CanvasTexture;
  shrijanUpperGlass: THREE.CanvasTexture;
  shrijanShopShelf: THREE.CanvasTexture;
  shrijanShopCounter: THREE.CanvasTexture;
  shrijanBalconyLattice: THREE.CanvasTexture;
  // Enhanced PBR normal & roughness maps + cinematic botanical/effect sprites
  dryPavementNormal: THREE.CanvasTexture;
  dryPavementRoughness: THREE.CanvasTexture;
  wetPavementNormal: THREE.CanvasTexture;
  wetPavementRoughness: THREE.CanvasTexture;
  gravelNormal: THREE.CanvasTexture;
  gravelRoughness: THREE.CanvasTexture;
  stoneWallNormal: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  snowPavement: THREE.CanvasTexture;
  snowWetPavement: THREE.CanvasTexture;
  snowGravel: THREE.CanvasTexture;
  snowBridgeDeck: THREE.CanvasTexture;
  snowShoulder: THREE.CanvasTexture;
  snowTerrainMask: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  grassTuftCard: THREE.CanvasTexture;
  wildflowerCard: THREE.CanvasTexture;
  fernCard: THREE.CanvasTexture;
  headlightPool: THREE.CanvasTexture;
  // Painterly anime tree foliage cards & bark
  broadleafLeafCard: THREE.CanvasTexture;
  blossomLeafCard: THREE.CanvasTexture;
  rhodoLeafCard: THREE.CanvasTexture;
  pineNeedleCard: THREE.CanvasTexture;
  barkTexture: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const ani = Math.max(1, Math.min(8, maxAnisotropy));

  // Helper: deterministic hash for seamless aggregate grain & stone micro-relief
  const hash2 = (x: number, y: number, seed: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  // Helper: convert a scalar height canvas into a clean linear tangent-space normal map
  const buildNormalFromHeight = (
    heightCanvas: HTMLCanvasElement,
    strength: number,
    repeatX = 1,
    repeatY = 1
  ): THREE.CanvasTexture => {
    const w = heightCanvas.width;
    const h = heightCanvas.height;
    const srcCtx = heightCanvas.getContext('2d')!;
    const src = srcCtx.getImageData(0, 0, w, h).data;
    const [nC, nCtx] = makeCanvas(w, h);
    const out = nCtx.createImageData(w, h);
    const d = out.data;
    const sampleH = (px: number, py: number) => {
      const wx = ((px % w) + w) % w;
      const wy = ((py % h) + h) % h;
      return src[(wy * w + wx) * 4] / 255;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (sampleH(x + 1, y) - sampleH(x - 1, y)) * strength;
        const dy = (sampleH(x, y + 1) - sampleH(x, y - 1)) * strength;
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        const i = (y * w + x) * 4;
        d[i] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        d[i + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
        d[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        d[i + 3] = 255;
      }
    }
    nCtx.putImageData(out, 0, 0);
    return finalizeTexture(nC, ani, repeatX, repeatY, false);
  };

  // 1. Dry Pavement (512x512 true matte #62666B anime asphalt with fine aggregate, repaired patches, cracks & weathered edge wear)
  const roadRes = 512;
  const [dryC, dryCtx] = makeCanvas(roadRes, roadRes);
  const [dryH, dryHCtx] = makeCanvas(256, 256);
  const [dryR, dryRCtx] = makeCanvas(256, 256);

  const dryBaseGrad = dryCtx.createLinearGradient(0, 0, roadRes, 0);
  dryBaseGrad.addColorStop(0, '#8f7f67');     // dusty gravel verge bleed
  dryBaseGrad.addColorStop(0.032, '#5e5f61'); // worn dusty shoulder asphalt
  dryBaseGrad.addColorStop(0.12, '#606469');
  dryBaseGrad.addColorStop(0.5, '#64686d');   // balanced neutral #62666B anime asphalt
  dryBaseGrad.addColorStop(0.88, '#606469');
  dryBaseGrad.addColorStop(0.968, '#5e5f61');
  dryBaseGrad.addColorStop(1, '#8f7f67');
  dryCtx.fillStyle = dryBaseGrad;
  dryCtx.fillRect(0, 0, roadRes, roadRes);

  dryHCtx.fillStyle = '#808080';
  dryHCtx.fillRect(0, 0, 256, 256);
  // Strictly matte roughness map floor (#ededed..#fafafa -> 0.93..0.98) eliminating plastic specular glare!
  dryRCtx.fillStyle = '#f5f5f5';
  dryRCtx.fillRect(0, 0, 256, 256);

  // Broad organic asphalt batch tonal patches (breaks tiling repetition)
  for (let p = 0; p < 16; p++) {
    const px = 48 + hash2(p, 1, 17) * (roadRes - 96);
    const py = hash2(p, 2, 17) * roadRes;
    const pw = 54 + hash2(p, 3, 17) * 86;
    const ph = 42 + hash2(p, 4, 17) * 90;
    const isRepair = p % 5 === 0;
    dryCtx.fillStyle = isRepair
      ? 'rgba(72,76,82,0.22)'
      : p % 2 === 0
        ? 'rgba(130,132,138,0.08)'
        : 'rgba(54,56,62,0.10)';
    dryCtx.fillRect(px - pw * 0.5, py - ph * 0.5, pw, ph);
    if (isRepair) {
      dryCtx.strokeStyle = 'rgba(34,34,38,0.22)';
      dryCtx.lineWidth = 1.2;
      dryCtx.strokeRect(px - pw * 0.5, py - ph * 0.5, pw, ph);
    }
  }

  // Fine mineral aggregate stone speckle + crisp height relief
  for (let i = 0; i < 6500; i++) {
    const x = hash2(i, 4, 23) * roadRes;
    const y = hash2(i, 5, 23) * roadRes;
    const tone = hash2(i, 6, 23);
    const sz = i % 9 === 0 ? 2.0 + hash2(i, 7, 23) * 1.8 : 1.0 + hash2(i, 7, 23) * 1.4;
    dryCtx.fillStyle =
      tone > 0.62
        ? 'rgba(186,188,192,0.14)'
        : tone > 0.30
          ? 'rgba(58,60,64,0.14)'
          : 'rgba(36,38,42,0.20)';
    dryCtx.fillRect(x, y, sz, sz * 0.85);
    const hx = (x * 0.5) | 0;
    const hy = (y * 0.5) | 0;
    dryHCtx.fillStyle = tone > 0.5 ? 'rgba(178,178,178,0.38)' : 'rgba(78,78,78,0.38)';
    dryHCtx.fillRect(hx, hy, 1.5, 1.5);
  }

  // Subtle weathered tar seam cracks concentrated toward edges & shoulders
  dryCtx.strokeStyle = 'rgba(36,36,40,0.28)';
  dryCtx.lineWidth = 1.25;
  for (let c = 0; c < 9; c++) {
    const nearEdge = c < 6;
    const cx = nearEdge
      ? (c % 2 === 0 ? 28 + hash2(c, 1, 29) * 62 : roadRes - 90 + hash2(c, 1, 29) * 62)
      : 100 + hash2(c, 1, 29) * (roadRes - 200);
    let cy = hash2(c, 2, 29) * roadRes;
    dryCtx.beginPath();
    dryCtx.moveTo(cx, cy);
    for (let s = 1; s <= 5; s++) {
      cy += 18 + hash2(c, s + 3, 29) * 20;
      dryCtx.lineTo(cx + (hash2(c, s + 9, 29) - 0.5) * 16, cy % roadRes);
    }
    dryCtx.stroke();
  }

  // Subtle rubber accumulation along driving lanes (stays fully matte!)
  for (const laneX of [158, 354]) {
    const laneGrad = dryCtx.createLinearGradient(laneX - 56, 0, laneX + 56, 0);
    laneGrad.addColorStop(0, 'rgba(40,42,46,0)');
    laneGrad.addColorStop(0.5, 'rgba(42,44,48,0.16)');
    laneGrad.addColorStop(1, 'rgba(40,42,46,0)');
    dryCtx.fillStyle = laneGrad;
    dryCtx.fillRect(laneX - 56, 0, 112, roadRes);

    // Keep worn lane roughness very high (0.89+) so sunlight never creates plastic white streaks
    const lrGrad = dryRCtx.createLinearGradient((laneX - 48) * 0.5, 0, (laneX + 48) * 0.5, 0);
    lrGrad.addColorStop(0, 'rgba(244,244,244,0)');
    lrGrad.addColorStop(0.5, 'rgba(228,228,228,0.65)');
    lrGrad.addColorStop(1, 'rgba(244,244,244,0)');
    dryRCtx.fillStyle = lrGrad;
    dryRCtx.fillRect((laneX - 48) * 0.5, 0, 48, 256);
  }

  // Irregular roadside dirt/dust accumulation & small shoulder gravel deposits
  for (let y = 0; y < roadRes; y += 6) {
    const nL = 22 + hash2(y, 1, 31) * 26;
    const nR = 22 + hash2(y, 2, 31) * 26;
    const leftDust = dryCtx.createLinearGradient(0, y, nL, y);
    leftDust.addColorStop(0, 'rgba(168,146,114,0.62)');
    leftDust.addColorStop(0.55, 'rgba(148,130,102,0.22)');
    leftDust.addColorStop(1, 'rgba(148,130,102,0)');
    dryCtx.fillStyle = leftDust;
    dryCtx.fillRect(0, y, nL, 6);

    const rightDust = dryCtx.createLinearGradient(roadRes, y, roadRes - nR, y);
    rightDust.addColorStop(0, 'rgba(168,146,114,0.62)');
    rightDust.addColorStop(0.55, 'rgba(148,130,102,0.22)');
    rightDust.addColorStop(1, 'rgba(148,130,102,0)');
    dryCtx.fillStyle = rightDust;
    dryCtx.fillRect(roadRes - nR, y, nR, 6);
  }

  // Slightly weathered white outer edge stripes & warm muted double-yellow center dashes
  dryCtx.fillStyle = 'rgba(232,230,224,0.82)';
  dryCtx.fillRect(24, 0, 10, roadRes);
  dryCtx.fillRect(roadRes - 34, 0, 10, roadRes);
  for (let i = 0; i < 160; i++) {
    const wy = hash2(i, 3, 41) * roadRes;
    dryCtx.fillStyle = 'rgba(98,102,107,0.34)';
    dryCtx.fillRect(hash2(i, 4, 41) < 0.5 ? 23 : roadRes - 35, wy, 12, 3 + hash2(i, 5, 41) * 6);
  }
  dryCtx.fillStyle = 'rgba(236,198,86,0.84)';
  dryCtx.fillRect(roadRes * 0.5 - 6.5, 16, 4.5, 212);
  dryCtx.fillRect(roadRes * 0.5 + 2.0, 16, 4.5, 212);
  dryCtx.fillRect(roadRes * 0.5 - 6.5, 272, 4.5, 212);
  dryCtx.fillRect(roadRes * 0.5 + 2.0, 272, 4.5, 212);

  const dryPavement = finalizeTexture(dryC, ani, 1, 4);
  const dryPavementNormal = buildNormalFromHeight(dryH, 0.52, 1, 4);
  const dryPavementRoughness = finalizeTexture(dryR, ani, 1, 4, false);

  // 2. Wet / Shaded Valley Pavement (512x512 textured slate asphalt — matte by default, damp only in rain!)
  const [wetC, wetCtx] = makeCanvas(roadRes, roadRes);
  const [wetH, wetHCtx] = makeCanvas(256, 256);
  const [wetR, wetRCtx] = makeCanvas(256, 256);

  const wetBaseGrad = wetCtx.createLinearGradient(0, 0, roadRes, 0);
  wetBaseGrad.addColorStop(0, '#6c6252');
  wetBaseGrad.addColorStop(0.036, '#4c5056');
  wetBaseGrad.addColorStop(0.5, '#54585f');
  wetBaseGrad.addColorStop(0.964, '#4c5056');
  wetBaseGrad.addColorStop(1, '#6c6252');
  wetCtx.fillStyle = wetBaseGrad;
  wetCtx.fillRect(0, 0, roadRes, roadRes);

  wetHCtx.fillStyle = '#808080';
  wetHCtx.fillRect(0, 0, 256, 256);
  // Keep roughness high even on wet_pavement base so dry weather never turns into glossy plastic!
  wetRCtx.fillStyle = '#e8e8e8';
  wetRCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 5400; i++) {
    const x = hash2(i, 1, 61) * roadRes;
    const y = hash2(i, 2, 61) * roadRes;
    const tone = hash2(i, 3, 61);
    const sz = 1.1 + hash2(i, 4, 61) * 1.9;
    wetCtx.fillStyle = tone > 0.55 ? 'rgba(164,168,174,0.12)' : 'rgba(24,26,30,0.16)';
    wetCtx.fillRect(x, y, sz, sz * 0.85);
    wetHCtx.fillStyle = tone > 0.5 ? 'rgba(176,176,176,0.34)' : 'rgba(82,82,82,0.34)';
    wetHCtx.fillRect((x * 0.5) | 0, (y * 0.5) | 0, 1.5, 1.5);
  }

  for (const laneX of [158, 354]) {
    const lg = wetCtx.createLinearGradient(laneX - 56, 0, laneX + 56, 0);
    lg.addColorStop(0, 'rgba(30,34,40,0)');
    lg.addColorStop(0.5, 'rgba(26,30,36,0.18)');
    lg.addColorStop(1, 'rgba(30,34,40,0)');
    wetCtx.fillStyle = lg;
    wetCtx.fillRect(laneX - 56, 0, 112, roadRes);

    const lr = wetRCtx.createLinearGradient((laneX - 48) * 0.5, 0, (laneX + 48) * 0.5, 0);
    lr.addColorStop(0, 'rgba(232,232,232,0)');
    lr.addColorStop(0.5, 'rgba(216,216,216,0.55)');
    lr.addColorStop(1, 'rgba(232,232,232,0)');
    wetRCtx.fillStyle = lr;
    wetRCtx.fillRect((laneX - 48) * 0.5, 0, 48, 256);
  }

  for (let y = 0; y < roadRes; y += 8) {
    const nL = 18 + hash2(y, 1, 67) * 20;
    const nR = 18 + hash2(y, 2, 67) * 20;
    wetCtx.fillStyle = 'rgba(126,112,88,0.28)';
    wetCtx.fillRect(0, y, nL * 0.5, 8);
    wetCtx.fillRect(roadRes - nR * 0.5, y, nR * 0.5, 8);
  }

  // Subtle elongated damp rain streaks along outer shoulders & wheel tracks (tasteful sheen, zero polka-dots)
  const dampStreaks = [
    { x: 96, y: 120, rx: 38, ry: 130 },
    { x: 416, y: 290, rx: 36, ry: 120 },
    { x: 184, y: 380, rx: 30, ry: 110 },
    { x: 332, y: 80, rx: 28, ry: 95 },
  ];
  for (let i = 0; i < dampStreaks.length; i++) {
    const pd = dampStreaks[i];
    for (const wy of [pd.y, pd.y - roadRes, pd.y + roadRes]) {
      wetCtx.save();
      wetCtx.translate(pd.x, wy);
      wetCtx.scale(1, pd.ry / pd.rx);
      const pg = wetCtx.createRadialGradient(0, 0, pd.rx * 0.1, 0, 0, pd.rx);
      pg.addColorStop(0, 'rgba(18,22,28,0.18)');
      pg.addColorStop(0.55, 'rgba(22,26,32,0.09)');
      pg.addColorStop(1, 'rgba(22,26,32,0)');
      wetCtx.fillStyle = pg;
      wetCtx.beginPath();
      wetCtx.arc(0, 0, pd.rx, 0, Math.PI * 2);
      wetCtx.fill();
      wetCtx.restore();

      wetRCtx.save();
      wetRCtx.translate(pd.x * 0.5, wy * 0.5);
      wetRCtx.scale(1, pd.ry / pd.rx);
      const pr = pd.rx * 0.5;
      const prg = wetRCtx.createRadialGradient(0, 0, pr * 0.1, 0, 0, pr);
      prg.addColorStop(0, 'rgba(108,108,108,0.48)');
      prg.addColorStop(0.6, 'rgba(148,148,148,0.28)');
      prg.addColorStop(1, 'rgba(232,232,232,0)');
      wetRCtx.fillStyle = prg;
      wetRCtx.beginPath();
      wetRCtx.arc(0, 0, pr, 0, Math.PI * 2);
      wetRCtx.fill();
      wetRCtx.restore();
    }
  }

  wetCtx.fillStyle = 'rgba(226,230,234,0.82)';
  wetCtx.fillRect(25, 0, 10, roadRes);
  wetCtx.fillRect(roadRes - 35, 0, 10, roadRes);
  wetCtx.fillStyle = 'rgba(238,198,80,0.82)';
  wetCtx.fillRect(roadRes * 0.5 - 4, 24, 8, 196);
  wetCtx.fillRect(roadRes * 0.5 - 4, 280, 8, 196);

  const wetPavement = finalizeTexture(wetC, ani, 1, 4);
  const wetPavementNormal = buildNormalFromHeight(wetH, 0.50, 1, 4);
  const wetPavementRoughness = finalizeTexture(wetR, ani, 1, 4, false);

  // 3. Gravel & Dirt Road (512x512 matte #B6A080 packed earth with pebble grit, wheel ruts, dry cracks & edge stones)
  const [gravC, gravCtx] = makeCanvas(roadRes, roadRes);
  const [gravH, gravHCtx] = makeCanvas(256, 256);
  const [gravR, gravRCtx] = makeCanvas(256, 256);

  const gravBase = gravCtx.createLinearGradient(0, 0, roadRes, 0);
  gravBase.addColorStop(0, '#8d795c');
  gravBase.addColorStop(0.14, '#a69072');
  gravBase.addColorStop(0.5, '#b6a080');   // exact user afternoon dirt palette
  gravBase.addColorStop(0.86, '#a69072');
  gravBase.addColorStop(1, '#8d795c');
  gravCtx.fillStyle = gravBase;
  gravCtx.fillRect(0, 0, roadRes, roadRes);

  gravHCtx.fillStyle = '#808080';
  gravHCtx.fillRect(0, 0, 256, 256);
  gravRCtx.fillStyle = '#fbfbfb';
  gravRCtx.fillRect(0, 0, 256, 256);

  // Subtle organic earth blotches breaking up straight horizontal uniformity
  for (let p = 0; p < 24; p++) {
    const px = hash2(p, 1, 71) * roadRes;
    const py = hash2(p, 2, 71) * roadRes;
    const r = 34 + hash2(p, 3, 71) * 58;
    const rg = gravCtx.createRadialGradient(px, py, 4, px, py, r);
    rg.addColorStop(0, p % 2 === 0 ? 'rgba(136,114,84,0.20)' : 'rgba(202,182,150,0.18)');
    rg.addColorStop(1, 'rgba(182,160,128,0)');
    gravCtx.fillStyle = rg;
    gravCtx.fillRect(px - r, py - r, r * 2, r * 2);
  }

  // Loose raised gravel ridges along outer verges & faint center crown
  for (const ridgeX of [32, 256, 480]) {
    const rw = ridgeX === 256 ? 48 : 42;
    const rg = gravCtx.createLinearGradient(ridgeX - rw, 0, ridgeX + rw, 0);
    rg.addColorStop(0, 'rgba(130,108,80,0)');
    rg.addColorStop(0.5, ridgeX === 256 ? 'rgba(206,184,150,0.26)' : 'rgba(102,84,60,0.32)');
    rg.addColorStop(1, 'rgba(130,108,80,0)');
    gravCtx.fillStyle = rg;
    gravCtx.fillRect(ridgeX - rw, 0, rw * 2, roadRes);
  }

  // Natural compacted twin tire ruts
  for (const lane of [148, 364]) {
    const rg = gravCtx.createLinearGradient(lane - 56, 0, lane + 56, 0);
    rg.addColorStop(0, 'rgba(102,84,60,0)');
    rg.addColorStop(0.5, 'rgba(92,74,52,0.36)');
    rg.addColorStop(1, 'rgba(102,84,60,0)');
    gravCtx.fillStyle = rg;
    gravCtx.fillRect(lane - 56, 0, 112, roadRes);

    const hg = gravHCtx.createLinearGradient((lane - 44) * 0.5, 0, (lane + 44) * 0.5, 0);
    hg.addColorStop(0, 'rgba(116,116,116,0)');
    hg.addColorStop(0.5, 'rgba(84,84,84,0.48)');
    hg.addColorStop(1, 'rgba(116,116,116,0)');
    gravHCtx.fillStyle = hg;
    gravHCtx.fillRect((lane - 44) * 0.5, 0, 44, 256);
  }

  // Subtle dry soil cracks near dirt shoulders
  gravCtx.strokeStyle = 'rgba(92,72,48,0.24)';
  gravCtx.lineWidth = 1.1;
  for (let c = 0; c < 10; c++) {
    let cx = c % 2 === 0 ? 18 + hash2(c, 1, 73) * 86 : roadRes - 104 + hash2(c, 1, 73) * 86;
    let cy = hash2(c, 2, 73) * roadRes;
    gravCtx.beginPath();
    gravCtx.moveTo(cx, cy);
    for (let s = 0; s < 4; s++) {
      cx += (hash2(c, s + 3, 73) - 0.5) * 20;
      cy += 14 + hash2(c, s + 7, 73) * 16;
      gravCtx.lineTo(cx, cy % roadRes);
    }
    gravCtx.stroke();
  }

  // Multi-layered fine dirt grain, crushed slate stones & edge pebbles (~5200 grains)
  for (let i = 0; i < 5200; i++) {
    const px = hash2(i, 4, 79) * roadRes;
    const py = hash2(i, 5, 79) * roadRes;
    const tone = hash2(i, 7, 79);
    const sz = i % 13 === 0 ? 2.8 + hash2(i, 8, 79) * 3.0 : 1.1 + hash2(i, 9, 79) * 1.9;
    const edgeBias = px < 84 || px > roadRes - 84 || Math.abs(px - 256) < 44;
    const alpha = edgeBias ? 0.50 : 0.30;
    if (tone > 0.72) {
      gravCtx.fillStyle = `rgba(218,202,174,${alpha})`;
    } else if (tone > 0.44) {
      gravCtx.fillStyle = `rgba(148,130,104,${alpha})`;
    } else if (tone > 0.2) {
      gravCtx.fillStyle = `rgba(116,108,96,${alpha})`;
    } else {
      gravCtx.fillStyle = `rgba(92,74,52,${alpha * 0.85})`;
    }
    gravCtx.fillRect(px, py, sz, sz * 0.72);
    gravHCtx.fillStyle =
      tone > 0.5 ? `rgba(196,196,196,${alpha * 0.85})` : `rgba(64,64,64,${alpha * 0.85})`;
    gravHCtx.fillRect(px * 0.5, py * 0.5, Math.max(1, sz * 0.5), Math.max(1, sz * 0.4));
  }
  const gravelRoad = finalizeTexture(gravC, ani, 1, 4);
  const gravelNormal = buildNormalFromHeight(gravH, 1.15, 1, 4);
  const gravelRoughness = finalizeTexture(gravR, ani, 1, 4, false);

  // 4. Muddy Shoulder (512x512 organic soil/gravel blend transitioning to road edges)
  const [mudC, mudCtx] = makeCanvas(256, 256);
  mudCtx.fillStyle = '#5c422c';
  mudCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 28; i++) {
    const x = hash2(i, 1, 89) * 256;
    const y = hash2(i, 2, 89) * 256;
    const r = 18 + hash2(i, 3, 89) * 28;
    const g = mudCtx.createRadialGradient(x, y, 3, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(116,86,58,0.24)' : 'rgba(54,36,24,0.22)');
    g.addColorStop(1, 'rgba(92,66,44,0)');
    mudCtx.fillStyle = g;
    mudCtx.fillRect(0, 0, 256, 256);
  }
  for (let i = 0; i < 320; i++) {
    const x = hash2(i, 4, 91) * 256;
    const y = hash2(i, 5, 91) * 256;
    const sz = 1 + hash2(i, 6, 91) * 2.2;
    mudCtx.fillStyle = i % 3 === 0 ? 'rgba(138,116,82,0.38)' : 'rgba(48,34,22,0.35)';
    mudCtx.fillRect(x, y, sz, sz);
  }
  const mudShoulder = finalizeTexture(mudC, ani, 1, 4);

  // 5. Steel Bridge Deck
  const [brC, brCtx] = makeCanvas(256, 256);
  brCtx.fillStyle = '#525b66';
  brCtx.fillRect(0, 0, 256, 256);
  brCtx.fillStyle = '#3c434d';
  for (let y = 0; y < 256; y += 32) {
    brCtx.fillRect(0, y, 256, 3);
  }
  brCtx.fillStyle = '#6c7682';
  brCtx.fillRect(12, 0, 8, 256);
  brCtx.fillRect(236, 0, 8, 256);
  const bridgeDeck = finalizeTexture(brC, ani, 1, 6);

  // 6. Stone Retaining Wall (coursed rough-hewn Himalayan stone blocks)
  const [stC, stCtx] = makeCanvas(256, 256);
  stCtx.fillStyle = '#5c5246';
  stCtx.fillRect(0, 0, 256, 256);
  const rows = 7;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4 + (r % 2);
    const colW = 256 / cols;
    const offset = (r % 2) * (colW * 0.45);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset;
      const by = r * rowH;
      const shade = 116 + (((r * 7 + c * 13) & 31) - 12);
      stCtx.fillStyle = `rgb(${shade + 14},${shade + 5},${shade - 6})`;
      stCtx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);
      stCtx.fillStyle = 'rgba(255,245,230,0.16)';
      stCtx.fillRect(bx + 4, by + 4, colW - 8, 5);
    }
  }
  const stoneWall = finalizeTexture(stC, ani, 2, 1);

  // 6b. Slate Roof Tiles (layered dark grey-blue mountain slates)
  const [slC, slCtx] = makeCanvas(256, 256);
  slCtx.fillStyle = '#3c434c';
  slCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    const y = r * 32;
    const cols = 6;
    const cw = 256 / cols;
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const shade = 56 + (((r * 11 + c * 17) & 15) * 2);
      slCtx.fillStyle = `rgb(${shade},${shade + 6},${shade + 13})`;
      slCtx.fillRect(c * cw + off + 2, y + 2, cw - 4, 28);
      slCtx.fillStyle = 'rgba(220,232,245,0.12)';
      slCtx.fillRect(c * cw + off + 2, y + 26, cw - 4, 3);
    }
  }
  const slateRoof = finalizeTexture(slC, ani, 2, 2);

  // 6c. Weathered Corrugated Roof with rust streaks (for Tea Shop)
  const [ruC, ruCtx] = makeCanvas(256, 256);
  ruCtx.fillStyle = '#9aa3ad';
  ruCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ruCtx.fillStyle = 'rgba(30,36,44,0.22)';
    ruCtx.fillRect(x, 0, 5, 256);
    ruCtx.fillStyle = 'rgba(245,248,252,0.18)';
    ruCtx.fillRect(x + 6, 0, 4, 256);
  }
  for (let i = 0; i < 24; i++) {
    const rx = (i * 43) % 240;
    const ry = (i * 67) % 180;
    const rw = 10 + (i % 4) * 8;
    const rh = 45 + (i % 5) * 22;
    ruCtx.fillStyle = i % 2 === 0 ? 'rgba(138,68,38,0.52)' : 'rgba(115,55,32,0.44)';
    ruCtx.fillRect(rx, ry, rw, rh);
  }
  const rustyRoof = finalizeTexture(ruC, ani, 2, 1);

  // 7. Garage Sign ("ग्यारेज")
  const [gC, gCtx] = makeCanvas(512, 160);
  gCtx.fillStyle = '#1e3a8a';
  gCtx.fillRect(0, 0, 512, 160);
  gCtx.strokeStyle = '#f8fafc';
  gCtx.lineWidth = 8;
  gCtx.strokeRect(10, 10, 492, 140);
  gCtx.fillStyle = '#fde68a';
  gCtx.font = 'bold 68px "Noto Sans Devanagari", sans-serif';
  gCtx.textAlign = 'center';
  gCtx.textBaseline = 'middle';
  gCtx.fillText('ग्यारेज', 256, 72);
  gCtx.fillStyle = '#e2e8f0';
  gCtx.font = `bold 24px ${FUTURA_STACK}`;
  gCtx.fillText('FAMILY WORKSHOP · EST. 1994', 256, 126);
  const garageSign = finalizeTexture(gC, ani, 1, 1);
  garageSign.wrapS = THREE.ClampToEdgeWrapping;
  garageSign.wrapT = THREE.ClampToEdgeWrapping;

  // 8. Tea Shop Sign ("चिया पसल")
  const [tC, tCtx] = makeCanvas(512, 160);
  tCtx.fillStyle = '#7c2d12';
  tCtx.fillRect(0, 0, 512, 160);
  tCtx.strokeStyle = '#fef3c7';
  tCtx.lineWidth = 8;
  tCtx.strokeRect(10, 10, 492, 140);
  tCtx.fillStyle = '#fef3c7';
  tCtx.font = 'bold 64px "Noto Sans Devanagari", sans-serif';
  tCtx.textAlign = 'center';
  tCtx.textBaseline = 'middle';
  tCtx.fillText('चिया पसल', 256, 74);
  tCtx.fillStyle = '#fed7aa';
  tCtx.font = `bold 24px ${FUTURA_STACK}`;
  tCtx.fillText('HIGHWAY TEA & SNACKS', 256, 126);
  const teaShopSign = finalizeTexture(tC, ani, 1, 1);
  teaShopSign.wrapS = THREE.ClampToEdgeWrapping;
  teaShopSign.wrapT = THREE.ClampToEdgeWrapping;

  // 9. Default Nepal Embossed License Plate ("B AA 0101")
  const licensePlate = finalizeTexture(
    renderNepalPlateCanvas('B AA 0101', 'rear'),
    ani,
    1,
    1
  );
  licensePlate.wrapS = THREE.ClampToEdgeWrapping;
  licensePlate.wrapT = THREE.ClampToEdgeWrapping;

  // 10. Rally Door Number "7"
  const [dC, dCtx] = makeCanvas(128, 128);
  dCtx.fillStyle = '#fafaf9';
  dCtx.fillRect(0, 0, 128, 128);
  dCtx.strokeStyle = '#1c1917';
  dCtx.lineWidth = 6;
  dCtx.strokeRect(4, 4, 120, 120);
  dCtx.fillStyle = '#1c1917';
  dCtx.font = `bold 88px ${FUTURA_STACK}`;
  dCtx.textAlign = 'center';
  dCtx.textBaseline = 'middle';
  dCtx.fillText('7', 64, 68);
  const doorNumber = finalizeTexture(dC, ani, 1, 1);

  // 11. Bollard white/black stripe
  const [bC, bCtx] = makeCanvas(64, 128);
  bCtx.fillStyle = '#f5f5f4';
  bCtx.fillRect(0, 0, 64, 128);
  bCtx.fillStyle = '#1c1917';
  bCtx.fillRect(0, 26, 64, 34);
  const bollardStripe = finalizeTexture(bC, ani, 1, 1);

  // 12. Crisp Grounded Car Underbody Contact Shadow (dark chassis umbra + soft penumbra)
  const [csC, csCtx] = makeCanvas(256, 256);
  csCtx.clearRect(0, 0, 256, 256);
  // Outer soft ambient shadow falloff
  const outerGrad = csCtx.createRadialGradient(128, 128, 34, 128, 128, 126);
  outerGrad.addColorStop(0, 'rgba(2, 4, 9, 0.88)');
  outerGrad.addColorStop(0.55, 'rgba(2, 4, 9, 0.56)');
  outerGrad.addColorStop(0.84, 'rgba(2, 4, 9, 0.2)');
  outerGrad.addColorStop(1, 'rgba(2, 4, 9, 0)');
  csCtx.fillStyle = outerGrad;
  csCtx.fillRect(0, 0, 256, 256);
  // Crisp inner chassis footprint shadow so wheels and underbody look planted
  csCtx.save();
  csCtx.filter = 'blur(9px)';
  csCtx.fillStyle = 'rgba(2, 4, 9, 0.96)';
  drawRoundedRectPath(csCtx, 38, 22, 180, 212, 30);
  csCtx.fill();
  csCtx.restore();
  const contactShadow = finalizeTexture(csC, 1, 1, 1);

  // 13. Gravel Dust Puff
  const [duC, duCtx] = makeCanvas(64, 64);
  const duGrad = duCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  duGrad.addColorStop(0, 'rgba(218,194,158,0.85)');
  duGrad.addColorStop(0.6, 'rgba(196,170,132,0.4)');
  duGrad.addColorStop(1, 'rgba(180,154,118,0)');
  duCtx.fillStyle = duGrad;
  duCtx.fillRect(0, 0, 64, 64);
  const dustPuff = finalizeTexture(duC, 1, 1, 1);

  // 14. Paired Tire Track Mark
  const [tkC, tkCtx] = makeCanvas(64, 64);
  tkCtx.fillStyle = 'rgba(34,26,18,0.72)';
  tkCtx.fillRect(10, 0, 44, 64);
  tkCtx.fillStyle = 'rgba(20,15,10,0.4)';
  tkCtx.fillRect(14, 8, 14, 18);
  tkCtx.fillRect(36, 36, 14, 18);
  const tireTrack = finalizeTexture(tkC, 1, 1, 1);

  // 15. Village Location Boards (Devanagari + English + Elevation)
  const makeLocationBoard = (
    nepali: string,
    english: string,
    elev: string,
    bgHex: string,
    accentHex: string
  ) => {
    const [c, ctx] = makeCanvas(512, 256);
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 488, 232);
    ctx.fillStyle = accentHex;
    ctx.fillRect(24, 24, 464, 14);
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 68px "Noto Sans Devanagari", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(nepali, 256, 108);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 34px ${FUTURA_STACK}`;
    ctx.fillText(`${english}  ·  ${elev}`, 256, 186);
    const tex = finalizeTexture(c, ani, 1, 1);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  };

  const dandagaunBoard = makeLocationBoard(
    'कटुञ्जे',
    'KATUNJE',
    '1,350 m',
    '#14532d',
    '#f59e0b'
  );
  const pakhobariBoard = makeLocationBoard(
    'पाखोबारी',
    'PAKHOBARI',
    '1,320 m',
    '#134e4a',
    '#2dd4bf'
  );
  const hawakholaBoard = makeLocationBoard(
    'हावाखोला',
    'HAWAKHOLA',
    '1,640 m',
    '#7c2d12',
    '#fbbf24'
  );

  // 16. Katunje Masonry Town Entry Gate Banner
  const [gbC, gbCtx] = makeCanvas(768, 160);
  gbCtx.fillStyle = '#fef3c7';
  gbCtx.fillRect(0, 0, 768, 160);
  gbCtx.fillStyle = '#b45309';
  gbCtx.fillRect(0, 0, 768, 18);
  gbCtx.fillRect(0, 142, 768, 18);
  gbCtx.strokeStyle = '#78350f';
  gbCtx.lineWidth = 6;
  gbCtx.strokeRect(14, 24, 740, 112);
  gbCtx.fillStyle = '#7c2d12';
  gbCtx.font = 'bold 48px "Noto Sans Devanagari", sans-serif';
  gbCtx.textAlign = 'center';
  gbCtx.textBaseline = 'middle';
  gbCtx.fillText('स्वागतम् · कटुञ्जे', 384, 62);
  gbCtx.fillStyle = '#1c1917';
  gbCtx.font = `bold 28px ${FUTURA_STACK}`;
  gbCtx.fillText('WELCOME TO KATUNJE  ·  DRIVE SAFELY', 384, 114);
  const dandagaunGateBanner = finalizeTexture(gbC, ani, 1, 1);
  dandagaunGateBanner.wrapS = THREE.ClampToEdgeWrapping;
  dandagaunGateBanner.wrapT = THREE.ClampToEdgeWrapping;

  // 17. Rally Stage Start Gantry Banner
  const [rsC, rsCtx] = makeCanvas(768, 160);
  rsCtx.fillStyle = '#18181b';
  rsCtx.fillRect(0, 0, 768, 160);
  // Checkered flank stripes
  for (let r = 0; r < 5; r++) {
    for (let col = 0; col < 4; col++) {
      rsCtx.fillStyle = (r + col) % 2 === 0 ? '#f8fafc' : '#18181b';
      rsCtx.fillRect(col * 28, r * 32, 28, 32);
      rsCtx.fillRect(768 - (col + 1) * 28, r * 32, 28, 32);
    }
  }
  rsCtx.fillStyle = '#f59e0b';
  rsCtx.fillRect(116, 12, 536, 10);
  rsCtx.fillRect(116, 138, 536, 10);
  rsCtx.font = `bold 40px ${FUTURA_STACK}`;
  rsCtx.textAlign = 'center';
  rsCtx.textBaseline = 'middle';
  rsCtx.fillText('DRIFT RACE NEPAL  ·  STAGE START', 384, 66, 510);
  rsCtx.fillStyle = '#e4e4e7';
  rsCtx.font = `bold 23px ${FUTURA_STACK}`;
  rsCtx.fillText('TIMED HILL DRIFT & RALLY SPECIAL', 384, 114, 510);
  const rallyStartBanner = finalizeTexture(rsC, ani, 1, 1);
  rallyStartBanner.wrapS = THREE.ClampToEdgeWrapping;
  rallyStartBanner.wrapT = THREE.ClampToEdgeWrapping;

  // 18. Authentic Nepal National Flag (double-pennant silhouette, blue border, crimson field, white Moon & Sun)
  const [nfC, nfCtx] = makeCanvas(256, 320);
  nfCtx.clearRect(0, 0, 256, 320);
  const drawRayStar = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    outerR: number,
    innerR: number,
    rays: number
  ) => {
    ctx.beginPath();
    for (let i = 0; i < rays * 2; i++) {
      const ang = (i * Math.PI) / rays - Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      const px = cx + Math.cos(ang) * r;
      const py = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  };

  // Outer blue border polygon
  nfCtx.fillStyle = '#003893';
  nfCtx.beginPath();
  nfCtx.moveTo(8, 12);
  nfCtx.lineTo(240, 152);
  nfCtx.lineTo(108, 152);
  nfCtx.lineTo(246, 308);
  nfCtx.lineTo(8, 308);
  nfCtx.closePath();
  nfCtx.fill();

  // Inner crimson field
  nfCtx.fillStyle = '#dc143c';
  nfCtx.beginPath();
  nfCtx.moveTo(22, 32);
  nfCtx.lineTo(204, 140);
  nfCtx.lineTo(82, 140);
  nfCtx.lineTo(216, 294);
  nfCtx.lineTo(22, 294);
  nfCtx.closePath();
  nfCtx.fill();

  // Upper crescent moon + 8-rayed star emblem
  nfCtx.fillStyle = '#ffffff';
  nfCtx.beginPath();
  nfCtx.arc(72, 108, 22, 0.1 * Math.PI, 0.9 * Math.PI, false);
  nfCtx.arc(72, 98, 24, 0.88 * Math.PI, 0.12 * Math.PI, true);
  nfCtx.closePath();
  nfCtx.fill();
  drawRayStar(nfCtx, 72, 106, 13, 6, 8);

  // Lower 12-ray sun emblem
  drawRayStar(nfCtx, 78, 232, 29, 17, 12);

  const nepalFlag = finalizeTexture(nfC, ani, 1, 1);
  nepalFlag.wrapS = THREE.ClampToEdgeWrapping;
  nepalFlag.wrapT = THREE.ClampToEdgeWrapping;

  // 19. Soft Painterly Anime Grassy Meadow Terrain Texture (matching grass reference, zero flat plastic look)
  const [tgC, tgCtx] = makeCanvas(512, 512);
  tgCtx.fillStyle = '#d4dfd0';
  tgCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 84; i++) {
    const bx = hash2(i, 1, 201) * 512;
    const by = hash2(i, 2, 201) * 512;
    const rad = 28 + hash2(i, 3, 201) * 44;
    const isLight = i % 2 === 0;
    for (const wx of [bx, bx - 512, bx + 512]) {
      for (const wy of [by, by - 512, by + 512]) {
        const g = tgCtx.createRadialGradient(wx, wy, 4, wx, wy, rad);
        g.addColorStop(
          0,
          isLight ? 'rgba(232,240,222,0.2)' : 'rgba(164,178,158,0.18)'
        );
        g.addColorStop(1, 'rgba(212,223,208,0)');
        tgCtx.fillStyle = g;
        tgCtx.beginPath();
        tgCtx.arc(wx, wy, rad, 0, Math.PI * 2);
        tgCtx.fill();
      }
    }
  }
  // Delicate painterly swept grass tufts blended seamlessly into terrain tile
  for (let i = 0; i < 420; i++) {
    const gx = hash2(i, 4, 211) * 512;
    const gy = hash2(i, 5, 211) * 512;
    const lean = (hash2(i, 6, 211) - 0.3) * 10;
    const h = 7 + hash2(i, 7, 211) * 11;
    tgCtx.strokeStyle = i % 3 === 0 ? 'rgba(238,246,220,0.28)' : 'rgba(148,168,140,0.24)';
    tgCtx.lineWidth = 1.4;
    tgCtx.beginPath();
    tgCtx.moveTo(gx, gy);
    tgCtx.quadraticCurveTo(gx + lean * 0.4, gy - h * 0.55, gx + lean, gy - h);
    tgCtx.stroke();
  }
  const terrainGround = finalizeTexture(tgC, ani, 1, 1);

  // 20. Himalayan Glacial River Texture (smooth turquoise current bands & soft foam streaks)
  const [rwC, rwCtx] = makeCanvas(256, 256);
  const rwBase = rwCtx.createLinearGradient(0, 0, 256, 0);
  rwBase.addColorStop(0, '#1e88a8');
  rwBase.addColorStop(0.5, '#29a4c4');
  rwBase.addColorStop(1, '#1e88a8');
  rwCtx.fillStyle = rwBase;
  rwCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 36; i++) {
    const rx = (i * 59) % 256;
    const ry = (i * 107) % 256;
    const radX = 6 + (i % 3) * 3;
    const radY = 24 + (i % 4) * 12;
    const g = rwCtx.createRadialGradient(rx, ry, 1, rx, ry, radY);
    g.addColorStop(0, i % 4 === 0 ? 'rgba(222,248,255,0.28)' : 'rgba(16,112,140,0.22)');
    g.addColorStop(1, 'rgba(36,152,184,0)');
    rwCtx.save();
    rwCtx.translate(rx, ry);
    rwCtx.scale(radX / radY, 1);
    rwCtx.fillStyle = g;
    rwCtx.beginPath();
    rwCtx.arc(0, 0, radY, 0, Math.PI * 2);
    rwCtx.fill();
    rwCtx.restore();
  }
  const riverWater = finalizeTexture(rwC, ani, 1, 1);

  // 21. Trueno AE86 Front Grille Emblem Badge
  const [tbC, tbCtx] = makeCanvas(128, 32);
  tbCtx.fillStyle = '#18181b';
  tbCtx.fillRect(0, 0, 128, 32);
  tbCtx.strokeStyle = '#d4d4d8';
  tbCtx.lineWidth = 2;
  tbCtx.strokeRect(2, 2, 124, 28);
  tbCtx.fillStyle = '#f4f4f5';
  tbCtx.font = `bold 19px ${FUTURA_STACK}`;
  tbCtx.textAlign = 'center';
  tbCtx.textBaseline = 'middle';
  tbCtx.fillText('TRUENO', 64, 17);
  const truenoBadge = finalizeTexture(tbC, ani, 1, 1);
  truenoBadge.wrapS = THREE.ClampToEdgeWrapping;
  truenoBadge.wrapT = THREE.ClampToEdgeWrapping;

  // 22. Moving Himalayan Sky & High-Altitude Cirrus Cloud Texture
  const [skC, skCtx] = makeCanvas(1024, 512);
  const skyGrad = skCtx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0.0, '#3678cf');
  skyGrad.addColorStop(0.24, '#5fa8ea');
  skyGrad.addColorStop(0.45, '#9ed2f7');
  skyGrad.addColorStop(0.54, '#c2e4fb');
  skyGrad.addColorStop(1.0, '#b8dbf0');
  skCtx.fillStyle = skyGrad;
  skCtx.fillRect(0, 0, 1024, 512);

  // Soft seamless drifting cloud bands & sunlit wisps across visible sky dome (y = 110..268)
  for (let i = 0; i < 48; i++) {
    const cx = (i * 197 + 45) % 1024;
    const cy = 115 + ((i * 47) % 150);
    const rx = 48 + (i % 5) * 26;
    const ry = 13 + (i % 4) * 6;
    for (const wrapX of [cx, cx - 1024, cx + 1024]) {
      const puffGrad = skCtx.createRadialGradient(wrapX, cy, rx * 0.14, wrapX, cy, rx);
      puffGrad.addColorStop(0, 'rgba(255, 254, 250, 0.72)');
      puffGrad.addColorStop(0.5, 'rgba(248, 252, 255, 0.36)');
      puffGrad.addColorStop(1, 'rgba(235, 246, 255, 0)');
      skCtx.save();
      skCtx.translate(wrapX, cy);
      skCtx.scale(1, ry / rx);
      skCtx.fillStyle = puffGrad;
      skCtx.beginPath();
      skCtx.arc(0, 0, rx, 0, Math.PI * 2);
      skCtx.fill();
      skCtx.restore();
    }
  }
  const skyCloudLayer = finalizeTexture(skC, ani, 1, 1);
  skyCloudLayer.wrapS = THREE.RepeatWrapping;
  skyCloudLayer.wrapT = THREE.ClampToEdgeWrapping;

  // 22b. Textured Full Moon Surface (maria basins, craters, highland ridges, soft limb)
  const [mnC, mnCtx] = makeCanvas(256, 256);
  mnCtx.clearRect(0, 0, 256, 256);
  mnCtx.save();
  mnCtx.beginPath();
  mnCtx.arc(128, 128, 120, 0, Math.PI * 2);
  mnCtx.clip();

  const moonBase = mnCtx.createRadialGradient(104, 96, 18, 128, 128, 124);
  moonBase.addColorStop(0, '#f8fafc');
  moonBase.addColorStop(0.6, '#e2e6ef');
  moonBase.addColorStop(0.92, '#bec6d4');
  moonBase.addColorStop(1, '#98a3b8');
  mnCtx.fillStyle = moonBase;
  mnCtx.fillRect(0, 0, 256, 256);

  // Dark lunar maria (seas)
  const mariaPatches = [
    { x: 96, y: 92, rx: 46, ry: 34, rot: -0.35, a: 0.44 },
    { x: 150, y: 108, rx: 38, ry: 44, rot: 0.45, a: 0.4 },
    { x: 118, y: 158, rx: 44, ry: 26, rot: 0.2, a: 0.34 },
    { x: 162, y: 156, rx: 28, ry: 24, rot: -0.4, a: 0.36 },
    { x: 74, y: 132, rx: 26, ry: 32, rot: 0.5, a: 0.3 },
  ];
  for (const m of mariaPatches) {
    mnCtx.save();
    mnCtx.translate(m.x, m.y);
    mnCtx.rotate(m.rot);
    mnCtx.scale(1, m.ry / m.rx);
    const mg = mnCtx.createRadialGradient(0, 0, m.rx * 0.2, 0, 0, m.rx);
    mg.addColorStop(0, `rgba(92, 102, 124, ${m.a})`);
    mg.addColorStop(0.7, `rgba(108, 118, 140, ${m.a * 0.65})`);
    mg.addColorStop(1, 'rgba(130, 140, 160, 0)');
    mnCtx.fillStyle = mg;
    mnCtx.beginPath();
    mnCtx.arc(0, 0, m.rx, 0, Math.PI * 2);
    mnCtx.fill();
    mnCtx.restore();
  }

  // Shaded lunar craters with bright rim highlights & dark interior shadow
  for (let i = 0; i < 38; i++) {
    const angle = (i * 2.39996) % (Math.PI * 2);
    const dist = 16 + ((i * 37) % 88);
    const cx = 128 + Math.cos(angle) * dist;
    const cy = 128 + Math.sin(angle) * dist;
    const r = 4 + (i % 5) * 3.1;
    mnCtx.fillStyle = 'rgba(84, 94, 114, 0.42)';
    mnCtx.beginPath();
    mnCtx.arc(cx, cy, r, 0, Math.PI * 2);
    mnCtx.fill();

    mnCtx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
    mnCtx.lineWidth = Math.max(1.2, r * 0.16);
    mnCtx.beginPath();
    mnCtx.arc(cx - r * 0.1, cy - r * 0.1, r * 0.96, Math.PI * 0.85, Math.PI * 1.85);
    mnCtx.stroke();
  }
  mnCtx.restore();
  const moonSurface = finalizeTexture(mnC, ani, 1, 1);
  moonSurface.wrapS = THREE.ClampToEdgeWrapping;
  moonSurface.wrapT = THREE.ClampToEdgeWrapping;

  // 22c. Warm Radial Street-Light Ground Pool
  const [spC, spCtx] = makeCanvas(128, 128);
  const spGrad = spCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  spGrad.addColorStop(0, 'rgba(255, 232, 178, 0.92)');
  spGrad.addColorStop(0.35, 'rgba(255, 198, 112, 0.52)');
  spGrad.addColorStop(0.7, 'rgba(245, 158, 66, 0.18)');
  spGrad.addColorStop(1, 'rgba(245, 158, 66, 0)');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, 128, 128);
  const streetLightPool = finalizeTexture(spC, 1, 1, 1);
  streetLightPool.wrapS = THREE.ClampToEdgeWrapping;
  streetLightPool.wrapT = THREE.ClampToEdgeWrapping;

  // 23. Attractive Racing FINISH Arch Banner
  const [fnC, fnCtx] = makeCanvas(768, 192);
  const fnBg = fnCtx.createLinearGradient(0, 0, 0, 192);
  fnBg.addColorStop(0, '#111827');
  fnBg.addColorStop(0.5, '#1f2937');
  fnBg.addColorStop(1, '#090d16');
  fnCtx.fillStyle = fnBg;
  fnCtx.fillRect(0, 0, 768, 192);

  // Bold flanking checkered squares (left & right 140px)
  const sqW = 28;
  const sqH = 32;
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 5; col++) {
      fnCtx.fillStyle = (row + col) % 2 === 0 ? '#fafafa' : '#111111';
      fnCtx.fillRect(col * sqW, row * sqH, sqW, sqH);
      fnCtx.fillRect(768 - (col + 1) * sqW, row * sqH, sqW, sqH);
    }
  }
  // Crimson-and-gold trim stripes
  fnCtx.fillStyle = '#dc2626';
  fnCtx.fillRect(140, 0, 488, 16);
  fnCtx.fillRect(140, 176, 488, 16);
  fnCtx.fillStyle = '#fbbf24';
  fnCtx.fillRect(140, 16, 488, 6);
  fnCtx.fillRect(140, 170, 488, 6);

  fnCtx.fillStyle = '#fef08a';
  fnCtx.font = `italic 900 78px ${FUTURA_STACK}`;
  fnCtx.textAlign = 'center';
  fnCtx.textBaseline = 'middle';
  fnCtx.fillText('FINISH', 384, 84, 450);

  fnCtx.fillStyle = '#f8fafc';
  fnCtx.font = `bold 24px ${FUTURA_STACK}`;
  fnCtx.fillText('DRIFT RACE NEPAL  ·  CHECKERED LINE', 384, 144, 460);

  const finishBanner = finalizeTexture(fnC, ani, 1, 1);
  finishBanner.wrapS = THREE.ClampToEdgeWrapping;
  finishBanner.wrapT = THREE.ClampToEdgeWrapping;

  // 24. Painted Checkered Finish Line Road Strip
  const [fsC, fsCtx] = makeCanvas(256, 128);
  fsCtx.fillStyle = '#facc15';
  fsCtx.fillRect(0, 0, 256, 128);
  const cW = 32;
  const cH = 26;
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 8; col++) {
      fsCtx.fillStyle = (r + col) % 2 === 0 ? '#fafafa' : '#171717';
      fsCtx.fillRect(col * cW, 12 + r * cH, cW, cH);
    }
  }
  const finishRoadStrip = finalizeTexture(fsC, ani, 2, 1);

  // 25. Shrijan Khudra Kirana Pasal Signboard (exact layout from real storefront photo)
  const [ssC, ssCtx] = makeCanvas(1024, 288);
  ssCtx.fillStyle = '#eef2f6';
  ssCtx.fillRect(0, 0, 1024, 288);

  // Soft pale sky-blue upper header band
  const topStrip = ssCtx.createLinearGradient(0, 0, 0, 52);
  topStrip.addColorStop(0, '#bae6fd');
  topStrip.addColorStop(1, '#eef2f6');
  ssCtx.fillStyle = topStrip;
  ssCtx.fillRect(0, 0, 1024, 50);

  // Crisp subtle outer border
  ssCtx.strokeStyle = '#94a3b8';
  ssCtx.lineWidth = 4;
  ssCtx.strokeRect(2, 2, 1020, 284);

  // Top-left registration & top-right contact numbers (dark navy)
  ssCtx.fillStyle = '#1e293b';
  ssCtx.font = 'bold 21px "Noto Sans Devanagari", "Kohinoor Devanagari", "Mangal", sans-serif';
  ssCtx.textBaseline = 'middle';
  ssCtx.textAlign = 'left';
  ssCtx.fillText('स्था.ले.नं. : ६१५०२०१५२', 28, 26);
  ssCtx.textAlign = 'right';
  ssCtx.fillText('सम्पर्क नं. : ९८४१२८२९७४', 996, 26);

  // Huge vivid red Devanagari title
  ssCtx.fillStyle = '#dc1919';
  ssCtx.strokeStyle = '#9f1212';
  ssCtx.lineWidth = 2.5;
  ssCtx.lineJoin = 'round';
  ssCtx.font = '900 84px "Noto Sans Devanagari", "Kohinoor Devanagari", "Mangal", sans-serif';
  ssCtx.textAlign = 'center';
  ssCtx.strokeText('श्रृजन खुद्रा किराना पसल', 512, 106, 972);
  ssCtx.fillText('श्रृजन खुद्रा किराना पसल', 512, 106, 972);

  // Grocery product strip along bottom-left to center
  const rowY = 176;
  ssCtx.fillStyle = '#d1d5db';
  ssCtx.fillRect(20, 264, 608, 6);

  // Red cylinder/bottle on far left
  ssCtx.fillStyle = '#dc2626';
  ssCtx.fillRect(26, rowY + 14, 24, 72);
  ssCtx.fillRect(32, rowY + 4, 12, 10);
  // White rice sack
  ssCtx.fillStyle = '#f8fafc';
  ssCtx.strokeStyle = '#cbd5e1';
  ssCtx.lineWidth = 2;
  ssCtx.fillRect(62, rowY + 34, 34, 52);
  ssCtx.strokeRect(62, rowY + 34, 34, 52);
  // 5 spice/lentil jars
  const jarCols = ['#d97706', '#ca8a04', '#b45309', '#f59e0b', '#92400e'];
  for (let j = 0; j < 5; j++) {
    const jx = 104 + j * 22;
    ssCtx.fillStyle = jarCols[j];
    ssCtx.fillRect(jx, rowY + 38, 17, 48);
    ssCtx.fillStyle = '#451a03';
    ssCtx.fillRect(jx + 1, rowY + 32, 15, 6);
  }
  // Yellow dal bowl
  ssCtx.fillStyle = '#eab308';
  ssCtx.beginPath();
  ssCtx.arc(236, rowY + 62, 24, 0, Math.PI, false);
  ssCtx.fill();
  ssCtx.fillStyle = '#facc15';
  ssCtx.beginPath();
  ssCtx.ellipse(236, rowY + 58, 25, 10, 0, 0, Math.PI * 2);
  ssCtx.fill();
  // Pink onions & red tomatoes
  for (let p = 0; p < 12; p++) {
    ssCtx.fillStyle = p < 6 ? '#f43f5e' : '#dc2626';
    ssCtx.beginPath();
    ssCtx.arc(272 + (p % 6) * 18, rowY + 48 + Math.floor(p / 6) * 20, 11, 0, Math.PI * 2);
    ssCtx.fill();
  }
  // Biscuit / snack packs + 3 soda bottles
  ssCtx.fillStyle = '#fbbf24';
  ssCtx.fillRect(386, rowY + 34, 24, 52);
  ssCtx.fillStyle = '#f97316';
  ssCtx.fillRect(416, rowY + 38, 24, 48);
  ssCtx.fillStyle = '#ec4899';
  ssCtx.fillRect(446, rowY + 36, 26, 50);
  const sodaCols = ['#ef4444', '#f97316', '#22c55e'];
  for (let s = 0; s < 3; s++) {
    ssCtx.fillStyle = sodaCols[s];
    ssCtx.fillRect(480 + s * 17, rowY + 26, 13, 60);
  }
  // 3 blue water gallon bottles
  for (let b = 0; b < 3; b++) {
    const bx = 540 + b * 24;
    ssCtx.fillStyle = '#7dd3fc';
    ssCtx.fillRect(bx, rowY + 24, 19, 62);
    ssCtx.fillStyle = '#0284c7';
    ssCtx.fillRect(bx + 4, rowY + 16, 11, 8);
  }

  // Right address line & purple footer ribbon
  ssCtx.fillStyle = '#0f172a';
  ssCtx.font = 'bold 21px "Noto Sans Devanagari", "Kohinoor Devanagari", "Mangal", sans-serif';
  ssCtx.textAlign = 'center';
  ssCtx.fillText('सूर्यविनायक-५, कटुञ्जे, भक्तपुर', 816, 200, 356);

  ssCtx.fillStyle = '#5b3ea6';
  ssCtx.fillRect(634, 224, 376, 48);
  ssCtx.fillStyle = '#ffffff';
  ssCtx.font = 'bold 20px "Noto Sans Devanagari", "Kohinoor Devanagari", "Mangal", sans-serif';
  ssCtx.fillText('यहाँ सुपथ मूल्यमा खाद्यान्न सामाग्रीहरु पाईन्छ ।', 822, 249, 360);

  const shrijanShopSign = finalizeTexture(ssC, ani, 1, 1);
  shrijanShopSign.wrapS = THREE.ClampToEdgeWrapping;
  shrijanShopSign.wrapT = THREE.ClampToEdgeWrapping;

  // 26. 1st-Floor Champagne-Gold Curtain Wall (4x4 slim mullions + subtle cream drapes + sunlit sky glint)
  const [ggC, ggCtx] = makeCanvas(512, 512);
  const goldGrad = ggCtx.createLinearGradient(0, 0, 0, 512);
  goldGrad.addColorStop(0, '#b59958');
  goldGrad.addColorStop(0.55, '#cbb06e');
  goldGrad.addColorStop(1, '#dfc57e');
  ggCtx.fillStyle = goldGrad;
  ggCtx.fillRect(0, 0, 512, 512);

  // Subtle vertical cream curtain drape folds behind glass
  for (let c = 0; c < 4; c++) {
    const gx = c * 128;
    const cg = ggCtx.createLinearGradient(gx, 0, gx + 128, 0);
    cg.addColorStop(0, 'rgba(246, 234, 192, 0.28)');
    cg.addColorStop(0.35, 'rgba(182, 148, 72, 0.14)');
    cg.addColorStop(0.7, 'rgba(248, 236, 196, 0.25)');
    cg.addColorStop(1, 'rgba(145, 118, 56, 0.16)');
    ggCtx.fillStyle = cg;
    ggCtx.fillRect(gx, 0, 128, 512);
  }
  // Soft diagonal sunlit sky reflection wash
  const skyWash = ggCtx.createLinearGradient(0, 512, 512, 160);
  skyWash.addColorStop(0, 'rgba(255, 246, 206, 0.34)');
  skyWash.addColorStop(0.6, 'rgba(255, 246, 206, 0.08)');
  skyWash.addColorStop(1, 'rgba(130, 108, 60, 0.12)');
  ggCtx.fillStyle = skyWash;
  ggCtx.fillRect(0, 0, 512, 512);

  ggCtx.fillStyle = '#2a241e';
  for (let i = 0; i <= 4; i++) {
    const p = i === 4 ? 508 : i * 128 - (i > 0 ? 2 : 0);
    ggCtx.fillRect(p, 0, 4, 512);
    ggCtx.fillRect(0, p, 512, 4);
  }
  const shrijanGoldGlass = finalizeTexture(ggC, ani, 1, 1);
  shrijanGoldGlass.wrapS = THREE.ClampToEdgeWrapping;
  shrijanGoldGlass.wrapT = THREE.ClampToEdgeWrapping;

  // 26b. 2nd-Floor Smoky Bronze-Taupe Curtain Wall (matching real photo cooler upper tint)
  const [ugC, ugCtx] = makeCanvas(512, 512);
  const upGrad = ugCtx.createLinearGradient(0, 0, 0, 512);
  upGrad.addColorStop(0, '#5f594f');
  upGrad.addColorStop(0.55, '#787063');
  upGrad.addColorStop(1, '#9b907d');
  ugCtx.fillStyle = upGrad;
  ugCtx.fillRect(0, 0, 512, 512);

  const upReflect = ugCtx.createLinearGradient(0, 512, 512, 120);
  upReflect.addColorStop(0, 'rgba(220, 205, 175, 0.25)');
  upReflect.addColorStop(1, 'rgba(42, 38, 34, 0.16)');
  ugCtx.fillStyle = upReflect;
  ugCtx.fillRect(0, 0, 512, 512);

  ugCtx.fillStyle = '#26211c';
  for (let i = 0; i <= 4; i++) {
    const p = i === 4 ? 508 : i * 128 - (i > 0 ? 2 : 0);
    ugCtx.fillRect(p, 0, 4, 512);
    ugCtx.fillRect(0, p, 512, 4);
  }
  const shrijanUpperGlass = finalizeTexture(ugC, ani, 1, 1);
  shrijanUpperGlass.wrapS = THREE.ClampToEdgeWrapping;
  shrijanUpperGlass.wrapT = THREE.ClampToEdgeWrapping;

  // 27. Stocked Kirana Shop Interior Shelving Texture (deep dark interior behind open window & door glass)
  const [ksC, ksCtx] = makeCanvas(512, 256);
  ksCtx.fillStyle = '#110c09';
  ksCtx.fillRect(0, 0, 512, 256);
  const shelfRows = [48, 102, 156, 210];
  const itemColors = ['#7f1d1d', '#78350f', '#14532d', '#1e3a5f', '#713f12', '#831843', '#44403c'];
  for (let r = 0; r < shelfRows.length; r++) {
    const sy = shelfRows[r];
    ksCtx.fillStyle = '#2d1c12';
    ksCtx.fillRect(8, sy, 496, 6);
    let ix = 16;
    let idx = r * 7;
    while (ix < 484) {
      const iw = 14 + (idx % 4) * 5;
      const ih = 20 + ((idx * 3) % 16);
      ksCtx.fillStyle = itemColors[idx % itemColors.length];
      ksCtx.fillRect(ix, sy - ih, iw, ih);
      ix += iw + 6 + (idx % 3) * 3;
      idx++;
    }
  }
  const shrijanShopShelf = finalizeTexture(ksC, ani, 1, 1);
  shrijanShopShelf.wrapS = THREE.ClampToEdgeWrapping;
  shrijanShopShelf.wrapT = THREE.ClampToEdgeWrapping;

  // 27b. Kirana Glass Display Counter Texture (crisp 2-column x 3-row stocked lower front showcase)
  const [kcC, kcCtx] = makeCanvas(512, 256);
  const cntGrad = kcCtx.createLinearGradient(0, 0, 0, 256);
  cntGrad.addColorStop(0, '#475569');
  cntGrad.addColorStop(0.5, '#334155');
  cntGrad.addColorStop(1, '#1e293b');
  kcCtx.fillStyle = cntGrad;
  kcCtx.fillRect(0, 0, 512, 256);

  // Outer & inner brown wood counter framing (center mullion + 2 shelf bars)
  const drawCounterItems = (x0: number, x1: number, y0: number, y1: number, seed: number, isBottleRow = false) => {
    let px = x0 + 6;
    let i = seed;
    while (px < x1 - 14) {
      const iw = isBottleRow ? 20 : 16 + (i % 3) * 6;
      const ih = isBottleRow ? y1 - y0 - 12 : (y1 - y0) * (0.68 + (i % 3) * 0.08);
      const cols = isBottleRow
        ? ['#16a34a', '#f97316', '#dc2626', '#292524', '#22c55e', '#38bdf8']
        : ['#f8fafc', '#fde047', '#ef4444', '#22c55e', '#f97316', '#e2e8f0'];
      kcCtx.fillStyle = cols[i % cols.length];
      kcCtx.fillRect(px, y1 - ih - 2, iw, ih);
      if (isBottleRow) {
        kcCtx.fillRect(px + 6, y1 - ih - 10, iw - 12, 8);
      } else {
        kcCtx.fillStyle = 'rgba(255,255,255,0.45)';
        kcCtx.fillRect(px + 2, y1 - ih + 3, Math.max(4, iw - 4), 5);
      }
      px += iw + (isBottleRow ? 5 : 4);
      i++;
    }
  };
  // Top shelf (row 0), middle shelf (row 1), tall bottom soda/bottle shelf (row 2)
  drawCounterItems(10, 248, 10, 74, 0, false);
  drawCounterItems(264, 502, 10, 74, 3, false);
  drawCounterItems(10, 248, 84, 146, 5, false);
  drawCounterItems(264, 502, 84, 146, 1, false);
  drawCounterItems(10, 248, 156, 246, 0, true);
  drawCounterItems(264, 502, 156, 246, 2, false);

  // Subtle diagonal glass highlight across the showcase panes
  const gShine = kcCtx.createLinearGradient(0, 0, 512, 256);
  gShine.addColorStop(0, 'rgba(255,255,255,0.18)');
  gShine.addColorStop(0.4, 'rgba(255,255,255,0.04)');
  gShine.addColorStop(1, 'rgba(255,255,255,0.12)');
  kcCtx.fillStyle = gShine;
  kcCtx.fillRect(0, 0, 512, 256);

  kcCtx.fillStyle = '#5c3b24';
  kcCtx.fillRect(0, 0, 512, 10);
  kcCtx.fillRect(0, 74, 512, 9);
  kcCtx.fillRect(0, 146, 512, 9);
  kcCtx.fillRect(0, 246, 512, 10);
  kcCtx.fillRect(0, 0, 10, 256);
  kcCtx.fillRect(250, 0, 12, 256);
  kcCtx.fillRect(502, 0, 10, 256);

  const shrijanShopCounter = finalizeTexture(kcC, ani, 1, 1);
  shrijanShopCounter.wrapS = THREE.ClampToEdgeWrapping;
  shrijanShopCounter.wrapT = THREE.ClampToEdgeWrapping;

  // 28. Dense Sculpted Vertical Balusters Texture (matching real carved concrete balcony rails)
  const [blC, blCtx] = makeCanvas(512, 128);
  blCtx.clearRect(0, 0, 512, 128);
  blCtx.fillStyle = '#ebe6de';
  // Top & bottom molded stone bands
  blCtx.fillRect(0, 0, 512, 14);
  blCtx.fillRect(0, 114, 512, 14);

  // 8 repeating sculpted vertical arrow/vase balusters per 512px tile
  const cols = 8;
  const colW = 512 / cols; // 64px each
  for (let i = 0; i < cols; i++) {
    const cx = i * colW + colW * 0.5;
    // Vertical sculpted baluster silhouette
    blCtx.fillStyle = '#ede8e0';
    blCtx.beginPath();
    blCtx.moveTo(cx - 10, 14);
    blCtx.lineTo(cx + 10, 14);
    blCtx.lineTo(cx + 5, 36);
    blCtx.lineTo(cx + 15, 58);
    blCtx.lineTo(cx + 6, 86);
    blCtx.lineTo(cx + 12, 114);
    blCtx.lineTo(cx - 12, 114);
    blCtx.lineTo(cx - 6, 86);
    blCtx.lineTo(cx - 15, 58);
    blCtx.lineTo(cx - 5, 36);
    blCtx.closePath();
    blCtx.fill();

    // Vertical dark relief flute groove down center of baluster
    blCtx.fillStyle = '#b9b1a5';
    blCtx.fillRect(cx - 2, 20, 4, 88);

    // Subtle shaded bevel side edge
    blCtx.fillStyle = '#cfC8bc';
    blCtx.fillRect(cx + 4, 34, 3, 56);
  }

  const shrijanBalconyLattice = finalizeTexture(blC, ani, 1, 1);
  shrijanBalconyLattice.wrapS = THREE.RepeatWrapping;
  shrijanBalconyLattice.wrapT = THREE.ClampToEdgeWrapping;

  // 29. Stone Wall & Terrain Normal Maps
  const stoneWallNormal = buildNormalFromHeight(stC, 2.1, 2, 1);
  const terrainNormal = buildNormalFromHeight(tgC, 1.45, 1, 1);

  // 30. Realistic Smooth Winter Snow Road, Off-Road, Bridge, Shoulder & Terrain Textures
  // Smooth feathered snow (~40% lighter coverage, zero sharp edges, zero scalloped zig-zag waves)
  const smoothstep01 = (edge0: number, edge1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-5)));
    return t * t * (3 - 2 * t);
  };

  // Vertically seamless smooth value noise for silky organic snow feathering
  const tileNoiseY = (u: number, v: number, freqX: number, freqY: number, seed: number): number => {
    const fx = u * freqX;
    const fy = ((v % 1) + 1) % 1 * freqY;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const iy0 = ((iy % freqY) + freqY) % freqY;
    const iy1 = (iy0 + 1) % freqY;
    const a = hash2(ix, iy0, seed);
    const b = hash2(ix + 1, iy0, seed);
    const c = hash2(ix, iy1, seed);
    const d = hash2(ix + 1, iy1, seed);
    return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
  };

  const fbmTileY = (u: number, v: number, seed: number): number =>
    tileNoiseY(u, v, 3, 2, seed) * 0.55 +
    tileNoiseY(u, v, 6, 4, seed + 19) * 0.30 +
    tileNoiseY(u, v, 12, 8, seed + 37) * 0.15;

  const paintSnowRoadOverlay = (
    ctx: CanvasRenderingContext2D,
    size: number,
    opts: {
      bankReach: number;
      bankAlpha: number;
      centerSnowAlpha: number;
      midTrackSlush: number;
      frostWash: number;
      seed: number;
      isBridge?: boolean;
    }
  ) => {
    const { bankReach, bankAlpha, centerSnowAlpha, midTrackSlush, frostWash, seed, isBridge } = opts;

    // Subtle crisp cold wash so snow blends naturally without turning winter asphalt nearly black on mobile
    ctx.fillStyle = 'rgba(138,148,162,0.14)';
    ctx.fillRect(0, 0, size, size);

    // Build silky per-pixel smooth snow mask on ImageData (zero sawtooth steps, zero hard blobs!)
    const [maskC, maskCtx] = makeCanvas(size, size);
    const img = maskCtx.createImageData(size, size);
    const data = img.data;
    const reachNorm = bankReach / size;

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const n = fbmTileY(u, v, seed); // 0..1 smooth organic breakup

        // Soft feathered edge snow shoulders (~40% narrower, ultra-smooth decay)
        const edgeDist = Math.min(u, 1 - u);
        const shoulderFalloff = 1 - smoothstep01(reachNorm * 0.08, reachNorm * 1.18, edgeDist + (n - 0.5) * reachNorm * 0.52);
        let snowA = shoulderFalloff * shoulderFalloff * bankAlpha;

        // Subtle soft slush dusting down the center line
        const centerDist = Math.abs(u - 0.5);
        const centerMask = (1 - smoothstep01(0.012, 0.072, centerDist + (n - 0.5) * 0.032)) * centerSnowAlpha * (0.65 + 0.35 * n);
        snowA = Math.max(snowA, centerMask);

        // Very faint soft frost between tire ruts in each lane
        if (midTrackSlush > 0.01) {
          const dL = Math.abs(u - 0.295);
          const dR = Math.abs(u - 0.705);
          const midD = Math.min(dL, dR);
          const midMask = (1 - smoothstep01(0.008, 0.056, midD + (n - 0.5) * 0.025)) * midTrackSlush * (0.4 + 0.6 * n);
          snowA = Math.max(snowA, midMask);
        }

        // Light overall cold frost veil
        snowA = Math.max(snowA, frostWash * (0.55 + 0.45 * n));

        // Gently keep dark damp tire tracks clearer & smoother
        const rutDist = Math.min(
          Math.abs(u - 0.215),
          Math.abs(u - 0.375),
          Math.abs(u - 0.625),
          Math.abs(u - 0.785)
        );
        const rutClear = 1 - smoothstep01(0.018, 0.082, rutDist);
        snowA *= 1 - rutClear * (isBridge ? 0.55 : 0.72);

        const alpha = Math.max(0, Math.min(1, snowA));
        const cool = 0.88 + 0.12 * n;
        const idx = (y * size + x) * 4;
        data[idx] = Math.round(234 * cool + 12 * alpha);
        data[idx + 1] = Math.round(239 * cool + 10 * alpha);
        data[idx + 2] = Math.round(246 * cool + 8 * alpha);
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    maskCtx.putImageData(img, 0, 0);
    ctx.drawImage(maskC, 0, 0);

    // Soft damp tire-track ruts for gentle wet depth without crushing road albedo black
    const rutAlpha = isBridge ? 0.10 : 0.15;
    for (const rutNorm of [0.215, 0.375, 0.625, 0.785]) {
      const rx = size * rutNorm;
      const rw = size * 0.072;
      const rg = ctx.createLinearGradient(rx - rw, 0, rx + rw, 0);
      rg.addColorStop(0, 'rgba(54,60,70,0)');
      rg.addColorStop(0.5, `rgba(48,54,64,${rutAlpha})`);
      rg.addColorStop(1, 'rgba(54,60,70,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(rx - rw, 0, rw * 2, size);
    }

    // Fine delicate snow/salt grain so close-up road feels tactile without hard dots
    const gritCount = Math.round(size * 3.8);
    for (let i = 0; i < gritCount; i++) {
      const gx = hash2(i, 1, seed + 53) * size;
      const gy = hash2(i, 2, seed + 53) * size;
      const distEdge = Math.min(gx, size - gx) / (size * 0.5);
      const inSnow = distEdge < 0.24;
      const sz = 1.0 + hash2(i, 4, seed + 53) * (inSnow ? 1.8 : 1.3);
      ctx.fillStyle =
        hash2(i, 3, seed + 53) > (inSnow ? 0.3 : 0.75)
          ? `rgba(244,248,254,${inSnow ? 0.22 : 0.11})`
          : `rgba(42,46,52,${inSnow ? 0.08 : 0.14})`;
      ctx.fillRect(gx, gy, sz, sz * 0.85);
    }

    // Weathered double-yellow center line softly visible beneath light center dusting
    if (!isBridge) {
      ctx.fillStyle = 'rgba(226,184,74,0.58)';
      ctx.fillRect(size * 0.5 - 6.0, 16, 4.0, 212);
      ctx.fillRect(size * 0.5 + 2.0, 16, 4.0, 212);
      ctx.fillRect(size * 0.5 - 6.0, 272, 4.0, 212);
      ctx.fillRect(size * 0.5 + 2.0, 272, 4.0, 212);
    }
  };

  // 30a. Snow-packed Pitch/Asphalt Road (~40% lighter snow, silky smooth feathered edges!)
  const [snC, snCtx] = makeCanvas(roadRes, roadRes);
  snCtx.drawImage(dryC, 0, 0);
  paintSnowRoadOverlay(snCtx, roadRes, {
    bankReach: 64,
    bankAlpha: 0.78,
    centerSnowAlpha: 0.44,
    midTrackSlush: 0.20,
    frostWash: 0.04,
    seed: 311,
  });
  const snowPavement = finalizeTexture(snC, ani, 1, 4);

  // 30b. Snow-packed Wet Valley Asphalt (seamlessly matches snowPavement)
  const [snWetC, snWetCtx] = makeCanvas(roadRes, roadRes);
  snWetCtx.drawImage(wetC, 0, 0);
  paintSnowRoadOverlay(snWetCtx, roadRes, {
    bankReach: 64,
    bankAlpha: 0.78,
    centerSnowAlpha: 0.44,
    midTrackSlush: 0.20,
    frostWash: 0.04,
    seed: 317,
  });
  const snowWetPavement = finalizeTexture(snWetC, ani, 1, 4);

  // 30c. Snow-packed Off-Road Gravel & Dirt Track (~40% less snow, silky feathered seamless edges!)
  const [snGravC, snGravCtx] = makeCanvas(roadRes, roadRes);
  snGravCtx.drawImage(gravC, 0, 0);
  // Build smooth per-pixel off-road snow blanket letting rich gravel/earth tire ruts dominate cleanly
  const [snGravMaskC, snGravMaskCtx] = makeCanvas(roadRes, roadRes);
  const gImg = snGravMaskCtx.createImageData(roadRes, roadRes);
  const gData = gImg.data;
  for (let y = 0; y < roadRes; y++) {
    const v = y / roadRes;
    for (let x = 0; x < roadRes; x++) {
      const u = x / roadRes;
      const n = fbmTileY(u, v, 331);
      const edgeDist = Math.min(u, 1 - u);
      // Soft thicker snow toward shoulders, lighter smooth dusting across middle
      const shoulder = (1 - smoothstep01(0.03, 0.28, edgeDist + (n - 0.5) * 0.09)) * 0.76;
      const center = (1 - smoothstep01(0.02, 0.14, Math.abs(u - 0.5) + (n - 0.5) * 0.07)) * 0.40;
      let a = Math.max(shoulder, center, 0.18 + 0.22 * n);
      // Clear two wide smooth brownish gravel tire tracks naturally
      const rutDist = Math.min(Math.abs(u - 0.30), Math.abs(u - 0.70));
      const rutClear = 1 - smoothstep01(0.03, 0.16, rutDist + (n - 0.5) * 0.05);
      a *= 1 - rutClear * 0.78;
      a = Math.max(0, Math.min(0.84, a));
      const idx = (y * roadRes + x) * 4;
      const cool = 0.90 + 0.10 * n;
      gData[idx] = Math.round(234 * cool);
      gData[idx + 1] = Math.round(239 * cool);
      gData[idx + 2] = Math.round(246 * cool);
      gData[idx + 3] = Math.round(a * 255);
    }
  }
  snGravMaskCtx.putImageData(gImg, 0, 0);
  snGravCtx.drawImage(snGravMaskC, 0, 0);

  // Fine subtle gravel & snow grain for close-up tactile depth
  for (let i = 0; i < 2800; i++) {
    const gx = hash2(i, 1, 337) * roadRes;
    const gy = hash2(i, 2, 337) * roadRes;
    const nearRut = Math.abs(gx - roadRes * 0.30) < 62 || Math.abs(gx - roadRes * 0.70) < 62;
    const tone = hash2(i, 3, 337);
    const sz = 1.0 + hash2(i, 4, 337) * 1.9;
    if (nearRut && tone < 0.60) {
      snGravCtx.fillStyle = tone < 0.30 ? 'rgba(68,58,48,0.28)' : 'rgba(122,106,86,0.22)';
    } else {
      snGravCtx.fillStyle = tone > 0.5 ? 'rgba(246,249,254,0.26)' : 'rgba(176,190,206,0.18)';
    }
    snGravCtx.fillRect(gx, gy, sz, sz * 0.85);
  }
  const snowGravel = finalizeTexture(snGravC, ani, 1, 4);

  // 30d. Snow-packed Steel Bridge Deck (~40% lighter, silky smooth edges)
  const [snBrC, snBrCtx] = makeCanvas(256, 256);
  snBrCtx.drawImage(brC, 0, 0);
  paintSnowRoadOverlay(snBrCtx, 256, {
    bankReach: 28,
    bankAlpha: 0.72,
    centerSnowAlpha: 0.34,
    midTrackSlush: 0.16,
    frostWash: 0.04,
    seed: 347,
    isBridge: true,
  });
  const snowBridgeDeck = finalizeTexture(snBrC, ani, 1, 6);

  // 30e. Snow-blanketed Roadside Shoulders (smoothly connects snowy road edges to terrain)
  const [snShC, snShCtx] = makeCanvas(roadRes, roadRes);
  snShCtx.drawImage(gravC, 0, 0);
  snShCtx.fillStyle = 'rgba(232,241,250,0.72)';
  snShCtx.fillRect(0, 0, roadRes, roadRes);
  for (let i = 0; i < 32; i++) {
    const px = hash2(i, 1, 353) * roadRes;
    const py = hash2(i, 2, 353) * roadRes;
    const rad = 42 + hash2(i, 3, 353) * 68;
    const isDrift = i % 3 !== 0;
    for (const wx of [px, px - roadRes, px + roadRes]) {
      for (const wy of [py, py - roadRes, py + roadRes]) {
        const g = snShCtx.createRadialGradient(wx, wy, rad * 0.1, wx, wy, rad);
        g.addColorStop(
          0,
          isDrift ? 'rgba(248,252,255,0.58)' : 'rgba(136,120,98,0.16)'
        );
        g.addColorStop(1, isDrift ? 'rgba(248,252,255,0)' : 'rgba(136,120,98,0)');
        snShCtx.fillStyle = g;
        snShCtx.beginPath();
        snShCtx.arc(wx, wy, rad, 0, Math.PI * 2);
        snShCtx.fill();
      }
    }
  }
  const snowShoulder = finalizeTexture(snShC, ani, 1, 4);

  // 30f. Seamless Terrain Snow Emissive Mask (smooth broad winter snow blanket — zero distant polka dots)
  const [snTmC, snTmCtx] = makeCanvas(512, 512);
  snTmCtx.fillStyle = '#aebbc7';
  snTmCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 36; i++) {
    const px = hash2(i, 1, 367) * 512;
    const py = hash2(i, 2, 367) * 512;
    const rad = 72 + hash2(i, 3, 367) * 110;
    const isSnow = i % 3 !== 0;
    for (const wx of [px, px - 512, px + 512]) {
      for (const wy of [py, py - 512, py + 512]) {
        const g = snTmCtx.createRadialGradient(wx, wy, rad * 0.15, wx, wy, rad);
        g.addColorStop(
          0,
          isSnow ? 'rgba(244,249,255,0.42)' : 'rgba(116,126,136,0.28)'
        );
        g.addColorStop(1, isSnow ? 'rgba(244,249,255,0)' : 'rgba(116,126,136,0)');
        snTmCtx.fillStyle = g;
        snTmCtx.beginPath();
        snTmCtx.arc(wx, wy, rad, 0, Math.PI * 2);
        snTmCtx.fill();
      }
    }
  }
  const snowTerrainMask = finalizeTexture(snTmC, Math.min(4, ani), 1, 1, false);

  // 31. Soft Wispy Feathered Tire Smoke / Dust Plume Sprite
  const [smC, smCtx] = makeCanvas(128, 128);
  smCtx.clearRect(0, 0, 128, 128);
  const lobes = [
    { x: 64, y: 64, r: 58, a: 0.42 },
    { x: 42, y: 50, r: 40, a: 0.28 },
    { x: 86, y: 56, r: 38, a: 0.26 },
    { x: 52, y: 84, r: 36, a: 0.24 },
    { x: 80, y: 80, r: 34, a: 0.22 },
    { x: 62, y: 40, r: 32, a: 0.22 },
  ];
  for (const lb of lobes) {
    const g = smCtx.createRadialGradient(lb.x, lb.y, 0, lb.x, lb.y, lb.r);
    g.addColorStop(0, `rgba(255,255,255,${lb.a})`);
    g.addColorStop(0.38, `rgba(248,250,253,${lb.a * 0.56})`);
    g.addColorStop(0.72, `rgba(240,244,248,${lb.a * 0.16})`);
    g.addColorStop(1, 'rgba(240,244,248,0)');
    smCtx.fillStyle = g;
    smCtx.beginPath();
    smCtx.arc(lb.x, lb.y, lb.r, 0, Math.PI * 2);
    smCtx.fill();
  }
  const smokePuff = finalizeTexture(smC, 1, 1, 1);
  smokePuff.wrapS = THREE.ClampToEdgeWrapping;
  smokePuff.wrapT = THREE.ClampToEdgeWrapping;

  // 32. Short Soft Curved Anime Grass Card (muted natural greens, zero sharp spikes or neon green)
  const [grC, grCtx] = makeCanvas(128, 128);
  grCtx.clearRect(0, 0, 128, 128);
  for (let b = 0; b < 18; b++) {
    const bx = 10 + b * 6.2 + (hash2(b, 1, 101) - 0.5) * 4.5;
    const h = 36 + hash2(b, 2, 101) * 56;
    const lean = (hash2(b, 3, 101) - 0.45) * 32;
    const w = 4.2 + hash2(b, 4, 101) * 3.4;
    const gg = grCtx.createLinearGradient(bx, 128, bx + lean, 128 - h);
    gg.addColorStop(0, '#446d34');
    gg.addColorStop(0.55, '#628c3e');
    gg.addColorStop(1, '#84ab4e');
    grCtx.fillStyle = gg;
    grCtx.beginPath();
    grCtx.moveTo(bx - w * 0.5, 128);
    grCtx.quadraticCurveTo(bx + lean * 0.35, 128 - h * 0.6, bx + lean, 128 - h);
    grCtx.quadraticCurveTo(bx + lean * 0.52 + w * 0.25, 128 - h * 0.48, bx + w * 0.5, 128);
    grCtx.closePath();
    grCtx.fill();
  }
  const grassTuftCard = finalizeTexture(grC, Math.min(4, ani), 1, 1);
  grassTuftCard.wrapS = THREE.ClampToEdgeWrapping;
  grassTuftCard.wrapT = THREE.ClampToEdgeWrapping;

  // 33. Stylized Roadside Wildflowers Card (white daisies & Himalayan purple lupines)
  const [wfC, wfCtx] = makeCanvas(128, 128);
  wfCtx.clearRect(0, 0, 128, 128);
  for (let b = 0; b < 8; b++) {
    const bx = 18 + b * 13;
    const h = 58 + hash2(b, 2, 113) * 52;
    const lean = (hash2(b, 3, 113) - 0.5) * 22;
    wfCtx.strokeStyle = '#3d6e2e';
    wfCtx.lineWidth = 3.5;
    wfCtx.beginPath();
    wfCtx.moveTo(bx, 128);
    wfCtx.quadraticCurveTo(bx + lean * 0.5, 128 - h * 0.5, bx + lean, 128 - h);
    wfCtx.stroke();
    // Flower head
    const fx = bx + lean;
    const fy = 128 - h;
    if (b % 3 === 0) {
      // Purple lupine spike
      wfCtx.fillStyle = '#8b68c8';
      for (let p = 0; p < 4; p++) {
        wfCtx.beginPath();
        wfCtx.arc(fx + (p % 2 === 0 ? -3 : 3), fy + p * 6, 4.8, 0, Math.PI * 2);
        wfCtx.fill();
      }
      wfCtx.fillStyle = '#c4a8f0';
      wfCtx.beginPath();
      wfCtx.arc(fx, fy - 2, 3.8, 0, Math.PI * 2);
      wfCtx.fill();
    } else {
      // Crisp white wild daisy
      wfCtx.fillStyle = '#f8fafc';
      wfCtx.beginPath();
      wfCtx.arc(fx, fy, 6.2, 0, Math.PI * 2);
      wfCtx.fill();
      wfCtx.fillStyle = '#fbbf24';
      wfCtx.beginPath();
      wfCtx.arc(fx, fy, 2.6, 0, Math.PI * 2);
      wfCtx.fill();
    }
  }
  const wildflowerCard = finalizeTexture(wfC, Math.min(4, ani), 1, 1);
  wildflowerCard.wrapS = THREE.ClampToEdgeWrapping;
  wildflowerCard.wrapT = THREE.ClampToEdgeWrapping;

  // 34. Lush Roadside Fern Fronds Card
  const [frC, frCtx] = makeCanvas(128, 128);
  frCtx.clearRect(0, 0, 128, 128);
  for (const ang of [-0.55, -0.18, 0.22, 0.58]) {
    frCtx.save();
    frCtx.translate(64, 126);
    frCtx.rotate(ang);
    frCtx.strokeStyle = '#2d5c2b';
    frCtx.lineWidth = 3;
    frCtx.beginPath();
    frCtx.moveTo(0, 0);
    frCtx.lineTo(0, -104);
    frCtx.stroke();
    for (let y = -16; y >= -98; y -= 12) {
      const span = (1 - Math.abs(y) / 118) * 20 + 5;
      frCtx.fillStyle = y < -60 ? '#5c943e' : '#3a7031';
      frCtx.beginPath();
      frCtx.ellipse(-span * 0.55, y, span * 0.6, 4.2, -0.25, 0, Math.PI * 2);
      frCtx.fill();
      frCtx.beginPath();
      frCtx.ellipse(span * 0.55, y, span * 0.6, 4.2, 0.25, 0, Math.PI * 2);
      frCtx.fill();
    }
    frCtx.restore();
  }
  const fernCard = finalizeTexture(frC, Math.min(4, ani), 1, 1);
  fernCard.wrapS = THREE.ClampToEdgeWrapping;
  fernCard.wrapT = THREE.ClampToEdgeWrapping;

  // 35. Feathered Warm Night Headlight Twin-Beam Pool (zero clipped rectangular edges)
  const [hpC, hpCtx] = makeCanvas(256, 256);
  hpCtx.clearRect(0, 0, 256, 256);
  // Draw two soft diverging headlight ellipses plus central throw, all strictly inside [0..256]
  const drawSoftBeam = (cx: number, cy: number, rx: number, ry: number, angle: number, alpha: number) => {
    hpCtx.save();
    hpCtx.translate(cx, cy);
    hpCtx.rotate(angle);
    hpCtx.scale(rx, ry);
    const g = hpCtx.createRadialGradient(0, 0, 0.04, 0, 0, 1.0);
    g.addColorStop(0, `rgba(255, 242, 204, ${alpha})`);
    g.addColorStop(0.38, `rgba(255, 224, 156, ${alpha * 0.55})`);
    g.addColorStop(0.72, `rgba(255, 202, 120, ${alpha * 0.16})`);
    g.addColorStop(1, 'rgba(255, 190, 108, 0)');
    hpCtx.fillStyle = g;
    hpCtx.beginPath();
    hpCtx.arc(0, 0, 1.0, 0, Math.PI * 2);
    hpCtx.fill();
    hpCtx.restore();
  };
  hpCtx.globalCompositeOperation = 'lighter';
  // Left & right warm core cones fanning gently ahead (top = far forward, bottom = bumper)
  drawSoftBeam(108, 178, 34, 62, -0.18, 0.42);
  drawSoftBeam(148, 178, 34, 62, 0.18, 0.42);
  // Wide soft forward spill reaching gracefully toward the horizon without touching edges
  drawSoftBeam(128, 134, 86, 104, 0, 0.34);
  hpCtx.globalCompositeOperation = 'source-over';
  // Multiply by a smooth bottom/edge fade mask so alpha is strictly 0 at all 4 borders
  const maskC = document.createElement('canvas');
  maskC.width = 256;
  maskC.height = 256;
  const mCtx = maskC.getContext('2d')!;
  mCtx.fillStyle = '#fff';
  mCtx.fillRect(0, 0, 256, 256);
  const bFade = mCtx.createLinearGradient(0, 256, 0, 206);
  bFade.addColorStop(0, 'rgba(0,0,0,1)');
  bFade.addColorStop(1, 'rgba(0,0,0,0)');
  mCtx.globalCompositeOperation = 'destination-out';
  mCtx.fillStyle = bFade;
  mCtx.fillRect(0, 206, 256, 50);
  const tFade = mCtx.createLinearGradient(0, 0, 0, 40);
  tFade.addColorStop(0, 'rgba(0,0,0,1)');
  tFade.addColorStop(1, 'rgba(0,0,0,0)');
  mCtx.fillStyle = tFade;
  mCtx.fillRect(0, 0, 256, 40);
  hpCtx.globalCompositeOperation = 'destination-in';
  hpCtx.drawImage(maskC, 0, 0);
  hpCtx.globalCompositeOperation = 'source-over';

  const headlightPool = finalizeTexture(hpC, 1, 1, 1);
  headlightPool.wrapS = THREE.ClampToEdgeWrapping;
  headlightPool.wrapT = THREE.ClampToEdgeWrapping;

  // 36. Painterly Anime Alpha-Cutout Tree Foliage Cluster Cards (matching Refs 1, 2, 3, 4, 5 & 7)
  const buildFoliageClusterCard = (
    seed: number,
    shadowPalette: string[],
    midPalette: string[],
    lightPalette: string[],
    leafCount = 135,
    accentLeaves?: { color: string; count: number }
  ): THREE.CanvasTexture => {
    const [fc, fctx] = makeCanvas(256, 256);
    fctx.clearRect(0, 0, 256, 256);

    // Optional tucked green foliage behind red rhododendron blooms
    if (accentLeaves) {
      for (let i = 0; i < accentLeaves.count; i++) {
        const ang = hash2(i, 1, seed + 50) * Math.PI * 2;
        const dist = 16 + Math.pow(hash2(i, 2, seed + 50), 0.72) * 76;
        const cx = 128 + Math.cos(ang) * dist;
        const cy = 134 + Math.sin(ang) * dist * 0.88;
        const rx = 10 + hash2(i, 3, seed + 50) * 14;
        const ry = 7 + hash2(i, 4, seed + 50) * 9;
        fctx.fillStyle = accentLeaves.color;
        fctx.beginPath();
        fctx.ellipse(cx, cy, rx, ry, ang, 0, Math.PI * 2);
        fctx.fill();
      }
    }

    // 3 painterly passes: cool shaded interior/bottom -> lush mid -> bright sunlit top-left puffs
    const passes: { colors: string[]; biasX: number; biasY: number; count: number; scale: number }[] = [
      { colors: shadowPalette, biasX: 10, biasY: 22, count: Math.round(leafCount * 0.42), scale: 1.05 },
      { colors: midPalette, biasX: 0, biasY: 0, count: Math.round(leafCount * 0.36), scale: 0.92 },
      { colors: lightPalette, biasX: -12, biasY: -22, count: Math.round(leafCount * 0.34), scale: 0.78 },
    ];

    passes.forEach((p, pIdx) => {
      for (let i = 0; i < p.count; i++) {
        // Cluster around 5 organic sub-lobes so silhouettes stay airy and irregular (zero round discs!)
        const lobeIdx = i % 5;
        const lobeAng = lobeIdx * 1.2566 + seed * 0.37;
        const lobeRad = lobeIdx === 0 ? 0 : 42 + hash2(lobeIdx, 9, seed) * 20;
        const lx = 128 + p.biasX + Math.cos(lobeAng) * lobeRad;
        const ly = 128 + p.biasY + Math.sin(lobeAng) * lobeRad * 0.86;
        const a = hash2(i, pIdx + 1, seed) * Math.PI * 2;
        const r = Math.pow(hash2(i, pIdx + 5, seed), 0.78) * 44;
        const px = Math.max(18, Math.min(238, lx + Math.cos(a) * r));
        const py = Math.max(18, Math.min(238, ly + Math.sin(a) * r));
        const w = (8 + hash2(i, pIdx + 9, seed) * 14) * p.scale;
        const h = (5 + hash2(i, pIdx + 13, seed) * 9) * p.scale;
        const rot = hash2(i, pIdx + 17, seed) * Math.PI;
        fctx.fillStyle = p.colors[i % p.colors.length];
        fctx.beginPath();
        fctx.ellipse(px, py, w, h, rot, 0, Math.PI * 2);
        fctx.fill();
      }
    });

    const tex = finalizeTexture(fc, Math.min(4, ani), 1, 1);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  };

  // Ref 4 & 5: sunlit bright lime/emerald tops + cool teal-slate shaded undersides
  const broadleafLeafCard = buildFoliageClusterCard(
    201,
    ['#365f5a', '#3f6e5c', '#4a7a5c'],
    ['#54963e', '#65ab3c', '#4c883a'],
    ['#9de045', '#b4eb4f', '#89d03c'],
    155
  );

  // Ref 1, 2 & 7: soft sakura pink / pale blush canopy clusters
  const blossomLeafCard = buildFoliageClusterCard(
    307,
    ['#b86d8a', '#c97d98', '#a6607d'],
    ['#eba0b8', '#f2b0c6', '#e093ad'],
    ['#ffd9e6', '#ffe8f0', '#fbc7da'],
    150
  );

  // Ref 3: vibrant crimson-coral Himalayan rhododendron clusters with dark green underside leaves
  const rhodoLeafCard = buildFoliageClusterCard(
    419,
    ['#8d1828', '#a31d2d', '#7c1422'],
    ['#cf2438', '#df2b3f', '#be1f33'],
    ['#f54a5a', '#ff6470', '#eb384a'],
    145,
    { color: '#295729', count: 32 }
  );

  // Stylized Himalayan pine needle spray card (radiating layered twigs)
  const [pnC, pnCtx] = makeCanvas(256, 256);
  pnCtx.clearRect(0, 0, 256, 256);
  for (let b = 0; b < 7; b++) {
    const baseAng = -Math.PI * 0.5 + (b - 3) * 0.34;
    const len = 84 + (b % 2 === 0 ? 18 : 0);
    pnCtx.save();
    pnCtx.translate(128, 224);
    pnCtx.rotate(baseAng * 0.72);
    pnCtx.strokeStyle = '#3b2e22';
    pnCtx.lineWidth = 4;
    pnCtx.beginPath();
    pnCtx.moveTo(0, 0);
    pnCtx.lineTo(0, -len);
    pnCtx.stroke();
    for (let y = -16; y >= -len; y -= 8) {
      const span = (1 - Math.abs(y) / (len + 24)) * 34 + 10;
      const shade = y < -len * 0.65 ? '#5b8a42' : y < -len * 0.35 ? '#3a6636' : '#26482b';
      pnCtx.fillStyle = shade;
      pnCtx.beginPath();
      pnCtx.ellipse(-span * 0.48, y, span * 0.56, 5.5, -0.35, 0, Math.PI * 2);
      pnCtx.fill();
      pnCtx.beginPath();
      pnCtx.ellipse(span * 0.48, y, span * 0.56, 5.5, 0.35, 0, Math.PI * 2);
      pnCtx.fill();
    }
    pnCtx.restore();
  }
  const pineNeedleCard = finalizeTexture(pnC, Math.min(4, ani), 1, 1);
  pineNeedleCard.wrapS = THREE.ClampToEdgeWrapping;
  pineNeedleCard.wrapT = THREE.ClampToEdgeWrapping;

  // Painterly warm brown ridged bark texture
  const [bkC, bkCtx] = makeCanvas(128, 256);
  bkCtx.fillStyle = '#735844';
  bkCtx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 42; i++) {
    const x = hash2(i, 1, 509) * 128;
    const w = 3 + hash2(i, 2, 509) * 8;
    bkCtx.fillStyle = i % 2 === 0 ? 'rgba(156,125,97,0.44)' : 'rgba(82,61,47,0.42)';
    bkCtx.fillRect(x, 0, w, 256);
  }
  const barkTexture = finalizeTexture(bkC, Math.min(4, ani), 1, 2);

  const all = [
    dryPavement,
    wetPavement,
    gravelRoad,
    mudShoulder,
    bridgeDeck,
    stoneWall,
    slateRoof,
    rustyRoof,
    garageSign,
    teaShopSign,
    licensePlate,
    doorNumber,
    bollardStripe,
    contactShadow,
    dustPuff,
    tireTrack,
    dandagaunBoard,
    pakhobariBoard,
    hawakholaBoard,
    dandagaunGateBanner,
    rallyStartBanner,
    nepalFlag,
    terrainGround,
    riverWater,
    truenoBadge,
    skyCloudLayer,
    moonSurface,
    streetLightPool,
    finishBanner,
    finishRoadStrip,
    shrijanShopSign,
    shrijanGoldGlass,
    shrijanUpperGlass,
    shrijanShopShelf,
    shrijanShopCounter,
    shrijanBalconyLattice,
    dryPavementNormal,
    dryPavementRoughness,
    wetPavementNormal,
    wetPavementRoughness,
    gravelNormal,
    gravelRoughness,
    stoneWallNormal,
    terrainNormal,
    snowPavement,
    snowWetPavement,
    snowGravel,
    snowBridgeDeck,
    snowShoulder,
    snowTerrainMask,
    smokePuff,
    grassTuftCard,
    wildflowerCard,
    fernCard,
    headlightPool,
    broadleafLeafCard,
    blossomLeafCard,
    rhodoLeafCard,
    pineNeedleCard,
    barkTexture,
  ];

  return {
    dryPavement,
    wetPavement,
    gravelRoad,
    mudShoulder,
    bridgeDeck,
    stoneWall,
    slateRoof,
    rustyRoof,
    garageSign,
    teaShopSign,
    licensePlate,
    doorNumber,
    bollardStripe,
    contactShadow,
    dustPuff,
    tireTrack,
    dandagaunBoard,
    pakhobariBoard,
    hawakholaBoard,
    dandagaunGateBanner,
    rallyStartBanner,
    nepalFlag,
    terrainGround,
    riverWater,
    truenoBadge,
    skyCloudLayer,
    moonSurface,
    streetLightPool,
    finishBanner,
    finishRoadStrip,
    shrijanShopSign,
    shrijanGoldGlass,
    shrijanUpperGlass,
    shrijanShopShelf,
    shrijanShopCounter,
    shrijanBalconyLattice,
    dryPavementNormal,
    dryPavementRoughness,
    wetPavementNormal,
    wetPavementRoughness,
    gravelNormal,
    gravelRoughness,
    stoneWallNormal,
    terrainNormal,
    snowPavement,
    snowWetPavement,
    snowGravel,
    snowBridgeDeck,
    snowShoulder,
    snowTerrainMask,
    smokePuff,
    grassTuftCard,
    wildflowerCard,
    fernCard,
    headlightPool,
    broadleafLeafCard,
    blossomLeafCard,
    rhodoLeafCard,
    pineNeedleCard,
    barkTexture,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
