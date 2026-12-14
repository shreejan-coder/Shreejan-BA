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
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const ani = Math.max(1, Math.min(8, maxAnisotropy));

  // 1. Dry Pavement (silky-clean slate asphalt with smooth tonal tire paths & crisp markings, zero speckle noise)
  const [dryC, dryCtx] = makeCanvas(256, 256);
  const dryBaseGrad = dryCtx.createLinearGradient(0, 0, 256, 0);
  dryBaseGrad.addColorStop(0, '#3e444c');
  dryBaseGrad.addColorStop(0.14, '#474e57');
  dryBaseGrad.addColorStop(0.5, '#4b525c');
  dryBaseGrad.addColorStop(0.86, '#474e57');
  dryBaseGrad.addColorStop(1, '#3e444c');
  dryCtx.fillStyle = dryBaseGrad;
  dryCtx.fillRect(0, 0, 256, 256);

  // Subtle soft organic tonal variation (wide low-contrast washes, zero grain)
  for (let i = 0; i < 18; i++) {
    const bx = (i * 73) % 256;
    const by = (i * 137) % 256;
    const r = 34 + (i % 4) * 14;
    const g = dryCtx.createRadialGradient(bx, by, 4, bx, by, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(96,104,116,0.08)' : 'rgba(26,30,36,0.08)');
    g.addColorStop(1, 'rgba(68,74,82,0)');
    dryCtx.fillStyle = g;
    dryCtx.fillRect(0, 0, 256, 256);
  }

  // Smooth worn wheel-path shading
  for (const laneX of [80, 176]) {
    const laneGrad = dryCtx.createLinearGradient(laneX - 24, 0, laneX + 24, 0);
    laneGrad.addColorStop(0, 'rgba(26,30,36,0)');
    laneGrad.addColorStop(0.5, 'rgba(24,28,34,0.18)');
    laneGrad.addColorStop(1, 'rgba(26,30,36,0)');
    dryCtx.fillStyle = laneGrad;
    dryCtx.fillRect(laneX - 24, 0, 48, 256);
  }

  // Crisp outer edge lines + subtle centerline dashed markings
  dryCtx.fillStyle = 'rgba(245,245,240,0.42)';
  dryCtx.fillRect(14, 0, 5, 256);
  dryCtx.fillRect(237, 0, 5, 256);
  dryCtx.fillStyle = 'rgba(250,204,21,0.34)';
  dryCtx.fillRect(126, 18, 4, 86);
  dryCtx.fillRect(126, 146, 4, 86);
  const dryPavement = finalizeTexture(dryC, ani, 1, 4);

  // 2. Wet Pavement (smooth dark rain-slicked slate with clean specular wheel tracks)
  const [wetC, wetCtx] = makeCanvas(256, 256);
  const wetBaseGrad = wetCtx.createLinearGradient(0, 0, 256, 0);
  wetBaseGrad.addColorStop(0, '#1e242c');
  wetBaseGrad.addColorStop(0.5, '#252c35');
  wetBaseGrad.addColorStop(1, '#1e242c');
  wetCtx.fillStyle = wetBaseGrad;
  wetCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 16; i++) {
    const bx = (i * 61) % 256;
    const by = (i * 113) % 256;
    const r = 32 + (i % 4) * 16;
    const g = wetCtx.createRadialGradient(bx, by, 4, bx, by, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(110,145,180,0.09)' : 'rgba(15,20,28,0.1)');
    g.addColorStop(1, 'rgba(36,41,48,0)');
    wetCtx.fillStyle = g;
    wetCtx.fillRect(0, 0, 256, 256);
  }

  const sheenGrad = wetCtx.createLinearGradient(0, 0, 256, 0);
  sheenGrad.addColorStop(0, 'rgba(130,165,200,0.04)');
  sheenGrad.addColorStop(0.32, 'rgba(165,195,220,0.22)');
  sheenGrad.addColorStop(0.5, 'rgba(120,150,180,0.05)');
  sheenGrad.addColorStop(0.68, 'rgba(165,195,220,0.22)');
  sheenGrad.addColorStop(1, 'rgba(130,165,200,0.04)');
  wetCtx.fillStyle = sheenGrad;
  wetCtx.fillRect(0, 0, 256, 256);
  wetCtx.fillStyle = 'rgba(220,232,240,0.3)';
  wetCtx.fillRect(14, 0, 5, 256);
  wetCtx.fillRect(237, 0, 5, 256);
  const wetPavement = finalizeTexture(wetC, ani, 1, 4);

  // 3. Gravel Road (compacted darker twin wheel paths, pale center crown, smooth earth washes without speckle noise)
  const [gravC, gravCtx] = makeCanvas(256, 256);
  const gravBase = gravCtx.createLinearGradient(0, 0, 256, 0);
  gravBase.addColorStop(0, '#967b59');
  gravBase.addColorStop(0.16, '#aa8e6b');
  gravBase.addColorStop(0.5, '#b69b77');
  gravBase.addColorStop(0.84, '#aa8e6b');
  gravBase.addColorStop(1, '#967b59');
  gravCtx.fillStyle = gravBase;
  gravCtx.fillRect(0, 0, 256, 256);

  // Twin darker compacted wheel ruts
  const rutGradL = gravCtx.createLinearGradient(44, 0, 98, 0);
  rutGradL.addColorStop(0, 'rgba(90,71,48,0)');
  rutGradL.addColorStop(0.5, 'rgba(84,65,44,0.44)');
  rutGradL.addColorStop(1, 'rgba(90,71,48,0)');
  gravCtx.fillStyle = rutGradL;
  gravCtx.fillRect(44, 0, 54, 256);

  const rutGradR = gravCtx.createLinearGradient(158, 0, 212, 0);
  rutGradR.addColorStop(0, 'rgba(90,71,48,0)');
  rutGradR.addColorStop(0.5, 'rgba(84,65,44,0.44)');
  rutGradR.addColorStop(1, 'rgba(90,71,48,0)');
  gravCtx.fillStyle = rutGradR;
  gravCtx.fillRect(158, 0, 54, 256);

  // Soft wide earth tonal modulation (no pixel speckles)
  for (let i = 0; i < 24; i++) {
    const bx = (i * 89) % 256;
    const by = (i * 149) % 256;
    const r = 18 + (i % 4) * 9;
    const g = gravCtx.createRadialGradient(bx, by, 2, bx, by, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(196,170,132,0.1)' : 'rgba(104,82,56,0.1)');
    g.addColorStop(1, 'rgba(170,142,107,0)');
    gravCtx.fillStyle = g;
    gravCtx.fillRect(0, 0, 256, 256);
  }
  const gravelRoad = finalizeTexture(gravC, ani, 1, 4);

  // 4. Muddy Shoulder (smooth organic soil washes)
  const [mudC, mudCtx] = makeCanvas(256, 256);
  mudCtx.fillStyle = '#533b28';
  mudCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 20; i++) {
    const x = (i * 97) % 256;
    const y = (i * 53) % 256;
    const r = 20 + (i % 4) * 10;
    const g = mudCtx.createRadialGradient(x, y, 3, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(96,68,46,0.16)' : 'rgba(54,36,24,0.16)');
    g.addColorStop(1, 'rgba(83,59,40,0)');
    mudCtx.fillStyle = g;
    mudCtx.fillRect(0, 0, 256, 256);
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
    'डाँडागाउँ',
    'DANDAGAUN',
    '1,480 m',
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

  // 16. Dandagaun Masonry Village Gate Banner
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
  gbCtx.fillText('स्वागतम् · डाँडागाउँ', 384, 62);
  gbCtx.fillStyle = '#1c1917';
  gbCtx.font = `bold 28px ${FUTURA_STACK}`;
  gbCtx.fillText('WELCOME TO DANDAGAUN  ·  DRIVE SAFELY', 384, 114);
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

  // 19. Silky-Clean Ground / Terrain Base Texture (soft organic meadow washes, zero moire speckle noise)
  const [tgC, tgCtx] = makeCanvas(512, 512);
  tgCtx.fillStyle = '#d9ddd4';
  tgCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 64; i++) {
    const bx = (i * 173) % 512;
    const by = (i * 269) % 512;
    const rad = 28 + (i % 5) * 12;
    const isLight = i % 2 === 0;
    for (const wx of [bx, bx - 512, bx + 512]) {
      for (const wy of [by, by - 512, by + 512]) {
        const g = tgCtx.createRadialGradient(wx, wy, 4, wx, wy, rad);
        g.addColorStop(
          0,
          isLight ? 'rgba(232,238,226,0.12)' : 'rgba(182,190,174,0.11)'
        );
        g.addColorStop(1, 'rgba(217,221,212,0)');
        tgCtx.fillStyle = g;
        tgCtx.beginPath();
        tgCtx.arc(wx, wy, rad, 0, Math.PI * 2);
        tgCtx.fill();
      }
    }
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
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
