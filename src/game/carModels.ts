import * as THREE from 'three';
import { CAR_COLOR_OPTIONS } from './career';
import { createMountedLicensePlates, findCarPlateAnchors } from './licensePlate';
import type { RallyCarRig } from './models';
import type { ProceduralTextureSet } from './textures';
import type { CarColorId, CarModelId, UpgradeId } from './types';

interface CarMaterialPalette {
  paint: THREE.MeshPhysicalMaterial;
  accentStripe: THREE.MeshStandardMaterial;
  trimBeige: THREE.MeshStandardMaterial;
  matteBlack: THREE.MeshStandardMaterial;
  carbon: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  darkGrey: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  blueGlass: THREE.MeshPhysicalMaterial;
  mudflap: THREE.MeshStandardMaterial;
  headlightWhite: THREE.MeshStandardMaterial;
  headlightWarm: THREE.MeshStandardMaterial;
  headlightYellow: THREE.MeshStandardMaterial;
  amber: THREE.MeshStandardMaterial;
  brakeLightsMat: THREE.MeshStandardMaterial;
  rollCage: THREE.MeshStandardMaterial;
}

interface WheelStyle {
  radius: number;
  width: number;
  spokes: number;
  rimColor: number;
  barrelColor: number;
  caliperColor: number;
  deepDish: boolean;
  lugCount: number;
  lugHeight: number;
  xFront: number;
  xRear: number;
  zFront: number;
  zRear: number;
}

function createMaterialPalette(
  colorId: CarColorId,
  mudflapOverride?: number
): CarMaterialPalette {
  const palette =
    CAR_COLOR_OPTIONS.find((c) => c.id === colorId) ?? CAR_COLOR_OPTIONS[0];

  const paint = new THREE.MeshPhysicalMaterial({
    color: palette.primaryHex,
    roughness: 0.28,
    metalness: 0.26,
    clearcoat: 0.75,
    clearcoatRoughness: 0.16,
  });

  const accentStripe = new THREE.MeshStandardMaterial({
    color: palette.stripeHex,
    roughness: 0.42,
    metalness: 0.1,
  });

  const trimBeige = new THREE.MeshStandardMaterial({
    color: palette.trimHex,
    roughness: 0.68,
    metalness: 0.06,
  });

  const matteBlack = new THREE.MeshStandardMaterial({
    color: 0x1a1c20,
    roughness: 0.86,
    metalness: 0.08,
  });

  const carbon = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.72,
    metalness: 0.16,
  });

  const chrome = new THREE.MeshStandardMaterial({
    color: 0xe5e7eb,
    roughness: 0.16,
    metalness: 0.9,
  });

  const darkGrey = new THREE.MeshStandardMaterial({
    color: 0x62676f,
    roughness: 0.46,
    metalness: 0.25,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x16212c,
    roughness: 0.08,
    metalness: 0.14,
    transparent: true,
    opacity: 0.74,
    clearcoat: 0.9,
  });

  const blueGlass = new THREE.MeshPhysicalMaterial({
    color: 0x123980,
    roughness: 0.09,
    metalness: 0.18,
    transparent: true,
    opacity: 0.84,
    clearcoat: 0.85,
  });

  const mudflap = new THREE.MeshStandardMaterial({
    color: mudflapOverride ?? palette.mudflapHex,
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const headlightWhite = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    emissive: 0xeef6ff,
    emissiveIntensity: 0,
    roughness: 0.14,
  });

  const headlightWarm = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfde047,
    emissiveIntensity: 0,
    roughness: 0.16,
  });

  const headlightYellow = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xeab308,
    emissiveIntensity: 0,
    roughness: 0.18,
  });

  const amber = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.4,
    roughness: 0.22,
  });

  const brakeLightsMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0x660a0a,
    emissiveIntensity: 0.65,
    roughness: 0.22,
  });

  const rollCage = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.32,
    metalness: 0.78,
  });

  return {
    paint,
    accentStripe,
    trimBeige,
    matteBlack,
    carbon,
    chrome,
    darkGrey,
    glass,
    blueGlass,
    mudflap,
    headlightWhite,
    headlightWarm,
    headlightYellow,
    amber,
    brakeLightsMat,
    rollCage,
  };
}

