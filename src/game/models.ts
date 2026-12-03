import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createDetailedCar } from './carModels';
import type { ProceduralTextureSet } from './textures';
import type { CarColorId, CareerState, CarModelId, UpgradeId } from './types';

function mergeGroupByMaterial(group: THREE.Group): THREE.Group {
  group.updateMatrixWorld(true);
  const buckets = new Map<
    THREE.Material,
    { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }
  >();
  const toRemove: THREE.Mesh[] = [];

  group.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry && !Array.isArray(child.material)) {
      const mat = child.material;
      let geo = child.geometry.clone();
      geo.applyMatrix4(child.matrixWorld);
      if (geo.index) {
        const nonIdx = geo.toNonIndexed();
        geo.dispose();
        geo = nonIdx;
      }
      if (!geo.attributes.normal) {
        geo.computeVertexNormals();
      }
      if (!geo.attributes.uv) {
        const count = geo.attributes.position.count;
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      let bucket = buckets.get(mat);
      if (!bucket) {
        bucket = {
          geos: [],
          castShadow: child.castShadow,
          receiveShadow: child.receiveShadow,
        };
        buckets.set(mat, bucket);
      } else {
        bucket.castShadow = bucket.castShadow || child.castShadow;
        bucket.receiveShadow = bucket.receiveShadow || child.receiveShadow;
      }
      bucket.geos.push(geo);
      toRemove.push(child);
    }
  });

  if (toRemove.length <= 1) {
    buckets.forEach((b) => b.geos.forEach((g) => g.dispose()));
    return group;
  }

  for (const m of toRemove) {
    m.parent?.remove(m);
    m.geometry.dispose();
  }

  const out = new THREE.Group();
  for (const [mat, bucket] of buckets) {
    const merged = mergeGeometries(bucket.geos, false);
    bucket.geos.forEach((g) => g.dispose());
    if (merged) {
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      out.add(mesh);
    }
  }
  return out;
}

export interface RallyCarRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  frontLeftSteer: THREE.Group;
  frontRightSteer: THREE.Group;
  wheelSpinGroups: THREE.Group[];
  brakeLightsMat: THREE.MeshStandardMaterial;
  shadowDisc: THREE.Mesh;
  boostFlames: THREE.Mesh[];
  customPivot?: THREE.Group;
}

export function createRallyCar(
  textures: ProceduralTextureSet,
  upgrade: UpgradeId | null,
  colorId: CarColorId = 'crimson',
  modelId: CarModelId = 'hatchback'
): RallyCarRig {
  return createDetailedCar(modelId, textures, upgrade, colorId);
}

export function createCustomRallyCar(
  textures: ProceduralTextureSet,
  modelTemplate: THREE.Group,
  adjustments: { rotationQuarterTurns: number; scale: number; yOffset: number }
): RallyCarRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const customPivot = new THREE.Group();
  const cloned = modelTemplate.clone(true);
  customPivot.add(cloned);
  customPivot.rotation.y = adjustments.rotationQuarterTurns * (Math.PI / 2);
  customPivot.scale.setScalar(adjustments.scale);
  customPivot.position.y = adjustments.yOffset;
  bodyGroup.add(customPivot);

  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 4.7),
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

  const flameGeo = new THREE.ConeGeometry(0.12, 0.75, 8);
  flameGeo.rotateX(Math.PI / 2);
  const flame = new THREE.Mesh(
    flameGeo,
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
    })
  );
  flame.position.set(-0.42, 0.28, 2.25);
  flame.visible = false;
  bodyGroup.add(flame);

  return {
    group,
    bodyGroup,
    frontLeftSteer: new THREE.Group(),
    frontRightSteer: new THREE.Group(),
    wheelSpinGroups: [],
    brakeLightsMat: new THREE.MeshStandardMaterial({ color: 0xdc2626 }),
    shadowDisc,
    boostFlames: [flame],
    customPivot,
  };
}

export function createBoostPickupMesh(): THREE.Group {
  const g = new THREE.Group();

  const bottleMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.55,
    roughness: 0.22,
    metalness: 0.35,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.25,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.85,
  });

  const spinner = new THREE.Group();
  spinner.name = 'spinner';
  spinner.position.y = 0.92;

  const tank = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.88, 12),
    bottleMat
  );
  tank.rotation.z = 0.35;
  spinner.add(tank);

  const topCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.24, 0.2, 10),
    capMat
  );
  topCap.position.set(-0.17, 0.48, 0);
  topCap.rotation.z = 0.35;
  spinner.add(topCap);

  const orbitRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.58, 0.055, 8, 20),
    capMat
  );
  orbitRing.rotation.x = Math.PI * 0.36;
  spinner.add(orbitRing);

  g.add(spinner);

  const groundRing = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.86, 20),
    ringMat
  );
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.04;
  g.add(groundRing);

  return g;
}

export function createWorkshopBuilding(
  textures: ProceduralTextureSet,
  career: CareerState
): THREE.Group {
  const g = new THREE.Group();

  const plasterMat = new THREE.MeshStandardMaterial({
    color: 0xede6d6,
    roughness: 0.88,
  });
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0xb85a3a,
    roughness: 0.85,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.45,
    metalness: 0.55,
  });
  const shutterMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8, // Iconic blue rolling shutter!
    roughness: 0.42,
    metalness: 0.48,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x78716c,
    roughness: 0.92,
  });

  // Level foundation apron + deep stone retaining plinth for sloped verges
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 6.8, 13.0),
    concreteMat
  );
  apron.position.set(0, -3.35, 0);
  apron.receiveShadow = true;
  g.add(apron);

  // Main workshop masonry block
  const body = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.8, 10.6), plasterMat);
  body.position.set(-1.1, 1.95, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const baseSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(7.68, 1.05, 10.68),
    skirtMat
  );
  baseSkirt.position.set(-1.1, 0.55, 0);
  g.add(baseSkirt);

  // Corrugated metal sloped roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.22, 11.4), roofMat);
  roof.position.set(-0.9, 4.1, 0);
  roof.rotation.z = -0.11;
  roof.castShadow = true;
  g.add(roof);

  // Blue rolling shutter facing the road (+X side)
  const shutter = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 2.75, 4.2),
    shutterMat
  );
  shutter.position.set(2.74, 1.42, -0.6);
  g.add(shutter);

  // Horizontal ribs on the blue shutter
  for (let i = 0; i < 8; i++) {
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.06, 4.16),
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5 })
    );
    rib.position.set(2.75, 0.35 + i * 0.33, -0.6);
    g.add(rib);
  }

  // Painted "ग्यारेज" sign mounted above the shutter
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 1.1, 3.8),
    new THREE.MeshStandardMaterial({
      map: textures.garageSign,
      roughness: 0.5,
    })
  );
  signBoard.position.set(2.8, 3.35, -0.6);
  g.add(signBoard);

  // Spare tires stacked by the door
  const spareTireMat = new THREE.MeshStandardMaterial({
    color: 0x1c1917,
    roughness: 0.9,
  });
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.22, 12);
  for (let i = 0; i < 3; i++) {
    const t = new THREE.Mesh(tireGeo, spareTireMat);
    t.position.set(3.25, 0.16 + i * 0.23, 2.4);
    t.rotation.y = i * 0.4;
    t.castShadow = true;
    g.add(t);
  }

  // Visible workshop career progression props!
  if (career.unlockedUpgrades.length > 0 || career.selectedUpgrade) {
    // Extra knobby rally tires + red floor jack & fuel can outside
    for (let i = 0; i < 2; i++) {
      const rt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.39, 0.39, 0.26, 12),
        spareTireMat
      );
      rt.position.set(3.4, 0.18 + i * 0.27, -3.4);
      rt.castShadow = true;
      g.add(rt);
    }
    const jerryCan = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.46, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 })
    );
    jerryCan.position.set(3.2, 0.28, -4.1);
    g.add(jerryCan);
  }

  if (career.completedEvents.length > 0) {
    // Victory rally banner strip under the eaves!
    const pennantColors = [0xf59e0b, 0xef4444, 0x2563eb, 0x10b981];
    for (let i = 0; i < 6; i++) {
      const pen = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 0.38, 4),
        new THREE.MeshStandardMaterial({
          color: pennantColors[i % pennantColors.length],
          roughness: 0.65,
        })
      );
      pen.rotation.x = Math.PI;
      pen.position.set(3.15, 3.62, -2.5 + i * 0.95);
      g.add(pen);
    }
  }

  return mergeGroupByMaterial(g);
}

