import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatRadarDistance,
  getRadarNorthPosition,
  projectWorldToHeadingUpRadar,
} from './radarMath';

test('heading-up GPS projects points directly ahead of the car straight UP regardless of yaw', () => {
  // Car at origin facing North (-Z, yaw=0); point 90m ahead at (0, -90)
  const northAhead = projectWorldToHeadingUpRadar({
    wx: 0,
    wz: -90,
    carX: 0,
    carZ: 0,
    carYaw: 0,
    centerX: 88,
    centerY: 88,
    radarRadiusPx: 80,
    radarRangeMeters: 180,
  });
  assert.ok(Math.abs(northAhead.x - 88) < 1e-6);
  assert.ok(northAhead.y < 88, 'point straight ahead must be above center (-Y)');
  assert.equal(northAhead.isInside, true);
  assert.ok(Math.abs(northAhead.arrowAngleDeg) < 1e-6);

  // Car turned left 90 deg facing West (-X, yaw=+PI/2); point 90m ahead at (-90, 0)
  const westAhead = projectWorldToHeadingUpRadar({
    wx: -90,
    wz: 0,
    carX: 0,
    carZ: 0,
    carYaw: Math.PI / 2,
    centerX: 88,
    centerY: 88,
    radarRadiusPx: 80,
    radarRangeMeters: 180,
  });
  assert.ok(Math.abs(westAhead.x - 88) < 1e-4);
  assert.ok(Math.abs(westAhead.y - northAhead.y) < 1e-4, 'west ahead projects identical UP offset');
});

test('heading-up GPS clamps distant waypoints onto radar rim with accurate directional chevron angle', () => {
  // Point 400m to car's right (+X when facing North)
  const distantRight = projectWorldToHeadingUpRadar({
    wx: 400,
    wz: 0,
    carX: 0,
    carZ: 0,
    carYaw: 0,
    centerX: 88,
    centerY: 88,
    radarRadiusPx: 80,
    radarRangeMeters: 180,
    clampInsetPx: 8,
  });
  assert.equal(distantRight.isInside, false);
  assert.ok(Math.abs(distantRight.clampedX - (88 + 72)) < 1e-4);
  assert.ok(Math.abs(distantRight.clampedY - 88) < 1e-4);
  assert.ok(Math.abs(distantRight.arrowAngleDeg - 90) < 1e-4);
  assert.equal(Math.round(distantRight.distMeters), 400);
});

test('North rim indicator rotates smoothly opposite car heading', () => {
  // Facing North -> N sits at top (88, 8)
  const n0 = getRadarNorthPosition(0, 88, 88, 80);
  assert.ok(Math.abs(n0.x - 88) < 1e-4);
  assert.ok(Math.abs(n0.y - 8) < 1e-4);

  // Facing West (+90 deg) -> North is to the car's right (168, 88)
  const nWest = getRadarNorthPosition(Math.PI / 2, 88, 88, 80);
  assert.ok(Math.abs(nWest.x - 168) < 1e-4);
  assert.ok(Math.abs(nWest.y - 88) < 1e-4);

  assert.equal(formatRadarDistance(142.4), '142 m');
  assert.equal(formatRadarDistance(1350), '1.4 km');
});