function buildExtrudedSideProfile(
  points: [number, number][],
  width: number,
  bevelSize = 0.03,
  bevelThickness = 0.035
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.lineTo(points[0][0], points[0][1]);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevelSize > 0,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function buildWheelSet(
  group: THREE.Group,
  style: WheelStyle,
  tireMat: THREE.MeshStandardMaterial
): {
  frontLeftSteer: THREE.Group;
  frontRightSteer: THREE.Group;
  wheelSpinGroups: THREE.Group[];
} {
  const { radius, width, spokes, rimColor, barrelColor, caliperColor, deepDish, lugCount, lugHeight } =
    style;

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 16);
  tireGeo.rotateZ(Math.PI / 2);

  // Sidewall recessed ring so the wheel barrel sits convincingly inside the tire
  const innerRimRadius = radius * 0.64;
  const barrelGeo = new THREE.CylinderGeometry(
    innerRimRadius,
    innerRimRadius,
    width + 0.008,
    14,
    1,
    true
  );
  barrelGeo.rotateZ(Math.PI / 2);

  const rimBackGeo = new THREE.CylinderGeometry(
    innerRimRadius * 0.96,
    innerRimRadius * 0.96,
    width * 0.65,
    12
  );
  rimBackGeo.rotateZ(Math.PI / 2);

  const rimLipGeo = new THREE.TorusGeometry(innerRimRadius * 0.94, 0.022, 6, 16);
  rimLipGeo.rotateY(Math.PI / 2);

  const hubGeo = new THREE.CylinderGeometry(0.068, 0.068, width * 0.45, 8);
  hubGeo.rotateZ(Math.PI / 2);

  const spokeGeo = new THREE.BoxGeometry(
    deepDish ? 0.028 : 0.032,
    innerRimRadius * 0.86,
    spokes >= 8 ? 0.03 : 0.052
  );

  const rotorGeo = new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, 0.025, 12);
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.05, 0.11, 0.08);

  const barrelMat = new THREE.MeshStandardMaterial({
    color: barrelColor,
    roughness: 0.24,
    metalness: 0.85,
    side: THREE.DoubleSide,
  });
  const spokeMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.3,
    metalness: 0.72,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.45,
    metalness: 0.7,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: caliperColor,
    roughness: 0.35,
    metalness: 0.4,
  });
  const darkInnerMat = new THREE.MeshStandardMaterial({
    color: 0x16181c,
    roughness: 0.85,
  });

  const lugGeo = new THREE.BoxGeometry(width * 0.88, lugHeight, 0.058);

  const wheelPositions: { name: string; x: number; z: number; side: number }[] = [
    { name: 'fl', x: -style.xFront, z: style.zFront, side: -1 },
    { name: 'fr', x: style.xFront, z: style.zFront, side: 1 },
    { name: 'rl', x: -style.xRear, z: style.zRear, side: -1 },
    { name: 'rr', x: style.xRear, z: style.zRear, side: 1 },
  ];

  const frontLeftSteer = new THREE.Group();
  const frontRightSteer = new THREE.Group();
  const wheelSpinGroups: THREE.Group[] = [];

  for (const wp of wheelPositions) {
    const steerGroup =
      wp.name === 'fl'
        ? frontLeftSteer
        : wp.name === 'fr'
          ? frontRightSteer
          : new THREE.Group();
    steerGroup.position.set(wp.x, radius, wp.z);

    // Non-spinning brake caliper mounted to the steering knuckle
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wp.side * 0.01, 0.07, 0.1);
    steerGroup.add(caliper);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    const backing = new THREE.Mesh(rimBackGeo, darkInnerMat);
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = -wp.side * 0.02;

    const faceX = wp.side * (deepDish ? width * 0.28 : width * 0.43);
    const lip = new THREE.Mesh(rimLipGeo, barrelMat);
    lip.position.x = wp.side * (width * 0.48);

    const hub = new THREE.Mesh(hubGeo, spokeMat);
    hub.position.x = faceX;

    spinGroup.add(tire, barrel, backing, rotor, lip, hub);

    for (let s = 0; s < spokes; s++) {
      const ang = (s / spokes) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, spokeMat);
      spoke.position.set(
        faceX,
        Math.cos(ang) * (innerRimRadius * 0.46),
        Math.sin(ang) * (innerRimRadius * 0.46)
      );
      spoke.rotation.x = ang;
      spinGroup.add(spoke);
    }

    for (let l = 0; l < lugCount; l++) {
      const ang = (l / lugCount) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, tireMat);
      lug.position.set(
        0,
        Math.cos(ang) * (radius - 0.004),
        Math.sin(ang) * (radius - 0.004)
      );
      lug.rotation.x = -ang;
      spinGroup.add(lug);
    }

    steerGroup.add(spinGroup);
    group.add(steerGroup);
    wheelSpinGroups.push(spinGroup);
  }

  return { frontLeftSteer, frontRightSteer, wheelSpinGroups };
}

function addWheelArchFlares(
  bodyGroup: THREE.Group,
  mat: THREE.Material,
  xWidth: number,
  zCoords: number[],
  archRadius = 0.43,
  thickness = 0.08
): void {
  const archGeo = new THREE.TorusGeometry(archRadius, thickness, 5, 10, Math.PI);
  archGeo.rotateY(Math.PI / 2);
  for (const z of zCoords) {
    for (const side of [-1, 1]) {
      const arch = new THREE.Mesh(archGeo, mat);
      arch.position.set(side * xWidth, 0.38, z);
      arch.castShadow = true;
      bodyGroup.add(arch);
    }
  }
}

function addSideMirrors(
  bodyGroup: THREE.Group,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  stalk = true
): void {
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.1), mat);
    cap.position.set(side * x, y, z);
    bodyGroup.add(cap);
    if (stalk) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.04), mat);
      arm.position.set(side * (x - 0.06), y - 0.04, z);
      bodyGroup.add(arm);
    }
  }
}

function addExhaustTipsAndFlames(
  bodyGroup: THREE.Group,
  chromeMat: THREE.Material,
  positions: { x: number; y: number; z: number; rotY?: number }[],
  flameScale = 1
): THREE.Mesh[] {
  const pipeGeo = new THREE.CylinderGeometry(0.045, 0.048, 0.24, 8);
  pipeGeo.rotateX(Math.PI / 2);

  const flameGeo = new THREE.ConeGeometry(0.11 * flameScale, 0.78 * flameScale, 8);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
  });

  const boostFlames: THREE.Mesh[] = [];
  for (const p of positions) {
    const pipe = new THREE.Mesh(pipeGeo, chromeMat);
    pipe.position.set(p.x, p.y, p.z);
    if (p.rotY) pipe.rotation.y = p.rotY;
    bodyGroup.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    if (p.rotY) {
      flame.rotation.y = p.rotY;
      flame.position.set(
        p.x + Math.sin(p.rotY) * 0.42,
        p.y,
        p.z + Math.cos(p.rotY) * 0.42
      );
    } else {
      flame.position.set(p.x, p.y, p.z + 0.42);
    }
    flame.visible = false;
    bodyGroup.add(flame);
    boostFlames.push(flame);
  }
  return boostFlames;
}

