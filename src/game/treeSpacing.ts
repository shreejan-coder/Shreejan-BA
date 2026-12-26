export interface TreeFootprint {
  x: number;
  z: number;
  /** Horizontal canopy/crown radius in world meters. */
  radius: number;
}

/** Minimum extra open air gap kept between adjacent tree canopies (in meters). */
export const TREE_CANOPY_GAP = 2.6;

/** Minimum clearance between a bush center and any tree trunk center (in meters). */
export const BUSH_TO_TREE_MIN_DIST = 1.9;

/** Default canopy radius used when GLB variant metrics are not yet loaded. */
export const DEFAULT_GLB_TREE_RADIUS = 3.2;

/** Computes a conservative horizontal canopy radius for a placed GLB or far low-poly tree. */
export function computeTreeFootprintRadius(
  kind: 'glb_green' | 'glb_sakura' | 'far_broad' | 'far_pine',
  scale: number,
  variantRadius?: number
): number {
  const safeScale = Math.max(0.5, scale);
  switch (kind) {
    case 'far_broad':
      return 2.55 * safeScale;
    case 'far_pine':
      return 2.25 * safeScale;
    case 'glb_green':
    case 'glb_sakura': {
      const base =
        variantRadius !== undefined && Number.isFinite(variantRadius) && variantRadius > 0
          ? Math.max(variantRadius, 2.85)
          : DEFAULT_GLB_TREE_RADIUS;
      return base * safeScale;
    }
  }
}

/** Checks whether a tree footprint clears every existing footprint by at least `gap` meters. */
export function canPlaceTreeFootprint(
  x: number,
  z: number,
  radius: number,
  existing: readonly TreeFootprint[],
  gap = TREE_CANOPY_GAP
): boolean {
  for (let i = 0; i < existing.length; i++) {
    const other = existing[i];
    const minDist = radius + other.radius + gap;
    const dx = x - other.x;
    const dz = z - other.z;
    if (dx * dx + dz * dz < minDist * minDist) {
      return false;
    }
  }
  return true;
}

/**
 * Lightweight 2D spatial hash grid for O(1) tree-to-tree clearance checks across
 * a chunk, its loaded neighbor chunks, and landmark trees.
 */
export class TreeSpacingGrid {
  private readonly cellSize: number;
  private readonly cells = new Map<string, TreeFootprint[]>();
  private maxRadius = 4.0;

  constructor(cellSize = 16) {
    this.cellSize = cellSize;
  }

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  public add(x: number, z: number, radius: number): TreeFootprint {
    const entry: TreeFootprint = { x, z, radius };
    if (radius > this.maxRadius) this.maxRadius = radius;
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    const k = this.key(cx, cz);
    let bucket = this.cells.get(k);
    if (!bucket) {
      bucket = [];
      this.cells.set(k, bucket);
    }
    bucket.push(entry);
    return entry;
  }

  public canPlace(
    x: number,
    z: number,
    radius: number,
    gap = TREE_CANOPY_GAP
  ): boolean {
    const searchDist = radius + this.maxRadius + gap;
    const span = Math.max(1, Math.ceil(searchDist / this.cellSize));
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);

    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const bucket = this.cells.get(this.key(cx + dx, cz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const other = bucket[i];
          const minDist = radius + other.radius + gap;
          const ox = x - other.x;
          const oz = z - other.z;
          if (ox * ox + oz * oz < minDist * minDist) {
            return false;
          }
        }
      }
    }
    return true;
  }

  /** Checks that a bush keeps a modest gap away from nearby tree trunks. */
  public clearsTreeTrunks(
    x: number,
    z: number,
    minDist = BUSH_TO_TREE_MIN_DIST
  ): boolean {
    const minDistSq = minDist * minDist;
    const span = Math.max(1, Math.ceil(minDist / this.cellSize));
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);

    for (let dx = -span; dx <= span; dx++) {
      for (let dz = -span; dz <= span; dz++) {
        const bucket = this.cells.get(this.key(cx + dx, cz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const other = bucket[i];
          const ox = x - other.x;
          const oz = z - other.z;
          if (ox * ox + oz * oz < minDistSq) {
            return false;
          }
        }
      }
    }
    return true;
  }

  public clear(): void {
    this.cells.clear();
    this.maxRadius = 4.0;
  }
}
