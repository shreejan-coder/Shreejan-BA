import type { SurfaceType, TrackSample } from './types';

export const SURFACE_BLEND_SPAN_M = 16.0;
export const SURFACE_BLEND_STEPS = 12;
export const SURFACE_BLEND_LEAD_IN_M = 0.15;

export interface SurfaceTransitionSpan {
  fromSurface: SurfaceType;
  toSurface: SurfaceType;
  seamS: number;
  endS: number;
}

export function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

export function smoothstep01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

/**
 * Base road geometry buckets assign quad [samples[i], samples[i+1]] using
 * samples[i].surface, so the actual geometry boundary sits at samples[i+1].s.
 * Anchoring every transition at `b.s` prevents unblended dark seam bars.
 */
export function collectSurfaceTransitions(
  samples: readonly TrackSample[],
  totalLength: number,
  blendSpanM = SURFACE_BLEND_SPAN_M
): SurfaceTransitionSpan[] {
  const transitions: SurfaceTransitionSpan[] = [];
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (a.surface === b.surface) continue;
    if (a.surface === 'bridge' || b.surface === 'bridge') continue;
    transitions.push({
      fromSurface: a.surface,
      toSurface: b.surface,
      seamS: b.s,
      endS: Math.min(totalLength, b.s + blendSpanM),
    });
  }

  for (let i = 0; i < transitions.length - 1; i++) {
    transitions[i].endS = Math.min(
      transitions[i].endS,
      Math.max(transitions[i].seamS, transitions[i + 1].seamS - 0.2)
    );
  }

  return transitions;
}

/**
 * Returns [0..1] transition progress from `fromSurface` (0) to `toSurface` (1)
 * matching the visual blend gradient across [seamS, endS].
 */
export function evaluateSurfaceBlendAlpha(
  s: number,
  seamS: number,
  endS: number
): number {
  const span = endS - seamS;
  if (span <= 1e-4) {
    return s >= seamS ? 1 : 0;
  }
  return smoothstep01((s - seamS) / span);
}
