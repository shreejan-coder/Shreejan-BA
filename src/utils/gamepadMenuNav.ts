export type MenuNavDirection = 'up' | 'down' | 'left' | 'right';

export interface FocusRectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FocusCandidate {
  id: string;
  rect: FocusRectLike;
  isPrimary?: boolean;
}

export function pickInitialFocusableIndex(candidates: readonly FocusCandidate[]): number {
  if (candidates.length === 0) return -1;
  const primaryIdx = candidates.findIndex((c) => c.isPrimary);
  return primaryIdx >= 0 ? primaryIdx : 0;
}

function centerOf(rect: FocusRectLike): { cx: number; cy: number } {
  return {
    cx: rect.left + rect.width * 0.5,
    cy: rect.top + rect.height * 0.5,
  };
}

/**
 * Spatial 2D focus navigation for Xbox controller D-pad / Left Stick.
 * Moves focus toward the nearest candidate strictly in the pressed direction,
 * prioritizing alignment along the perpendicular axis.
 */
export function findNextFocusableIndex(
  candidates: readonly FocusCandidate[],
  currentIndex: number,
  direction: MenuNavDirection
): number {
  if (candidates.length === 0) return -1;
  if (currentIndex < 0 || currentIndex >= candidates.length) {
    return pickInitialFocusableIndex(candidates);
  }

  const o = candidates[currentIndex].rect;
  const origin = centerOf(o);
  const oRight = o.left + o.width;
  const oBottom = o.top + o.height;
  let bestIdx = -1;
  let bestScore = Infinity;

  for (let i = 0; i < candidates.length; i++) {
    if (i === currentIndex) continue;
    const c = candidates[i].rect;
    const cand = centerOf(c);
    const cRight = c.left + c.width;
    const cBottom = c.top + c.height;
    const dx = cand.cx - origin.cx;
    const dy = cand.cy - origin.cy;

    let inDirection = false;
    let score = Infinity;

    switch (direction) {
      case 'left': {
        inDirection = dx < -3;
        if (!inDirection) break;
        const vOverlap = Math.min(oBottom, cBottom) - Math.max(o.top, c.top);
        const edgeDist = Math.max(0, o.left - cRight);
        if (vOverlap > 0) {
          score = edgeDist + Math.abs(dy) * 0.2 + -dx * 0.05;
        } else {
          const perpGap = c.top >= oBottom ? c.top - oBottom : o.top - cBottom;
          score = 10000 + edgeDist + perpGap * 2.2 + Math.abs(dy) * 0.1;
        }
        break;
      }
      case 'right': {
        inDirection = dx > 3;
        if (!inDirection) break;
        const vOverlap = Math.min(oBottom, cBottom) - Math.max(o.top, c.top);
        const edgeDist = Math.max(0, c.left - oRight);
        if (vOverlap > 0) {
          score = edgeDist + Math.abs(dy) * 0.2 + dx * 0.05;
        } else {
          const perpGap = c.top >= oBottom ? c.top - oBottom : o.top - cBottom;
          score = 10000 + edgeDist + perpGap * 2.2 + Math.abs(dy) * 0.1;
        }
        break;
      }
      case 'up': {
        inDirection = dy < -3;
        if (!inDirection) break;
        const hOverlap = Math.min(oRight, cRight) - Math.max(o.left, c.left);
        const edgeDist = Math.max(0, o.top - cBottom);
        if (hOverlap > 0) {
          score = edgeDist + Math.abs(dx) * 0.2 + -dy * 0.05;
        } else {
          const perpGap = c.left >= oRight ? c.left - oRight : o.left - cRight;
          score = 10000 + edgeDist + perpGap * 2.2 + Math.abs(dx) * 0.1;
        }
        break;
      }
      case 'down': {
        inDirection = dy > 3;
        if (!inDirection) break;
        const hOverlap = Math.min(oRight, cRight) - Math.max(o.left, c.left);
        const edgeDist = Math.max(0, c.top - oBottom);
        if (hOverlap > 0) {
          score = edgeDist + Math.abs(dx) * 0.2 + dy * 0.05;
        } else {
          const perpGap = c.left >= oRight ? c.left - oRight : o.left - cRight;
          score = 10000 + edgeDist + perpGap * 2.2 + Math.abs(dx) * 0.1;
        }
        break;
      }
    }

    if (!inDirection) continue;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx >= 0 ? bestIdx : currentIndex;
}