function buildHatchbackBody(
  bodyGroup: THREE.Group,
  mats: CarMaterialPalette,
  textures: ProceduralTextureSet,
  upgrade: UpgradeId | null
): { wheelStyle: WheelStyle; boostFlames: THREE.Mesh[] } {
  const isGravel = upgrade === 'gravel_tires';
  const isShortGear = upgrade === 'shorter_gearing';

  // Lower sculpted body
  const lowerHullGeo = buildExtrudedSideProfile(
    [
      [-1.95, 0.34],
      [-1.92, 0.78],
      [-0.98, 0.88],
      [1.78, 0.88],
      [1.88, 0.42],
      [1.65, 0.34],
    ],
    1.56,
    0.03,
    0.04
  );
  const hullMesh = new THREE.Mesh(lowerHullGeo, mats.paint);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // Roof + pillars
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(1.44, 0.08, 1.48),
    mats.paint
  );
  roofCap.position.set(0, 1.38, 0.14);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  [-0.66, 0.66].forEach((px) => {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.68, 0.11), mats.paint);
    aPillar.position.set(px, 1.12, -0.78);
    aPillar.rotation.x = 0.54;
    aPillar.castShadow = true;
    bodyGroup.add(aPillar);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.54, 0.11), mats.paint);
    bPillar.position.set(px, 1.13, 0.12);
    bodyGroup.add(bPillar);

    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 0.14), mats.paint);
    cPillar.position.set(px, 1.12, 1.24);
    cPillar.rotation.x = -0.84;
    cPillar.castShadow = true;
    bodyGroup.add(cPillar);
  });

  // Lower trim skirt & flared arches
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 3.68), mats.trimBeige);
  skirt.position.set(0, 0.45, -0.02);
  skirt.castShadow = true;
  bodyGroup.add(skirt);

  [-1.18, 1.16].forEach((zPos) => {
    const arch = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.16, 0.82), mats.trimBeige);
    arch.position.set(0, 0.62, zPos);
    bodyGroup.add(arch);
  });

  // Racing stripes
  [-0.14, 0.14].forEach((sx) => {
    const hoodS = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.025, 0.96), mats.accentStripe);
    hoodS.position.set(sx, 0.86, -1.42);
    hoodS.rotation.x = 0.1;
    bodyGroup.add(hoodS);

    const roofS = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.025, 1.48), mats.accentStripe);
    roofS.position.set(sx, 1.425, 0.14);
    bodyGroup.add(roofS);

    const rearDeckS = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.025, 0.36), mats.accentStripe);
    rearDeckS.position.set(sx, 0.915, 1.66);
    bodyGroup.add(rearDeckS);

    const tailS = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.36, 0.03), mats.accentStripe);
    tailS.position.set(sx, 0.68, 1.88);
    bodyGroup.add(tailS);
  });

  // Hood intake louver + wipers + side mirrors + roof rear spoiler lip
  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.24), mats.matteBlack);
  hoodVent.position.set(0, 0.88, -1.16);
  hoodVent.rotation.x = 0.1;
  bodyGroup.add(hoodVent);

  const rearSpoilerLip = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.18), mats.matteBlack);
  rearSpoilerLip.position.set(0, 1.38, 0.92);
  bodyGroup.add(rearSpoilerLip);

  addSideMirrors(bodyGroup, mats.matteBlack, 0.86, 0.96, -0.58);

  // Glass + interior + roll cage + driver
  const interiorFloor = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.12, 2.0), mats.matteBlack);
  interiorFloor.position.set(0, 0.82, 0.25);
  bodyGroup.add(interiorFloor);

  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.62), mats.glass);
  windshield.position.set(0, 1.13, -0.78);
  windshield.rotation.x = -Math.PI * 0.33;
  bodyGroup.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.78), mats.glass);
  rearGlass.position.set(0, 1.13, 1.24);
  rearGlass.rotation.x = 0.73;
  bodyGroup.add(rearGlass);

  [-0.68, 0.68].forEach((sideX) => {
    const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(1.68, 0.44), mats.glass);
    sideWin.position.set(sideX, 1.12, 0.14);
    sideWin.rotation.y = sideX > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(sideWin);
  });

  const barGeo = new THREE.CylinderGeometry(0.024, 0.024, 1.12, 6);
  const bar1 = new THREE.Mesh(barGeo, mats.rollCage);
  bar1.position.set(0, 1.09, 0.74);
  bar1.rotation.z = 1.05;
  bodyGroup.add(bar1);
  const bar2 = new THREE.Mesh(barGeo, mats.rollCage);
  bar2.position.set(0, 1.09, 0.74);
  bar2.rotation.z = -1.05;
  bodyGroup.add(bar2);

  const driverTorso = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.24, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.7 })
  );
  driverTorso.position.set(0.3, 0.96, 0.16);
  bodyGroup.add(driverTorso);

  const helmet = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.14, 0),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25 })
  );
  helmet.position.set(0.3, 1.19, 0.16);
  bodyGroup.add(helmet);

  // Front grille, headlights, fogs & bumpers
  const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.2, 0.06), mats.matteBlack);
  frontGrille.position.set(0, 0.62, -1.96);
  bodyGroup.add(frontGrille);

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.18, 0.22), mats.matteBlack);
  frontBumper.position.set(0, 0.38, -1.96);
  bodyGroup.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.2, 0.24), mats.matteBlack);
  rearBumper.position.set(0, 0.39, 1.9);
  bodyGroup.add(rearBumper);

  const rearBand = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.1, 0.05), mats.trimBeige);
  rearBand.position.set(0, 0.45, 1.99);
  bodyGroup.add(rearBand);

  [-0.58, 0.58].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.06), mats.headlightWarm);
    hl.position.set(hx, 0.62, -1.96);
    bodyGroup.add(hl);
  });
  const fogGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10);
  fogGeo.rotateX(Math.PI / 2);
  [-0.25, 0.25].forEach((fx) => {
    const fog = new THREE.Mesh(fogGeo, mats.headlightYellow);
    fog.position.set(fx, 0.54, -2.01);
    bodyGroup.add(fog);
  });

  [-0.64, 0.64].forEach((tx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.06), mats.brakeLightsMat);
    tl.position.set(tx, 0.68, 1.92);
    bodyGroup.add(tl);
    const amb = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.06), mats.amber);
    amb.position.set(tx + (tx > 0 ? 0.16 : -0.16), 0.68, 1.92);
    bodyGroup.add(amb);
  });

  const doorMat = new THREE.MeshStandardMaterial({ map: textures.doorNumber, roughness: 0.5 });
  [-0.84, 0.84].forEach((dx) => {
    const dec = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), doorMat);
    dec.position.set(dx, 0.68, 0.05);
    dec.rotation.y = dx > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(dec);
  });

  [-0.74, 0.74].forEach((mx) => {
    const rearFlap = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.28), mats.mudflap);
    rearFlap.position.set(mx, 0.24, 1.56);
    rearFlap.rotation.x = 0.18;
    bodyGroup.add(rearFlap);
  });

  if (isShortGear) {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.48), mats.accentStripe);
    scoop.position.set(0, 1.48, -0.08);
    bodyGroup.add(scoop);
  }

  const boostFlames = addExhaustTipsAndFlames(
    bodyGroup,
    mats.rollCage,
    isShortGear
      ? [
          { x: -0.46, y: 0.26, z: 1.96 },
          { x: -0.34, y: 0.26, z: 1.96 },
        ]
      : [{ x: -0.46, y: 0.26, z: 1.96 }]
  );

  return {
    wheelStyle: {
      radius: 0.34,
      width: isGravel ? 0.27 : 0.22,
      spokes: 5,
      rimColor: isGravel ? 0xd4a84f : 0xc8c2b2,
      barrelColor: 0x9ca3af,
      caliperColor: 0xdc2626,
      deepDish: false,
      lugCount: isGravel ? 10 : 6,
      lugHeight: isGravel ? 0.042 : 0.022,
      xFront: 0.82,
      xRear: 0.82,
      zFront: -1.18,
      zRear: 1.16,
    },
    boostFlames,
  };
}

