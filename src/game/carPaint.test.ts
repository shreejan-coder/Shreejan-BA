import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DISABLE_CAR_COLOR_CUSTOMIZATION_ON_MOBILE,
  getEffectiveCarColorId,
  shouldBypassCarColorCustomization,
  tintGlbCarPaint,
} from './carPaint';

test('mobile color customization flag is enabled and bypasses only on mobile', () => {
  assert.equal(DISABLE_CAR_COLOR_CUSTOMIZATION_ON_MOBILE, true);
  assert.equal(shouldBypassCarColorCustomization(true), true);
  assert.equal(shouldBypassCarColorCustomization(false), false);
  assert.equal(getEffectiveCarColorId('blue', true), 'crimson');
  assert.equal(getEffectiveCarColorId('blue', false), 'blue');
});

test('tintGlbCarPaint skips cloning and shader hooks on mobile while still tinting on desktop', () => {
  const bodyMat = new THREE.MeshStandardMaterial({
    name: 'BodyPaint',
    color: 0xcc2222,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), bodyMat);
  const root = new THREE.Group();
  root.add(mesh);

  const mobileCreated = tintGlbCarPaint(root, 'blue', { isMobile: true });
  assert.equal(mobileCreated.length, 0);
  assert.equal(mesh.material, bodyMat);
  assert.equal(bodyMat.color.getHex(), 0xcc2222);

  const desktopCreated = tintGlbCarPaint(root, 'blue', { isMobile: false });
  assert.equal(desktopCreated.length, 1);
  assert.notEqual(mesh.material, bodyMat);
  assert.equal(bodyMat.color.getHex(), 0xcc2222);
  assert.notEqual((mesh.material as THREE.MeshStandardMaterial).color.getHex(), 0xcc2222);
});
