import * as THREE from 'three';
import type { SurfaceType } from './types';

export interface SkidSampleInput {
  vehicleId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  slipAngle: number;
  brake: number;
  handbrake: number;
  grounded: boolean;
  surface: SurfaceType;
  isSnowWeather: boolean;
  isWetWeather: boolean;
  halfTrackWidth?: number;
  rearAxleOffset?: number;
}

export interface SkidVisualStyle {
  intensity: number; // 0..1
  colorHex: number;
  width: number;
  surfaceKey: string;
}

/**
 * Pure helper determining whether a vehicle leaves continuous tire tracks and
 * what surface-matched color/opacity/width to use.
 */
export function computeSkidIntensity(input: {
  speed: number;
  slipAngle: number;
  brake: number;
  handbrake: number;
  grounded: boolean;
  surface: SurfaceType;
  isSnowWeather: boolean;
  isWetWeather: boolean;
}): SkidVisualStyle {
  if (!input.grounded || input.speed < 3.0) {
    return { intensity: 0, colorHex: 0x16181c, width: 0.34, surfaceKey: 'none' };
  }

  const absSlip = Math.abs(input.slipAngle);
  const isGravel = input.surface === 'gravel' || input.surface === 'mud';
  const isSnow = input.isSnowWeather;
  const isWet = input.isWetWeather || input.surface === 'wet_pavement';

  const slipTerm = Math.max(0, Math.min(1, (absSlip - 0.12) / 0.42));
  const brakeTerm = Math.max(0, Math.min(1, (input.brake - 0.38) / 0.55));
  const handbrakeTerm = Math.max(0, Math.min(1, (input.handbrake - 0.2) / 0.5));
  const speedScale = Math.max(0, Math.min(1, (input.speed - 3.0) / 14.0));

  let rawIntensity = Math.max(slipTerm, brakeTerm * 0.85, handbrakeTerm * 0.95);
  if (isGravel) {
    rawIntensity = Math.max(rawIntensity, 0.36 * speedScale);
    return {
      intensity: Math.min(0.68, rawIntensity * 0.72),
      colorHex: input.surface === 'mud' ? 0x453220 : 0x624a31,
      width: 0.38,
      surfaceKey: isSnow ? 'snow' : input.surface,
    };
  }

  if (isSnow) {
    rawIntensity = Math.max(rawIntensity, 0.42 * speedScale);
    return {
      intensity: Math.min(0.62, rawIntensity * 0.65),
      colorHex: 0x8698ac,
      width: 0.40,
      surfaceKey: 'snow',
    };
  }

  if (rawIntensity <= 0.04) {
    return { intensity: 0, colorHex: 0x16181c, width: 0.32, surfaceKey: isWet ? 'wet' : 'dry' };
  }

  return {
    intensity: Math.min(0.76, rawIntensity * (isWet ? 0.56 : 0.76)),
    colorHex: isWet ? 0x243140 : 0x15171b,
    width: 0.34,
    surfaceKey: isWet ? 'wet' : 'dry',
  };
}

interface WheelAnchor {
  hasPrev: boolean;
  px: number;
  py: number;
  pz: number;
  lx: number;
  ly: number;
  lz: number;
  rx: number;
  ry: number;
  rz: number;
  surfaceKey: string;
}

interface VehicleSkidState {
  left: WheelAnchor;
  right: WheelAnchor;
  lastSeenSec: number;
}

const DEFAULT_HALF_TRACK = 0.81;
const DEFAULT_REAR_OFFSET = 1.18;
const MIN_SEG_DIST = 0.55;
const MAX_SEG_DIST = 7.5;
const ROAD_OFFSET_Y = 0.048;

function makeEmptyAnchor(): WheelAnchor {
  return {
    hasPrev: false,
    px: 0,
    py: 0,
    pz: 0,
    lx: 0,
    ly: 0,
    lz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    surfaceKey: 'none',
  };
}

