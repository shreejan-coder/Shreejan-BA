import * as THREE from 'three';

export interface PlateMountAnchor {
  y: number;
  z: number;
}

export interface CarPlateAnchors {
  rear: PlateMountAnchor;
  front: PlateMountAnchor;
}

const DEFAULT_REAR_Y = 0.48;
const DEFAULT_FRONT_Y = 0.43;

/**
 * Probes the normalized car mesh (front nose facing -Z, rear facing +Z, ground at y = 0)
 * to locate flush front and rear bumper surfaces for mounting license plates.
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

  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const dirRear = new THREE.Vector3(0, 0, -1);
  const dirFront = new THREE.Vector3(0, 0, 1);

  const xs = [-0.16, -0.08, 0, 0.08, 0.16];
  const ysRear = [rearY - 0.04, rearY, rearY + 0.04];
  const ysFront = [frontY - 0.04, frontY, frontY + 0.04];

  let maxRearZ = -Infinity;
  for (const x of xs) {
    for (const y of ysRear) {
      origin.set(x, y, 4.0);
      raycaster.set(origin, dirRear);
      const hits = raycaster.intersectObject(carRoot, true);
      for (const hit of hits) {
        if (hit.point.z > 1.0 && hit.point.z < 3.0) {
          if (hit.point.z > maxRearZ) maxRearZ = hit.point.z;
          break;
        }
      }
    }
  }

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

  return {
    rear: {
      y: rearY,
      z: Number.isFinite(maxRearZ) ? maxRearZ : fallbackRearZ,
    },
    front: {
      y: frontY,
      z: Number.isFinite(minFrontZ) ? minFrontZ : fallbackFrontZ,
    },
  };
}

/**
 * Builds front and rear framed "SHREEJAN" number plates seated flush on the given anchors.
 */
export function createMountedLicensePlates(
  licensePlateTexture: THREE.Texture,
  anchors: CarPlateAnchors,
  width = 0.52,
  height = 0.13
): THREE.Group {
  const platesGroup = new THREE.Group();
  platesGroup.name = 'shreejan-license-plates';

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.62,
    metalness: 0.25,
  });

  const faceMat = new THREE.MeshStandardMaterial({
    map: licensePlateTexture,
    color: 0xffffff,
    roughness: 0.38,
    metalness: 0.12,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: licensePlateTexture,
    emissiveIntensity: 0.22,
  });

  const frameGeo = new THREE.BoxGeometry(width + 0.025, height + 0.022, 0.018);
  const faceGeo = new THREE.PlaneGeometry(width, height);

  // Rear number plate (faces +Z behind car)
  const rearGroup = new THREE.Group();
  rearGroup.position.set(0, anchors.rear.y, anchors.rear.z + 0.01);
  const rearFrame = new THREE.Mesh(frameGeo, frameMat);
  const rearFace = new THREE.Mesh(faceGeo, faceMat);
  rearFace.position.z = 0.0105;
  rearGroup.add(rearFrame, rearFace);
  platesGroup.add(rearGroup);

  // Front number plate (faces -Z ahead of car)
  const frontGroup = new THREE.Group();
  frontGroup.position.set(0, anchors.front.y, anchors.front.z - 0.01);
  const frontFrame = new THREE.Mesh(frameGeo, frameMat);
  const frontFace = new THREE.Mesh(faceGeo, faceMat);
  frontFace.position.z = -0.0105;
  frontFace.rotation.y = Math.PI;
  frontGroup.add(frontFrame, frontFace);
  platesGroup.add(frontGroup);

  return platesGroup;
}
