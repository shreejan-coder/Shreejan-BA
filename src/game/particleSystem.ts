import * as THREE from 'three';
import type { QualityTier } from './graphicsSettings';
import type { SurfaceType } from './types';

interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  size: number;
  rot: number;
  spin: number;
  peakOpacity: number;
  seed: number;
}

interface PebbleParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  floorY: number;
  age: number;
  maxAge: number;
  scale: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  scale: number;
}

interface SplashParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  floorY: number;
  age: number;
  maxAge: number;
  size: number;
  peakAlpha: number;
}

export interface ParticleEmitInput {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  slipAngle: number;
  throttle: number;
  brake: number;
  handbrake: number;
  grounded: boolean;
  surface: SurfaceType;
  isSnowWeather: boolean;
  isWetWeather: boolean;
  nitroActive: boolean;
  nitroStage: 0 | 1 | 2 | 3;
}

const SMOKE_CAPACITY = 200;
const PEBBLE_CAPACITY = 64;
const SPARK_CAPACITY = 56;
const MIST_CAPACITY = 22;
const SPLASH_CAPACITY = 260;

const BRIDGE_MIST_POS = new THREE.Vector3(240, 17.5, 1140);

/**
 * Reusable GPU-instanced particle system:
 * 1. Animated procedural-noise drift smoke & road dust billboards (no white circular blobs)
 * 2. Gravel / dirt pebble chips with gravity & bounce
 * 3. Emissive HDR cyan/blue nitro sparks (triggers selective bloom on Ultra/Cinematic)
 * 4. Pooled river gorge waterfall mist sprites near the steel bridge
 */
export class EnhancedParticleSystem {
  public readonly group = new THREE.Group();
  public readonly smokeMesh: THREE.InstancedMesh;
  public readonly pebbleMesh: THREE.InstancedMesh;
  public readonly sparkMesh: THREE.InstancedMesh;
  public readonly mistMesh: THREE.InstancedMesh;
  public readonly splashPoints: THREE.Points;

  private smokeAlphaAttr: THREE.InstancedBufferAttribute;
  private smokeAgeAttr: THREE.InstancedBufferAttribute;
  private smokeSeedAttr: THREE.InstancedBufferAttribute;
  private smokeMat: THREE.ShaderMaterial;

  private sparkAlphaAttr: THREE.InstancedBufferAttribute;
  private sparkMat: THREE.ShaderMaterial;

  private mistAlphaAttr: THREE.InstancedBufferAttribute;
  private mistMat: THREE.ShaderMaterial;

  private splashPosAttr: THREE.BufferAttribute;
  private splashSizeAttr: THREE.BufferAttribute;
  private splashAlphaAttr: THREE.BufferAttribute;
  private splashColorAttr: THREE.BufferAttribute;
  private splashMat: THREE.ShaderMaterial;

  private smokePool: SmokeParticle[] = [];
  private smokeCursor = 0;
  private smokeEmitTimer = 0;
  private sideToggle = false;

  private pebblePool: PebbleParticle[] = [];
  private pebbleCursor = 0;
  private pebbleEmitTimer = 0;

  private splashPool: SplashParticle[] = [];
  private splashCursor = 0;
  private splashEmitTimer = 0;

  private sparkPool: SparkParticle[] = [];
  private sparkCursor = 0;
  private sparkEmitTimer = 0;

  private mistSeeds: number[] = [];
  private mistOffsets: THREE.Vector3[] = [];

  private qualityScale = 1.0;
  private smokeQualityScale = 1.0;
  private nitroQualityScale = 1.0;
  private elapsedSec = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly quatZ = new THREE.Quaternion();
  private readonly zAxis = new THREE.Vector3(0, 0, 1);