function buildAe86Body(
  bodyGroup: THREE.Group,
  mats: CarMaterialPalette,
  textures: ProceduralTextureSet,
  upgrade: UpgradeId | null
): { wheelStyle: WheelStyle; boostFlames: THREE.Mesh[] } {
  const isGravel = upgrade === 'gravel_tires';

  // Sleek 80s wedge hatchback side profile
  const hullGeo = buildExtrudedSideProfile(
    [
      [-2.02, 0.33],
      [-2.02, 0.62],
      [-1.78, 0.69],
      [-0.78, 0.86],
      [1.82, 0.87],
      [1.92, 0.44],
      [1.72, 0.34],
    ],
    1.56,
    0.025,
    0.03
  );
  const hull = new THREE.Mesh(hullGeo, mats.paint);
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyGroup.add(hull);

  // Sloping wedge fastback cabin
  const cabinGeo = buildExtrudedSideProfile(
    [
      [-0.78, 0.84],
      [-0.22, 1.3],
      [0.64, 1.3],
      [1.68, 0.85],
    ],
    1.36,
    0.02,
    0.025
  );
  const cabin = new THREE.Mesh(cabinGeo, mats.paint);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Iconic matte carbon black hood sloping toward retracted pop-up headlights
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.05, 1.16), mats.carbon);
  hood.position.set(0, 0.77, -1.32);
  hood.rotation.x = 0.145;
  hood.castShadow = true;
  bodyGroup.add(hood);

  // Closed pop-up headlight lid seams on hood nose
  [-0.56, 0.56].forEach((hx) => {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.24), mats.matteBlack);
    seam.position.set(hx, 0.69, -1.78);
    seam.rotation.x = 0.15;
    bodyGroup.add(seam);
  });

  // Recessed slatted front grille with "TRUENO" badge + two-tone bumper
  const grilleHousing = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 0.08), mats.matteBlack);
  grilleHousing.position.set(0, 0.59, -2.01);
  bodyGroup.add(grilleHousing);

  const truenoPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.115),
    new THREE.MeshStandardMaterial({ map: textures.truenoBadge, roughness: 0.4 })
  );
  truenoPlate.position.set(0, 0.57, -2.055);
  truenoPlate.rotation.y = Math.PI;
  bodyGroup.add(truenoPlate);

  // Black front bumper + lower lip
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.18), mats.matteBlack);
  frontBumper.position.set(0, 0.41, -2.01);
  bodyGroup.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.18), mats.matteBlack);
  rearBumper.position.set(0, 0.42, 1.94);
  bodyGroup.add(rearBumper);

  // Amber bumper turn signals & corner markers + lower yellow rectangular fog lights
  [-0.56, 0.56].forEach((lx) => {
    const turn = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.06), mats.amber);
    turn.position.set(lx, 0.52, -2.08);
    bodyGroup.add(turn);

    const fog = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.06), mats.headlightYellow);
    fog.position.set(lx * 0.78, 0.36, -2.08);
    bodyGroup.add(fog);
  });
  [-0.81, 0.81].forEach((sx) => {
    const cornerAmber = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.18), mats.amber);
    cornerAmber.position.set(sx, 0.56, -1.88);
    bodyGroup.add(cornerAmber);
  });

  // Black side rub-strip molding + side skirts + wheel arch flares
  const sideMolding = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.09, 3.68), mats.matteBlack);
  sideMolding.position.set(0, 0.54, -0.06);
  bodyGroup.add(sideMolding);

  const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.11, 1.72), mats.matteBlack);
  sideSkirt.position.set(0, 0.34, 0.0);
  bodyGroup.add(sideSkirt);

  addWheelArchFlares(bodyGroup, mats.matteBlack, 0.81, [-1.18, 1.16], 0.42, 0.055);

  // Windshield, sloping fastback rear glass, & dark side windows
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.72), mats.glass);
  windshield.position.set(0, 1.09, -0.5);
  windshield.rotation.x = -Math.PI * 0.31;
  bodyGroup.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 1.14), mats.glass);
  rearGlass.position.set(0, 1.09, 1.16);
  rearGlass.rotation.x = 1.16;
  bodyGroup.add(rearGlass);

  [-0.715, 0.715].forEach((sx) => {
    const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.34), mats.glass);
    sideWin.position.set(sx, 1.06, 0.34);
    sideWin.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(sideWin);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.12), mats.matteBlack);
    handle.position.set(sx + (sx > 0 ? 0.11 : -0.11), 0.78, 0.28);
    bodyGroup.add(handle);
  });

  addSideMirrors(bodyGroup, mats.matteBlack, 0.88, 0.9, -0.54);

  // Wide retro AE86 black-trimmed taillights
  const tailPanel = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.18, 0.05), mats.matteBlack);
  tailPanel.position.set(0, 0.67, 1.92);
  bodyGroup.add(tailPanel);
  [-0.48, 0.48].forEach((tx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), mats.brakeLightsMat);
    tl.position.set(tx, 0.67, 1.935);
    bodyGroup.add(tl);
    const amb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.06), mats.amber);
    amb.position.set(tx + (tx > 0 ? 0.24 : -0.24), 0.67, 1.935);
    bodyGroup.add(amb);
  });

  const boostFlames = addExhaustTipsAndFlames(bodyGroup, mats.chrome, [
    { x: -0.45, y: 0.25, z: 1.96 },
  ]);

  return {
    wheelStyle: {
      radius: 0.34,
      width: isGravel ? 0.26 : 0.22,
      spokes: 4,
      rimColor: 0x565a62,
      barrelColor: 0xb8bec8,
      caliperColor: 0xdc2626,
      deepDish: true,
      lugCount: isGravel ? 10 : 6,
      lugHeight: isGravel ? 0.04 : 0.02,
      xFront: 0.84,
      xRear: 0.84,
      zFront: -1.18,
      zRear: 1.16,
    },
    boostFlames,
  };
}

