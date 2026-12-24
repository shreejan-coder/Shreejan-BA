import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

export interface PostProcessConfig {
  bloom: boolean;
  colorGrading: boolean;
  vignette: boolean;
  motionBlur: boolean;
  bloomStrength: number;
  saturation: number;
  contrast: number;
  warmth: number; // -1 cool .. +1 warm
  vignetteIntensity: number;
  motionBlurStrength: number;
}

const CINEMATIC_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.05 },
    uWarmth: { value: 0.03 },
    uVignette: { value: 0.22 },
    uMotionBlur: { value: 0.0 },
    uGradeEnabled: { value: 1.0 },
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
    uniform float uVignette;
    uniform float uMotionBlur;
    uniform float uGradeEnabled;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = base.rgb;

      // Subtle radial speed blur when nitro / high speed and enabled
      if (uMotionBlur > 0.002) {
        vec2 dir = vUv - vec2(0.5, 0.5);
        float dist = length(dir);
        float str = uMotionBlur * smoothstep(0.18, 0.85, dist);
        vec3 acc = col * 0.4;
        acc += texture2D(tDiffuse, vUv - dir * str * 0.018).rgb * 0.22;
        acc += texture2D(tDiffuse, vUv - dir * str * 0.036).rgb * 0.16;
        acc += texture2D(tDiffuse, vUv + dir * str * 0.014).rgb * 0.12;
        acc += texture2D(tDiffuse, vUv + dir * str * 0.028).rgb * 0.10;
        col = acc;
      }

      if (uGradeEnabled > 0.5) {
        // Gentle filmic contrast around mid-grey
        col = (col - 0.5) * uContrast + 0.5;
        col = max(col, vec3(0.0));

        // Saturation
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(luma), col, uSaturation);

        // Subtle warm highlights / cool shadows split tone
        float hi = smoothstep(0.35, 0.95, luma);
        float sh = 1.0 - smoothstep(0.0, 0.5, luma);
        col += vec3(uWarmth * 0.55, uWarmth * 0.18, -uWarmth * 0.42) * hi;
        col += vec3(-uWarmth * 0.18, -uWarmth * 0.04, uWarmth * 0.34) * sh;
      }

      if (uVignette > 0.001) {
        vec2 p = vUv - vec2(0.5, 0.5);
        float r2 = dot(p, p);
        float vig = 1.0 - smoothstep(0.26, 0.92, r2 * 2.15) * uVignette;
        col *= vig;
      }

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), base.a);
    }
  `,
};

export class CinematicPostProcessor {
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private available = false;
  private active = false;
  private width = 1;
  private height = 1;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    isSoftwareGl: boolean
  ) {
    this.renderer = renderer;
    if (isSoftwareGl) {
      this.available = false;
      return;
    }

    try {
      const size = new THREE.Vector2();
      renderer.getSize(size);
      this.width = Math.max(2, Math.floor(size.x));
      this.height = Math.max(2, Math.floor(size.y));

      const rt = new THREE.WebGLRenderTarget(this.width, this.height, {
        type: THREE.HalfFloatType,
        samples: 0,
      });
      const composer = new EffectComposer(renderer, rt);
      const renderPass = new RenderPass(scene, camera);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.floor(this.width * 0.5), Math.floor(this.height * 0.5)),
        0.18,
        0.55,
        0.86
      );
      const gradePass = new ShaderPass(CINEMATIC_GRADE_SHADER);
      const outputPass = new OutputPass();

      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(gradePass);
      composer.addPass(outputPass);

      this.composer = composer;
      this.bloomPass = bloomPass;
      this.gradePass = gradePass;
      this.available = true;
    } catch {
      this.available = false;
      this.composer = null;
    }
  }

  public isAvailable(): boolean {
    return this.available;
  }

  public setSize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(2, Math.floor(width));
    this.height = Math.max(2, Math.floor(height));
    if (!this.composer) return;
    try {
      this.composer.setPixelRatio(pixelRatio);
      this.composer.setSize(this.width, this.height);
      if (this.bloomPass) {
        this.bloomPass.resolution.set(
          Math.max(2, Math.floor(this.width * 0.5)),
          Math.max(2, Math.floor(this.height * 0.5))
        );
      }
    } catch {
      this.available = false;
    }
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.Camera,
    cfg: PostProcessConfig
  ): void {
    const wantPost =
      this.available &&
      this.composer &&
      this.bloomPass &&
      this.gradePass &&
      (cfg.bloom || cfg.colorGrading || cfg.vignette || (cfg.motionBlur && cfg.motionBlurStrength > 0.01));

    this.active = Boolean(wantPost);

    if (!wantPost || !this.composer || !this.bloomPass || !this.gradePass) {
      this.renderer.render(scene, camera);
      return;
    }

    try {
      this.bloomPass.enabled = cfg.bloom;
      this.bloomPass.strength = cfg.bloomStrength;
      const u = this.gradePass.uniforms;
      u.uGradeEnabled.value = cfg.colorGrading ? 1.0 : 0.0;
      u.uSaturation.value = cfg.saturation;
      u.uContrast.value = cfg.contrast;
      u.uWarmth.value = cfg.warmth;
      u.uVignette.value = cfg.vignette ? cfg.vignetteIntensity : 0.0;
      u.uMotionBlur.value = cfg.motionBlur ? cfg.motionBlurStrength : 0.0;
      this.composer.render();
    } catch {
      // Safe fallback to native renderer so shaders/FBO issues never cause a white screen
      this.available = false;
      this.active = false;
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
  }
}
