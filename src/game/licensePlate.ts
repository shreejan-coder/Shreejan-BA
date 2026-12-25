import * as THREE from 'three';

export interface PlateMountAnchor {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  hasBuiltInFrame: boolean;
  pitchRad?: number;
}

export interface CarPlateAnchors {
  rear: PlateMountAnchor;
  front: PlateMountAnchor;
}

const DEFAULT_REAR_Y = 0.48;
const DEFAULT_FRONT_Y = 0.43;
const DEFAULT_REAR_WIDTH = 0.34;
const DEFAULT_REAR_HEIGHT = 0.132;
const DEFAULT_FRONT_WIDTH = 0.44;
const DEFAULT_FRONT_HEIGHT = 0.11;

interface FrameCandidate {
  cx: number;
  cy: number;
  minZ: number;
  maxZ: number;
  sizeX: number;
  sizeY: number;
}

/**
 * Inspects a normalized car hierarchy (front nose facing -Z, rear facing +Z, ground at y = 0)
 * to locate the car's actual built-in license plate frame meshes first, falling back to
 * bumper surface raycasts when a car has no dedicated plate holder mesh.
 */
export function findCarPlateAnchors(
  carRoot: THREE.Object3D,
  options?: {
    preferredRearY?: number;
    preferredFrontY?: number;
    defaultRearZ?: number;
    defaultFrontZ?: number;
  }
): CarPlateAnchors {
  const rearY = options?.preferredRearY ?? DEFAULT_REAR_Y;
  const frontY = options?.preferredFrontY ?? DEFAULT_FRONT_Y;
  const fallbackRearZ = options?.defaultRearZ ?? 2.02;
  const fallbackFrontZ = options?.defaultFrontZ ?? -2.04;

  carRoot.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(carRoot.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();

  let bestRearFrame: FrameCandidate | null = null;
  let bestFrontFrame: FrameCandidate | null = null;

  carRoot.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.geometry) return;
    if (!child.geometry.boundingBox) {
      child.geometry.computeBoundingBox();
    }
    const localBox = child.geometry.boundingBox;
    if (!localBox || localBox.isEmpty()) return;

    relMat.multiplyMatrices(invRoot, child.matrixWorld);
    box.copy(localBox).applyMatrix4(relMat);
    box.getSize(size);
    box.getCenter(center);

    // Built-in plate holder meshes are thin, horizontal rectangles centered near X=0 at front/rear bumpers
    if (Math.abs(center.x) > 0.08) return;
    if (size.x < 0.24 || size.x > 0.58) return;
    if (size.y < 0.09 || size.y > 0.24) return;
    if (size.z > 0.08) return;
    if (size.x < size.y * 1.4) return;

    if (center.z > 1.3) {
      if (!bestRearFrame || box.max.z > bestRearFrame.maxZ) {
        bestRearFrame = {
          cx: center.x,
          cy: center.y,
          minZ: box.min.z,
          maxZ: box.max.z,
          sizeX: size.x,
          sizeY: size.y,
        };
      }
    } else if (center.z < -1.3) {
      if (!bestFrontFrame || box.min.z < bestFrontFrame.minZ) {
        bestFrontFrame = {
          cx: center.x,
          cy: center.y,
          minZ: box.min.z,
          maxZ: box.max.z,
          sizeX: size.x,
          sizeY: size.y,
        };
      }
    }
  });

  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const dirRear = new THREE.Vector3(0, 0, -1);
  const dirFront = new THREE.Vector3(0, 0, 1);

  let rearAnchor: PlateMountAnchor;
  if (bestRearFrame) {
    const f: FrameCandidate = bestRearFrame;
    rearAnchor = {
      x: f.cx,
      y: f.cy,
      z: f.maxZ,
      width: f.sizeX * 0.91,
      height: f.sizeY * 0.87,
      hasBuiltInFrame: true,
    };
  } else {
    const xs = [-0.14, -0.07, 0, 0.07, 0.14];
    const ysRear = [rearY - 0.04, rearY, rearY + 0.04];
    let maxRearZ = -Infinity;
    let topZ = -Infinity;
    let botZ = -Infinity;
    for (const x of xs) {
      for (let yi = 0; yi < ysRear.length; yi++) {
        const y = ysRear[yi];
        origin.set(x, y, 4.0);
        raycaster.set(origin, dirRear);
        const hits = raycaster.intersectObject(carRoot, true);
        for (const hit of hits) {
          if (hit.point.z > 1.0 && hit.point.z < 3.0) {
            if (hit.point.z > maxRearZ) maxRearZ = hit.point.z;
            if (Math.abs(x) <= 0.08) {
              if (yi === 0 && hit.point.z > botZ) botZ = hit.point.z;
              if (yi === ysRear.length - 1 && hit.point.z > topZ) topZ = hit.point.z;
            }
            break;
          }
        }
      }
    }
    const rawPitch =
      Number.isFinite(topZ) && Number.isFinite(botZ)
        ? Math.atan2(topZ - botZ, ysRear[ysRear.length - 1] - ysRear[0])
        : 0;
    const clampedPitch = Math.max(-0.32, Math.min(0.32, rawPitch));
    rearAnchor = {
      x: 0,
      y: rearY,
      z: Number.isFinite(maxRearZ) ? maxRearZ : fallbackRearZ,
      width: DEFAULT_REAR_WIDTH,
      height: DEFAULT_REAR_HEIGHT,
      hasBuiltInFrame: false,
      pitchRad: clampedPitch,
    };
  }

  let frontAnchor: PlateMountAnchor;
  if (bestFrontFrame) {
    const f: FrameCandidate = bestFrontFrame;
    frontAnchor = {
      x: f.cx,
      y: f.cy,
      z: f.minZ,
      width: f.sizeX * 0.91,
      height: f.sizeY * 0.87,
      hasBuiltInFrame: true,
    };
  } else {
    const xs = [-0.14, -0.07, 0, 0.07, 0.14];
    const ysFront = [frontY - 0.03, frontY, frontY + 0.03];
    let minFrontZ = Infinity;
    for (const x of xs) {
      for (const y of ysFront) {
        origin.set(x, y, -4.0);
        raycaster.set(origin, dirFront);
        const hits = raycaster.intersectObject(carRoot, true);
        for (const hit of hits) {
          if (hit.point.z < -1.0 && hit.point.z > -3.0) {
            if (hit.point.z < minFrontZ) minFrontZ = hit.point.z;
            break;
          }
        }
      }
    }
    frontAnchor = {
      x: 0,
      y: frontY,
      z: Number.isFinite(minFrontZ) ? minFrontZ : fallbackFrontZ,
      width: DEFAULT_FRONT_WIDTH,
      height: DEFAULT_FRONT_HEIGHT,
      hasBuiltInFrame: false,
    };
  }

  return {
    rear: rearAnchor,
    front: frontAnchor,
  };
}

