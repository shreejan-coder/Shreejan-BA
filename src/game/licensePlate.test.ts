import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { computeGlbModelPlacement, GLB_CAR_SPECS } from './glbCarCatalog';
import { createMountedLicensePlates, findCarPlateAnchors } from './licensePlate';
import { createGlbRallyCar } from './models';
import type { ProceduralTextureSet } from './textures';

function makeStubTextures(): ProceduralTextureSet {
  const stub = new THREE.Texture() as unknown as THREE.CanvasTexture;
  return {
    dryPavement: stub,
    wetPavement: stub,
    gravelRoad: stub,
    mudShoulder: stub,
    bridgeDeck: stub,
    stoneWall: stub,
    garageSign: stub,
    teaShopSign: stub,
    licensePlate: stub,
    doorNumber: stub,
    bollardStripe: stub,
    contactShadow: stub,
    dustPuff: stub,
    tireTrack: stub,
    slateRoof: stub,
    rustyRoof: stub,
    dandagaunBoard: stub,
    pakhobariBoard: stub,
    hawakholaBoard: stub,
    dandagaunGateBanner: stub,
    rallyStartBanner: stub,
    nepalFlag: stub,
    terrainGround: stub,
    riverWater: stub,
    truenoBadge: stub,
    skyCloudLayer: stub,
    moonSurface: stub,
    streetLightPool: stub,
    finishBanner: stub,
    finishRoadStrip: stub,
    shrijanShopSign: stub,
    shrijanGoldGlass: stub,
    shrijanUpperGlass: stub,
    shrijanShopShelf: stub,
    shrijanShopCounter: stub,
    shrijanBalconyLattice: stub,
    dryPavementNormal: stub,
    dryPavementRoughness: stub,
    wetPavementNormal: stub,
    wetPavementRoughness: stub,
    gravelNormal: stub,
    gravelRoughness: stub,
    stoneWallNormal: stub,
    terrainNormal: stub,
    snowPavement: stub,
    snowWetPavement: stub,
    snowGravel: stub,
    snowBridgeDeck: stub,
    snowShoulder: stub,
    snowTerrainMask: stub,
    smokePuff: stub,
    grassTuftCard: stub,
    wildflowerCard: stub,
    fernCard: stub,
    headlightPool: stub,
    broadleafLeafCard: stub,
    blossomLeafCard: stub,
    rhodoLeafCard: stub,
    pineNeedleCard: stub,
    barkTexture: stub,
    dispose: () => {},
  };
}

async function loadNormalizedGlbTemplate(fileName: string, specIndex: number) {
  (globalThis as unknown as { self: unknown }).self = globalThis;
  (globalThis as unknown as { createImageBitmap: unknown }).createImageBitmap = undefined;

  const spec = GLB_CAR_SPECS[specIndex];
  const filePath = path.resolve(process.cwd(), 'public/models/cars', fileName);
  const buf = await readFile(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(ab, '', (parsed) => resolve(parsed), (err) => reject(err));
  });

  gltf.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const placement = computeGlbModelPlacement(
    {
      minX: box.min.x,
      maxX: box.max.x,
      minY: box.min.y,
      maxY: box.max.y,
      minZ: box.min.z,
      maxZ: box.max.z,
    },
    spec
  );

  const scalePivot = new THREE.Group();
  scalePivot.scale.setScalar(placement.scale);
  scalePivot.position.set(placement.offsetX, placement.offsetY, placement.offsetZ);
  scalePivot.add(gltf.scene);

  const orientRoot = new THREE.Group();
  orientRoot.rotation.y = placement.yawOffsetRad;
  orientRoot.add(scalePivot);

  const templateRoot = new THREE.Group();
  templateRoot.add(orientRoot);
  templateRoot.updateMatrixWorld(true);

  return { spec, orientRoot: templateRoot, placement };
}

