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

  const origin = centerOf(candidates[currentIndex].rect);
  let bestIdx = -1;
  let bestScore = Infinity;

  for (let i = 0; i < candidates.length; i++) {
    if (i === currentIndex) continue;
    const cand = centerOf(candidates[i].rect);
    const dx = cand.cx - origin.cx;
    const dy = cand.cy - origin.cy;

    let primaryDist = 0;
    let crossDist = 0;
    let inDirection = false;

    switch (direction) {
      case 'left':
        inDirection = dx < -4;
        primaryDist = -dx;
        crossDist = Math.abs(dy);
        break;
      case 'right':
        inDirection = dx > 4;
        primaryDist = dx;
        crossDist = Math.abs(dy);
        break;
      case 'up':
        inDirection = dy < -4;
        primaryDist = -dy;
        crossDist = Math.abs(dx);
        break;
      case 'down':
        inDirection = dy > 4;
        primaryDist = dy;
        crossDist = Math.abs(dx);
        break;
    }

    if (!inDirection) continue;
    const score = primaryDist + crossDist * 2.4;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestIdx >= 0) {
    return bestIdx;
  }

  // Soft wrap only for linear single-row or single-column navigation edge cases
  if (direction === 'right') {
    return currentIndex;
  }
  if (direction === 'left') {
    return currentIndex;
  }
  return currentIndex;
}
