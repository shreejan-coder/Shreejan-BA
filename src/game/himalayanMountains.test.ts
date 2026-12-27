import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateMountainVertexColor,
  sampleMountainRingHeight,
  type MountainLayerSpec,
} from './himalayanMountains';

const sampleSpec: MountainLayerSpec = {
  id: 'far_himalayas',
  name: 'Test_Far',
  radiusInner: 4050,
  radiusOuter: 5050,
  arcStart: -Math.PI,
  arcEnd: 0,
  radialSegs: 8,
  arcSegs: 32,
  baseY: -20,
  minHeight: 360,
  maxHeight: 1260,
  xStretch: 1.1,
  zStretch: 0.9,
  seedOffset: 9.2,
  snowLineFrac: 0.56,
  baseFogMix: 0.65,
};

test('sampleMountainRingHeight produces irregular finite asymmetrical ridges', () => {
  const heights: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const ang = -Math.PI + (i / 16) * Math.PI;
    const res = sampleMountainRingHeight(ang, 0.48, sampleSpec);
    assert.ok(Number.isFinite(res.height) && res.height > 0);
    heights.push(res.height);
  }
  const minH = Math.min(...heights);
  const maxH = Math.max(...heights);
  assert.ok(maxH - minH > 180, `expected strong peak-to-valley relief, got ${maxH - minH}`);
});

test('evaluateMountainVertexColor creates natural snowline and slope-based rock transitions', () => {
  const valley = evaluateMountainVertexColor({
    layerId: 'far_himalayas',
    hFrac: 0.12,
    slope: 0.25,
    ridgeFactor: 0.4,
    gullyFactor: 0.2,
    noiseVal: 0.5,
  });
  const summitSnow = evaluateMountainVertexColor({
    layerId: 'far_himalayas',
    hFrac: 0.92,
    slope: 0.22,
    ridgeFactor: 0.8,
    gullyFactor: 0.1,
    noiseVal: 0.6,
  });
  const steepCliff = evaluateMountainVertexColor({
    layerId: 'far_himalayas',
    hFrac: 0.68,
    slope: 0.88,
    ridgeFactor: 0.5,
    gullyFactor: 0.0,
    noiseVal: 0.45,
  });

  const luma = (c: [number, number, number]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  assert.ok(luma(summitSnow) > luma(valley) + 0.18, 'snowy peaks should be much brighter than misty bases');
  assert.ok(luma(summitSnow) > luma(steepCliff) + 0.1, 'steep rock faces should shed snow');
});
