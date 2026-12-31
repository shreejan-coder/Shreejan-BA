import * as THREE from 'three';
import type { GpuCapabilities, PostFxMode } from './gpuCapabilities';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { FixedTimeOfDayId } from './timeCycle';

export interface SceneColorGrade {
  saturation: number;
  contrast: number;
  warmth: number;
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
}

export interface PostProcessConfig {
  colorGrading: boolean;
  vignette: boolean;
  motionBlur: boolean;
  saturation: number;
  contrast: number;
  warmth: number; // -1 cool .. +1 warm
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  vignetteIntensity: number;
  motionBlurStrength: number;
  selectiveBloomStrength: number; // 0 = disabled; >0 subtle HDR-only bloom (Ultra/Cinematic)
}

/**
 * Pure regional + time-of-day cinematic color grading calculator.
 * Blends forest greens, sakura lavender-pink, Mustang warm ochre, snow cool blue,
 * golden-hour peach/purple, and deep alpine night tints smoothly.
 */
export function computeColorGradeForScene(params: {
  phase: FixedTimeOfDayId;
  mustangWeight: number;
  rainWeight: number;
  sakuraInfluence: number;
  isSnowWeather: boolean;
  isRainWeather: boolean;
  baseWarmth: number;
  overrideBase?: {
    saturation: number;
    contrast: number;
    shadowTint: [number, number, number];
    highlightTint: [number, number, number];
  };
}): SceneColorGrade {
  const {
    phase,
    mustangWeight,
    rainWeight,
    sakuraInfluence,
    isSnowWeather,
    isRainWeather,
    baseWarmth,
    overrideBase,
  } = params;

  let saturation = 1.04;
  let contrast = 1.03;
  let warmth = baseWarmth * 0.65;
  let shR = -0.008;
  let shG = 0.004;
  let shB = 0.016;
  let hiR = 0.012;
  let hiG = 0.008;
  let hiB = -0.006;

  if (overrideBase) {
    saturation = overrideBase.saturation;
    contrast = overrideBase.contrast;
    [shR, shG, shB] = overrideBase.shadowTint;
    [hiR, hiG, hiB] = overrideBase.highlightTint;
  } else if (phase === 'golden_hour') {
    saturation = 1.08;
    contrast = 1.03;
    shR = 0.016;
    shG = 0.002;
    shB = 0.022; // lifted soft lavender shadows
    hiR = 0.044;
    hiG = 0.022;
    hiB = -0.016; // radiant peach-gold highlights
  } else if (phase === 'morning') {
    saturation = 1.04;
    contrast = 1.02;
    shR = 0.002;
    shG = 0.010;
    shB = 0.024;
    hiR = 0.024;
    hiG = 0.018;
    hiB = 0.004;
  } else if (phase === 'afternoon') {
    saturation = 1.04;
    contrast = 1.02;
    shR = 0.002;
    shG = 0.006;
    shB = 0.010; // bright airy neutral-cool shadows
    hiR = 0.018;
    hiG = 0.016;
    hiB = 0.002; // crisp sunlit daylight highlights
  } else if (phase === 'night') {
    saturation = 0.98;
    contrast = 1.06;
    shR = -0.018;
    shG = -0.004;
    shB = 0.032; // deep alpine blue shadow floor
    hiR = -0.004;
    hiG = 0.008;
    hiB = 0.024;
  }

  // Regional blending
  if (mustangWeight > 0.01) {
    hiR += 0.018 * mustangWeight;
    hiG += 0.006 * mustangWeight;
    hiB -= 0.012 * mustangWeight;
    warmth += 0.018 * mustangWeight;
  }
  if (rainWeight > 0.01) {
    shG += 0.008 * rainWeight;
    shB += 0.008 * rainWeight;
    saturation -= 0.02 * rainWeight;
  }
  if (sakuraInfluence > 0.05) {
    hiR += 0.016 * sakuraInfluence;
    hiB += 0.014 * sakuraInfluence;
    shB += 0.010 * sakuraInfluence;
  }

  // Weather modifiers
  if (isRainWeather) {
    saturation *= 0.93;
    shB += 0.016;
    warmth -= 0.03;
  }
  if (isSnowWeather) {
    saturation *= 0.90;
    shR -= 0.014;
    shB += 0.028;
    hiB += 0.018;
    warmth -= 0.05;
  }

  return {
    saturation,
    contrast,
    warmth,
    shadowTint: [shR, shG, shB],
    highlightTint: [hiR, hiG, hiB],
  };
}

