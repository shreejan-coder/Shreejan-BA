export interface GroundedTreePlacement {
  /** Base Y for foliage & trunk anchor (always at/above terrain center so crowns never bury). */
  wy: number;
  /** Vertical stretch factor applied to trunk so its root always meets steep downhill ground. */
  trunkScaleY: number;
}

/**
 * Computes slope-aware vertical placement for trees & hillside scrub so:
 * 1. Tree foliage crowns & lower pine boughs are never buried underground on hillside slopes.
 * 2. Downhill sides of the trunk still embed cleanly into sloped terrain without floating.
 */
export function computeGroundedTreePlacement(params: {
  centerY: number;
  northY: number;
  southY: number;
  eastY: number;
  westY: number;
  scale: number;
}): GroundedTreePlacement {
  const maxSurroundingY = Math.max(
    params.centerY,
    params.northY,
    params.southY,
    params.eastY,
    params.westY
  );
  const minSurroundingY = Math.min(
    params.centerY,
    params.northY,
    params.southY,
    params.eastY,
    params.westY
  );

  const uphillLift = Math.min(0.45, Math.max(0, (maxSurroundingY - params.centerY) * 0.28));
  const wy = params.centerY + uphillLift;

  // Base trunk geometry spans local y [-2.9, +2.3]; ensure bottom reaches well below lowest surrounding ground
  const dropNeeded = Math.max(0.8, wy - minSurroundingY + 0.55);
  const safeScale = Math.max(0.5, params.scale);
  const baseRootDepth = 2.85 * safeScale;
  const trunkScaleY =
    dropNeeded > baseRootDepth ? safeScale * (dropNeeded / baseRootDepth) : safeScale;

  return {
    wy,
    trunkScaleY,
  };
}