export function createTeaShop(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xe6dfd3,
    roughness: 0.9,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0xb05436,
    roughness: 0.86,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.rustyRoof,
    roughness: 0.58,
    metalness: 0.42,
  });
  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x1d68a8,
    roughness: 0.56,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x4d321d,
    roughness: 0.85,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x7c502b,
    roughness: 0.8,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const darkInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x261d17,
    roughness: 0.95,
  });

  // Stepped dry-stone terrace plinth + front step connecting toward roadside (-X faces road)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(7.6, 7.0, 7.8), stoneMat);
  plinth.position.set(0.1, -3.46, 0);
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.24, 1.8),
      stoneMat
    );
    step.position.set(-3.9 - s * 0.44, -0.14 - s * 0.22, 1.9);
    g.add(step);
  }

  // Main plaster body + terracotta lower band (front faces -X toward road)
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.85, 5.8), wallMat);
  cabin.position.set(0.9, 1.46, 0);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  g.add(cabin);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(4.46, 0.95, 5.86), baseMat);
  skirt.position.set(0.9, 0.52, 0);
  g.add(skirt);

  // Sloped weathered corrugated metal roof with overhang
  const roof = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.14, 6.7), roofMat);
  roof.position.set(0.55, 3.08, 0);
  roof.rotation.z = 0.2;
  roof.castShadow = true;
  g.add(roof);

  // Recessed dark interior serving bay on front (-X)
  const bay = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 1.15, 2.15),
    darkInteriorMat
  );
  bay.position.set(-1.18, 1.58, -0.45);
  g.add(bay);

  // Wooden interior shelves + aluminum tea kettle + biscuit jars
  const shelf = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.06, 1.95),
    woodMat
  );
  shelf.position.set(-1.16, 1.56, -0.45);
  g.add(shelf);

  const kettle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.16, 0.26, 8),
    new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.28, metalness: 0.84 })
  );
  kettle.position.set(-1.18, 1.24, -0.85);
  g.add(kettle);

  const jarMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 });
  [-0.35, -0.05, 0.25].forEach((jz) => {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.22, 7), jarMat);
    jar.position.set(-1.16, 1.72, jz);
    g.add(jar);
  });

  // Blue serving window frame & open louvered blue shutters
  const sill = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 2.3), blueMat);
  sill.position.set(-1.32, 1.0, -0.45);
  g.add(sill);

  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 2.35), blueMat);
  lintel.position.set(-1.32, 2.2, -0.45);
  g.add(lintel);

  [-1.78, 0.88].forEach((sz) => {
    const shutter = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 1.12, 0.56),
      blueMat
    );
    shutter.position.set(-1.35, 1.6, sz);
    g.add(shutter);
  });

  // Blue plank side door on front-right
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.88, 0.92), blueMat);
  door.position.set(-1.32, 0.98, 1.9);
  g.add(door);

  // "चिया पसल" sign mounted neatly above window
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.72, 2.55),
    new THREE.MeshStandardMaterial({ map: textures.teaShopSign, roughness: 0.5 })
  );
  sign.position.set(-1.42, 2.66, -0.35);
  g.add(sign);

  // Outdoor wooden table & bench on the stone veranda
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 2.05), woodMat);
  tableTop.position.set(-2.35, 0.72, -0.45);
  tableTop.castShadow = true;
  g.add(tableTop);
  [-1.25, 0.35].forEach((lz) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.68, 0.1), darkWoodMat);
    leg.position.set(-2.35, 0.36, lz);
    g.add(leg);
  });

  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 1.95), woodMat);
  benchTop.position.set(-3.05, 0.44, -0.45);
  benchTop.castShadow = true;
  g.add(benchTop);
  [-1.2, 0.3].forEach((lz) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.1), darkWoodMat);
    leg.position.set(-3.05, 0.22, lz);
    g.add(leg);
  });

  // Terracotta plant pot at corner
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.17, 0.34, 8),
    baseMat
  );
  pot.position.set(-2.6, 0.2, 2.65);
  g.add(pot);
  const bush = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.34, 0),
    new THREE.MeshStandardMaterial({ color: 0x4d7c2b, roughness: 0.85, flatShading: true })
  );
  bush.position.set(-2.6, 0.54, 2.65);
  g.add(bush);

  // Parked hillside scooter beside the veranda steps
  addScooterProp(g, -3.3, 0.04, 3.15, 0.35);

  return mergeGroupByMaterial(g);
}

function addScooterProp(
  g: THREE.Group,
  x: number,
  y: number,
  z: number,
  rotY = 0
): void {
  const scGroup = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.9 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.82 });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    roughness: 0.3,
    metalness: 0.75,
  });

  const wGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.12, 10);
  wGeo.rotateZ(Math.PI / 2);
  [-0.58, 0.56].forEach((wz) => {
    const wheel = new THREE.Mesh(wGeo, tireMat);
    wheel.position.set(0, 0.22, wz);
    scGroup.add(wheel);
  });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 1.05), bodyMat);
  deck.position.set(0, 0.32, 0);
  scGroup.add(deck);

  const rearBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.65), bodyMat);
  rearBody.position.set(0, 0.56, 0.28);
  scGroup.add(rearBody);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.64), seatMat);
  seat.position.set(0, 0.78, 0.24);
  scGroup.add(seat);

  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.62, 0.16), bodyMat);
  apron.position.set(0, 0.62, -0.45);
  apron.rotation.x = -0.22;
  scGroup.add(apron);

  const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.1), chromeMat);
  handlebar.position.set(0, 1.02, -0.48);
  scGroup.add(handlebar);

  scGroup.position.set(x, y, z);
  scGroup.rotation.y = rotY;
  g.add(scGroup);
}

/**
 * Ochre two-story Nepalese farmhouse matching houses.png left building:
 * warm ochre plaster + terracotta skirt, exposed carved timber balcony with
 * hanging golden maize, blue mullioned windows/door, slate gable roof, stacked
 * firewood + bamboo basket, and stepped stone terrace + front stairs.
 */
