import * as THREE from 'three';
import { getRegionalWeights } from './terrainHeight';
import type { QualityTier } from './graphicsSettings';

export interface SakuraZone {
  x: number;
  z: number;
  radius: number;
  label: string;
}

/**
 * Curated scenic cherry blossom zones across non-desert Himalayan routes:
 * - Katunje village entrance
 * - Scenic Ridge Road hairpin switchback
 * - Temple / viewpoint surroundings
 * - After the Rain forest curve
 */
export const CURATED_SAKURA_ZONES: SakuraZone[] = [
  // Ridge Road / Katunje village entrance & start gantry area
  { x: -2175, z: 1120, radius: 92, label: 'Katunje Entrance' },
  // Dandagaun upper pagoda temple & chautara bend
  { x: -1605, z: 1042, radius: 84, label: 'Dandagaun Temple' },
  // Ridge Road upper hairpin switchback & pagoda landmark
  { x: -1018, z: 865, radius: 145, label: 'Hairpin Blossom Bend' },
  // Ridge Road lower pagoda viewpoint
  { x: -155, z: 1106, radius: 80, label: 'Ridge Viewpoint' },
  // After the Rain monastery bend
  { x: 1780, z: -370, radius: 112, label: 'Rain Temple Bend' },
];

export function getSakuraInfluenceAt(x: number, z: number): number {
  let maxInf = 0;
  for (let i = 0; i < CURATED_SAKURA_ZONES.length; i++) {
    const zInfo = CURATED_SAKURA_ZONES[i];
    const d = Math.hypot(x - zInfo.x, z - zInfo.z);
    if (d < zInfo.radius) {
      const t = 1 - d / zInfo.radius;
      const smooth = t * t * (3 - 2 * t);
      if (smooth > maxInf) maxInf = smooth;
    }
  }
  return maxInf;
}

interface LeafParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  swayPhase: number;
  scale: number;
  isPetal: boolean;
}

const MAX_PARTICLES = 180;

/**
 * Pooled falling pink sakura petals (near curated cherry blossom areas)
 * and occasional drifting green leaves (in lush forest stretches).
 * Visual-only: zero collision or physics impact.
 */
export class FoliageParticleSystem {
  public readonly mesh: THREE.InstancedMesh;
  private geo: THREE.PlaneGeometry;
  private mat: THREE.MeshBasicMaterial;
  private particles: LeafParticle[] = [];
  private activeCap = 90;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  private static readonly PETAL_COLORS = [0xfbb6cd, 0xf89ebe, 0xfdd1df, 0xf58db2];
  private static readonly LEAF_COLORS = [0x649142, 0x537d38, 0x78a34d, 0x466d32];

  constructor() {
    // Small delicate flat matte petal/leaf quad (no glossy decals, no white dots)
    this.geo = new THREE.PlaneGeometry(0.11, 0.065);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, MAX_PARTICLES);
    this.mesh.name = 'Falling_Petals_And_Leaves';
    this.mesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: -1,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 1,
        vry: 1,
        vrz: 1,
        swayPhase: i * 1.13,
        scale: 1,
        isPetal: false,
      });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.color.setHex(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public setEffectsQuality(quality: QualityTier): void {
    this.activeCap = quality === 'high' ? 160 : quality === 'medium' ? 84 : 28;
    this.mesh.count = this.activeCap;
  }

  public setVisible(visible: boolean): void {
    this.mesh.visible = visible;
  }

  public update(
    dt: number,
    elapsed: number,
    focusX: number,
    focusY: number,
    focusZ: number
  ): void {
    if (!this.mesh.visible || this.activeCap <= 0) return;

    const reg = getRegionalWeights(focusX, focusZ);
    if (reg.mustang > 0.62) {
      // No petals or green forest leaves in dry Mustang desert canyon
      this.mesh.count = 0;
      return;
    }

    const sakuraInf = getSakuraInfluenceAt(focusX, focusZ);
    const petalChance = sakuraInf > 0.08 ? Math.min(0.88, 0.35 + sakuraInf * 0.55) : 0.0;
    const spawnDensity = sakuraInf > 0.08 ? 1.0 : 0.32; // subtle occasional leaves in forests, richer in sakura areas
    const desiredCount = Math.max(8, Math.floor(this.activeCap * spawnDensity));
    this.mesh.count = desiredCount;

    const spanXZ = 36;
    const heightSpan = 16;

    for (let i = 0; i < desiredCount; i++) {
      const p = this.particles[i];
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(elapsed * 1.15 + p.swayPhase) * 0.85) * dt;
      p.z += (p.vz + Math.cos(elapsed * 0.92 + p.swayPhase * 1.3) * 0.65) * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;

      const outOfRange =
        p.y < focusY - 1.5 ||
        p.y > focusY + heightSpan + 4 ||
        Math.abs(p.x - focusX) > spanXZ ||
        Math.abs(p.z - focusZ) > spanXZ;

      if (outOfRange) {
        const isPetal = Math.random() < petalChance;
        p.isPetal = isPetal;
        p.x = focusX + (Math.random() - 0.5) * spanXZ * 1.85;
        p.z = focusZ + (Math.random() - 0.5) * spanXZ * 1.85;
        p.y = focusY + 4 + Math.random() * heightSpan;
        p.vx = 0.55 + Math.random() * 0.9;
        p.vy = isPetal ? -(0.65 + Math.random() * 0.55) : -(0.95 + Math.random() * 0.75);
        p.vz = -0.35 + Math.random() * 0.7;
        p.rx = Math.random() * Math.PI * 2;
        p.ry = Math.random() * Math.PI * 2;
        p.rz = Math.random() * Math.PI * 2;
        p.vrx = (Math.random() - 0.5) * 2.4;
        p.vry = (Math.random() - 0.5) * 1.8;
        p.vrz = (Math.random() - 0.5) * 2.2;
        p.scale = isPetal ? 0.85 + Math.random() * 0.55 : 1.05 + Math.random() * 0.55;
        const palette = isPetal
          ? FoliageParticleSystem.PETAL_COLORS
          : FoliageParticleSystem.LEAF_COLORS;
        this.mesh.setColorAt(
          i,
          this.color.setHex(palette[Math.floor(Math.random() * palette.length)])
        );
      }

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rx, p.ry, p.rz);
      this.dummy.scale.set(p.scale, p.scale, p.scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