test('findCarPlateAnchors fits rear & front plates inside exact GLB frame meshes across all 7 cars', async () => {
  const expectedBuiltInRear: Record<string, { y: number; maxWidth: number; maxHeight: number }> = {
    car_1: { y: 0.633, maxWidth: 0.378, maxHeight: 0.155 },
    car_2: { y: 0.309, maxWidth: 0.429, maxHeight: 0.14 },
    car_3: { y: 0.553, maxWidth: 0.397, maxHeight: 0.141 },
    car_4: { y: 0.485, maxWidth: 0.393, maxHeight: 0.139 },
    car_5: { y: 0.501, maxWidth: 0.439, maxHeight: 0.175 },
    car_6: { y: 0.487, maxWidth: 0.397, maxHeight: 0.145 },
  };

  for (let i = 0; i < GLB_CAR_SPECS.length; i++) {
    const spec = GLB_CAR_SPECS[i];
    const { orientRoot, placement } = await loadNormalizedGlbTemplate(spec.fileName, i);
    const anchors = findCarPlateAnchors(orientRoot, {
      preferredRearY: spec.plateTargetY.rear,
      preferredFrontY: spec.plateTargetY.front,
      defaultRearZ: placement.scaledLengthZ * 0.49,
      defaultFrontZ: -placement.scaledLengthZ * 0.49,
    });

    if (spec.id in expectedBuiltInRear) {
      const exp = expectedBuiltInRear[spec.id];
      assert.equal(anchors.rear.hasBuiltInFrame, true, `${spec.id} rear built-in frame detected`);
      assert.ok(
        Math.abs(anchors.rear.y - exp.y) < 0.02,
        `${spec.id} rear y=${anchors.rear.y.toFixed(3)} expected ~${exp.y}`
      );
      assert.ok(
        anchors.rear.width < exp.maxWidth && anchors.rear.height < exp.maxHeight,
        `${spec.id} plate (${anchors.rear.width.toFixed(3)}x${anchors.rear.height.toFixed(3)}) fits inside frame (${exp.maxWidth}x${exp.maxHeight})`
      );
    } else if (spec.id === 'car_7') {
      assert.equal(anchors.front.hasBuiltInFrame, true, 'car_7 front built-in frame detected');
      assert.ok(Math.abs(anchors.front.y - 0.351) < 0.02, `car_7 front y=${anchors.front.y.toFixed(3)}`);
      assert.ok(anchors.front.width < 0.341 && anchors.front.height < 0.117);
    }

    const plateGroup = createMountedLicensePlates(new THREE.Texture(), anchors);
    const rearObj = plateGroup.getObjectByName('rear-license-plate')!;
    const frontObj = plateGroup.getObjectByName('front-license-plate')!;
    assert.ok(rearObj && frontObj);
    if (anchors.rear.hasBuiltInFrame) {
      assert.equal(rearObj.children.length, 1, `${spec.id} omits redundant rear outer frame`);
    }
    if (anchors.front.hasBuiltInFrame) {
      assert.equal(frontObj.children.length, 1, `${spec.id} omits redundant front outer frame`);
    }
  }
});

test('createGlbRallyCar binds rear brake light materials, red halos, and grounded contact shadows on all 7 GLBs', async () => {
  const textures = makeStubTextures();

  for (let i = 0; i < GLB_CAR_SPECS.length; i++) {
    const spec = GLB_CAR_SPECS[i];
    const { orientRoot, placement } = await loadNormalizedGlbTemplate(spec.fileName, i);
    const anchors = findCarPlateAnchors(orientRoot, {
      preferredRearY: spec.plateTargetY.rear,
      preferredFrontY: spec.plateTargetY.front,
      defaultRearZ: placement.scaledLengthZ * 0.49,
      defaultFrontZ: -placement.scaledLengthZ * 0.49,
    });

    const rig = createGlbRallyCar(
      textures,
      orientRoot,
      placement.scaledWidthX,
      placement.scaledLengthZ,
      anchors
    );

    assert.ok(
      rig.brakeLightMats && rig.brakeLightMats.length > 0,
      `${spec.id} has rear brake light material binding`
    );
    for (const bm of rig.brakeLightMats) {
      assert.equal(bm.emissive.getHex(), 0xff0000, `${spec.id} brake emissive is bright red`);
    }
    assert.ok(rig.brakeGlowGroup, `${spec.id} has rear brake glow group`);
    assert.equal(rig.brakeGlowGroup.visible, false, `${spec.id} glow starts off when not braking`);
    assert.ok(rig.brakeGlowGroup.children.length >= 1, `${spec.id} has >=1 brake glow sprite`);

    // Ensure front meshes (center.z < -0.5) were NOT mutated into dark ruby red
    rig.bodyGroup.updateMatrixWorld(true);
    const invBody = new THREE.Matrix4().copy(rig.bodyGroup.matrixWorld).invert();
    const relMat = new THREE.Matrix4();
    const box = new THREE.Box3();
    const center = new THREE.Vector3();
    rig.bodyGroup.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !child.geometry?.boundingBox) return;
      relMat.multiplyMatrices(invBody, child.matrixWorld);
      box.copy(child.geometry.boundingBox).applyMatrix4(relMat);
      box.getCenter(center);
      if (center.z < -0.5) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          assert.equal(
            rig.brakeLightMats?.includes(m as THREE.MeshStandardMaterial),
            false,
            `${spec.id} front mesh material must not be linked to rear brakeLightMats`
          );
        }
      }
    });

    assert.ok(rig.shadowDisc, `${spec.id} has grounded shadowDisc`);
    const shadowMat = rig.shadowDisc.material as THREE.MeshBasicMaterial;
    assert.ok(shadowMat.opacity >= 0.85, `${spec.id} shadowDisc opacity is dark (${shadowMat.opacity})`);
  }
});
