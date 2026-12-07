export interface ProjectedRadarPoint {
  x: number;
  y: number;
  clampedX: number;
  clampedY: number;
  arrowAngleDeg: number;
  distMeters: number;
  isInside: boolean;
}

/**
 * Projects a world-space point (wx, wz) onto a car-centered, heading-up circular GPS radar
 * where forward (-Z when yaw = 0) always points straight UP (-Y in screen SVG coords).
 */
export function projectWorldToHeadingUpRadar(params: {
  wx: number;
  wz: number;
  carX: number;
  carZ: number;
  carYaw: number;
  centerX: number;
  centerY: number;
  radarRadiusPx: number;
  radarRangeMeters: number;
  clampInsetPx?: number;
}): ProjectedRadarPoint {
  const {
    wx,
    wz,
    carX,
    carZ,
    carYaw,
    centerX,
    centerY,
    radarRadiusPx,
    radarRangeMeters,
    clampInsetPx = 7,
  } = params;

  const dx = wx - carX;
  const dz = wz - carZ;
  const distMeters = Math.hypot(dx, dz);

  const sinYaw = Math.sin(carYaw);
  const cosYaw = Math.cos(carYaw);

  // Car forward is (-sinYaw, -cosYaw); car right is (cosYaw, -sinYaw).
  const fwd = -dx * sinYaw - dz * cosYaw;
  const right = dx * cosYaw - dz * sinYaw;

  const pxPerMeter = radarRadiusPx / Math.max(1, radarRangeMeters);
  const x = centerX + right * pxPerMeter;
  const y = centerY - fwd * pxPerMeter;

  const maxInsideR = Math.max(4, radarRadiusPx - clampInsetPx);
  const offsetPx = Math.hypot(x - centerX, y - centerY);
  const isInside = offsetPx <= maxInsideR;

  if (offsetPx < 1e-4) {
    return {
      x,
      y,
      clampedX: centerX,
      clampedY: centerY,
      arrowAngleDeg: 0,
      distMeters,
      isInside: true,
    };
  }

  const ux = (x - centerX) / offsetPx;
  const uy = (y - centerY) / offsetPx;
  const clampR = Math.min(offsetPx, maxInsideR);

  return {
    x,
    y,
    clampedX: centerX + ux * clampR,
    clampedY: centerY + uy * clampR,
    arrowAngleDeg: (Math.atan2(ux, -uy) * 180) / Math.PI,
    distMeters,
    isInside,
  };
}

/**
 * Computes the compass North (-Z) marker coordinates along the circular GPS bezel.
 */
export function getRadarNorthPosition(
  carYaw: number,
  centerX: number,
  centerY: number,
  ringRadiusPx: number
): { x: number; y: number } {
  return {
    x: centerX + Math.sin(carYaw) * ringRadiusPx,
    y: centerY - Math.cos(carYaw) * ringRadiusPx,
  };
}

export function formatRadarDistance(meters: number): string {
  const m = Math.max(0, Math.round(meters));
  if (m >= 1000) {
    return `${(m / 1000).toFixed(1)} km`;
  }
  return `${m} m`;
}