export function createOchreFarmhouse(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();

  const plasterMat = new THREE.MeshStandardMaterial({
    color: 0xe2bc7e,
    roughness: 0.9,
  });
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0xb65235,
    roughness: 0.86,
  });
  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x1d68a8,
    roughness: 0.55,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x5d3920,
    roughness: 0.84,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.slateRoof,
    roughness: 0.72,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall,
    roughness: 0.92,
  });

  const w = 6.6;
  const d = 5.0;
  const h = 4.9;

  // Deep stepped dry-stone foundation plinth & connecting front steps (+Z)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 7.2, d + 2.0), stoneMat);
  plinth.position.set(0, -3.55, 0.45);
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.25, 0.46), stoneMat);
    step.position.set(-0.2, -0.14 - s * 0.22, d * 0.5 + 1.05 + s * 0.42);
    g.add(step);
  }

  // Main masonry walls + terracotta lower band
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasterMat);
  wall.position.y = h * 0.5 + 0.05;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 1.25, d + 0.08), skirtMat);
  skirt.position.y = 0.67;
  g.add(skirt);

  const recessMat = new THREE.MeshStandardMaterial({
    color: 0x1c1613,
    roughness: 0.92,
  });

  // Ground-floor blue plank door & recessed mullioned windows
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.04, 2.02, 0.12), blueMat);
  doorFrame.position.set(-0.1, 1.04, d * 0.5 + 0.02);
  g.add(doorFrame);
  const doorRecess = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.82, 0.15), recessMat);
  doorRecess.position.set(-0.1, 1.01, d * 0.5 + 0.03);
  g.add(doorRecess);

  [-1.95, 1.95].forEach((wx) => {
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.04, 0.12), blueMat);
    winFrame.position.set(wx, 1.42, d * 0.5 + 0.02);
    g.add(winFrame);
    const winPane = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.74, 0.15), recessMat);
    winPane.position.set(wx, 1.42, d * 0.5 + 0.03);
    g.add(winPane);
  });

  // Side upper gable window
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.94, 0.94), blueMat);
  sideWin.position.set(-w * 0.5 - 0.02, 3.45, 0);
  g.add(sideWin);
  const sidePane = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 0.66), recessMat);
  sidePane.position.set(-w * 0.5 - 0.03, 3.45, 0);
  g.add(sidePane);

  // Upper timber balcony deck, joists, posts & slatted railing
  const balcDeck = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.18, 1.28), woodMat);
  balcDeck.position.set(0.1, 2.48, d * 0.5 + 0.6);
  balcDeck.castShadow = true;
  g.add(balcDeck);

  const balcRailTop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.12, 0.12), woodMat);
  balcRailTop.position.set(0.1, 3.22, d * 0.5 + 1.16);
  g.add(balcRailTop);

  const balcRailFill = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.56, 0.08), woodMat);
  balcRailFill.position.set(0.1, 2.86, d * 0.5 + 1.14);
  g.add(balcRailFill);

  [-2.5, -0.8, 0.9, 2.65].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.35, 0.14), woodMat);
    post.position.set(px, 3.66, d * 0.5 + 1.14);
    post.castShadow = true;
    g.add(post);
  });

  // Bundles of golden maize (makai) hanging under the eaves!
  const cornMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.62 });
  [-1.6, -0.3, 0.9, 1.85].forEach((cx) => {
    const bundle = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const cob = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.44, 5), cornMat);
      cob.rotation.x = Math.PI;
      cob.rotation.z = (k - 1) * 0.18;
      cob.position.set((k - 1) * 0.12, 0, 0);
      bundle.add(cob);
    }
    bundle.position.set(cx, 4.35, d * 0.5 + 1.02);
    g.add(bundle);
  });

  // Slate-tiled pitched gable roof with visible thickness & timber fascia rafters
  const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(w + 1.15, 0.22, d * 0.72), roofMat);
  roofLeft.position.set(0, h + 0.54, -d * 0.22);
  roofLeft.rotation.x = -0.36;
  roofLeft.castShadow = true;
  g.add(roofLeft);

  const roofRight = new THREE.Mesh(new THREE.BoxGeometry(w + 1.15, 0.22, d * 0.84), roofMat);
  roofRight.position.set(0, h + 0.46, d * 0.31);
  roofRight.rotation.x = 0.36;
  roofRight.castShadow = true;
  g.add(roofRight);

  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.18, 0.36), roofMat);
  ridgeCap.position.set(0, h + 1.08, 0);
  g.add(ridgeCap);

  // Stacked firewood + flower pot beside entrance
  const logGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.75, 6);
  logGeo.rotateX(Math.PI / 2);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4 - row; col++) {
      const log = new THREE.Mesh(logGeo, woodMat);
      log.position.set(-w * 0.5 - 0.32, 0.16 + row * 0.21, -0.5 + col * 0.24 + row * 0.12);
      g.add(log);
    }
  }
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.32, 8), skirtMat);
  pot.position.set(-1.6, 0.2, d * 0.5 + 0.7);
  g.add(pot);
  const flowerBush = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7, flatShading: true })
  );
  flowerBush.position.set(-1.6, 0.52, d * 0.5 + 0.7);
  g.add(flowerBush);

  return mergeGroupByMaterial(g);
}

/**
 * Exposed-stone cottage with slate roof & chimney matching houses.png upper-right building.
 */
export function createStoneCottage(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall,
    color: 0xd6cfc2,
    roughness: 0.94,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.slateRoof,
    roughness: 0.74,
  });
  const blueMat = new THREE.MeshStandardMaterial({
    color: 0x1d68a8,
    roughness: 0.56,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x5c3a21,
    roughness: 0.85,
  });

  const w = 5.4;
  const d = 4.4;
  const h = 3.5;

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 7.2, d + 1.4), stoneMat);
  plinth.position.set(0, -3.56, 0.25);
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.25, 0.45), stoneMat);
    step.position.set(0.6, -0.15 - s * 0.22, d * 0.5 + 0.75 + s * 0.42);
    g.add(step);
  }

  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stoneMat);
  wall.position.y = h * 0.5 + 0.04;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  const recessMat = new THREE.MeshStandardMaterial({
    color: 0x1c1613,
    roughness: 0.92,
  });

  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.92, 0.12), woodMat);
  doorFrame.position.set(0.6, 0.98, d * 0.5 + 0.02);
  g.add(doorFrame);
  const doorPane = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.72, 0.15), recessMat);
  doorPane.position.set(0.6, 0.95, d * 0.5 + 0.03);
  g.add(doorPane);

  [-1.2, 2.0].forEach((wx) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.94, 0.12), blueMat);
    win.position.set(wx, 1.85, d * 0.5 + 0.02);
    g.add(win);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.66, 0.15), recessMat);
    pane.position.set(wx, 1.85, d * 0.5 + 0.03);
    g.add(pane);
  });

  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.9), blueMat);
  sideWin.position.set(-w * 0.5 - 0.02, 2.0, 0);
  g.add(sideWin);
  const sidePane = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.64, 0.64), recessMat);
  sidePane.position.set(-w * 0.5 - 0.03, 2.0, 0);
  g.add(sidePane);

  const roofL = new THREE.Mesh(new THREE.BoxGeometry(w + 0.95, 0.2, d * 0.68), roofMat);
  roofL.position.set(0, h + 0.42, -d * 0.22);
  roofL.rotation.x = -0.35;
  roofL.castShadow = true;
  g.add(roofL);

  const roofR = new THREE.Mesh(new THREE.BoxGeometry(w + 0.95, 0.2, d * 0.68), roofMat);
  roofR.position.set(0, h + 0.42, d * 0.22);
  roofR.rotation.x = 0.35;
  roofR.castShadow = true;
  g.add(roofR);

  // Stone chimney
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.35, 0.75), stoneMat);
  chimney.position.set(1.5, h + 0.85, -0.3);
  chimney.castShadow = true;
  g.add(chimney);

  return mergeGroupByMaterial(g);
}