  constructor(isMobileOrSoftware: boolean) {
    this.group.name = 'Enhanced_GPU_Particles';

    // --- 1. Animated Procedural FBM Smoke / Dust Billboards ---
    const smokeGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const smokeAlphas = new Float32Array(SMOKE_CAPACITY);
    const smokeAges = new Float32Array(SMOKE_CAPACITY);
    const smokeSeeds = new Float32Array(SMOKE_CAPACITY);
    this.smokeAlphaAttr = new THREE.InstancedBufferAttribute(smokeAlphas, 1);
    this.smokeAgeAttr = new THREE.InstancedBufferAttribute(smokeAges, 1);
    this.smokeSeedAttr = new THREE.InstancedBufferAttribute(smokeSeeds, 1);
    this.smokeAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeAgeAttr.setUsage(THREE.DynamicDrawUsage);
    this.smokeSeedAttr.setUsage(THREE.DynamicDrawUsage);
    smokeGeo.setAttribute('aAlpha', this.smokeAlphaAttr);
    smokeGeo.setAttribute('aAge', this.smokeAgeAttr);
    smokeGeo.setAttribute('aSeed', this.smokeSeedAttr);

    this.smokeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        attribute float aAge;
        attribute float aSeed;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vAge;
        varying float vSeed;
        void main() {
          vUv = uv;
          #ifdef USE_INSTANCING_COLOR
            vColor = instanceColor;
          #else
            vColor = vec3(0.9);
          #endif
          vAlpha = aAlpha;
          vAge = aAge;
          vSeed = aSeed;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vAge;
        varying float vSeed;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm3(vec2 p) {
          float v = 0.0;
          float amp = 0.55;
          for (int i = 0; i < 3; i++) {
            v += amp * vnoise(p);
            p = p * 2.08 + vec2(11.3, 7.1);
            amp *= 0.48;
          }
          return v;
        }

        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 centered = vUv * 2.0 - 1.0;
          float r = length(centered);
          if (r > 1.0) discard;

          // Billowing FBM turbulence warp & progressive erosion dissolve
          vec2 drift = vec2(vSeed * 4.7 + uTime * 0.28, -vAge * 1.15 - vSeed * 2.3);
          float n = fbm3(vUv * 3.8 + drift);
          float nEdge = vnoise(vUv * 6.5 - drift * 0.65);

          float radialSoft = 1.0 - smoothstep(0.18, 0.96, r + (n - 0.5) * 0.55);
          float erode = smoothstep(vAge * 0.52, vAge * 0.52 + 0.44, n * 0.72 + nEdge * 0.28 + radialSoft * 0.45);
          float alpha = radialSoft * erode * vAlpha;
          if (alpha <= 0.006) discard;

          // Subtle anime upper-lit / lower-shaded volumetric tint inside each wisp
          float topLight = clamp(vUv.y * 0.55 + n * 0.35 + 0.22, 0.62, 1.08);
          vec3 col = vColor * topLight;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, this.smokeMat, SMOKE_CAPACITY);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.renderOrder = 4;

    this.tmpColor.setHex(0xe2e8ee);
    for (let i = 0; i < SMOKE_CAPACITY; i++) {
      this.smokePool.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.7,
        size: 1,
        rot: 0,
        spin: 0,
        peakOpacity: 0.35,
        seed: Math.random() * 100,
      });
      smokeAlphas[i] = 0;
      smokeAges[i] = 1;
      smokeSeeds[i] = this.smokePool[i].seed;
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
      this.smokeMesh.setColorAt(i, this.tmpColor);
    }
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    this.group.add(this.smokeMesh);

    // --- 2. Gravel / Dirt Pebble Chips ---
    const pebbleGeo = new THREE.DodecahedronGeometry(0.065, 0);
    const pebbleMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, PEBBLE_CAPACITY);
    this.pebbleMesh.frustumCulled = false;
    this.pebbleMesh.renderOrder = 4;
    this.tmpColor.setHex(0x8e7252);
    for (let i = 0; i < PEBBLE_CAPACITY; i++) {
      this.pebblePool.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        floorY: -999,
        age: 0,
        maxAge: 0.55,
        scale: 1,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 6,
        vry: 5,
      });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.pebbleMesh.setMatrixAt(i, this.dummy.matrix);
      this.pebbleMesh.setColorAt(i, this.tmpColor);
    }
    if (this.pebbleMesh.instanceColor) this.pebbleMesh.instanceColor.needsUpdate = true;
    this.group.add(this.pebbleMesh);

    // --- 3. HDR Emissive Nitro Sparks (caught by selective bloom on Ultra/Cinematic) ---
    const sparkGeo = new THREE.PlaneGeometry(0.075, 0.36);
    const sparkAlphas = new Float32Array(SPARK_CAPACITY);
    this.sparkAlphaAttr = new THREE.InstancedBufferAttribute(sparkAlphas, 1);
    this.sparkAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    sparkGeo.setAttribute('aAlpha', this.sparkAlphaAttr);

    this.sparkMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vUv = uv;
          #ifdef USE_INSTANCING_COLOR
            vColor = instanceColor;
          #else
            vColor = vec3(0.4, 1.4, 2.2);
          #endif
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.01) discard;
          vec2 c = vUv - vec2(0.5);
          float core = 1.0 - smoothstep(0.05, 0.5, length(vec2(c.x * 2.2, c.y)));
          float a = core * vAlpha;
          if (a <= 0.01) discard;
          // Push slightly above 1.0 so high-threshold selective bloom glows cleanly
          gl_FragColor = vec4(vColor * 1.9, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, this.sparkMat, SPARK_CAPACITY);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.renderOrder = 5;
    this.tmpColor.setRGB(0.35, 0.92, 1.0);
    for (let i = 0; i < SPARK_CAPACITY; i++) {
      this.sparkPool.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.28,
        scale: 1,
      });
      sparkAlphas[i] = 0;
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setColorAt(i, this.tmpColor);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    this.group.add(this.sparkMesh);

    // --- 4. Pooled River Gorge Mist near Steel Bridge ---
    const mistGeo = new THREE.PlaneGeometry(18, 12);
    const mistAlphas = new Float32Array(MIST_CAPACITY);
    this.mistAlphaAttr = new THREE.InstancedBufferAttribute(mistAlphas, 1);
    this.mistAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    mistGeo.setAttribute('aAlpha', this.mistAlphaAttr);

    this.mistMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vUv = uv;
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = vUv * 2.0 - 1.0;
          float d = length(vec2(c.x * 0.9, c.y * 1.15));
          float soft = 1.0 - smoothstep(0.1, 0.98, d);
          float wisp = 0.78 + 0.22 * sin(vUv.x * 6.0 + uTime * 0.45) * cos(vUv.y * 4.5 - uTime * 0.3);
          float a = soft * wisp * vAlpha;
          if (a <= 0.005) discard;
          gl_FragColor = vec4(0.84, 0.92, 0.96, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mistMesh = new THREE.InstancedMesh(mistGeo, this.mistMat, MIST_CAPACITY);
    this.mistMesh.frustumCulled = false;
    this.mistMesh.renderOrder = 3;
    for (let i = 0; i < MIST_CAPACITY; i++) {
      this.mistSeeds.push(i * 1.37);
      this.mistOffsets.push(
        new THREE.Vector3(
          (Math.random() - 0.5) * 68,
          (Math.random() - 0.1) * 9.5,
          (Math.random() - 0.5) * 86
        )
      );
      mistAlphas[i] = 0;
    }
    this.group.add(this.mistMesh);

    // --- 5. Fine Soft-Particle Rain Tire Water Splash Spray (no polygonal shapes!) ---
    const splashGeo = new THREE.BufferGeometry();
    const splashPos = new Float32Array(SPLASH_CAPACITY * 3);
    const splashSizes = new Float32Array(SPLASH_CAPACITY);
    const splashAlphas = new Float32Array(SPLASH_CAPACITY);
    const splashColors = new Float32Array(SPLASH_CAPACITY * 3);
    for (let i = 0; i < SPLASH_CAPACITY; i++) {
      splashPos[i * 3 + 1] = -999;
      splashSizes[i] = 0;
      splashAlphas[i] = 0;
      splashColors[i * 3] = 0.84;
      splashColors[i * 3 + 1] = 0.91;
      splashColors[i * 3 + 2] = 0.98;
      this.splashPool.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        floorY: 0,
        age: 0,
        maxAge: 0.35,
        size: 0.14,
        peakAlpha: 0.45,
      });
    }
    this.splashPosAttr = new THREE.BufferAttribute(splashPos, 3);
    this.splashSizeAttr = new THREE.BufferAttribute(splashSizes, 1);
    this.splashAlphaAttr = new THREE.BufferAttribute(splashAlphas, 1);
    this.splashColorAttr = new THREE.BufferAttribute(splashColors, 3);
    this.splashPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.splashSizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.splashAlphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.splashColorAttr.setUsage(THREE.DynamicDrawUsage);
    splashGeo.setAttribute('position', this.splashPosAttr);
    splashGeo.setAttribute('aSize', this.splashSizeAttr);
    splashGeo.setAttribute('aAlpha', this.splashAlphaAttr);
    splashGeo.setAttribute('aColor', this.splashColorAttr);

    this.splashMat = new THREE.ShaderMaterial({
      uniforms: {
        uScale: { value: 360.0 },
      },
      vertexShader: /* glsl */ `
        uniform float uScale;
        attribute float aSize;
        attribute float aAlpha;
        attribute vec3 aColor;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          vAlpha = aAlpha;
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mv.z);
          gl_PointSize = clamp(aSize * (uScale / dist), 0.0, 26.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          if (vAlpha <= 0.004) discard;
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float d = length(p);
          if (d > 1.0) discard;
          // Crisp tiny mist-ringed droplet fading smoothly to zero alpha (zero hard polygon edges)
          float core = exp(-d * d * 5.2);
          float halo = (1.0 - smoothstep(0.0, 1.0, d)) * 0.42;
          float alpha = clamp((core * 0.85 + halo), 0.0, 1.0) * vAlpha;
          if (alpha <= 0.004) discard;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    this.splashPoints = new THREE.Points(splashGeo, this.splashMat);
    this.splashPoints.frustumCulled = false;
    this.splashPoints.renderOrder = 5;
    this.group.add(this.splashPoints);

    if (isMobileOrSoftware) {
      this.qualityScale = 0.6;
      this.smokeQualityScale = 0.6;
      this.nitroQualityScale = 0.6;
    }
  }

  public setQualities(
    particleQuality: QualityTier,
    smokeQuality: QualityTier,
    nitroQuality: QualityTier
  ): void {
    this.qualityScale = particleQuality === 'high' ? 1.0 : particleQuality === 'medium' ? 0.72 : 0.42;
    this.smokeQualityScale = smokeQuality === 'high' ? 1.0 : smokeQuality === 'medium' ? 0.7 : 0.4;
    this.nitroQualityScale = nitroQuality === 'high' ? 1.0 : nitroQuality === 'medium' ? 0.65 : 0.35;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public reset(): void {
    for (const p of this.smokePool) p.active = false;
    for (const p of this.pebblePool) p.active = false;
    for (const p of this.sparkPool) p.active = false;
    for (const p of this.splashPool) p.active = false;
    (this.smokeAlphaAttr.array as Float32Array).fill(0);
    (this.sparkAlphaAttr.array as Float32Array).fill(0);
    (this.splashAlphaAttr.array as Float32Array).fill(0);
    this.smokeAlphaAttr.needsUpdate = true;
    this.sparkAlphaAttr.needsUpdate = true;
    this.splashAlphaAttr.needsUpdate = true;
  }

  public getActiveParticleCount(): number {
    let count = 0;
    for (let i = 0; i < SMOKE_CAPACITY; i++) if (this.smokePool[i].active) count++;
    for (let i = 0; i < PEBBLE_CAPACITY; i++) if (this.pebblePool[i].active) count++;
    for (let i = 0; i < SPARK_CAPACITY; i++) if (this.sparkPool[i].active) count++;
    for (let i = 0; i < SPLASH_CAPACITY; i++) if (this.splashPool[i].active) count++;
    if (this.mistMesh.visible) count += MIST_CAPACITY;
    return count;
  }

  public update(dt: number, camera: THREE.Camera, input: ParticleEmitInput): void {
    if (!this.group.visible) return;
    this.elapsedSec += dt;
    this.smokeMat.uniforms.uTime.value = this.elapsedSec;
    this.mistMat.uniforms.uTime.value = this.elapsedSec;

    const absSlip = Math.abs(input.slipAngle);
    const isGravel = input.surface === 'gravel' || input.surface === 'mud';
    const isSnow = input.isSnowWeather;
    const isOffRoadDust = isGravel || isSnow;

    const isWet = input.isWetWeather;
    const isRainSpray = isWet && input.grounded && input.speed > 3.2;

    // On paved roads, smoke comes out when braking, drifting, launching, or rooster-tail spray in rain
    const isBraking = input.brake > 0.35 && input.speed > 3.2;
    const isDrifting = (absSlip > 0.18 || input.handbrake > 0.25) && input.speed > 3.8;
    const isLaunching = input.throttle > 0.35 && input.speed > 0.35 && input.speed < 8.5;
    const slipEmit =
      input.grounded &&
      (isOffRoadDust || isRainSpray ? input.speed > 3.2 : isBraking || isDrifting || isLaunching);

    const rightX = Math.cos(input.yaw);
    const rightZ = -Math.sin(input.yaw);
    const fwdX = -Math.sin(input.yaw);
    const fwdZ = -Math.cos(input.yaw);

    // 1. Drift Smoke, Surface Dust & Rain Tire Spray Rooster-Tail Emission
    const effectiveSmokeScale = Math.min(this.qualityScale, this.smokeQualityScale);
    const baseInterval = isDrifting
      ? 0.028
      : isBraking
        ? 0.044
        : isRainSpray
          ? Math.max(0.032, 0.072 - Math.min(0.036, input.speed * 0.0012))
          : isSnow
            ? 0.092
            : isLaunching
              ? 0.068
              : 0.056;
    const emitInterval = baseInterval / Math.max(0.25, effectiveSmokeScale);
    this.smokeEmitTimer += dt;

    if (slipEmit && this.smokeEmitTimer >= emitInterval) {
      this.smokeEmitTimer = Math.random() * emitInterval * 0.3;

      if (isSnow) {
        this.tmpColor.setHex(0xe9f3fc);
      } else if (isRainSpray && !isGravel) {
        // Cool silvery-white translucent tire water mist/spray
        this.tmpColor.setHex(0xcbdbe8);
      } else if (input.surface === 'mud') {
        this.tmpColor.setHex(0x8e6e4e);
      } else if (isGravel) {
        this.tmpColor.setHex(isWet ? 0x7c6e5c : 0xcab08a);
      } else {
        this.tmpColor.setHex(0xe5eaef);
      }

      const emitBoth = isDrifting || isRainSpray || (isGravel && !isSnow && input.speed > 13);
      const sides: number[] = emitBoth
        ? [-0.81 + (Math.random() - 0.5) * 0.14, 0.81 + (Math.random() - 0.5) * 0.14]
        : [(this.sideToggle ? 0.79 : -0.79) + (Math.random() - 0.5) * 0.18];
      this.sideToggle = !this.sideToggle;

      const speedNorm = Math.min(1.0, input.speed / 30);
      const slipBoost = Math.min(1.0, absSlip * 1.45);
      const peakOp = isSnow
        ? isDrifting
          ? 0.24 + slipBoost * 0.12
          : 0.14 + speedNorm * 0.05
        : isGravel
          ? 0.34
          : isRainSpray
            ? 0.14 + speedNorm * 0.14 + slipBoost * 0.08
            : isDrifting
              ? 0.32 + slipBoost * 0.16
              : 0.24;

      for (const side of sides) {
        const idx = this.smokeCursor;
        this.smokeCursor = (idx + 1) % SMOKE_CAPACITY;
        const p = this.smokePool[idx];
        const backOffset = 1.28 + Math.random() * 0.28;

        p.active = true;
        p.age = 0;
        p.maxAge = (isDrifting ? 0.78 : isSnow ? 0.44 : isRainSpray ? 0.42 : isGravel ? 0.72 : 0.54) + Math.random() * 0.18;
        p.size =
          (isSnow
            ? isDrifting
              ? 0.92
              : 0.58 + speedNorm * 0.18
            : isGravel
              ? 1.32
              : isRainSpray
                ? 0.74 + speedNorm * 0.62
                : isDrifting
                  ? 1.28
                  : 0.92) +
          slipBoost * 0.76 +
          Math.random() * 0.24;
        p.x = input.x + rightX * side - fwdX * backOffset;
        p.y = input.y + (isRainSpray || isSnow ? 0.16 : 0.26) + Math.random() * 0.10;
        p.z = input.z + rightZ * side - fwdZ * backOffset;

        const spread = (Math.random() - 0.5) * (isDrifting ? 2.2 : isRainSpray ? 1.65 : isSnow ? 1.05 : 1.2);
        // Gentle mountain crosswind + rear tire throw
        p.vx = rightX * (spread + Math.sign(side) * (isRainSpray ? 1.1 * speedNorm : 0)) - fwdX * (1.2 + Math.random() * (isRainSpray ? 2.6 : 1.4)) + 0.85;
        p.vy = (isRainSpray ? 0.74 + speedNorm * 0.78 : isSnow ? 0.46 : 0.62) + Math.random() * 0.58;
        p.vz = rightZ * (spread + Math.sign(side) * (isRainSpray ? 1.1 * speedNorm : 0)) - fwdZ * (1.2 + Math.random() * (isRainSpray ? 2.6 : 1.4)) - 0.35;
        p.rot = Math.random() * Math.PI * 2;
        p.spin = (Math.random() - 0.5) * 1.25;
        p.peakOpacity = peakOp;
        this.smokeMesh.setColorAt(idx, this.tmpColor);
      }
      if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    }

    // Update active smoke billboards
    const smokeAlphas = this.smokeAlphaAttr.array as Float32Array;
    const smokeAges = this.smokeAgeAttr.array as Float32Array;
    let smokeDirty = false;
    for (let i = 0; i < SMOKE_CAPACITY; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      smokeDirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        smokeAlphas[i] = 0;
        smokeAges[i] = 1;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const drag = 1 - Math.min(1, dt * 1.75);
      p.vx = p.vx * drag + 0.42 * dt; // ambient valley breeze drift
      p.vz = p.vz * drag - 0.16 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;

      const t = p.age / p.maxAge;
      const fadeIn = Math.min(1, t / 0.14);
      const fadeOut = (1 - t) * (1 - t * 0.55);
      smokeAlphas[i] = fadeIn * fadeOut * p.peakOpacity;
      smokeAges[i] = t;

      const s = p.size * (0.58 + t * 1.95);
      this.dummy.position.set(p.x, p.y, p.z);
      this.quatZ.setFromAxisAngle(this.zAxis, p.rot);
      this.dummy.quaternion.copy(camera.quaternion).multiply(this.quatZ);
      this.dummy.scale.setScalar(Math.max(0.01, s));
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (smokeDirty) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
      this.smokeAlphaAttr.needsUpdate = true;
      this.smokeAgeAttr.needsUpdate = true;
    }

    // 2. Gravel / Dirt Pebble Chips (never emit solid polygon rocks for rain water!)
    this.pebbleEmitTimer += dt;
    const pebbleInterval = 0.036 / Math.max(0.25, this.qualityScale);
    if (
      input.grounded &&
      isGravel &&
      !isRainSpray &&
      input.speed > 5.5 &&
      this.pebbleEmitTimer >= pebbleInterval
    ) {
      this.pebbleEmitTimer = 0;
      const idx = this.pebbleCursor;
      this.pebbleCursor = (idx + 1) % PEBBLE_CAPACITY;
      const pb = this.pebblePool[idx];
      const side = Math.random() < 0.5 ? -0.86 : 0.86;
      pb.active = true;
      pb.age = 0;
      pb.maxAge = 0.42 + Math.random() * 0.24;
      pb.x = input.x + rightX * side - fwdX * 1.32;
      pb.y = input.y + 0.16;
      pb.z = input.z + rightZ * side - fwdZ * 1.32;
      pb.floorY = input.y + 0.04;
      const eject = 3.2 + Math.min(9.5, input.speed * 0.26) + Math.random() * 2.4;
      const sideKick = (Math.random() - 0.5) * 3.4;
      pb.vx = -fwdX * eject + rightX * sideKick;
      pb.vy = 1.9 + Math.random() * 2.2;
      pb.vz = -fwdZ * eject + rightZ * sideKick;
      pb.scale = 0.65 + Math.random() * 0.85;
      pb.vrx = (Math.random() - 0.5) * 14;
      pb.vry = (Math.random() - 0.5) * 12;
      this.tmpColor.setHex(input.surface === 'mud' ? 0x5c422c : 0x9b7e5c);
      this.pebbleMesh.setColorAt(idx, this.tmpColor);
      if (this.pebbleMesh.instanceColor) this.pebbleMesh.instanceColor.needsUpdate = true;
    }

    let pebbleDirty = false;
    for (let i = 0; i < PEBBLE_CAPACITY; i++) {
      const pb = this.pebblePool[i];
      if (!pb.active) continue;
      pebbleDirty = true;
      pb.age += dt;
      if (pb.age >= pb.maxAge) {
        pb.active = false;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.pebbleMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      pb.vy -= 14.5 * dt;
      pb.x += pb.vx * dt;
      pb.y += pb.vy * dt;
      pb.z += pb.vz * dt;
      if (pb.y < pb.floorY && pb.vy < 0) {
        pb.y = pb.floorY;
        pb.vy *= -0.32;
        pb.vx *= 0.65;
        pb.vz *= 0.65;
      }
      pb.rx += pb.vrx * dt;
      pb.ry += pb.vry * dt;
      const shrink = 1 - Math.pow(pb.age / pb.maxAge, 2.5);
      this.dummy.position.set(pb.x, pb.y, pb.z);
      this.dummy.rotation.set(pb.rx, pb.ry, pb.rz);
      this.dummy.scale.setScalar(Math.max(0.01, pb.scale * shrink));
      this.dummy.updateMatrix();
      this.pebbleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (pebbleDirty) {
      this.pebbleMesh.instanceMatrix.needsUpdate = true;
    }

    // 2b. Soft-Sprite Rain Tire Water Splash Spray Particles (fine droplets & mist, zero polygon shapes)
    this.splashEmitTimer += dt;
    const speedFactor = Math.min(1.0, input.speed / 28);
    const splashInterval = Math.max(0.008, 0.022 - speedFactor * 0.012) / Math.max(0.3, this.qualityScale);
    if (isRainSpray && this.splashEmitTimer >= splashInterval) {
      this.splashEmitTimer = 0;
      const burst = Math.max(2, Math.round((2 + speedFactor * 5) * this.qualityScale));
      const splashColors = this.splashColorAttr.array as Float32Array;
      for (let b = 0; b < burst; b++) {
        const idx = this.splashCursor;
        this.splashCursor = (idx + 1) % SPLASH_CAPACITY;
        const sp = this.splashPool[idx];
        const side = Math.random() < 0.5 ? -0.84 : 0.84;
        const isFront = Math.random() < 0.25;
        const longOff = isFront ? 1.15 : -1.28;
        sp.active = true;
        sp.age = 0;
        sp.maxAge = (isFront ? 0.22 : 0.28 + speedFactor * 0.16) + Math.random() * 0.16;
        sp.x = input.x + rightX * (side + (Math.random() - 0.5) * 0.22) + fwdX * (longOff + (Math.random() - 0.5) * 0.25);
        sp.y = input.y + 0.08 + Math.random() * 0.14;
        sp.z = input.z + rightZ * (side + (Math.random() - 0.5) * 0.22) + fwdZ * (longOff + (Math.random() - 0.5) * 0.25);
        sp.floorY = input.y + 0.03;
        const backKick = (isFront ? 1.2 : 2.0 + speedFactor * 5.8) + Math.random() * 2.2;
        const sideFan = Math.sign(side) * ((isFront ? 1.4 : 0.9 + speedFactor * 2.2) + Math.random() * 1.4);
        sp.vx = -fwdX * backKick + rightX * sideFan;
        sp.vy = (isFront ? 0.9 : 1.1 + speedFactor * 1.9) + Math.random() * 1.4;
        sp.vz = -fwdZ * backKick + rightZ * sideFan;
        const isFineMist = Math.random() < 0.45;
        sp.size = isFineMist ? 0.34 + Math.random() * 0.42 : 0.14 + Math.random() * 0.16;
        sp.peakAlpha = isFineMist
          ? 0.22 + speedFactor * 0.14
          : 0.46 + speedFactor * 0.22;
        const shade = isFineMist ? 0.84 + Math.random() * 0.08 : 0.90 + Math.random() * 0.10;
        splashColors[idx * 3] = shade * 0.90;
        splashColors[idx * 3 + 1] = shade * 0.95;
        splashColors[idx * 3 + 2] = Math.min(1.0, shade * 1.04);
      }
      this.splashColorAttr.needsUpdate = true;
    }

    const splashPos = this.splashPosAttr.array as Float32Array;
    const splashSizes = this.splashSizeAttr.array as Float32Array;
    const splashAlphas = this.splashAlphaAttr.array as Float32Array;
    let splashDirty = false;
    for (let i = 0; i < SPLASH_CAPACITY; i++) {
      const sp = this.splashPool[i];
      if (!sp.active) continue;
      splashDirty = true;
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        sp.active = false;
        splashAlphas[i] = 0;
        splashSizes[i] = 0;
        splashPos[i * 3 + 1] = -999;
        continue;
      }
      const drag = 1 - Math.min(1, dt * 2.2);
      sp.vx *= drag;
      sp.vz *= drag;
      sp.vy -= 10.5 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;
      if (sp.y < sp.floorY) {
        sp.y = sp.floorY;
        sp.vy *= -0.15;
      }
      const t = sp.age / sp.maxAge;
      const fade = Math.min(1, t / 0.12) * Math.pow(1 - t, 1.45);
      splashPos[i * 3] = sp.x;
      splashPos[i * 3 + 1] = sp.y;
      splashPos[i * 3 + 2] = sp.z;
      splashSizes[i] = sp.size * (0.7 + t * 1.6);
      splashAlphas[i] = sp.peakAlpha * fade;
    }
    if (splashDirty) {
      this.splashPosAttr.needsUpdate = true;
      this.splashSizeAttr.needsUpdate = true;
      this.splashAlphaAttr.needsUpdate = true;
    }

    // 3. Nitro Exhaust Cyan/Blue HDR Sparks
    this.sparkEmitTimer += dt;
    const sparkInterval = 0.022 / Math.max(0.25, this.nitroQualityScale);
    if (input.nitroActive && this.sparkEmitTimer >= sparkInterval) {
      this.sparkEmitTimer = 0;
      const count = input.nitroStage >= 3 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        const idx = this.sparkCursor;
        this.sparkCursor = (idx + 1) % SPARK_CAPACITY;
        const sp = this.sparkPool[idx];
        const side = Math.random() < 0.5 ? -0.46 : 0.46;
        sp.active = true;
        sp.age = 0;
        sp.maxAge = 0.16 + Math.random() * 0.14;
        sp.x = input.x + rightX * side - fwdX * 2.15;
        sp.y = input.y + 0.34 + (Math.random() - 0.5) * 0.12;
        sp.z = input.z + rightZ * side - fwdZ * 2.15;
        const kick = 8.5 + input.nitroStage * 3.5 + Math.random() * 4.5;
        sp.vx = -fwdX * kick + rightX * (Math.random() - 0.5) * 2.2;
        sp.vy = (Math.random() - 0.3) * 1.4;
        sp.vz = -fwdZ * kick + rightZ * (Math.random() - 0.5) * 2.2;
        sp.scale = 0.7 + Math.random() * 0.7 + input.nitroStage * 0.15;
        if (input.nitroStage === 3) {
          this.tmpColor.setRGB(1.0, 0.45, 0.15); // warm shockwave orange-gold core
        } else if (input.nitroStage === 2) {
          this.tmpColor.setRGB(0.65, 0.42, 1.0); // violet-blue tier 2
        } else {
          this.tmpColor.setRGB(0.28, 0.88, 1.0); // crisp cyan tier 1
        }
        this.sparkMesh.setColorAt(idx, this.tmpColor);
      }
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }

    const sparkAlphas = this.sparkAlphaAttr.array as Float32Array;
    let sparkDirty = false;
    for (let i = 0; i < SPARK_CAPACITY; i++) {
      const sp = this.sparkPool[i];
      if (!sp.active) continue;
      sparkDirty = true;
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        sp.active = false;
        sparkAlphas[i] = 0;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;
      const t = sp.age / sp.maxAge;
      sparkAlphas[i] = (1 - t) * (1 - t);
      this.dummy.position.set(sp.x, sp.y, sp.z);
      this.dummy.quaternion.copy(camera.quaternion);
      this.dummy.scale.set(sp.scale * (1 - t * 0.4), sp.scale * (1.2 + t * 0.9), 1);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (sparkDirty) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      this.sparkAlphaAttr.needsUpdate = true;
    }

    // 4. River Gorge Mist (only computed when player is within ~340m of the steel bridge)
    const distBridgeSq =
      (input.x - BRIDGE_MIST_POS.x) * (input.x - BRIDGE_MIST_POS.x) +
      (input.z - BRIDGE_MIST_POS.z) * (input.z - BRIDGE_MIST_POS.z);
    if (distBridgeSq < 340 * 340) {
      this.mistMesh.visible = true;
      const mistFade = 1 - Math.max(0, Math.min(1, (Math.sqrt(distBridgeSq) - 140) / 200));
      const mistAlphas = this.mistAlphaAttr.array as Float32Array;
      for (let i = 0; i < MIST_CAPACITY; i++) {
        const off = this.mistOffsets[i];
        const seed = this.mistSeeds[i];
        const px = BRIDGE_MIST_POS.x + off.x + Math.sin(this.elapsedSec * 0.25 + seed) * 5.0;
        const py = BRIDGE_MIST_POS.y + off.y + Math.sin(this.elapsedSec * 0.18 + seed * 1.4) * 1.2;
        const pz = BRIDGE_MIST_POS.z + off.z + Math.cos(this.elapsedSec * 0.22 + seed) * 5.0;
        this.dummy.position.set(px, py, pz);
        this.dummy.quaternion.copy(camera.quaternion);
        this.dummy.scale.setScalar(0.85 + Math.sin(seed) * 0.3);
        this.dummy.updateMatrix();
        this.mistMesh.setMatrixAt(i, this.dummy.matrix);
        mistAlphas[i] = mistFade * 0.16 * this.qualityScale;
      }
      this.mistMesh.instanceMatrix.needsUpdate = true;
      this.mistAlphaAttr.needsUpdate = true;
    } else {
      this.mistMesh.visible = false;
    }
  }

  public dispose(): void {
    this.smokeMesh.geometry.dispose();
    this.smokeMat.dispose();
    this.pebbleMesh.geometry.dispose();
    (this.pebbleMesh.material as THREE.Material).dispose();
    this.sparkMesh.geometry.dispose();
    this.sparkMat.dispose();
    this.mistMesh.geometry.dispose();
    this.mistMat.dispose();
    this.splashPoints.geometry.dispose();
    this.splashMat.dispose();
  }
}