/**
 * Pooled continuous curved ribbon skid-mark decal renderer.
 * Connects consecutive left/right rear tire contact positions into smooth quads
 * with zero per-frame allocations, age-based opacity fade, surface-matched tinting,
 * and automatic strip breaks across teleports/airtime/surface changes.
 * Supports local generation for remote multiplayer cars with zero network payload.
 */
export class SkidDecalRibbonSystem {
  public readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly maxSegments: number;
  private activeSegmentLimit: number;
  private cursor = 0;

  private readonly posArray: Float32Array;
  private readonly colorArray: Float32Array;
  private readonly alphaArray: Float32Array;
  private readonly uvArray: Float32Array;
  private readonly bornArray: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colorAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;
  private readonly uvAttr: THREE.BufferAttribute;
  private readonly bornAttr: THREE.BufferAttribute;

  private readonly vehicles = new Map<string, VehicleSkidState>();
  private readonly tmpColor = new THREE.Color();
  private elapsedSec = 0;
  private dirty = false;

  constructor(maxSegments = 640) {
    this.maxSegments = Math.max(80, Math.floor(maxSegments));
    this.activeSegmentLimit = this.maxSegments;

    // 4 vertices & 6 indices per ribbon segment
    const vertCount = this.maxSegments * 4;
    const indexCount = this.maxSegments * 6;
    this.posArray = new Float32Array(vertCount * 3);
    this.colorArray = new Float32Array(vertCount * 3);
    this.alphaArray = new Float32Array(vertCount);
    this.uvArray = new Float32Array(vertCount * 2);
    this.bornArray = new Float32Array(vertCount);

    const indices = new Uint32Array(indexCount);
    for (let i = 0; i < this.maxSegments; i++) {
      const v = i * 4;
      const o = i * 6;
      indices[o] = v;
      indices[o + 1] = v + 1;
      indices[o + 2] = v + 2;
      indices[o + 3] = v + 2;
      indices[o + 4] = v + 1;
      indices[o + 5] = v + 3;
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.posArray, 3);
    this.colorAttr = new THREE.BufferAttribute(this.colorArray, 3);
    this.alphaAttr = new THREE.BufferAttribute(this.alphaArray, 1);
    this.uvAttr = new THREE.BufferAttribute(this.uvArray, 2);
    this.bornAttr = new THREE.BufferAttribute(this.bornArray, 1);

    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.uvAttr.setUsage(THREE.DynamicDrawUsage);
    this.bornAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('aColor', this.colorAttr);
    this.geometry.setAttribute('aAlpha', this.alphaAttr);
    this.geometry.setAttribute('uv', this.uvAttr);
    this.geometry.setAttribute('aBorn', this.bornAttr);
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFadeLife: { value: 26.0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aAlpha;
        attribute float aBorn;
        varying vec3 vColor;
        varying float vAlpha;
        varying vec2 vUv;
        varying float vBorn;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vUv = uv;
          vBorn = aBorn;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uFadeLife;
        varying vec3 vColor;
        varying float vAlpha;
        varying vec2 vUv;
        varying float vBorn;
        void main() {
          if (vAlpha <= 0.004) discard;
          float age = uTime - vBorn;
          if (age < 0.0 || age > uFadeLife) discard;
          float lifeFade = 1.0 - smoothstep(uFadeLife * 0.52, uFadeLife, age);

          // Soft twin-grooved tire tread cross-section across width (vUv.x: 0..1)
          float edgeMask = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          float grooveA = 1.0 - smoothstep(0.03, 0.08, abs(vUv.x - 0.34)) * 0.42;
          float grooveB = 1.0 - smoothstep(0.03, 0.08, abs(vUv.x - 0.66)) * 0.42;
          float tread = edgeMask * grooveA * grooveB;

          float alpha = vAlpha * lifeFade * tread;
          if (alpha <= 0.004) discard;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'Dynamic_Skid_Ribbons';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;

    this.reset();
  }

  public setSegmentLimit(tireMarkLimit: number): void {
    // Allow generous continuous ribbon segments derived from graphics preset limit
    this.activeSegmentLimit = Math.max(
      80,
      Math.min(this.maxSegments, Math.round(tireMarkLimit * 1.45))
    );
    if (this.cursor >= this.activeSegmentLimit) {
      this.cursor = 0;
    }
  }

  public setVisible(visible: boolean): void {
    this.mesh.visible = visible;
  }

  public reset(): void {
    this.cursor = 0;
    this.vehicles.clear();
    this.alphaArray.fill(0);
    this.posArray.fill(0);
    this.bornArray.fill(-999);
    this.alphaAttr.needsUpdate = true;
    this.posAttr.needsUpdate = true;
    this.bornAttr.needsUpdate = true;
    this.dirty = false;
  }

  public update(dt: number): void {
    this.elapsedSec += dt;
    this.material.uniforms.uTime.value = this.elapsedSec;
    if (this.dirty) {
      this.posAttr.needsUpdate = true;
      this.colorAttr.needsUpdate = true;
      this.alphaAttr.needsUpdate = true;
      this.uvAttr.needsUpdate = true;
      this.bornAttr.needsUpdate = true;
      this.dirty = false;
    }
  }

  public breakVehicleTrail(vehicleId: string): void {
    const state = this.vehicles.get(vehicleId);
    if (state) {
      state.left.hasPrev = false;
      state.right.hasPrev = false;
    }
  }

  public sampleVehicle(input: SkidSampleInput): void {
    let state = this.vehicles.get(input.vehicleId);
    if (!state) {
      state = {
        left: makeEmptyAnchor(),
        right: makeEmptyAnchor(),
        lastSeenSec: this.elapsedSec,
      };
      this.vehicles.set(input.vehicleId, state);
    }
    state.lastSeenSec = this.elapsedSec;

    const style = computeSkidIntensity(input);
    if (style.intensity <= 0.02) {
      state.left.hasPrev = false;
      state.right.hasPrev = false;
      return;
    }

    const halfTrack = input.halfTrackWidth ?? DEFAULT_HALF_TRACK;
    const rearOffset = input.rearAxleOffset ?? DEFAULT_REAR_OFFSET;

    const cosY = Math.cos(input.yaw);
    const sinY = Math.sin(input.yaw);
    // Vehicle local +X right, -Z forward (matches RallyEngine coordinate convention)
    const rightX = cosY;
    const rightZ = -sinY;
    const fwdX = -sinY;
    const fwdZ = -cosY;

    // Slight banking height adjustment for left & right wheels
    const sinRoll = Math.sin(input.roll);
    const sinPitch = Math.sin(input.pitch);
    const rearBaseY = input.y + ROAD_OFFSET_Y - sinPitch * rearOffset;

    const leftX = input.x - rightX * halfTrack - fwdX * rearOffset;
    const leftY = rearBaseY - sinRoll * halfTrack;
    const leftZ = input.z - rightZ * halfTrack - fwdZ * rearOffset;

    const rightWX = input.x + rightX * halfTrack - fwdX * rearOffset;
    const rightWY = rearBaseY + sinRoll * halfTrack;
    const rightWZ = input.z + rightZ * halfTrack - fwdZ * rearOffset;

    // Side vector perpendicular to ribbon direction (aligned slightly to vehicle roll)
    const halfW = style.width * 0.5;
    const sx = rightX * halfW;
    const sy = sinRoll * halfW;
    const sz = rightZ * halfW;

    this.tmpColor.setHex(style.colorHex);

    this.advanceWheel(state.left, leftX, leftY, leftZ, sx, sy, sz, style, this.tmpColor);
    this.advanceWheel(state.right, rightWX, rightWY, rightWZ, sx, sy, sz, style, this.tmpColor);
  }

  private advanceWheel(
    anchor: WheelAnchor,
    wx: number,
    wy: number,
    wz: number,
    sx: number,
    sy: number,
    sz: number,
    style: SkidVisualStyle,
    color: THREE.Color
  ): void {
    if (
      !anchor.hasPrev ||
      anchor.surfaceKey !== style.surfaceKey
    ) {
      anchor.hasPrev = true;
      anchor.px = wx;
      anchor.py = wy;
      anchor.pz = wz;
      anchor.lx = wx - sx;
      anchor.ly = wy - sy;
      anchor.lz = wz - sz;
      anchor.rx = wx + sx;
      anchor.ry = wy + sy;
      anchor.rz = wz + sz;
      anchor.surfaceKey = style.surfaceKey;
      return;
    }

    const dx = wx - anchor.px;
    const dy = wy - anchor.py;
    const dz = wz - anchor.pz;
    const dist = Math.hypot(dx, dy, dz);

    if (dist < MIN_SEG_DIST) return;
    if (dist > MAX_SEG_DIST) {
      // Teleport / respawn gap: start a fresh continuous ribbon
      anchor.px = wx;
      anchor.py = wy;
      anchor.pz = wz;
      anchor.lx = wx - sx;
      anchor.ly = wy - sy;
      anchor.lz = wz - sz;
      anchor.rx = wx + sx;
      anchor.ry = wy + sy;
      anchor.rz = wz + sz;
      return;
    }

    const nlx = wx - sx;
    const nly = wy - sy;
    const nlz = wz - sz;
    const nrx = wx + sx;
    const nry = wy + sy;
    const nrz = wz + sz;

    const segIdx = this.cursor % this.activeSegmentLimit;
    this.cursor = (this.cursor + 1) % this.activeSegmentLimit;
    const vBase = segIdx * 4;

    // Quad vertices: [prevLeft, prevRight, nextLeft, nextRight]
    const p = this.posArray;
    const o0 = vBase * 3;
    p[o0] = anchor.lx;
    p[o0 + 1] = anchor.ly;
    p[o0 + 2] = anchor.lz;

    p[o0 + 3] = anchor.rx;
    p[o0 + 4] = anchor.ry;
    p[o0 + 5] = anchor.rz;

    p[o0 + 6] = nlx;
    p[o0 + 7] = nly;
    p[o0 + 8] = nlz;

    p[o0 + 9] = nrx;
    p[o0 + 10] = nry;
    p[o0 + 11] = nrz;

    const col = this.colorArray;
    for (let k = 0; k < 4; k++) {
      const ck = o0 + k * 3;
      col[ck] = color.r;
      col[ck + 1] = color.g;
      col[ck + 2] = color.b;
    }

    const a = this.alphaArray;
    a[vBase] = style.intensity;
    a[vBase + 1] = style.intensity;
    a[vBase + 2] = style.intensity;
    a[vBase + 3] = style.intensity;

    const u = this.uvArray;
    const uv0 = vBase * 2;
    u[uv0] = 0;
    u[uv0 + 1] = 0;
    u[uv0 + 2] = 1;
    u[uv0 + 3] = 0;
    u[uv0 + 4] = 0;
    u[uv0 + 5] = 1;
    u[uv0 + 6] = 1;
    u[uv0 + 7] = 1;

    const b = this.bornArray;
    b[vBase] = this.elapsedSec;
    b[vBase + 1] = this.elapsedSec;
    b[vBase + 2] = this.elapsedSec;
    b[vBase + 3] = this.elapsedSec;

    anchor.px = wx;
    anchor.py = wy;
    anchor.pz = wz;
    anchor.lx = nlx;
    anchor.ly = nly;
    anchor.lz = nlz;
    anchor.rx = nrx;
    anchor.ry = nry;
    anchor.rz = nrz;
    this.dirty = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