/**
 * Nepali two-storey plastered masonry house with corrugated metal roof,
 * rooftop black HDPE water tank, front ground-meeting stairs, and optional parked scooter.
 */
export function createTwoStoreyMasonryHome(
  textures: ProceduralTextureSet,
  withScooter = false
): THREE.Group {
  const g = new THREE.Group();
  const plasterMat = new THREE.MeshStandardMaterial({ color: 0xf1eadb, roughness: 0.88 });
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0xb45334, roughness: 0.86 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.55 });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.rustyRoof,
    roughness: 0.56,
    metalness: 0.38,
  });
  const stoneMat = new THREE.MeshStandardMaterial({ map: textures.stoneWall, roughness: 0.92 });
  const recessMat = new THREE.MeshStandardMaterial({ color: 0x1c1613, roughness: 0.94 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.55 });

  const w = 6.8;
  const d = 5.2;
  const h = 5.4;

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 7.2, d + 1.8), stoneMat);
  plinth.position.set(0, -3.55, 0.35);
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 4; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.24, 0.45), stoneMat);
    step.position.set(-0.6, -0.14 - s * 0.22, d * 0.5 + 0.9 + s * 0.42);
    g.add(step);
  }

  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasterMat);
  wall.position.y = h * 0.5 + 0.05;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 1.35, d + 0.08), skirtMat);
  skirt.position.y = 0.7;
  g.add(skirt);

  // Mid concrete floor slab band + recessed windows on 2 levels
  const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.34, 0.22, d + 0.34), stoneMat);
  band.position.y = 2.85;
  g.add(band);

  const doorF = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.95, 0.14), blueMat);
  doorF.position.set(-0.6, 1.02, d * 0.5 + 0.02);
  g.add(doorF);
  const doorP = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.76, 0.17), recessMat);
  doorP.position.set(-0.6, 0.98, d * 0.5 + 0.03);
  g.add(doorP);

  [1.45, -2.1].forEach((wx) => {
    const wf = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 0.14), blueMat);
    wf.position.set(wx, 1.5, d * 0.5 + 0.02);
    g.add(wf);
    const wp = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.17), recessMat);
    wp.position.set(wx, 1.5, d * 0.5 + 0.03);
    g.add(wp);
  });

  [-1.9, 0.0, 1.9].forEach((wx) => {
    const wf = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 0.14), blueMat);
    wf.position.set(wx, 4.15, d * 0.5 + 0.02);
    g.add(wf);
    const wp = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.76, 0.17), recessMat);
    wp.position.set(wx, 4.15, d * 0.5 + 0.03);
    g.add(wp);
  });

  [-w * 0.5 - 0.02, w * 0.5 + 0.02].forEach((sx) => {
    const wf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 1.0), blueMat);
    wf.position.set(sx, 4.1, 0);
    g.add(wf);
    const wp = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.72, 0.72), recessMat);
    wp.position.set(sx, 4.1, 0);
    g.add(wp);
  });

  // Sloped corrugated zinc roof + visible fascia eaves
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.1, 0.18, d + 1.3), roofMat);
  roof.position.set(0, h + 0.25, 0.1);
  roof.rotation.x = 0.16;
  roof.castShadow = true;
  g.add(roof);

  // Rooftop black HDPE water tank (Hilltop / Sintex style)
  const tankStand = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.1), stoneMat);
  tankStand.position.set(-1.9, h + 0.35, -1.2);
  g.add(tankStand);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.15, 10), tankMat);
  tank.position.set(-1.9, h + 1.08, -1.2);
  tank.castShadow = true;
  g.add(tank);

  if (withScooter) {
    addScooterProp(g, 2.25, 0.06, d * 0.5 + 0.92, -0.45);
  }

  return mergeGroupByMaterial(g);
}

/**
 * Lightweight 3-mesh distant village home for opposite valley ridges & terrace clusters.
 */
export function createDistantHouse(variant = 0): THREE.Group {
  const g = new THREE.Group();
  const wallColors = [0xe4c790, 0xd8cfc2, 0xf0e9da, 0xdcb478];
  const roofColors = [0x475569, 0x8a5b44, 0x3b444f, 0x738291];
  const wallMat = new THREE.MeshStandardMaterial({
    color: wallColors[variant % wallColors.length],
    roughness: 0.92,
    flatShading: true,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofColors[variant % roofColors.length],
    roughness: 0.72,
    flatShading: true,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x766957,
    roughness: 0.94,
    flatShading: true,
  });

  const w = 5.4 + (variant % 2) * 1.4;
  const d = 4.4;
  const h = 3.2 + (variant % 3) * 0.8;

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 7.2, d + 0.8), baseMat);
  plinth.position.y = -3.6;
  g.add(plinth);

  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  wall.position.y = h * 0.5;
  g.add(wall);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 1.5, 4), roofMat);
  roof.position.y = h + 0.72;
  roof.rotation.y = Math.PI * 0.25;
  g.add(roof);

  return mergeGroupByMaterial(g);
}

export function createVillageHouse(
  textures: ProceduralTextureSet,
  variant = 0
): THREE.Group {
  if (variant % 4 === 0) return createOchreFarmhouse(textures);
  if (variant % 4 === 1) return createStoneCottage(textures);
  if (variant % 4 === 3) return createTwoStoreyMasonryHome(textures, false);

  // Compact cream-and-terracotta slate-roofed village dwelling
  const g = new THREE.Group();
  const plasterMat = new THREE.MeshStandardMaterial({ color: 0xefe7d8, roughness: 0.88 });
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0xb45334, roughness: 0.86 });
  const blueTrimMat = new THREE.MeshStandardMaterial({ color: 0x1d68a8, roughness: 0.55 });
  const roofMat = new THREE.MeshStandardMaterial({ map: textures.slateRoof, roughness: 0.72 });
  const stoneMat = new THREE.MeshStandardMaterial({ map: textures.stoneWall, roughness: 0.92 });
  const recessMat = new THREE.MeshStandardMaterial({ color: 0x1c1613, roughness: 0.94 });

  const w = 5.6;
  const d = 4.6;
  const h = 3.7;

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 7.2, d + 1.0), stoneMat);
  plinth.position.y = -3.55;
  plinth.receiveShadow = true;
  g.add(plinth);

  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 0.44), stoneMat);
    step.position.set(0, -0.15 - s * 0.22, d * 0.5 + 0.52 + s * 0.4);
    g.add(step);
  }

  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), plasterMat);
  wall.position.y = h * 0.5 + 0.05;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 1.15, d + 0.06), skirtMat);
  skirt.position.y = 0.62;
  g.add(skirt);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.88, 0.12), blueTrimMat);
  door.position.set(-w * 0.18, 0.96, d * 0.5 + 0.02);
  g.add(door);
  const doorP = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.7, 0.15), recessMat);
  doorP.position.set(-w * 0.18, 0.94, d * 0.5 + 0.03);
  g.add(doorP);

  const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.92, 0.12), blueTrimMat);
  win.position.set(w * 0.22, 1.82, d * 0.5 + 0.02);
  g.add(win);
  const winP = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.64, 0.15), recessMat);
  winP.position.set(w * 0.22, 1.82, d * 0.5 + 0.03);
  g.add(winP);

  const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(w + 0.95, 0.2, d * 0.68), roofMat);
  roofLeft.position.set(0, h + 0.42, -d * 0.22);
  roofLeft.rotation.x = -0.34;
  roofLeft.castShadow = true;
  g.add(roofLeft);

  const roofRight = new THREE.Mesh(new THREE.BoxGeometry(w + 0.95, 0.2, d * 0.68), roofMat);
  roofRight.position.set(0, h + 0.42, d * 0.22);
  roofRight.rotation.x = 0.34;
  roofRight.castShadow = true;
  g.add(roofRight);

  return mergeGroupByMaterial(g);
}