const CINEMATIC_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.04 },
    uContrast: { value: 1.03 },
    uWarmth: { value: 0.02 },
    uShadowTint: { value: new THREE.Vector3(-0.008, 0.004, 0.016) },
    uHighlightTint: { value: new THREE.Vector3(0.012, 0.008, -0.006) },
    uVignette: { value: 0.10 },
    uMotionBlur: { value: 0.0 },
    uGradeEnabled: { value: 1.0 },
    uSdrMode: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uWarmth;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignette;
    uniform float uMotionBlur;
    uniform float uGradeEnabled;
    uniform float uSdrMode;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = max(base.rgb, vec3(0.0));

      // Peripheral speed-based motion blur protecting the central player car & horizon road
      if (uMotionBlur > 0.003) {
        vec2 center = vec2(0.5, 0.48);
        vec2 dir = vUv - center;
        float dist = length(dir);
        float mask = smoothstep(0.24, 0.88, dist);
        float str = uMotionBlur * mask;
        if (str > 0.002) {
          vec3 acc = col * 0.40;
          acc += texture2D(tDiffuse, vUv - dir * str * 0.016).rgb * 0.20;
          acc += texture2D(tDiffuse, vUv - dir * str * 0.032).rgb * 0.14;
          acc += texture2D(tDiffuse, vUv + dir * str * 0.014).rgb * 0.14;
          acc += texture2D(tDiffuse, vUv + dir * str * 0.028).rgb * 0.12;
          col = acc;
        }
      }

      if (uGradeEnabled > 0.5) {
        // Gentle midtone contrast in linear-HDR domain prior to OutputPass ACES tone mapping
        float lumaPre = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 centered = (col - vec3(0.18)) * uContrast + vec3(0.18);
        col = max(mix(col, centered, smoothstep(0.0, 0.25, lumaPre)), vec3(0.0));

        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = max(mix(vec3(luma), col, uSaturation), vec3(0.0));

        float hi = smoothstep(0.28, 1.0, luma);
        float sh = 1.0 - smoothstep(0.0, 0.42, luma);
        col += (vec3(uWarmth * 0.42, uWarmth * 0.14, -uWarmth * 0.32) + uHighlightTint) * hi;
        col += (vec3(-uWarmth * 0.12, -uWarmth * 0.03, uWarmth * 0.24) + uShadowTint) * sh;
        col = max(col, vec3(0.0));
      }

      // On SDR UnsignedByteType mobile FBOs, linear values above 1.0 were clamped before OutputPass;
      // apply a subtle shadow-preserving lift so OutputPass matches HDR desktop contrast more closely.
      if (uSdrMode > 0.5) {
        col = pow(max(col, vec3(0.0)), vec3(0.95));
      }

      if (uVignette > 0.001) {
        vec2 p = vUv - vec2(0.5, 0.5);
        float r2 = dot(p, p);
        float vig = 1.0 - smoothstep(0.36, 0.96, r2 * 2.0) * uVignette;
        col *= vig;
      }

      gl_FragColor = vec4(col, base.a);
    }
  `,
};

/**
 * Integrated cinematic post-processor:
 * RenderPass -> Selective high-threshold UnrealBloomPass (Ultra/Cinematic only) ->
 * Regional/TOD split-tone grading & peripheral speed blur -> OutputPass (single ACES tone mapping).
 * Software GL bypasses EffectComposer cleanly for crisp, fast SwiftShader verification.
 */
export class CinematicPostProcessor {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private mode: PostFxMode = 'direct-render';
  private available = false;
  private active = false;
  private checkedFirstRender = false;
  private fallbackReason: string | null = null;
  private smoothedBlur = 0;
  private width = 1;
  private height = 1;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    isSoftwareGl: boolean,
    gpuCaps?: GpuCapabilities
  ) {
    this.renderer = renderer;
    this.initComposer(scene, camera, isSoftwareGl, gpuCaps);
  }

  private initComposer(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    isSoftwareGl: boolean,
    gpuCaps?: GpuCapabilities
  ): void {
    this.checkedFirstRender = false;
    this.fallbackReason = null;
    if (isSoftwareGl) {
      this.mode = 'direct-render';
      this.available = false;
      this.fallbackReason = 'postfx-direct-software-gl';
      return;
    }

    const desiredMode: PostFxMode = gpuCaps?.recommendedPostFxMode ?? 'full-half-float';
    if (desiredMode === 'direct-render') {
      this.mode = 'direct-render';
      this.available = false;
      this.fallbackReason = 'postfx-direct-capability';
      return;
    }

    try {
      const size = new THREE.Vector2();
      this.renderer.getSize(size);
      this.width = Math.max(2, Math.floor(size.x));
      this.height = Math.max(2, Math.floor(size.y));

      const rtType =
        desiredMode === 'full-half-float'
          ? THREE.HalfFloatType
          : THREE.UnsignedByteType;
      const rt = new THREE.WebGLRenderTarget(this.width, this.height, {
        type: rtType,
        samples: 0,
      });
      const composer = new EffectComposer(this.renderer, rt);
      const renderPass = new RenderPass(scene, camera);

      // Subtle HDR-only selective bloom: only enabled on full HalfFloat targets
      const bloomPass =
        desiredMode === 'full-half-float'
          ? new UnrealBloomPass(
              new THREE.Vector2(this.width, this.height),
              0.0,
              0.36,
              1.04
            )
          : null;
      if (bloomPass) bloomPass.enabled = false;

      const gradePass = new ShaderPass(CINEMATIC_GRADE_SHADER);
      const outputPass = new OutputPass();

      composer.addPass(renderPass);
      if (bloomPass) composer.addPass(bloomPass);
      composer.addPass(gradePass);
      composer.addPass(outputPass);

      this.composer = composer;
      this.bloomPass = bloomPass;
      this.gradePass = gradePass;
      this.mode = desiredMode;
      this.available = true;
      if (desiredMode === 'sdr-unsigned-byte') {
        this.fallbackReason = 'postfx-sdr-unsigned-byte';
      }
    } catch {
      this.mode = 'direct-render';
      this.available = false;
      this.composer = null;
      this.bloomPass = null;
      this.gradePass = null;
      this.fallbackReason = 'postfx-init-exception';
    }
  }

  public isAvailable(): boolean {
    return this.available;
  }

  public getActiveMode(): PostFxMode {
    return this.available ? this.mode : 'direct-render';
  }

  public getActiveFallback(): string | null {
    return this.fallbackReason;
  }

  public rebuild(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    isSoftwareGl: boolean,
    gpuCaps?: GpuCapabilities
  ): void {
    this.dispose();
    this.initComposer(scene, camera, isSoftwareGl, gpuCaps);
  }

  public resetMotionBlur(): void {
    this.smoothedBlur = 0;
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(2, Math.floor(width));
    this.height = Math.max(2, Math.floor(height));
    if (!this.composer) return;
    try {
      this.composer.setPixelRatio(pixelRatio);
      this.composer.setSize(this.width, this.height);
      this.bloomPass?.resolution.set(this.width, this.height);
    } catch {
      this.available = false;
      this.mode = 'direct-render';
      this.fallbackReason = 'postfx-resize-exception';
    }
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.Camera,
    cfg: PostProcessConfig
  ): void {
    const targetBlur = cfg.motionBlur ? cfg.motionBlurStrength : 0.0;
    this.smoothedBlur += (targetBlur - this.smoothedBlur) * 0.22;
    if (this.smoothedBlur < 0.004) this.smoothedBlur = 0;

    const wantBloom =
      this.mode === 'full-half-float' &&
      cfg.selectiveBloomStrength > 0.01 &&
      Boolean(this.bloomPass);
    const wantPost =
      this.available &&
      this.composer &&
      this.gradePass &&
      (wantBloom || cfg.colorGrading || cfg.vignette || this.smoothedBlur > 0.004);

    this.active = Boolean(wantPost);

    if (!wantPost || !this.composer || !this.gradePass) {
      this.renderer.render(scene, camera);
      return;
    }

    try {
      if (this.bloomPass) {
        this.bloomPass.enabled = wantBloom;
        this.bloomPass.strength = wantBloom ? cfg.selectiveBloomStrength : 0.0;
      }

      const u = this.gradePass.uniforms;
      u.uGradeEnabled.value = cfg.colorGrading ? 1.0 : 0.0;
      u.uSaturation.value = cfg.saturation;
      u.uContrast.value = cfg.contrast;
      u.uWarmth.value = cfg.warmth;
      (u.uShadowTint.value as THREE.Vector3).set(
        cfg.shadowTint[0],
        cfg.shadowTint[1],
        cfg.shadowTint[2]
      );
      (u.uHighlightTint.value as THREE.Vector3).set(
        cfg.highlightTint[0],
        cfg.highlightTint[1],
        cfg.highlightTint[2]
      );
      u.uVignette.value = cfg.vignette ? cfg.vignetteIntensity : 0.0;
      u.uMotionBlur.value = this.smoothedBlur;
      u.uSdrMode.value = this.mode === 'sdr-unsigned-byte' ? 1.0 : 0.0;

      if (!this.checkedFirstRender) {
        const gl = this.renderer.getContext();
        while (gl.getError() !== gl.NO_ERROR) {
          // drain prior errors before checking composer health
        }
        this.composer.render();
        this.checkedFirstRender = true;
        const fboStatus = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        if (gl.getError() !== gl.NO_ERROR || fboStatus !== gl.FRAMEBUFFER_COMPLETE) {
          this.available = false;
          this.active = false;
          this.mode = 'direct-render';
          this.fallbackReason =
            fboStatus !== gl.FRAMEBUFFER_COMPLETE
              ? 'postfx-fbo-incomplete-direct-fallback'
              : 'postfx-gl-error-direct-fallback';
          this.renderer.render(scene, camera);
        }
      } else {
        this.composer.render();
      }
    } catch {
      this.available = false;
      this.active = false;
      this.mode = 'direct-render';
      this.fallbackReason = 'postfx-render-exception';
      this.renderer.render(scene, camera);
    }
  }

  public isActive(): boolean {
    return this.active;
  }

  public dispose(): void {
    try {
      this.bloomPass?.dispose();
      this.composer?.dispose();
    } catch {
      // Ignore cleanup errors
    }
    this.composer = null;
    this.bloomPass = null;
    this.gradePass = null;
    this.available = false;
    this.mode = 'direct-render';
  }
}