function buildHakosukaBody(
  bodyGroup: THREE.Group,
  mats: CarMaterialPalette,
  upgrade: UpgradeId | null
): { wheelStyle: WheelStyle; boostFlames: THREE.Mesh[] } {
  const isGravel = upgrade === 'gravel_tires';

  // Boxy upright classic JDM skyline coupe hull
  const hullGeo = buildExtrudedSideProfile(
    [
      [-1.98, 0.33],
      [-2.0, 0.78],
      [-0.64, 0.84],
      [1.82, 0.86],
      [1.92, 0.42],
      [1.72, 0.33],
    ],
    1.58,
    0.02,
    0.025
  );
  const hull = new THREE.Mesh(hullGeo, mats.paint);
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyGroup.add(hull);

  // Sharp coupe greenhouse
  const cabinGeo = buildExtrudedSideProfile(
    [
      [-0.68, 0.82],
      [-0.26, 1.32],
      [0.64, 1.32],
      [1.18, 0.84],
    ],
    1.34,
    0.015,
    0.02
  );
  const cabin = new THREE.Mesh(cabinGeo, mats.paint);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Recessed 3-bay black grille with yellow rectangular outer headlights
  const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.22, 0.09), mats.matteBlack);
  grilleRecess.position.set(0, 0.64, -2.01);
  bodyGroup.add(grilleRecess);

  // Vertical grille dividers
  [-0.22, 0.22].forEach((gx) => {
    const div = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.11), mats.darkGrey);
    div.position.set(gx, 0.64, -2.02);
    bodyGroup.add(div);
  });

  // Yellow rectangular outer headlights
  [-0.58, 0.58].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.06), mats.headlightYellow);
    hl.position.set(hx, 0.64, -2.03);
    bodyGroup.add(hl);

    // Orange bumper blinkers
    const blink = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.06), mats.amber);
    blink.position.set(hx * 0.86, 0.45, -2.03);
    bodyGroup.add(blink);
  });

  // Black front chin spoiler
  const chin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.12, 0.18), mats.darkGrey);
  chin.position.set(0, 0.28, -2.01);
  bodyGroup.add(chin);

  // Angular Hakosuka front/rear box overfenders
  addWheelArchFlares(bodyGroup, mats.paint, 0.82, [-1.18, 1.16], 0.43, 0.07);

  // Signature fender-mounted wing mirrors halfway down front fenders!
  addSideMirrors(bodyGroup, mats.darkGrey, 0.72, 0.92, -1.34, true);

  // Windshield + dark side windows + signature small triangular rear quarter window
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.66), mats.glass);
  windshield.position.set(0, 1.09, -0.48);
  windshield.rotation.x = -Math.PI * 0.28;
  bodyGroup.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.72), mats.glass);
  rearGlass.position.set(0, 1.09, 0.94);
  rearGlass.rotation.x = 0.82;
  bodyGroup.add(rearGlass);

  [-0.7, 0.7].forEach((sx) => {
    const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.36), mats.glass);
    sideWin.position.set(sx, 1.07, 0.18);
    sideWin.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(sideWin);

    // Small triangular rear quarter window
    const qWin = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.22), mats.glass);
    qWin.position.set(sx, 1.02, 0.78);
    qWin.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(qWin);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.14), mats.darkGrey);
    handle.position.set(sx + (sx > 0 ? 0.12 : -0.12), 0.75, 0.34);
    bodyGroup.add(handle);
  });

  // Tall dark-grey ducktail rear wing
  const ducktail = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.24, 0.22), mats.darkGrey);
  ducktail.position.set(0, 0.97, 1.72);
  ducktail.rotation.x = -0.32;
  ducktail.castShadow = true;
  bodyGroup.add(ducktail);

  // Quad rear circular/box tail lamps & rear bumper
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 0.18), mats.darkGrey);
  rearBumper.position.set(0, 0.39, 1.94);
  bodyGroup.add(rearBumper);

  [-0.56, -0.34, 0.34, 0.56].forEach((tx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.06), mats.brakeLightsMat);
    tl.position.set(tx, 0.65, 1.93);
    bodyGroup.add(tl);
  });

  const boostFlames = addExhaustTipsAndFlames(bodyGroup, mats.chrome, [
    { x: -0.48, y: 0.26, z: 1.96 },
    { x: -0.36, y: 0.26, z: 1.96 },
  ]);

  return {
    wheelStyle: {
      radius: 0.34,
      width: isGravel ? 0.26 : 0.23,
      spokes: 6,
      rimColor: 0xd1d5db,
      barrelColor: 0xe5e7eb,
      caliperColor: 0x4b5563,
      deepDish: true,
      lugCount: isGravel ? 10 : 5,
      lugHeight: isGravel ? 0.04 : 0.02,
      xFront: 0.84,
      xRear: 0.84,
      zFront: -1.18,
      zRear: 1.16,
    },
    boostFlames,
  };
}

