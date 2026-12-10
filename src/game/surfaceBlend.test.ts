import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectSurfaceTransitions,
  evaluateSurfaceBlendAlpha,
  smoothstep01,
  SURFACE_BLEND_SPAN_M,
} from './surfaceBlend.ts';
import type { TrackSample } from './types.ts';

function makeSample(s: number, surface: TrackSample['surface']): TrackSample {
  return {
    s,
    point: { x: s, y: 0, z: 0 },
    tangent: { x: 1, y: 0, z: 0 },
    right: { x: 0, y: 0, z: 1 },
    width: 9,
    surface,
    shoulderSurface: 'gravel',
    banking: 0,
    slope: 0,
    curvature: 0,
    ditchSide: 0,
    wallSide: 0,
  };
}

test('collectSurfaceTransitions anchors seamS strictly at b.s and ignores bridge boundaries', () => {
  const samples = [
    makeSample(0, 'dry_pavement'),
    makeSample(5, 'dry_pavement'),
    makeSample(10, 'gravel'),
    makeSample(15, 'gravel'),
    makeSample(20, 'bridge'),
    makeSample(25, 'dry_pavement'),
  ];
  const spans = collectSurfaceTransitions(samples, 40, SURFACE_BLEND_SPAN_M);
  assert.equal(spans.length, 1);
  assert.equal(spans[0].fromSurface, 'dry_pavement');
  assert.equal(spans[0].toSurface, 'gravel');
  assert.equal(spans[0].seamS, 10);
  assert.equal(spans[0].endS, 26);
});

test('collectSurfaceTransitions prevents adjacent spans from overlapping past next seam', () => {
  const samples = [
    makeSample(0, 'dry_pavement'),
    makeSample(5, 'gravel'),
    makeSample(10, 'wet_pavement'),
    makeSample(30, 'wet_pavement'),
  ];
  const spans = collectSurfaceTransitions(samples, 30, 16);
  assert.equal(spans.length, 2);
  assert.ok(spans[0].endS < spans[1].seamS);
  assert.equal(spans[1].endS, 26);
});

test('evaluateSurfaceBlendAlpha produces smooth monotonic C1 curve from 0 to 1', () => {
  assert.equal(smoothstep01(-0.5), 0);
  assert.equal(smoothstep01(0.5), 0.5);
  assert.equal(smoothstep01(1.5), 1);

  assert.equal(evaluateSurfaceBlendAlpha(10, 10, 26), 0);
  assert.equal(evaluateSurfaceBlendAlpha(18, 10, 26), 0.5);
  assert.equal(evaluateSurfaceBlendAlpha(26, 10, 26), 1);
  assert.ok(
    evaluateSurfaceBlendAlpha(14, 10, 26) < evaluateSurfaceBlendAlpha(18, 10, 26)
  );
  assert.ok(
    evaluateSurfaceBlendAlpha(18, 10, 26) < evaluateSurfaceBlendAlpha(22, 10, 26)
  );
});