export function createMustangHouse(variant = 0): THREE.Group {
  const g = new THREE.Group();
  const stoneColor = variant % 2 === 0 ? 0xd9c2a3 : 0xc7a982;
  const wallMat = new THREE.MeshStandardMaterial({
    color: stoneColor,
    roughness: 0.92,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x7c2d12,
    roughness: 0.85,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x5c4033,
    roughness: 0.9,
  });

  const w = 5.0 + (variant % 2) * 1.4;
  const d = 4.5 + (variant % 3) * 0.8;
  const h = 3.2 + (variant % 2) * 0.9;

  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.6, 7.2, d + 0.6),
    wallMat
  );
  plinth.position.y = -3.6;
  g.add(plinth);

  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  box.position.y = h * 0.5;
  box.castShadow = true;
  box.receiveShadow = true;
  g.add(box);

  const parapet = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.18, 0.36, d + 0.18),
    trimMat
  );
  parapet.position.y = h + 0.14;
  g.add(parapet);

  const firewood = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.82, 0.24, 0.45),
    woodMat
  );
  firewood.position.set(0, h + 0.4, d * 0.42);
  g.add(firewood);

  [-w * 0.24, w * 0.24].forEach((wx) => {
    const win = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.72, 0.12),
      woodMat
    );
    win.position.set(wx, h * 0.58, d * 0.5 + 0.02);
    g.add(win);
  });

  [-w * 0.5 - 0.02, w * 0.5 + 0.02].forEach((sx) => {
    const swin = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.68, 0.68),
      woodMat
    );
    swin.position.set(sx, h * 0.58, 0);
    g.add(swin);
  });

  return mergeGroupByMaterial(g);
}

export function createTree(
  variant:
    | 'hairpin_flowering'
    | 'hairpin_spreading'
    | 'hill_broadleaf'
    | 'hill_pine'
    | 'mustang_scrub'
): THREE.Group {
  const g = new THREE.Group();

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x5b4230,
    roughness: 0.92,
  });

  if (variant === 'hairpin_flowering' || variant === 'hairpin_spreading') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 1.12, 4.6, 7),
      trunkMat
    );
    trunk.position.y = 2.2;
    trunk.castShadow = true;
    g.add(trunk);

    // Flared buttress roots gripping the sloped hairpin island
    for (let r = 0; r < 5; r++) {
      const ang = (r / 5) * Math.PI * 2 + 0.3;
      const root = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.36, 2.2, 5),
        trunkMat
      );
      root.position.set(Math.cos(ang) * 1.15, 0.22, Math.sin(ang) * 1.15);
      root.rotation.z = -Math.cos(ang) * 1.05;
      root.rotation.x = Math.sin(ang) * 1.05;
      g.add(root);
    }

    const branchAngles = [0, 1.25, 2.5, 3.75, 5.0];
    const leafColors = [0x5b822d, 0x6f9636, 0x4d7324, 0x7ea63c];
    const blossomMat = new THREE.MeshStandardMaterial({
      color: 0xd93829,
      roughness: 0.72,
      flatShading: true,
    });

    branchAngles.forEach((ang, idx) => {
      const br = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.38, 3.8, 6),
        trunkMat
      );
      br.position.set(Math.cos(ang) * 1.4, 4.2, Math.sin(ang) * 1.4);
      br.rotation.z = -Math.cos(ang) * 0.7;
      br.rotation.x = Math.sin(ang) * 0.7;
      br.castShadow = true;
      g.add(br);

      const canopy = new THREE.Mesh(
        new THREE.DodecahedronGeometry(2.7 + (idx % 2) * 0.55, 0),
        new THREE.MeshStandardMaterial({
          color: leafColors[idx % leafColors.length],
          roughness: 0.85,
          flatShading: true,
        })
      );
      canopy.position.set(
        Math.cos(ang) * 3.1,
        5.5 + (idx % 2) * 0.65,
        Math.sin(ang) * 3.1
      );
      canopy.scale.set(1.3, 0.7, 1.3);
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      g.add(canopy);

      if (variant === 'hairpin_flowering') {
        const blossom = new THREE.Mesh(
          new THREE.DodecahedronGeometry(1.15, 0),
          blossomMat
        );
        blossom.position.set(
          Math.cos(ang) * 3.6,
          6.2 + (idx % 2) * 0.5,
          Math.sin(ang) * 3.6
        );
        blossom.scale.set(1.15, 0.78, 1.15);
        g.add(blossom);
      }
    });

    const crown = new THREE.Mesh(
      new THREE.DodecahedronGeometry(3.2, 0),
      new THREE.MeshStandardMaterial({
        color: 0x6f9834,
        roughness: 0.85,
        flatShading: true,
      })
    );
    crown.position.set(0, 6.6, 0);
    crown.scale.set(1.45, 0.68, 1.45);
    crown.castShadow = true;
    g.add(crown);

    if (variant === 'hairpin_flowering') {
      const topBlossom = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), blossomMat);
      topBlossom.position.set(0.6, 7.6, -0.4);
      topBlossom.scale.set(1.2, 0.75, 1.2);
      g.add(topBlossom);
    }
    return mergeGroupByMaterial(g);
  }

  if (variant === 'hill_pine') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.28, 2.2, 6),
      trunkMat
    );
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    g.add(trunk);

    const pineMat = new THREE.MeshStandardMaterial({
      color: 0x3b602a,
      roughness: 0.88,
      flatShading: true,
    });
    [0, 1, 2].forEach((tier) => {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(1.7 - tier * 0.38, 2.4 - tier * 0.3, 6),
        pineMat
      );
      cone.position.y = 2.4 + tier * 1.35;
      cone.rotation.y = tier * 0.5;
      cone.castShadow = true;
      g.add(cone);
    });
    return g;
  }

  if (variant === 'mustang_scrub') {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.2, 1.1, 5),
      trunkMat
    );
    trunk.position.y = 0.55;
    g.add(trunk);

    const scrubMat = new THREE.MeshStandardMaterial({
      color: 0x7f7948,
      roughness: 0.92,
      flatShading: true,
    });
    const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), scrubMat);
    bush.position.y = 1.35;
    bush.scale.set(1.2, 0.78, 1.2);
    g.add(bush);
    return g;
  }

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.36, 2.6, 6),
    trunkMat
  );
  trunk.position.y = 1.3;
  trunk.castShadow = true;
  g.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x5f8532,
    roughness: 0.86,
    flatShading: true,
  });
  const top1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.75, 0), leafMat);
  top1.position.set(0, 3.2, 0);
  top1.scale.set(1.1, 0.82, 1.1);
  top1.castShadow = true;
  g.add(top1);

  const top2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), leafMat);
  top2.position.set(0.85, 2.8, 0.45);
  top2.castShadow = true;
  g.add(top2);

  return g;
}

