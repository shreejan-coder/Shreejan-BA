import * as THREE from 'three';
import type { FixedTimeOfDayId } from './timeCycle';
import type { GpuCapabilities } from './gpuCapabilities';

export interface HdriSkyPalette {
  zenith: [number, number, number];
  midSky: [number, number, number];
  horizon: [number, number, number];
  ground: [number, number, number];
  sunDir: [number, number, number]; // normalized unit vector
  sunColor: [number, number, number];
  sunPower: number;
  sunIntensity: number;
  baseEnvIntensity: number;
}

function normalize3(v: [number, number, number]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

/**
 * Anime sky-matched HDRI radiance palettes for all 4 time-of-day phases.
 * Used to prefilter crisp vehicle paint/glass reflections via PMREM without
 * relying on the neutral gray RoomEnvironment.
 */
export function getHdriPaletteForPhase(phase: FixedTimeOfDayId): HdriSkyPalette {
  switch (phase) {
    case 'morning':
      return {
        zenith: [0.24, 0.56, 1.08],
        midSky: [0.58, 0.84, 1.18],
        horizon: [1.18, 1.16, 1.12],
        ground: [0.30, 0.34, 0.30],
        sunDir: normalize3([154, 40, -52]),
        sunColor: [3.2, 2.45, 1.65],
        sunPower: 38,
        sunIntensity: 1.2,
        baseEnvIntensity: 0.56,
      };
    case 'afternoon':
      return {
        zenith: [0.32, 0.64, 1.08],
        midSky: [0.64, 0.86, 1.12],
        horizon: [1.08, 1.14, 1.20],
        ground: [0.38, 0.40, 0.30],
        sunDir: normalize3([96, 128, 72]),
        sunColor: [3.25, 3.12, 2.82],
        sunPower: 52,
        sunIntensity: 1.18,
        baseEnvIntensity: 0.48,
      };
    case 'golden_hour':
      return {
        zenith: [0.28, 0.46, 0.86],
        midSky: [0.98, 0.66, 0.56],
        horizon: [1.75, 1.18, 0.72],
        ground: [0.34, 0.28, 0.26],
        sunDir: normalize3([-156, 38, 46]),
        sunColor: [3.5, 2.15, 1.12],
        sunPower: 34,
        sunIntensity: 1.32,
        baseEnvIntensity: 0.54,
      };
    case 'night':
      return {
        zenith: [0.02, 0.04, 0.12],
        midSky: [0.06, 0.11, 0.24],
        horizon: [0.14, 0.18, 0.34],
        ground: [0.04, 0.05, 0.08],
        sunDir: normalize3([144, 34, -42]), // moonlight reflection lobe
        sunColor: [0.85, 1.12, 1.68],
        sunPower: 64,
        sunIntensity: 0.85,
        baseEnvIntensity: 0.24,
      };
  }
}

/**
 * Pure equirectangular radiance sampler (0..1 UV -> linear RGB HDR values).
 */
export function sampleHdriRadiance(
  u: number,
  v: number,
  palette: HdriSkyPalette
): [number, number, number] {
  const phi = (u - 0.5) * Math.PI * 2;
  const theta = (1 - v) * Math.PI; // 0 = zenith (+Y), PI = nadir (-Y)
  const sinT = Math.sin(theta);
  const dx = sinT * Math.cos(phi);
  const dy = Math.cos(theta);
  const dz = sinT * Math.sin(phi);

  let r: number;
  let g: number;
  let b: number;

  if (dy >= 0) {
    // Upper sky dome: smooth horizon -> mid -> zenith anime gradient
    const tMid = Math.min(1, Math.pow(dy, 0.55) * 1.45);
    const tTop = Math.min(1, Math.max(0, (dy - 0.32) / 0.68));
    const smMid = tMid * tMid * (3 - 2 * tMid);
    const smTop = tTop * tTop * (3 - 2 * tTop);

    r = palette.horizon[0] * (1 - smMid) + palette.midSky[0] * smMid;
    g = palette.horizon[1] * (1 - smMid) + palette.midSky[1] * smMid;
    b = palette.horizon[2] * (1 - smMid) + palette.midSky[2] * smMid;

    r = r * (1 - smTop) + palette.zenith[0] * smTop;
    g = g * (1 - smTop) + palette.zenith[1] * smTop;
    b = b * (1 - smTop) + palette.zenith[2] * smTop;
  } else {
    // Ground bounce hemisphere muted so tires/underbodies never look glowing
    const tG = Math.min(1, Math.pow(-dy, 0.45));
    r = palette.horizon[0] * 0.45 * (1 - tG) + palette.ground[0] * tG;
    g = palette.horizon[1] * 0.45 * (1 - tG) + palette.ground[1] * tG;
    b = palette.horizon[2] * 0.45 * (1 - tG) + palette.ground[2] * tG;
  }

  // Broad directional sun/moon atmospheric glow + crisp specular highlight lobe
  const dot = Math.max(0, dx * palette.sunDir[0] + dy * palette.sunDir[1] + dz * palette.sunDir[2]);
  const wideGlow = Math.pow(dot, 4.0) * 0.22 * palette.sunIntensity;
  const specLobe = Math.pow(dot, palette.sunPower) * palette.sunIntensity;

  r += palette.sunColor[0] * (wideGlow + specLobe);
  g += palette.sunColor[1] * (wideGlow + specLobe);
  b += palette.sunColor[2] * (wideGlow + specLobe);

  // Subtle horizontal cloud band scatter for more natural anime car hood reflections
  if (dy > 0.06 && dy < 0.52) {
    const cloudBand =
      Math.exp(-Math.pow((dy - 0.22) / 0.14, 2)) *
      (0.5 + 0.5 * Math.sin(phi * 3.0 + dy * 8.0)) *
      0.16;
    const bandBoost = palette.baseEnvIntensity < 0.3 ? 0.25 : 1.0;
    r += cloudBand * bandBoost * (0.75 + palette.horizon[0] * 0.2);
    g += cloudBand * bandBoost * (0.78 + palette.horizon[1] * 0.2);
    b += cloudBand * bandBoost * (0.85 + palette.horizon[2] * 0.2);
  }

  return [r, g, b];
}

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function lerpHdriPalette(a: HdriSkyPalette, b: HdriSkyPalette, t: number): HdriSkyPalette {
  return {
    zenith: lerp3(a.zenith, b.zenith, t),
    midSky: lerp3(a.midSky, b.midSky, t),
    horizon: lerp3(a.horizon, b.horizon, t),
    ground: lerp3(a.ground, b.ground, t),
    sunDir: normalize3(lerp3(a.sunDir, b.sunDir, t)),
    sunColor: lerp3(a.sunColor, b.sunColor, t),
    sunPower: a.sunPower + (b.sunPower - a.sunPower) * t,
    sunIntensity: a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t,
    baseEnvIntensity: a.baseEnvIntensity + (b.baseEnvIntensity - a.baseEnvIntensity) * t,
  };
}

const _PHASE_CYCLE: FixedTimeOfDayId[] = ['morning', 'afternoon', 'golden_hour', 'night'];
const _HDRI_BINS = 12; // 3 smooth steps per phase (12 total) eliminates abrupt reflection snaps

/**
 * Generates and caches PMREM environment textures matching each time-of-day phase.
 * Supports 12 quantized cycle bins so reflections glide smoothly across dawn/dusk/night.
 */
export class HdriEnvironmentCache {
  private cache = new Map<string, THREE.Texture>();
  private activeKey: string | null = null;
  private width: number;
  private height: number;
  private renderer: THREE.WebGLRenderer;
  private useFloatData = false;
  private pmrem: THREE.PMREMGenerator | null = null;
  private failed = false;
  private fallbackReason: string | null = null;

  constructor(
    renderer: THREE.WebGLRenderer,
    isLowRes: boolean,
    gpuCaps?: GpuCapabilities
  ) {
    this.renderer = renderer;
    this.width = isLowRes ? 64 : 128;
    this.height = isLowRes ? 32 : 64;
    this.initGenerator(gpuCaps);
  }

  private initGenerator(gpuCaps?: GpuCapabilities): void {
    this.failed = false;
    this.fallbackReason = null;
    this.useFloatData = Boolean(gpuCaps ? gpuCaps.canUseFloatDataTextures : false);

    if (gpuCaps && !gpuCaps.canUsePmremEnv) {
      this.pmrem = null;
      this.failed = true;
      this.fallbackReason = 'pmrem-disabled-capability';
      return;
    }

    try {
      this.pmrem = new THREE.PMREMGenerator(this.renderer);
      this.pmrem.compileEquirectangularShader();
      const gl = this.renderer.getContext();
      if (gl.getError() !== gl.NO_ERROR) {
        this.pmrem.dispose();
        this.pmrem = null;
        this.failed = true;
        this.fallbackReason = 'pmrem-compile-gl-error';
      } else if (!this.useFloatData) {
        this.fallbackReason = 'hdri-sdr-unsigned-byte';
      }
    } catch {
      this.pmrem = null;
      this.failed = true;
      this.fallbackReason = 'pmrem-init-exception';
    }
  }

  public isAvailable(): boolean {
    return !this.failed && this.pmrem !== null;
  }

  public getActiveFallback(): string | null {
    return this.fallbackReason;
  }

  public rebuild(renderer: THREE.WebGLRenderer, gpuCaps?: GpuCapabilities): void {
    this.dispose();
    this.renderer = renderer;
    this.initGenerator(gpuCaps);
  }

  private checkGlHealthy(): boolean {
    try {
      const gl = this.renderer.getContext();
      return gl.getError() === gl.NO_ERROR;
    } catch {
      return false;
    }
  }

  private bakePalette(key: string, palette: HdriSkyPalette): THREE.Texture | null {
    if (this.failed || !this.pmrem) return null;
    const cached = this.cache.get(key);
    if (cached) return cached;

    // Drain any prior unrelated GL errors before checking PMREM bake health
    try {
      const gl = this.renderer.getContext();
      while (gl.getError() !== gl.NO_ERROR) {
        // drain
      }
    } catch {
      // ignore
    }

    if (this.useFloatData) {
      try {
        const w = this.width;
        const h = this.height;
        const data = new Float32Array(w * h * 4);

        for (let y = 0; y < h; y++) {
          const v = (y + 0.5) / h;
          for (let x = 0; x < w; x++) {
            const u = (x + 0.5) / w;
            const [r, g, b] = sampleHdriRadiance(u, v, palette);
            const idx = (y * w + x) * 4;
            data[idx] = Number.isFinite(r) ? Math.max(0, r) : 0;
            data[idx + 1] = Number.isFinite(g) ? Math.max(0, g) : 0;
            data[idx + 2] = Number.isFinite(b) ? Math.max(0, b) : 0;
            data[idx + 3] = 1.0;
          }
        }

        const eqTex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
        eqTex.mapping = THREE.EquirectangularReflectionMapping;
        eqTex.colorSpace = THREE.LinearSRGBColorSpace;
        eqTex.magFilter = THREE.LinearFilter;
        eqTex.minFilter = THREE.LinearFilter;
        eqTex.needsUpdate = true;

        const envRt = this.pmrem.fromEquirectangular(eqTex);
        eqTex.dispose();

        if (!this.checkGlHealthy()) {
          envRt.dispose();
          this.useFloatData = false;
          this.fallbackReason = 'hdri-float-gl-error-fallback-sdr';
        } else {
          const envTex = envRt.texture;
          this.cache.set(key, envTex);
          return envTex;
        }
      } catch {
        this.useFloatData = false;
        this.fallbackReason = 'hdri-float-exception-fallback-sdr';
      }
    }

    // Safe SDR UnsignedByteType equirectangular map path for mobile & non-float GPUs
    try {
      const w = this.width;
      const h = this.height;
      const data = new Uint8Array(w * h * 4);

      for (let y = 0; y < h; y++) {
        const v = (y + 0.5) / h;
        for (let x = 0; x < w; x++) {
          const u = (x + 0.5) / w;
          const [r, g, b] = sampleHdriRadiance(u, v, palette);
          const idx = (y * w + x) * 4;
          const sr = Number.isFinite(r) ? r : 0;
          const sg = Number.isFinite(g) ? g : 0;
          const sb = Number.isFinite(b) ? b : 0;
          data[idx] = Math.min(255, Math.max(0, Math.round(Math.min(1, sr / 2.2) * 255)));
          data[idx + 1] = Math.min(255, Math.max(0, Math.round(Math.min(1, sg / 2.2) * 255)));
          data[idx + 2] = Math.min(255, Math.max(0, Math.round(Math.min(1, sb / 2.2) * 255)));
          data[idx + 3] = 255;
        }
      }

      const eqTex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
      eqTex.mapping = THREE.EquirectangularReflectionMapping;
      eqTex.colorSpace = THREE.LinearSRGBColorSpace;
      eqTex.magFilter = THREE.LinearFilter;
      eqTex.minFilter = THREE.LinearFilter;
      eqTex.needsUpdate = true;

      const envRt = this.pmrem.fromEquirectangular(eqTex);
      eqTex.dispose();

      if (!this.checkGlHealthy()) {
        envRt.dispose();
        this.failed = true;
        this.fallbackReason = 'pmrem-sdr-gl-error-disabled';
        return null;
      }

      const envTex = envRt.texture;
      this.cache.set(key, envTex);
      return envTex;
    } catch {
      this.failed = true;
      this.fallbackReason = 'pmrem-sdr-exception-disabled';
      return null;
    }
  }

  public getEnvironment(phase: FixedTimeOfDayId): THREE.Texture | null {
    return this.bakePalette(phase, getHdriPaletteForPhase(phase));
  }

  /**
   * Swaps `scene.environment` only when `phase` changes.
   * Clears `scene.environment` to `null` if PMREM is unavailable so materials never sample invalid cubemaps.
   */
  public applyToScene(scene: THREE.Scene, phase: FixedTimeOfDayId): void {
    if (this.failed) {
      if (scene.environment !== null) scene.environment = null;
      return;
    }
    if (this.activeKey === phase && scene.environment !== null) return;
    const tex = this.getEnvironment(phase);
    if (tex) {
      scene.environment = tex;
      this.activeKey = phase;
    } else {
      scene.environment = null;
      this.activeKey = null;
    }
  }

  /**
   * Smoothly steps `scene.environment` through 12 cached intermediate cycle reflections
   * so vehicle paint & wet road reflections never snap from sunset straight to night.
   */
  public applyCycleProgressToScene(scene: THREE.Scene, cycleProgress: number): void {
    if (this.failed) {
      if (scene.environment !== null) scene.environment = null;
      return;
    }
    const wrapped = ((cycleProgress % 1) + 1) % 1;
    const bin = Math.round(wrapped * _HDRI_BINS) % _HDRI_BINS;
    const key = `bin_${bin}`;
    if (this.activeKey === key && scene.environment !== null) return;

    const scaled = (bin / _HDRI_BINS) * _PHASE_CYCLE.length;
    const idxA = Math.floor(scaled) % _PHASE_CYCLE.length;
    const idxB = (idxA + 1) % _PHASE_CYCLE.length;
    const frac = scaled - Math.floor(scaled);
    const palA = getHdriPaletteForPhase(_PHASE_CYCLE[idxA]);
    const palB = getHdriPaletteForPhase(_PHASE_CYCLE[idxB]);
    const tex = this.bakePalette(key, frac < 0.01 ? palA : lerpHdriPalette(palA, palB, frac));
    if (tex) {
      scene.environment = tex;
      this.activeKey = key;
    } else {
      scene.environment = null;
      this.activeKey = null;
    }
  }

  public dispose(): void {
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
    this.pmrem?.dispose();
    this.pmrem = null;
    this.activeKey = null;
  }
}
