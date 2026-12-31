/**
 * Lightweight, pooled Three.js visuals for Multiplayer Attack mode.
 *
 * Strictly zero scene allocations or per-frame work when Attack mode is inactive:
 * callers only construct/attach `AttackVisualsManager` inside Attack sessions and
 * dispose it immediately on leave or mode change.
 *
 * Color language:
 * - Cyan (#22d3ee / #38bdf8): pickups, shields, scrambler, pulse, decoy
 * - Amber (#fbbf24 / #f97316): nitro / boost / twin saws
 * - Red (#ef4444 / #dc2626): mines, incoming missiles, danger warnings
 */

import * as THREE from 'three';
import type {
  AttackBoxGroupDef,
  AttackCompactSnapshot,
  AttackPulseEvent,
} from './attackEngine';

interface RingAnim {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  bornAt: number;
  durationSec: number;
  maxRadius: number;
}

function createMysteryBoxTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0c2d42';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 112, 112);

    ctx.strokeStyle = 'rgba(103, 232, 249, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(20, 20, 88, 88);

    ctx.fillStyle = '#67e8f9';
    ctx.font = 'bold 78px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 64, 68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class AttackVisualsManager {
  public readonly group = new THREE.Group();

  private readonly boxMeshes = new Map<string, THREE.Mesh>();
  private readonly boxBaseY = new Map<string, number>();
  private readonly hazardMeshes = new Map<string, THREE.Object3D>();
  private readonly shieldShells = new Map<string, THREE.Mesh>();
  private readonly activeRings: RingAnim[] = [];
  private readonly ringMatPool: THREE.MeshBasicMaterial[] = [];
  private readonly ringMeshPool: THREE.Mesh[] = [];
  private readonly seenEventIds = new Set<string>();

  private readonly boxGeo: THREE.BoxGeometry;
  private readonly boxMat: THREE.MeshStandardMaterial;
  private readonly boxTex: THREE.CanvasTexture;

  private readonly missileGeo: THREE.ConeGeometry;
  private readonly missileMat: THREE.MeshStandardMaterial;
  private readonly sawGeo: THREE.CylinderGeometry;
  private readonly sawMat: THREE.MeshStandardMaterial;
  private readonly mineGeo: THREE.CylinderGeometry;
  private readonly mineMat: THREE.MeshStandardMaterial;
  private readonly mineLightGeo: THREE.SphereGeometry;
  private readonly mineLightMat: THREE.MeshBasicMaterial;
  private readonly oilGeo: THREE.CircleGeometry;
  private readonly oilMat: THREE.MeshBasicMaterial;
  private readonly decoyGeo: THREE.BoxGeometry;
  private readonly decoyMat: THREE.MeshBasicMaterial;
  private readonly shieldGeo: THREE.SphereGeometry;
  private readonly shieldMat: THREE.MeshBasicMaterial;
  private readonly ringGeo: THREE.RingGeometry;

  private animTimeSec = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.group.name = 'attack_combat_visuals';

    this.boxTex = createMysteryBoxTexture();
    this.boxGeo = new THREE.BoxGeometry(1.45, 1.45, 1.45);
    this.boxMat = new THREE.MeshStandardMaterial({
      map: this.boxTex,
      emissive: new THREE.Color('#0ea5e9'),
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.2,
    });

    this.missileGeo = new THREE.ConeGeometry(0.35, 1.65, 8);
    this.missileGeo.rotateX(-Math.PI / 2);
    this.missileMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: new THREE.Color('#dc2626'),
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });

    this.sawGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.14, 14);
    this.sawMat = new THREE.MeshStandardMaterial({
      color: '#f97316',
      emissive: new THREE.Color('#fb923c'),
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.75,
    });

    this.mineGeo = new THREE.CylinderGeometry(0.68, 0.85, 0.28, 12);
    this.mineMat = new THREE.MeshStandardMaterial({
      color: '#27272a',
      roughness: 0.6,
      metalness: 0.5,
    });
    this.mineLightGeo = new THREE.SphereGeometry(0.18, 8, 8);
    this.mineLightMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });

    this.oilGeo = new THREE.CircleGeometry(2.25, 18);
    this.oilGeo.rotateX(-Math.PI / 2);
    this.oilMat = new THREE.MeshBasicMaterial({
      color: '#0f172a',
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });

    this.decoyGeo = new THREE.BoxGeometry(1.9, 1.25, 4.1);
    this.decoyMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.45,
      wireframe: true,
      depthWrite: false,
    });

    this.shieldGeo = new THREE.SphereGeometry(2.55, 16, 12);
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.ringGeo = new THREE.RingGeometry(0.75, 1.0, 28);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.scene.add(this.group);
  }

  public setBoxGroups(groups: readonly AttackBoxGroupDef[]): void {
    for (const mesh of this.boxMeshes.values()) {
      this.group.remove(mesh);
    }
    this.boxMeshes.clear();
    this.boxBaseY.clear();

    for (const g of groups) {
      for (const b of g.boxes) {
        const mesh = new THREE.Mesh(this.boxGeo, this.boxMat);
        mesh.position.set(b.x, b.y + 1.15, b.z);
        mesh.rotation.y = b.yaw;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        this.group.add(mesh);
        this.boxMeshes.set(b.id, mesh);
        this.boxBaseY.set(b.id, b.y + 1.15);
      }
    }
  }

  public update(
    dtSec: number,
    snapshot: AttackCompactSnapshot | null,
    carPositions: ReadonlyMap<string, { x: number; y: number; z: number }>,
    claimedBoxIds?: ReadonlySet<string>
  ): void {
    this.animTimeSec += Math.min(0.1, Math.max(0, dtSec));

    const boxesDown = snapshot?.boxesDown ?? {};
    const serverT = snapshot?.t ?? this.animTimeSec;

    // 1. Rotate & bob mystery crates; hide claimed/respawning crates
    for (const [id, mesh] of this.boxMeshes) {
      const respawnAt = boxesDown[id];
      const downInFreeRoam = typeof respawnAt === 'number' && respawnAt > serverT;
      const downInRace = claimedBoxIds?.has(id) ?? false;
      const visible = !downInFreeRoam && !downInRace;
      mesh.visible = visible;
      if (visible) {
        mesh.rotation.y += dtSec * 1.45;
        mesh.rotation.x = Math.sin(this.animTimeSec * 1.8 + mesh.position.x * 0.1) * 0.14;
        const baseY = this.boxBaseY.get(id) ?? mesh.position.y;
        mesh.position.y = baseY + Math.sin(this.animTimeSec * 2.6 + mesh.position.z * 0.08) * 0.22;
      }
    }

    // 2. Sync active hazards (missiles, twin saws, mines, oil slicks, decoys)
    const activeIds = new Set<string>();
    if (snapshot) {
      const blinkOn = Math.floor(this.animTimeSec * 6) % 2 === 0;
      for (const h of snapshot.hazards) {
        activeIds.add(h.id);
        let obj = this.hazardMeshes.get(h.id);
        if (!obj) {
          obj = this.createHazardMesh(h.k);
          this.hazardMeshes.set(h.id, obj);
          this.group.add(obj);
        }
        obj.position.set(h.x, h.y + (h.k === 'oil' ? 0.08 : h.k === 'mine' ? 0.14 : 0.75), h.z);
        if (h.k === 'saw') {
          obj.rotation.y += dtSec * 18.0;
        } else {
          obj.rotation.y = h.yaw;
        }
        if (h.k === 'mine') {
          const light = obj.children[0] as THREE.Mesh | undefined;
          if (light) {
            light.visible = blinkOn || h.arm <= serverT;
          }
        }
        if (h.k === 'decoy') {
          obj.visible = true;
          const mat = (obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
          mat.opacity = 0.35 + 0.15 * Math.sin(this.animTimeSec * 10);
        }
      }
    }

    for (const [id, obj] of this.hazardMeshes) {
      if (!activeIds.has(id)) {
        this.group.remove(obj);
        this.hazardMeshes.delete(id);
      }
    }

    // 3. Shield / Steel Skin cyan barrier shells around protected cars
    const activeShieldIds = new Set<string>();
    if (snapshot) {
      for (const [pid, ps] of Object.entries(snapshot.players)) {
        const hasShield = ps.sh > serverT;
        const pos = carPositions.get(pid);
        if (!hasShield || !pos) continue;
        activeShieldIds.add(pid);
        let shell = this.shieldShells.get(pid);
        if (!shell) {
          shell = new THREE.Mesh(this.shieldGeo, this.shieldMat);
          this.shieldShells.set(pid, shell);
          this.group.add(shell);
        }
        shell.position.set(pos.x, pos.y + 0.85, pos.z);
        const s = 0.96 + Math.sin(this.animTimeSec * 6.5) * 0.04;
        shell.scale.set(s, s * 0.72, s * 1.18);
      }
    }
    for (const [pid, shell] of this.shieldShells) {
      if (!activeShieldIds.has(pid)) {
        this.group.remove(shell);
        this.shieldShells.delete(pid);
      }
    }

    // 4. Spawn expanding ring bursts for pulse / shockwave / shatter / hit / decoy intercept
    if (snapshot?.events) {
      for (const ev of snapshot.events) {
        if (this.seenEventIds.has(ev.id)) continue;
        this.seenEventIds.add(ev.id);
        if (this.seenEventIds.size > 160) {
          // FIFO evict oldest half so active events in the current snapshot never replay
          const dropCount = 80;
          let dropped = 0;
          for (const oldId of this.seenEventIds) {
            this.seenEventIds.delete(oldId);
            if (++dropped >= dropCount) break;
          }
        }
        this.spawnRingEvent(ev);
      }
    }

    // 5. Animate & retire rings into reusable pool
    for (let i = this.activeRings.length - 1; i >= 0; i--) {
      const r = this.activeRings[i];
      const age = this.animTimeSec - r.bornAt;
      if (age >= r.durationSec) {
        this.group.remove(r.mesh);
        if (this.ringMatPool.length < 16) {
          this.ringMatPool.push(r.mat);
          this.ringMeshPool.push(r.mesh);
        } else {
          r.mat.dispose();
        }
        this.activeRings.splice(i, 1);
        continue;
      }
      const p = age / r.durationSec;
      const radius = Math.max(0.5, r.maxRadius * (0.2 + 0.8 * p));
      r.mesh.scale.set(radius, radius, 1);
      r.mat.opacity = (1 - p) * 0.8;
    }
  }

  private createHazardMesh(kind: AttackCompactSnapshot['hazards'][number]['k']): THREE.Object3D {
    switch (kind) {
      case 'missile':
        return new THREE.Mesh(this.missileGeo, this.missileMat);
      case 'saw':
        return new THREE.Mesh(this.sawGeo, this.sawMat);
      case 'mine': {
        const g = new THREE.Group();
        const body = new THREE.Mesh(this.mineGeo, this.mineMat);
        const light = new THREE.Mesh(this.mineLightGeo, this.mineLightMat);
        light.position.y = 0.22;
        g.add(light);
        g.add(body);
        return g;
      }
      case 'oil':
        return new THREE.Mesh(this.oilGeo, this.oilMat);
      case 'decoy':
      default:
        return new THREE.Mesh(this.decoyGeo, this.decoyMat);
    }
  }

  private spawnRingEvent(ev: AttackPulseEvent): void {
    let color = '#22d3ee';
    let durationSec = 0.55;
    let maxRadius = Math.max(3, ev.radiusM || 6);
    if (ev.kind === 'hit') {
      color = '#ef4444';
      durationSec = 0.42;
      maxRadius = 4.5;
    } else if (ev.kind === 'shatter') {
      color = '#67e8f9';
      durationSec = 0.45;
      maxRadius = 5.2;
    } else if (ev.kind === 'pickup') {
      color = '#38bdf8';
      durationSec = 0.35;
      maxRadius = 3.2;
    } else if (ev.kind === 'decoy_intercept') {
      color = '#fbbf24';
      durationSec = 0.5;
      maxRadius = 5.5;
    } else if (ev.kind === 'shockwave') {
      color = '#06b6d4';
      durationSec = 0.55;
      maxRadius = Math.max(8, ev.radiusM || 12);
    } else if (ev.kind === 'pulse') {
      color = '#38bdf8';
      durationSec = 0.65;
      maxRadius = Math.max(10, ev.radiusM || 15);
    }

    const mat =
      this.ringMatPool.pop() ??
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    mat.color.set(color);
    mat.opacity = 0.85;
    const mesh = this.ringMeshPool.pop() ?? new THREE.Mesh(this.ringGeo, mat);
    mesh.material = mat;
    mesh.scale.set(1, 1, 1);
    mesh.position.set(ev.x, ev.y + 0.35, ev.z);
    this.group.add(mesh);
    this.activeRings.push({
      mesh,
      mat,
      bornAt: this.animTimeSec,
      durationSec,
      maxRadius,
    });
  }

  public dispose(): void {
    for (const r of this.activeRings) {
      this.group.remove(r.mesh);
      r.mat.dispose();
    }
    for (const mat of this.ringMatPool) {
      mat.dispose();
    }
    this.ringMatPool.length = 0;
    this.ringMeshPool.length = 0;
    this.activeRings.length = 0;
    this.boxMeshes.clear();
    this.boxBaseY.clear();
    this.hazardMeshes.clear();
    this.shieldShells.clear();
    this.seenEventIds.clear();
    this.scene.remove(this.group);

    this.boxGeo.dispose();
    this.boxMat.dispose();
    this.boxTex.dispose();
    this.missileGeo.dispose();
    this.missileMat.dispose();
    this.sawGeo.dispose();
    this.sawMat.dispose();
    this.mineGeo.dispose();
    this.mineMat.dispose();
    this.mineLightGeo.dispose();
    this.mineLightMat.dispose();
    this.oilGeo.dispose();
    this.oilMat.dispose();
    this.decoyGeo.dispose();
    this.decoyMat.dispose();
    this.shieldGeo.dispose();
    this.shieldMat.dispose();
    this.ringGeo.dispose();
  }
}