export function createSteelBridge(
  length: number,
  width: number,
  textures: ProceduralTextureSet
): THREE.Group {
  const g = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x4b6376,
    roughness: 0.42,
    metalness: 0.65,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.88,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    map: textures.bridgeDeck,
    roughness: 0.65,
    metalness: 0.25,
  });

  // Bridge deck slightly below road surface height handled by placement
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.6, 0.32, length),
    deckMat
  );
  deck.position.y = -0.18;
  deck.receiveShadow = true;
  g.add(deck);

  // Side curb girders & Warren truss frames
  const sideX = width * 0.5 + 0.25;
  const trussHeight = 4.2;
  const bays = Math.max(4, Math.round(length / 7.5));
  const bayLen = length / bays;

  [-sideX, sideX].forEach((sx) => {
    const bottomChord = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.36, length),
      steelMat
    );
    bottomChord.position.set(sx, 0.1, 0);
    g.add(bottomChord);

    const topChord = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.28, length - bayLen * 0.6),
      steelMat
    );
    topChord.position.set(sx, trussHeight, 0);
    topChord.castShadow = true;
    g.add(topChord);

    for (let b = 0; b <= bays; b++) {
      const bz = -length * 0.5 + b * bayLen;
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, trussHeight, 0.22),
        steelMat
      );
      post.position.set(sx, trussHeight * 0.5, bz);
      post.castShadow = true;
      g.add(post);

      if (b < bays) {
        const diag = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, Math.hypot(bayLen, trussHeight), 0.18),
          steelMat
        );
        diag.position.set(sx, trussHeight * 0.5, bz + bayLen * 0.5);
        const angle = Math.atan2(bayLen, trussHeight);
        diag.rotation.x = b % 2 === 0 ? angle : -angle;
        diag.castShadow = true;
        g.add(diag);
      }
    }
  });

  // Overhead cross-bracing struts + concrete end abutments
  for (let b = 1; b < bays; b++) {
    const bz = -length * 0.5 + b * bayLen;
    const cross = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.7, 0.22, 0.22),
      steelMat
    );
    cross.position.set(0, trussHeight, bz);
    cross.castShadow = true;
    g.add(cross);
  }

  [-length * 0.5, length * 0.5].forEach((az) => {
    const abutment = new THREE.Mesh(
      new THREE.BoxGeometry(width + 2.2, 32.0, 4.0),
      concreteMat
    );
    abutment.position.set(0, -16.1, az);
    g.add(abutment);
  });

  return mergeGroupByMaterial(g);
}

export function createPrayerFlags(span = 11): THREE.Group {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x6b4f35,
    roughness: 0.9,
  });

  [-span * 0.5, span * 0.5].forEach((px) => {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.11, 5.4, 6),
      poleMat
    );
    pole.position.set(px, 2.7, 0);
    pole.castShadow = true;
    g.add(pole);
  });

  const flagColors = [0x2563eb, 0xfafaf9, 0xdc2626, 0x16a34a, 0xfacc15];
  const count = 14;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = -span * 0.5 + t * span;
    const sag = Math.sin(t * Math.PI) * 0.65;
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, 0.34),
      new THREE.MeshStandardMaterial({
        color: flagColors[i % flagColors.length],
        side: THREE.DoubleSide,
        roughness: 0.8,
      })
    );
    flag.position.set(x, 4.9 - sag, 0);
    flag.rotation.z = (t - 0.5) * 0.25;
    g.add(flag);
  }

  return mergeGroupByMaterial(g);
}

/**
 * Twin-post high-contrast Nepali village location board angled toward drivers.
 */
export function createLocationBoard(texture: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.55,
    metalness: 0.45,
  });
  const boardMat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.42,
  });
  const backMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.65,
  });

  [-1.05, 1.05].forEach((px) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.4, 6), steelMat);
    post.position.set(px, 1.35, 0);
    post.castShadow = true;
    g.add(post);
  });

  const panelBack = new THREE.Mesh(new THREE.BoxGeometry(2.95, 1.5, 0.08), backMat);
  panelBack.position.set(0, 2.75, 0);
  panelBack.castShadow = true;
  g.add(panelBack);

  const face = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.44), boardMat);
  face.position.set(0, 2.75, 0.045);
  g.add(face);

  const backFace = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 1.44), boardMat);
  backFace.position.set(0, 2.75, -0.045);
  backFace.rotation.y = Math.PI;
  g.add(backFace);

  return mergeGroupByMaterial(g);
}

/**
 * Heavy stone-and-plaster Nepali village entry gate spanning Dandagaun road
 * with >= 5.3m vertical headroom and wide lateral clearance.
 */
export function createVillageGate(
  textures: ProceduralTextureSet,
  roadWidth = 8.4
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    color: 0xf4ecdc,
    roughness: 0.88,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xb45334,
    roughness: 0.84,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.slateRoof,
    roughness: 0.72,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: textures.dandagaunGateBanner,
    roughness: 0.5,
  });

  const pillarX = roadWidth * 0.5 + 1.55; // +/- 5.75m -> 10.6m clear inside!
  const beamBottomY = 5.45;

  [-pillarX, pillarX].forEach((px) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.18, 3.4, 1.18), stoneMat);
    base.position.set(px, 0.25, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.92, 4.1, 0.92), plasterMat);
    shaft.position.set(px, 3.8, 0);
    shaft.castShadow = true;
    g.add(shaft);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 1.06), trimMat);
    collar.position.set(px, 5.75, 0);
    g.add(collar);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.92, 0.85, 4), roofMat);
    cap.position.set(px, 6.32, 0);
    cap.rotation.y = Math.PI * 0.25;
    g.add(cap);
  });

  const beamSpan = pillarX * 2 + 1.1;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(beamSpan, 1.18, 0.72), plasterMat);
  beam.position.set(0, beamBottomY + 0.59, 0);
  beam.castShadow = true;
  g.add(beam);

  const beamRoof = new THREE.Mesh(
    new THREE.BoxGeometry(beamSpan + 0.5, 0.28, 1.15),
    roofMat
  );
  beamRoof.position.set(0, beamBottomY + 1.28, 0);
  g.add(beamRoof);

  [0.37, -0.37].forEach((zOff, idx) => {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(beamSpan - 1.5, 1.02), bannerMat);
    face.position.set(0, beamBottomY + 0.59, zOff);
    if (idx === 1) face.rotation.y = Math.PI;
    g.add(face);
  });

  return mergeGroupByMaterial(g);
}

/**
 * Lightweight tubular steel rally start gantry — visually distinct from the village masonry gate.
 */
export function createRallyStartGantry(
  textures: ProceduralTextureSet,
  roadWidth = 8.4
): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.4,
    metalness: 0.65,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.42,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: textures.rallyStartBanner,
    roughness: 0.5,
  });

  const legX = roadWidth * 0.5 + 1.15; // +/- 5.35m clear span
  const archY = 5.05;

  [-legX, legX].forEach((lx) => {
    [-0.24, 0.24].forEach((lz) => {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, archY + 1.9, 6),
        steelMat
      );
      post.position.set(lx, (archY - 0.5) * 0.5, lz);
      post.castShadow = true;
      g.add(post);
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.3, 0.82), amberMat);
    base.position.set(lx, -0.25, 0);
    g.add(base);
  });

  const topSpan = legX * 2 + 0.4;
  const trussBar = new THREE.Mesh(new THREE.BoxGeometry(topSpan, 0.24, 0.62), steelMat);
  trussBar.position.set(0, archY + 1.05, 0);
  g.add(trussBar);

  const bannerBox = new THREE.Mesh(new THREE.BoxGeometry(topSpan - 0.6, 0.96, 0.26), amberMat);
  bannerBox.position.set(0, archY + 0.48, 0);
  g.add(bannerBox);

  [0.135, -0.135].forEach((zOff, idx) => {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(topSpan - 0.72, 0.88), bannerMat);
    face.position.set(0, archY + 0.48, zOff);
    if (idx === 1) face.rotation.y = Math.PI;
    g.add(face);
  });

  return mergeGroupByMaterial(g);
}