function buildEvoRallyBody(
  bodyGroup: THREE.Group,
  mats: CarMaterialPalette,
  upgrade: UpgradeId | null
): { wheelStyle: WheelStyle; boostFlames: THREE.Mesh[] } {
  const isGravel = upgrade === 'gravel_tires';

  // Muscular 4-door WRC rally sedan hull
  const hullGeo = buildExtrudedSideProfile(
    [
      [-2.02, 0.34],
      [-2.05, 0.7],
      [-1.78, 0.8],
      [-0.78, 0.88],
      [1.82, 0.92],
      [1.96, 0.45],
      [1.76, 0.34],
    ],
    1.62,
    0.03,
    0.035
  );
  const hull = new THREE.Mesh(hullGeo, mats.paint);
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyGroup.add(hull);

  // 4-door sedan greenhouse
  const cabinGeo = buildExtrudedSideProfile(
    [
      [-0.78, 0.86],
      [-0.36, 1.36],
      [0.64, 1.36],
      [1.36, 0.9],
    ],
    1.4,
    0.025,
    0.025
  );
  const cabin = new THREE.Mesh(cabinGeo, mats.paint);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Wide fender flares & side skirts
  addWheelArchFlares(bodyGroup, mats.paint, 0.84, [-1.18, 1.16], 0.44, 0.075);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.14, 1.72), mats.paint);
  skirt.position.set(0, 0.36, 0);
  bodyGroup.add(skirt);

  // Hood vents & roof WRC intake scoop + whip antenna
  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.34), mats.matteBlack);
  hoodVent.position.set(0, 0.84, -1.24);
  hoodVent.rotation.x = 0.08;
  bodyGroup.add(hoodVent);

  const roofScoop = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.38), mats.paint);
  roofScoop.position.set(0, 1.4, -0.06);
  bodyGroup.add(roofScoop);

  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.016, 0.45, 5),
    mats.matteBlack
  );
  antenna.position.set(0, 1.56, 0.42);
  antenna.rotation.x = 0.42;
  bodyGroup.add(antenna);

  // Blue-tinted WRC glass + black door handles (4-door) & mirrors
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.66), mats.blueGlass);
  windshield.position.set(0, 1.13, -0.57);
  windshield.rotation.x = -Math.PI * 0.31;
  bodyGroup.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.72), mats.blueGlass);
  rearGlass.position.set(0, 1.14, 1.02);
  rearGlass.rotation.x = 0.86;
  bodyGroup.add(rearGlass);

  [-0.73, 0.73].forEach((sx) => {
    const frontWin = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.36), mats.blueGlass);
    frontWin.position.set(sx, 1.11, -0.14);
    frontWin.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(frontWin);

    const rearWin = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.36), mats.blueGlass);
    rearWin.position.set(sx, 1.11, 0.56);
    rearWin.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(rearWin);

    [-0.08, 0.58].forEach((hz) => {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.14), mats.matteBlack);
      handle.position.set(sx + (sx > 0 ? 0.11 : -0.11), 0.79, hz);
      bodyGroup.add(handle);
    });
  });

  addSideMirrors(bodyGroup, mats.matteBlack, 0.9, 0.95, -0.52);

  // Twin oversized round rally fog light pods on front bumper + intercooler grille
  const intercooler = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.22, 0.1), mats.matteBlack);
  intercooler.position.set(0, 0.44, -2.06);
  bodyGroup.add(intercooler);

  [-0.58, 0.58].forEach((hx) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.07), mats.headlightWhite);
    hl.position.set(hx, 0.72, -1.96);
    bodyGroup.add(hl);
  });

  const podCasingGeo = new THREE.CylinderGeometry(0.15, 0.16, 0.16, 12);
  podCasingGeo.rotateX(Math.PI / 2);
  const podLensGeo = new THREE.CylinderGeometry(0.125, 0.125, 0.05, 12);
  podLensGeo.rotateX(Math.PI / 2);
  [-0.24, 0.24].forEach((px) => {
    const casing = new THREE.Mesh(podCasingGeo, mats.paint);
    casing.position.set(px, 0.57, -2.09);
    bodyGroup.add(casing);
    const lens = new THREE.Mesh(podLensGeo, mats.headlightYellow);
    lens.position.set(px, 0.57, -2.16);
    bodyGroup.add(lens);
  });

  // Large iconic WRC trapezoid box rear wing
  [-0.64, 0.64].forEach((wx) => {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.42), mats.paint);
    upright.position.set(wx, 1.1, 1.7);
    upright.castShadow = true;
    bodyGroup.add(upright);
  });
  const wingTop = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.07, 0.38), mats.paint);
  wingTop.position.set(0, 1.28, 1.72);
  wingTop.castShadow = true;
  bodyGroup.add(wingTop);

  // Wraparound red taillights + mudflaps
  [-0.64, 0.64].forEach((tx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.08), mats.brakeLightsMat);
    tl.position.set(tx, 0.72, 1.94);
    bodyGroup.add(tl);
  });
  [-1.44, 1.44].forEach((fz) => {
    [-0.78, 0.78].forEach((fx) => {
      const flap = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.26), mats.mudflap);
      flap.position.set(fx, 0.22, fz);
      bodyGroup.add(flap);
    });
  });

  const boostFlames = addExhaustTipsAndFlames(bodyGroup, mats.chrome, [
    { x: -0.48, y: 0.25, z: 1.98 },
  ]);

  return {
    wheelStyle: {
      radius: 0.34,
      width: isGravel ? 0.27 : 0.23,
      spokes: 10,
      rimColor: 0xe5e7eb,
      barrelColor: 0xd1d5db,
      caliperColor: 0xdc2626,
      deepDish: false,
      lugCount: isGravel ? 10 : 6,
      lugHeight: isGravel ? 0.04 : 0.02,
      xFront: 0.85,
      xRear: 0.85,
      zFront: -1.18,
      zRear: 1.16,
    },
    boostFlames,
  };
}