export type LicensePlateTextureInput =
  | THREE.Texture
  | { front: THREE.Texture; rear: THREE.Texture };

/**
 * Builds front and rear Nepal STATE-1 number plates fitted strictly inside
 * each car's detected frame (or flush-mounted on bumper surface when no frame mesh exists).
 */
export function createMountedLicensePlates(
  plateTextures: LicensePlateTextureInput,
  anchors: CarPlateAnchors,
  fallbackFrontWidth = DEFAULT_FRONT_WIDTH,
  fallbackFrontHeight = DEFAULT_FRONT_HEIGHT
): THREE.Group {
  const platesGroup = new THREE.Group();
  platesGroup.name = 'nepal-license-plates';

  const frontTex = 'front' in plateTextures ? plateTextures.front : plateTextures;
  const rearTex = 'rear' in plateTextures ? plateTextures.rear : plateTextures;

  const rearW = anchors.rear.width || Math.max(0.28, fallbackFrontWidth * 0.72);
  const rearH = anchors.rear.height || Math.max(0.12, fallbackFrontHeight * 1.15);
  const frontW = anchors.front.width || fallbackFrontWidth;
  const frontH = anchors.front.height || fallbackFrontHeight;

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.52,
    metalness: 0.32,
  });

  const rearFaceMat = new THREE.MeshStandardMaterial({
    map: rearTex,
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.16,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: rearTex,
    emissiveIntensity: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const frontFaceMat = new THREE.MeshStandardMaterial({
    map: frontTex,
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.16,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: frontTex,
    emissiveIntensity: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Rear number plate (faces +Z behind car)
  const rearGroup = new THREE.Group();
  rearGroup.name = 'rear-license-plate';
  rearGroup.rotation.x = anchors.rear.pitchRad ?? 0;
  if (anchors.rear.hasBuiltInFrame) {
    rearGroup.position.set(anchors.rear.x, anchors.rear.y, anchors.rear.z + 0.004);
    const rearFace = new THREE.Mesh(new THREE.PlaneGeometry(rearW, rearH), rearFaceMat);
    rearFace.receiveShadow = true;
    rearGroup.add(rearFace);
  } else {
    rearGroup.position.set(anchors.rear.x, anchors.rear.y, anchors.rear.z + 0.007);
    const rearFrame = new THREE.Mesh(
      new THREE.BoxGeometry(rearW + 0.014, rearH + 0.014, 0.012),
      frameMat
    );
    const rearFace = new THREE.Mesh(new THREE.PlaneGeometry(rearW, rearH), rearFaceMat);
    rearFace.position.z = 0.0075;
    rearFace.receiveShadow = true;
    rearGroup.add(rearFrame, rearFace);
  }
  platesGroup.add(rearGroup);

  // Front number plate (faces -Z ahead of car)
  const frontGroup = new THREE.Group();
  frontGroup.name = 'front-license-plate';
  if (anchors.front.hasBuiltInFrame) {
    frontGroup.position.set(anchors.front.x, anchors.front.y, anchors.front.z - 0.004);
    const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(frontW, frontH), frontFaceMat);
    frontFace.rotation.y = Math.PI;
    frontFace.receiveShadow = true;
    frontGroup.add(frontFace);
  } else {
    frontGroup.position.set(anchors.front.x, anchors.front.y, anchors.front.z - 0.007);
    const frontFrame = new THREE.Mesh(
      new THREE.BoxGeometry(frontW + 0.014, frontH + 0.014, 0.012),
      frameMat
    );
    const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(frontW, frontH), frontFaceMat);
    frontFace.position.z = -0.0075;
    frontFace.rotation.y = Math.PI;
    frontFace.receiveShadow = true;
    frontGroup.add(frontFrame, frontFace);
  }
  platesGroup.add(frontGroup);

  return platesGroup;
}