export interface AnimatedNepalFlagRig {
  group: THREE.Group;
  clothMesh: THREE.Mesh;
  basePositions: Float32Array;
}

/**
 * Authentic Nepal national flag (double-pennant silhouette, crimson & blue border,
 * white moon & sun) with a subdivided cloth grid anchored along its flagpole hoist.
 */
export function createNepalFlagRig(
  textures: ProceduralTextureSet,
  poleHeight = 6.2,
  flagScale = 1.0
): AnimatedNepalFlagRig {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    roughness: 0.35,
    metalness: 0.68,
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x57534e,
    roughness: 0.9,
  });
  const finialMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.3,
    metalness: 0.75,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.55, 8), baseMat);
  plinth.position.y = 0.05;
  group.add(plinth);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.08, poleHeight, 8),
    poleMat
  );
  pole.position.y = poleHeight * 0.5;
  pole.castShadow = true;
  group.add(pole);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), finialMat);
  finial.position.y = poleHeight + 0.06;
  group.add(finial);

  const fw = 1.48 * flagScale;
  const fh = 1.85 * flagScale;
  const clothGeo = new THREE.PlaneGeometry(fw, fh, 8, 10);
  // Shift right so x = 0 stays anchored at the flagpole hoist!
  clothGeo.translate(fw * 0.5 + 0.05, 0, 0);
  const basePositions = new Float32Array(
    (clothGeo.attributes.position.array as Float32Array).length
  );
  basePositions.set(clothGeo.attributes.position.array as Float32Array);

  const clothMat = new THREE.MeshStandardMaterial({
    map: textures.nepalFlag,
    transparent: true,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.72,
  });

  const clothMesh = new THREE.Mesh(clothGeo, clothMat);
  clothMesh.position.y = poleHeight - fh * 0.52;
  clothMesh.castShadow = true;
  group.add(clothMesh);

  return { group, clothMesh, basePositions };
}

/**
 * Tall 4-legged galvanized steel high-voltage electricity transmission pylon
 * for Himalayan ridge skylines and valley-spanning power corridors.
 */
export function createTransmissionTower(height = 38): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x6b7b8c,
    roughness: 0.48,
    metalness: 0.62,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x78716c,
    roughness: 0.92,
  });
  const insulatorMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.25,
    metalness: 0.3,
  });

  const baseHalf = height * 0.14;
  const waistHalf = height * 0.045;
  const waistY = height * 0.74;

  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];

  // Concrete footing pads
  corners.forEach(([sx, sz]) => {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 1.1), concreteMat);
    pad.position.set(sx * baseHalf, -0.5, sz * baseHalf);
    g.add(pad);
  });

  const addBeam = (p1: THREE.Vector3, p2: THREE.Vector3, radius: number, mat: THREE.Material) => {
    const dir = new THREE.Vector3().subVectors(p2, p1);
    const len = dir.length();
    if (len < 0.05) return;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, len, 4),
      mat
    );
    beam.position.copy(p1).add(p2).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.add(beam);
  };

  // 4 tapered lattice tiers + peak
  const tierHeights = [0, height * 0.25, height * 0.5, waistY, height * 0.92];
  const tierHalfs = [baseHalf, baseHalf * 0.72, baseHalf * 0.48, waistHalf, waistHalf * 0.78];

  for (let t = 0; t < tierHeights.length - 1; t++) {
    const y0 = tierHeights[t];
    const y1 = tierHeights[t + 1];
    const r0 = tierHalfs[t];
    const r1 = tierHalfs[t + 1];
    for (let c = 0; c < 4; c++) {
      const [sx0, sz0] = corners[c];
      const [sx1, sz1] = corners[(c + 1) % 4];
      const a0 = new THREE.Vector3(sx0 * r0, y0, sz0 * r0);
      const a1 = new THREE.Vector3(sx0 * r1, y1, sz0 * r1);
      const b0 = new THREE.Vector3(sx1 * r0, y0, sz1 * r0);
      const b1 = new THREE.Vector3(sx1 * r1, y1, sz1 * r1);

      addBeam(a0, a1, 0.22 - t * 0.025, steelMat);
      addBeam(a1, b1, 0.12, steelMat);
      addBeam(a0, b1, 0.1, steelMat);
      addBeam(b0, a1, 0.1, steelMat);
    }
  }

  // Top lightning peak
  const peakTop = new THREE.Vector3(0, height, 0);
  corners.forEach(([sx, sz]) => {
    const rTop = tierHalfs[tierHalfs.length - 1];
    addBeam(new THREE.Vector3(sx * rTop, tierHeights[tierHeights.length - 1], sz * rTop), peakTop, 0.11, steelMat);
  });

  // Two wide crossarms + hanging insulator strings (attachment points: y = waistY, x = +/- 6.2 & y = height*0.89, x = +/- 4.6)
  [
    { y: waistY, span: 6.2 },
    { y: height * 0.89, span: 4.6 },
  ].forEach((arm) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(arm.span * 2, 0.42, 0.48), steelMat);
    bar.position.set(0, arm.y, 0);
    g.add(bar);

    [-arm.span, arm.span].forEach((ix) => {
      addBeam(
        new THREE.Vector3(ix * 0.22, arm.y + 1.8, 0),
        new THREE.Vector3(ix, arm.y + 0.12, 0),
        0.1,
        steelMat
      );
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.35, 6), insulatorMat);
      ins.position.set(ix, arm.y - 0.72, 0);
      g.add(ins);
    });
  });

  return mergeGroupByMaterial(g);
}

/**
 * Classic Himalayan whitewashed Buddhist Chorten / Stupa with stepped stone plinth,
 * rounded dome, gilded harmika & 13-ring spire, and prayer-flag cords.
 */