function buildMuscleBlowerBody(
  bodyGroup: THREE.Group,
  mats: CarMaterialPalette,
  upgrade: UpgradeId | null
): { wheelStyle: WheelStyle; boostFlames: THREE.Mesh[] } {
  const isGravel = upgrade === 'gravel_tires';

  // Sculpted wide classic muscle coupe body
  const hullGeo = buildExtrudedSideProfile(
    [
      [-2.04, 0.36],
      [-2.08, 0.68],
      [-1.92, 0.79],
      [-0.58, 0.88],
      [1.82, 0.94],
      [1.96, 0.56],
      [1.76, 0.38],
    ],
    1.68,
    0.03,
    0.035
  );
  const hull = new THREE.Mesh(hullGeo, mats.paint);
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyGroup.add(hull);

  // Muscular coupe roofline + rear haunch kick-up
  const cabinGeo = buildExtrudedSideProfile(
    [
      [-0.64, 0.86],
      [-0.2, 1.32],
      [0.64, 1.32],
      [1.36, 0.9],
    ],
    1.38,
    0.02,
    0.025
  );
  const cabin = new THREE.Mesh(cabinGeo, mats.paint);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Iconic split center-pillar front nose & deep dark grille bays
  const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.24, 0.14), mats.matteBlack);
  grilleRecess.position.set(0, 0.59, -2.02);
  bodyGroup.add(grilleRecess);

  const centerPillarNose = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.24), mats.paint);
  centerPillarNose.position.set(0, 0.62, -2.05);
  bodyGroup.add(centerPillarNose);

  // Hood bulge rib leading from center pillar
  const hoodSpine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 1.4), mats.paint);
  hoodSpine.position.set(0, 0.85, -1.32);
  hoodSpine.rotation.x = 0.07;
  bodyGroup.add(hoodSpine);

  // Quad white hexagonal headlights inside dark recessed bays
  const hexGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.07, 6);
  hexGeo.rotateX(Math.PI / 2);
  [-0.66, -0.4, 0.4, 0.66].forEach((hx) => {
    const hl = new THREE.Mesh(hexGeo, mats.headlightWhite);
    hl.position.set(hx, 0.59, -2.06);
    bodyGroup.add(hl);
  });

  // Towering chrome V8 supercharger blower protruding out of hood cutout!
  const hoodCutout = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.62), mats.matteBlack);
  hoodCutout.position.set(0, 0.86, -1.16);
  hoodCutout.rotation.x = 0.07;
  bodyGroup.add(hoodCutout);

  const blowerBlock = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.44), mats.chrome);
  blowerBlock.position.set(0, 0.96, -1.16);
  blowerBlock.castShadow = true;
  bodyGroup.add(blowerBlock);

  const beltDrive = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.12), mats.chrome);
  beltDrive.position.set(0, 0.94, -1.4);
  bodyGroup.add(beltDrive);

  const scoopHat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.48), mats.chrome);
  scoopHat.position.set(0, 1.12, -1.15);
  scoopHat.castShadow = true;
  bodyGroup.add(scoopHat);

  // 3 circular chrome scoop barrels + dark recessed throats
  const barrelGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.08, 10);
  barrelGeo.rotateX(Math.PI / 2);
  const throatGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.09, 10);
  throatGeo.rotateX(Math.PI / 2);
  [-0.125, 0, 0.125].forEach((bx) => {
    const b = new THREE.Mesh(barrelGeo, mats.chrome);
    b.position.set(bx, 1.12, -1.39);
    bodyGroup.add(b);
    const t = new THREE.Mesh(throatGeo, mats.matteBlack);
    t.position.set(bx, 1.12, -1.395);
    bodyGroup.add(t);
  });

  // Chrome triple-tip side-exit exhaust pipes along both rocker panels!
  const sideHeaderGeo = new THREE.BoxGeometry(0.1, 0.09, 0.56);
  const sideTipGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.14, 8);
  sideTipGeo.rotateZ(Math.PI / 2);
  [-0.9, 0.9].forEach((sx) => {
    const header = new THREE.Mesh(sideHeaderGeo, mats.chrome);
    header.position.set(sx, 0.36, 0.42);
    header.rotation.y = sx > 0 ? -0.08 : 0.08;
    bodyGroup.add(header);
    [0.24, 0.42, 0.6].forEach((tz) => {
      const tip = new THREE.Mesh(sideTipGeo, mats.chrome);
      tip.position.set(sx + (sx > 0 ? 0.05 : -0.05), 0.36, tz);
      bodyGroup.add(tip);
    });
  });

  // Glass & recessed dark quarter pocket
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.66), mats.glass);
  windshield.position.set(0, 1.09, -0.44);
  windshield.rotation.x = -Math.PI * 0.29;
  bodyGroup.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.72), mats.glass);
  rearGlass.position.set(0, 1.09, 1.0);
  rearGlass.rotation.x = 0.85;
  bodyGroup.add(rearGlass);

  [-0.72, 0.72].forEach((sx) => {
    const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.34), mats.glass);
    sideWin.position.set(sx, 1.07, 0.24);
    sideWin.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(sideWin);
  });

  // Integrated rear ducktail lip + twin red tail lights
  const ducktail = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.16, 0.18), mats.paint);
  ducktail.position.set(0, 0.99, 1.78);
  ducktail.rotation.x = -0.3;
  bodyGroup.add(ducktail);

  [-0.58, 0.58].forEach((tx) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.07), mats.brakeLightsMat);
    tl.position.set(tx, 0.69, 1.96);
    bodyGroup.add(tl);
  });

  const boostFlames = addExhaustTipsAndFlames(
    bodyGroup,
    mats.chrome,
    [
      { x: -0.93, y: 0.35, z: 0.56, rotY: -Math.PI * 0.14 },
      { x: 0.93, y: 0.35, z: 0.56, rotY: Math.PI * 0.14 },
    ],
    0.72
  );

  return {
    wheelStyle: {
      radius: 0.35,
      width: isGravel ? 0.28 : 0.25,
      spokes: 5,
      rimColor: 0xd4d4d8,
      barrelColor: 0xe5e7eb,
      caliperColor: 0x374151,
      deepDish: true,
      lugCount: isGravel ? 10 : 5,
      lugHeight: isGravel ? 0.04 : 0.02,
      xFront: 0.86,
      xRear: 0.88,
      zFront: -1.18,
      zRear: 1.16,
    },
    boostFlames,
  };
}