export function createNepaliStupaChorten(variant = 0): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x7c7265, roughness: 0.92, flatShading: true });
  const limeMat = new THREE.MeshStandardMaterial({ color: 0xf6f2e9, roughness: 0.85, flatShading: true });
  const maroonMat = new THREE.MeshStandardMaterial({
    color: variant % 2 === 0 ? 0x8b2323 : 0xb45309,
    roughness: 0.78,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.34,
    metalness: 0.65,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.9 });

  // Deep dry-stone terrace plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.0, 7.0, 5.0), stoneMat);
  plinth.position.y = -3.4;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Two whitewashed stepped square terraces
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.95, 4.0), limeMat);
  tier1.position.y = 0.55;
  tier1.castShadow = true;
  tier1.receiveShadow = true;
  g.add(tier1);

  const trimBand = new THREE.Mesh(new THREE.BoxGeometry(4.08, 0.18, 4.08), maroonMat);
  trimBand.position.y = 0.95;
  g.add(trimBand);

  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.65, 3.15), limeMat);
  tier2.position.y = 1.35;
  tier2.castShadow = true;
  g.add(tier2);

  // Rounded dome (garbha)
  const dome = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.38, 1.55, 10), limeMat);
  dome.position.y = 2.42;
  dome.castShadow = true;
  g.add(dome);

  const domeCap = new THREE.Mesh(new THREE.SphereGeometry(1.06, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), limeMat);
  domeCap.position.y = 3.15;
  domeCap.scale.y = 0.65;
  g.add(domeCap);

  // Gilded square harmika + wisdom eyes dark trim
  const harmika = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.72, 1.02), goldMat);
  harmika.position.y = 3.85;
  harmika.castShadow = true;
  g.add(harmika);

  const eyeBand = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.22, 1.06), eyeMat);
  eyeBand.position.y = 3.92;
  g.add(eyeBand);

  // Tapered golden 13-tier spire & umbrella finial
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.48, 1.75, 8), goldMat);
  spire.position.y = 5.05;
  spire.castShadow = true;
  g.add(spire);

  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.14, 0.22, 8), goldMat);
  finial.position.y = 6.0;
  g.add(finial);

  // Corner poles & colorful prayer flag squares
  const flagColors = [0x2563eb, 0xfafaf9, 0xdc2626, 0x16a34a, 0xfacc15];
  const corners = [
    [-1.8, -1.8],
    [1.8, -1.8],
    [1.8, 1.8],
    [-1.8, 1.8],
  ];
  for (let c = 0; c < corners.length; c++) {
    const [cx, cz] = corners[c];
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 2.2, 5), woodMat);
    pole.position.set(cx, 1.9, cz);
    g.add(pole);

    for (let f = 1; f <= 4; f++) {
      const t = f / 5;
      const fx = THREE.MathUtils.lerp(cx, 0, t);
      const fz = THREE.MathUtils.lerp(cz, 0, t);
      const fy = THREE.MathUtils.lerp(2.8, 5.5, t) - Math.sin(t * Math.PI) * 0.22;
      const flag = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.18, 0.04),
        new THREE.MeshStandardMaterial({ color: flagColors[(c + f) % flagColors.length], roughness: 0.75 })
      );
      flag.position.set(fx, fy, fz);
      flag.rotation.y = Math.atan2(cx, cz);
      g.add(flag);
    }
  }

  return mergeGroupByMaterial(g);
}

/**
 * Traditional Nepali village Chautara: stacked dry-stone resting platform built around
 * a broad sacred Pipal / Banyan shade tree with stone steps.
 */
export function createChautara(textures: ProceduralTextureSet): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall,
    color: 0xcfc4b0,
    roughness: 0.92,
  });
  const copingMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4330, roughness: 0.92 });
  const leafMats = [
    new THREE.MeshStandardMaterial({ color: 0x4d7c2b, roughness: 0.84, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x659235, roughness: 0.84, flatShading: true }),
  ];

  // Deep square dry-stone plinth & flat slate resting rim
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 6.8, 4.4), stoneMat);
  plinth.position.y = -2.75;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  g.add(plinth);

  const rim = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.18, 4.65), copingMat);
  rim.position.y = 0.68;
  rim.receiveShadow = true;
  g.add(rim);

  // Two stone access steps on +Z side
  for (let s = 0; s < 2; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 0.45), copingMat);
    step.position.set(0, 0.22 - s * 0.22, 2.45 + s * 0.42);
    g.add(step);
  }

  // Pipal / Banyan tree rising from center of stone platform
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.82, 3.8, 7), trunkMat);
  trunk.position.y = 2.45;
  trunk.castShadow = true;
  g.add(trunk);

  const crownOffsets: [number, number, number, number][] = [
    [0, 5.4, 0, 2.8],
    [1.8, 4.6, 1.2, 2.1],
    [-1.9, 4.7, 1.1, 2.0],
    [1.4, 4.5, -1.6, 2.0],
    [-1.5, 4.8, -1.5, 2.1],
  ];
  crownOffsets.forEach(([cx, cy, cz, rad], idx) => {
    const puff = new THREE.Mesh(
      new THREE.DodecahedronGeometry(rad, 0),
      leafMats[idx % leafMats.length]
    );
    puff.position.set(cx, cy, cz);
    puff.scale.set(1.25, 0.68, 1.25);
    puff.castShadow = true;
    puff.receiveShadow = true;
    g.add(puff);
  });

  // Small vermilion shrine marker stone on resting rim
  const shrine = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.42, 0.26),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.72 })
  );
  shrine.position.set(0.95, 0.96, 1.15);
  g.add(shrine);

  return mergeGroupByMaterial(g);
}

/**
 * Compact Nepali roadside Pasal / Kirana & Tea stall with corrugated zinc roof,
 * painted counter shutter, stone foundation, and outdoor wooden bench.
 */
export function createRoadsidePasal(
  textures: ProceduralTextureSet,
  variant = 0
): THREE.Group {
  const g = new THREE.Group();
  const wallPalette = [0xf2e8d5, 0xdcebf2, 0xf3dfad];
  const roofPalette = [0x2563eb, 0x991b1b, 0x64748b];
  const skirtPalette = [0xb45334, 0x1e40af, 0x7c2d12];

  const wallMat = new THREE.MeshStandardMaterial({
    color: wallPalette[variant % wallPalette.length],
    roughness: 0.88,
  });
  const skirtMat = new THREE.MeshStandardMaterial({
    color: skirtPalette[variant % skirtPalette.length],
    roughness: 0.84,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.rustyRoof,
    color: roofPalette[variant % roofPalette.length],
    roughness: 0.56,
    metalness: 0.35,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneWall,
    roughness: 0.92,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.82 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c1613, roughness: 0.94 });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.2, 7.0, 4.8), stoneMat);
  plinth.position.set(0, -3.45, 0.2);
  plinth.receiveShadow = true;
  g.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.7, 3.6), wallMat);
  body.position.set(0, 1.38, -0.2);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(4.26, 0.92, 3.66), skirtMat);
  skirt.position.set(0, 0.5, -0.2);
  g.add(skirt);

  // Sloped zinc roof extending over front veranda (+Z)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.14, 5.1), roofMat);
  roof.position.set(0, 2.95, 0.15);
  roof.rotation.x = 0.2;
  roof.castShadow = true;
  g.add(roof);

  // Open shop counter bay (+Z front)
  const bay = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.1, 0.24), darkMat);
  bay.position.set(-0.4, 1.5, 1.54);
  g.add(bay);

  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 0.45), woodMat);
  counter.position.set(-0.4, 0.94, 1.72);
  g.add(counter);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.85, 0.12), skirtMat);
  door.position.set(1.32, 0.96, 1.62);
  g.add(door);

  // Outdoor bench & colorful crates
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 0.42), woodMat);
  bench.position.set(-0.5, 0.44, 2.25);
  g.add(bench);

  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.42, 0.48),
    new THREE.MeshStandardMaterial({ color: variant % 2 === 0 ? 0xf59e0b : 0xdc2626, roughness: 0.65 })
  );
  crate.position.set(1.85, 0.25, 1.9);
  g.add(crate);

  return mergeGroupByMaterial(g);
}

/**
 * Lightweight 3-house terraced hillside hamlet cluster for opposite gorge slopes & mountain ridges.
 */
export function createDistantVillageCluster(seed = 0): THREE.Group {
  const g = new THREE.Group();
  const offsets: [number, number, number, number][] = [
    [0, 0, 0, 0.1],
    [8.2, 2.2, -5.6, -0.4],
    [-7.8, -1.8, 4.8, 0.65],
  ];
  offsets.forEach(([ox, oy, oz, rot], idx) => {
    const h = createDistantHouse((seed + idx) % 4);
    h.position.set(ox, oy, oz);
    h.rotation.y = rot;
    g.add(h);
  });
  return mergeGroupByMaterial(g);
}