function buildGtWidebodyBody(
  bodyGroup: THREE.Group,
  mats: CarMaterialPalette,
  upgrade: UpgradeId | null
): { wheelStyle: WheelStyle; boostFlames: THREE.Mesh[] } {
  const isGravel = upgrade === 'gravel_tires';

  // Sleek sloped GT wedge hull
  const hullGeo = buildExtrudedSideProfile(
    [
      [-2.02, 0.31],
      [-2.04, 0.54],
      [-1.48, 0.72],
      [-0.78, 0.82],
      [1.8, 0.88],
      [1.94, 0.44],
      [1.72, 0.31],
    ],
    1.6,
    0.03,
    0.035
  );
  const hull = new THREE.Mesh(hullGeo, mats.paint);
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyGroup.add(hull);

  // Curved teardrop fastback cabin tapering back to engine deck
  const cabinGeo = buildExtrudedSideProfile(
    [
      [-0.78, 0.82],
      [-0.24, 1.28],
      [0.44, 1.28],
      [1.56, 0.86],
    ],
    1.34,
    0.03,
    0.03
  );
  const cabin = new THREE.Mesh(cabinGeo, mats.paint);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Signature raised rounded front fender pods flanking sloped center hood!
  const podGeo = new THREE.BoxGeometry(0.4, 0.24, 1.16);
  const lampGeo = new THREE.CylinderGeometry(0.135, 0.135, 0.12, 12);
  lampGeo.rotateX(Math.PI / 2);
  [-0.58, 0.58].forEach((px) => {
    const pod = new THREE.Mesh(podGeo, mats.paint);
    pod.position.set(px, 0.67, -1.36);
    pod.rotation.x = 0.15;
    pod.castShadow = true;
    bodyGroup.add(pod);

    const glowLamp = new THREE.Mesh(lampGeo, mats.headlightWhite);
    glowLamp.position.set(px, 0.65, -1.86);
    glowLamp.rotation.x = -0.35;
    bodyGroup.add(glowLamp);
  });

  // Black front splitter lip + twin lower bumper intakes
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.09, 0.34), mats.matteBlack);
  splitter.position.set(0, 0.27, -1.96);
  bodyGroup.add(splitter);

  [-0.44, 0.44].forEach((ix) => {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.08), mats.matteBlack);
    intake.position.set(ix, 0.39, -2.02);
    bodyGroup.add(intake);
  });

  // Wide boxed rear quarter flares + front widebody arches
  addWheelArchFlares(bodyGroup, mats.paint, 0.84, [-1.18], 0.43, 0.065);
  [-0.88, 0.88].forEach((rx) => {
    const rearBoxFlare = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 1.14), mats.paint);
    rearBoxFlare.position.set(rx, 0.56, 1.14);
    rearBoxFlare.castShadow = true;
    bodyGroup.add(rearBoxFlare);
  });

  // Glass + side windows + aerodynamic mirrors
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.72), mats.glass);
  windshield.position.set(0, 1.07, -0.5);
  windshield.rotation.x = -Math.PI * 0.3;
  bodyGroup.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 1.05), mats.glass);
  rearGlass.position.set(0, 1.09, 1.02);
  rearGlass.rotation.x = 1.14;
  bodyGroup.add(rearGlass);

  [-0.7, 0.7].forEach((sx) => {
    const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.32), mats.glass);
    sideWin.position.set(sx, 1.04, 0.22);
    sideWin.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(sideWin);
  });
  addSideMirrors(bodyGroup, mats.paint, 0.88, 0.91, -0.52);

  // Twin rear deck scoops + tall swan-neck GT wing with black carbon blade & body endplates!
  [-0.42, 0.42].forEach((dx) => {
    const deckScoop = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.44), mats.paint);
    deckScoop.position.set(dx, 0.96, 1.54);
    bodyGroup.add(deckScoop);

    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.28), mats.paint);
    upright.position.set(dx * 1.18, 1.18, 1.66);
    upright.rotation.x = 0.28;
    upright.castShadow = true;
    bodyGroup.add(upright);
  });

  const gtWingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.055, 0.34), mats.carbon);
  gtWingBlade.position.set(0, 1.4, 1.78);
  gtWingBlade.rotation.x = 0.08;
  gtWingBlade.castShadow = true;
  bodyGroup.add(gtWingBlade);

  [-0.84, 0.84].forEach((ex) => {
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.42), mats.paint);
    endplate.position.set(ex, 1.38, 1.78);
    bodyGroup.add(endplate);
  });

  // Full-width GT rear lightbar + diffuser + center twin exhaust
  const lightBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.11, 0.06), mats.brakeLightsMat);
  lightBar.position.set(0, 0.67, 1.94);
  bodyGroup.add(lightBar);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 0.18), mats.matteBlack);
  diffuser.position.set(0, 0.34, 1.91);
  bodyGroup.add(diffuser);

  const boostFlames = addExhaustTipsAndFlames(bodyGroup, mats.chrome, [
    { x: -0.14, y: 0.28, z: 1.98 },
    { x: 0.14, y: 0.28, z: 1.98 },
  ]);

  return {
    wheelStyle: {
      radius: 0.34,
      width: isGravel ? 0.27 : 0.25,
      spokes: 5,
      rimColor: 0xd1d5db,
      barrelColor: 0xe5e7eb,
      caliperColor: 0xeab308,
      deepDish: true,
      lugCount: isGravel ? 10 : 4,
      lugHeight: isGravel ? 0.04 : 0.016,
      xFront: 0.84,
      xRear: 0.9,
      zFront: -1.18,
      zRear: 1.14,
    },
    boostFlames,
  };
}

export function createDetailedCar(
  modelId: CarModelId,
  textures: ProceduralTextureSet,
  upgrade: UpgradeId | null,
  colorId: CarColorId = 'crimson'
): RallyCarRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const mats = createMaterialPalette(
    colorId,
    modelId === 'evo_rally' ? 0x1e3a8a : undefined
  );
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1d1f23,
    roughness: 0.92,
    metalness: 0.04,
  });

  let buildResult: { wheelStyle: WheelStyle; boostFlames: THREE.Mesh[] };
  switch (modelId) {
    case 'ae86':
      buildResult = buildAe86Body(bodyGroup, mats, textures, upgrade);
      break;
    case 'hakosuka':
      buildResult = buildHakosukaBody(bodyGroup, mats, upgrade);
      break;
    case 'evo_rally':
      buildResult = buildEvoRallyBody(bodyGroup, mats, upgrade);
      break;
    case 'muscle_blower':
      buildResult = buildMuscleBlowerBody(bodyGroup, mats, upgrade);
      break;
    case 'gt_widebody':
      buildResult = buildGtWidebodyBody(bodyGroup, mats, upgrade);
      break;
    case 'hatchback':
    default:
      buildResult = buildHatchbackBody(bodyGroup, mats, textures, upgrade);
      break;
  }

  bodyGroup.add(
    createMountedLicensePlates(
      textures.licensePlate,
      findCarPlateAnchors(bodyGroup, {
        preferredRearY: 0.52,
        preferredFrontY: 0.42,
        defaultRearZ: 1.95,
        defaultFrontZ: -1.98,
      }),
      0.5,
      0.125
    )
  );

  const { frontLeftSteer, frontRightSteer, wheelSpinGroups } = buildWheelSet(
    group,
    buildResult.wheelStyle,
    tireMat
  );

  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(2.85, 4.75),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.03;
  group.add(shadowDisc);

  return {
    group,
    bodyGroup,
    frontLeftSteer,
    frontRightSteer,
    wheelSpinGroups,
    brakeLightsMat: mats.brakeLightsMat,
    headlightMats: [mats.headlightWhite, mats.headlightWarm, mats.headlightYellow],
    shadowDisc,
    boostFlames: buildResult.boostFlames,
  };
}
