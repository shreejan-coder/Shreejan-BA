import * as THREE from 'three';
import { CAR_COLOR_OPTIONS } from '../game/career';
import type { GlbCarLibrary } from '../game/glbCarLoader';
import { createGlbRallyCar, createRallyCar, type RallyCarRig } from '../game/models';
import {
  createNepalPlateTextures,
  type NepalPlateTexturePair,
  type ProceduralTextureSet,
} from '../game/textures';
import { NITRO_TIERS } from '../game/nitro';
import type { CarColorId, GlbCarId } from '../game/types';
import type { InterpolatedVehicleSample } from './NetworkInterpolation';
import type { PlayerSpawnPoint, RoomPlayerSnapshot } from './types';

interface RemoteEntity {
  player: RoomPlayerSnapshot;
  rig: RallyCarRig | null;
  nameSprite: THREE.Sprite | null;
  labelKey: string;
  hornUntilMs: number;
  headlightBeams: THREE.Group | null;
  reverseGlowGroup: THREE.Group | null;
  flameGroup: THREE.Group | null;
  flameMat: THREE.MeshBasicMaterial | null;
  platePair: NepalPlateTexturePair | null;
  tintedMaterials: THREE.Material[];
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  wheelSpin: number;
  headlightsOn: boolean;
}

export class RemoteVehicleController {
  private entities = new Map<string, RemoteEntity>();
  private nitroFlameGeo: THREE.BufferGeometry | null = null;
  private headlightBeamGeo: THREE.BufferGeometry | null = null;
  private headlightBeamMat: THREE.MeshBasicMaterial | null = null;
  private reverseLampGeo: THREE.BufferGeometry | null = null;
  private reverseLampMat: THREE.MeshBasicMaterial | null = null;

  constructor(
    private scene: THREE.Scene,
    private textures: ProceduralTextureSet,
    private glbLibrary: GlbCarLibrary,
    private maxAnisotropy: number
  ) {}

  private buildNameSprite(params: {
    displayName: string;
    isHost: boolean;
    connected: boolean;
    distanceMeters: number;
    hornActive: boolean;
  }): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 320, 72);
      ctx.fillStyle = params.connected
        ? 'rgba(12, 14, 20, 0.86)'
        : 'rgba(69, 20, 20, 0.85)';
      ctx.strokeStyle = params.hornActive
        ? '#38bdf8'
        : params.isHost
          ? '#f59e0b'
          : params.connected
            ? 'rgba(250, 204, 21, 0.78)'
            : 'rgba(248, 113, 113, 0.8)';
      ctx.lineWidth = params.hornActive ? 4 : 2.5;
      ctx.beginPath();
      ctx.roundRect(10, 10, 300, 50, 12);
      ctx.fill();
      ctx.stroke();

      const prefix = params.hornActive ? '♪ ' : params.isHost ? '★ ' : '';
      const suffix = params.connected
        ? params.distanceMeters >= 15
          ? ` · ${Math.round(params.distanceMeters)}m`
          : ''
        : ' (RECON)';
      const text = `${prefix}${params.displayName.slice(0, 14)}${suffix}`;

      ctx.fillStyle = params.connected ? '#f8fafc' : '#fecaca';
      ctx.font = '700 22px Futura, "Avenir Next", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 160, 36);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(3.2, 0.72, 1);
    sprite.position.set(0, 2.38, 0);
    return sprite;
  }

  private tintGlbPaint(
    root: THREE.Object3D,
    colorId: CarColorId
  ): THREE.Material[] {
    const colorOption = CAR_COLOR_OPTIONS.find((c) => c.id === colorId);
    if (!colorOption || colorId === 'crimson') return [];
    const tintColor = new THREE.Color(colorOption.primaryHex);
    const clonedBySource = new Map<THREE.Material, THREE.Material>();
    const created: THREE.Material[] = [];

    const isExcludedMaterial = (matName: string, meshName: string): boolean => {
      const m = matName.toLowerCase();
      const o = meshName.toLowerCase();
      const combined = `${m} ${o}`;
      return (
        combined.includes('glass') ||
        combined.includes('window') ||
        combined.includes('windshield') ||
        combined.includes('bright') ||
        combined.includes('tail') ||
        combined.includes('brake') ||
        combined.includes('tire') ||
        combined.includes('tyre') ||
        combined.includes('wheel') ||
        combined.includes('rubber') ||
        combined.includes('rim') ||
        combined.includes('chrome') ||
        combined.includes('interior') ||
        combined.includes('seat') ||
        combined.includes('plate') ||
        combined.includes('lamp') ||
        combined.includes('light')
      );
    };

    const getOrCloneTinted = (
      mat: THREE.Material,
      meshName: string
    ): THREE.Material => {
      const existing = clonedBySource.get(mat);
      if (existing) return existing;

      if (
        !(mat instanceof THREE.MeshStandardMaterial) &&
        !(mat instanceof THREE.MeshPhysicalMaterial)
      ) {
        return mat;
      }

      const matName = (mat.name || '').toLowerCase();
      if (isExcludedMaterial(matName, meshName)) {
        return mat;
      }

      const explicitPaintName =
        matName.includes('paint') ||
        matName.includes('body') ||
        matName.includes('primary') ||
        matName.includes('coat');

      if (!mat.map) {
        if (!explicitPaintName) return mat;
        const cloned = mat.clone();
        cloned.color.copy(tintColor);
        clonedBySource.set(mat, cloned);
        created.push(cloned);
        return cloned;
      }

      // GLB models in public/models/cars share a baked UV map ('Texture' or 'Body').
      // Repaint only chromatic paint texels in linear space while keeping dark tires,
      // grilles, trim, and neutral metallic rims untouched.
      const isPaintAtlas =
        explicitPaintName || matName.includes('texture') || matName === '';
      if (!isPaintAtlas) return mat;

      const cloned = mat.clone();
      cloned.customProgramCacheKey = () => `mp-glb-paint-${colorId}`;
      cloned.onBeforeCompile = (shader) => {
        shader.uniforms.uMpPaintColor = { value: tintColor.clone() };
        shader.fragmentShader = `uniform vec3 uMpPaintColor;\n${shader.fragmentShader}`;
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          {
            float mpMax = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
            float mpMin = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
            float mpSat = (mpMax - mpMin) / max(mpMax, 0.001);
            if (mpMax > 0.12 && mpSat > 0.18) {
              float mpMask = smoothstep(0.18, 0.36, mpSat);
              vec3 mpRepaint = uMpPaintColor * mix(0.58, 1.18, mpMax);
              diffuseColor.rgb = mix(diffuseColor.rgb, mpRepaint, mpMask * 0.94);
            }
          }`
        );
      };
      cloned.needsUpdate = true;
      clonedBySource.set(mat, cloned);
      created.push(cloned);
      return cloned;
    };

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => getOrCloneTinted(m, obj.name));
      } else if (obj.material) {
        obj.material = getOrCloneTinted(obj.material, obj.name);
      }
    });

    return created;
  }

  private buildCarRig(
    carId: GlbCarId,
    colorId: CarColorId,
    plateCode: string
  ): {
    rig: RallyCarRig;
    platePair: NepalPlateTexturePair;
    tintedMaterials: THREE.Material[];
  } {
    const platePair = createNepalPlateTextures(plateCode, this.maxAnisotropy);
    const glbEntry = this.glbLibrary.getTemplate(carId);
    if (glbEntry) {
      const rig = createGlbRallyCar(
        this.textures,
        glbEntry.template,
        glbEntry.scaledWidthX,
        glbEntry.scaledLengthZ,
        glbEntry.plateAnchors,
        platePair
      );
      const tintedMaterials = this.tintGlbPaint(rig.bodyGroup, colorId);
      return { rig, platePair, tintedMaterials };
    }
    const rig = createRallyCar(
      this.textures,
      null,
      colorId,
      'hatchback',
      platePair
    );
    return { rig, platePair, tintedMaterials: [] };
  }

  private attachVisuals(entity: RemoteEntity): void {
    const { rig, platePair, tintedMaterials } = this.buildCarRig(
      entity.player.customization.carId,
      entity.player.customization.colorId,
      entity.player.customization.plateCode
    );
    entity.rig = rig;
    entity.platePair = platePair;
    entity.tintedMaterials = tintedMaterials;

    const labelKey = `${entity.player.displayName}|${entity.player.isHost}|${entity.player.connected}|0|0`;
    entity.labelKey = labelKey;
    const sprite = this.buildNameSprite({
      displayName: entity.player.displayName,
      isHost: entity.player.isHost,
      connected: entity.player.connected,
      distanceMeters: 0,
      hornActive: false,
    });
    entity.nameSprite = sprite;
    rig.group.add(sprite);

    // Nitro flames
    if (!this.nitroFlameGeo) {
      this.nitroFlameGeo = new THREE.ConeGeometry(0.11, 0.72, 8);
      this.nitroFlameGeo.rotateX(Math.PI / 2);
      this.nitroFlameGeo.translate(0, 0, 0.36);
    }
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x00d4ff,
      transparent: true,
      opacity: 0.9,
    });
    const flameGroup = new THREE.Group();
    flameGroup.visible = false;
    for (const sideX of [-0.38, 0.38]) {
      const cone = new THREE.Mesh(this.nitroFlameGeo, flameMat);
      cone.position.set(sideX, 0.29, 2.02);
      flameGroup.add(cone);
    }
    rig.bodyGroup.add(flameGroup);
    entity.flameGroup = flameGroup;
    entity.flameMat = flameMat;

    // Headlight forward volumetric glow cones (mesh-based, zero extra PointLight cost)
    if (!this.headlightBeamGeo) {
      this.headlightBeamGeo = new THREE.ConeGeometry(0.95, 7.2, 12, 1, true);
      this.headlightBeamGeo.rotateX(Math.PI / 2);
      this.headlightBeamGeo.translate(0, 0, -3.6);
    }
    if (!this.headlightBeamMat) {
      this.headlightBeamMat = new THREE.MeshBasicMaterial({
        color: 0xfff5d6,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
    }
    const headlightBeams = new THREE.Group();
    headlightBeams.visible = false;
    for (const sideX of [-0.62, 0.62]) {
      const beam = new THREE.Mesh(this.headlightBeamGeo, this.headlightBeamMat);
      beam.position.set(sideX, 0.56, -2.02);
      headlightBeams.add(beam);
    }
    rig.bodyGroup.add(headlightBeams);
    entity.headlightBeams = headlightBeams;

    // Reverse light glow quads
    if (!this.reverseLampGeo) {
      this.reverseLampGeo = new THREE.PlaneGeometry(0.24, 0.11);
    }
    if (!this.reverseLampMat) {
      this.reverseLampMat = new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      });
    }
    const reverseGlowGroup = new THREE.Group();
    reverseGlowGroup.visible = false;
    for (const sideX of [-0.52, 0.52]) {
      const lamp = new THREE.Mesh(this.reverseLampGeo, this.reverseLampMat);
      lamp.position.set(sideX, 0.68, 2.04);
      reverseGlowGroup.add(lamp);
    }
    rig.bodyGroup.add(reverseGlowGroup);
    entity.reverseGlowGroup = reverseGlowGroup;

    rig.group.position.set(entity.x, entity.y, entity.z);
    rig.group.rotation.y = entity.yaw;
    this.scene.add(rig.group);
  }

  private disposeEntityVisuals(entity: RemoteEntity): void {
    if (entity.rig) {
      this.scene.remove(entity.rig.group);
      entity.rig = null;
    }
    if (entity.nameSprite) {
      entity.nameSprite.material.map?.dispose();
      entity.nameSprite.material.dispose();
      entity.nameSprite = null;
    }
    if (entity.flameMat) {
      entity.flameMat.dispose();
      entity.flameMat = null;
    }
    if (entity.platePair) {
      entity.platePair.dispose();
      entity.platePair = null;
    }
    for (const mat of entity.tintedMaterials) {
      mat.dispose();
    }
    entity.tintedMaterials = [];
    entity.flameGroup = null;
    entity.headlightBeams = null;
    entity.reverseGlowGroup = null;
  }

  public syncRoster(
    players: readonly RoomPlayerSnapshot[],
    localPlayerId: string | null,
    spawns: Readonly<Record<string, PlayerSpawnPoint>>
  ): void {
    const keep = new Set<string>();
    for (const p of players) {
      if (p.playerId === localPlayerId) continue;
      keep.add(p.playerId);

      const existing = this.entities.get(p.playerId);
      if (!existing) {
        const sp = spawns[p.playerId];
        const entity: RemoteEntity = {
          player: p,
          rig: null,
          nameSprite: null,
          labelKey: '',
          hornUntilMs: 0,
          headlightBeams: null,
          reverseGlowGroup: null,
          flameGroup: null,
          flameMat: null,
          platePair: null,
          tintedMaterials: [],
          x: sp?.x ?? 0,
          y: sp?.y ?? 0,
          z: sp?.z ?? 0,
          yaw: sp?.yaw ?? 0,
          pitch: 0,
          roll: 0,
          speed: 0,
          wheelSpin: 0,
          headlightsOn: false,
        };
        this.attachVisuals(entity);
        this.entities.set(p.playerId, entity);
      } else {
        const custChanged =
          existing.player.customization.carId !== p.customization.carId ||
          existing.player.customization.colorId !== p.customization.colorId ||
          existing.player.customization.plateCode !== p.customization.plateCode;
        existing.player = p;
        if (custChanged) {
          this.disposeEntityVisuals(existing);
          this.attachVisuals(existing);
        }
      }
    }

    for (const [id, ent] of this.entities.entries()) {
      if (!keep.has(id)) {
        this.disposeEntityVisuals(ent);
        this.entities.delete(id);
      }
    }
  }

  public rebuildForCarId(carId: GlbCarId): void {
    for (const ent of this.entities.values()) {
      if (ent.player.customization.carId !== carId) continue;
      this.disposeEntityVisuals(ent);
      this.attachVisuals(ent);
    }
  }

  public triggerHorn(playerId: string, active: boolean): void {
    const ent = this.entities.get(playerId);
    if (!ent) return;
    ent.hornUntilMs = active ? Date.now() + 900 : 0;
  }

  public setHeadlights(playerId: string, on: boolean): void {
    const ent = this.entities.get(playerId);
    if (!ent) return;
    ent.headlightsOn = on;
  }

  public update(params: {
    dtSec: number;
    localCarX: number;
    localCarY: number;
    localCarZ: number;
    visible: boolean;
    nightFactor: number;
    samplePlayer: (playerId: string) => InterpolatedVehicleSample | null;
  }): void {
    const nowMs = Date.now();
    for (const ent of this.entities.values()) {
      if (!ent.rig) continue;
      const shouldShow =
        params.visible && ent.player.raceStatus !== 'retired';
      ent.rig.group.visible = shouldShow;
      if (!shouldShow) continue;

      const sampled = params.samplePlayer(ent.player.playerId);
      if (sampled) {
        ent.x = sampled.x;
        ent.y = sampled.y;
        ent.z = sampled.z;
        ent.yaw = sampled.yaw;
        ent.pitch = sampled.pitch;
        ent.roll = sampled.roll;
        ent.speed = sampled.speed;
        ent.headlightsOn = sampled.headlightsOn;
      }

      ent.wheelSpin += (ent.speed / 0.34) * params.dtSec;
      ent.rig.group.position.set(ent.x, ent.y, ent.z);
      ent.rig.group.rotation.y = ent.yaw;
      ent.rig.bodyGroup.rotation.x = ent.pitch;
      ent.rig.bodyGroup.rotation.z = ent.roll;
      ent.rig.frontLeftSteer.rotation.y = sampled?.steerAngle ?? 0;
      ent.rig.frontRightSteer.rotation.y = sampled?.steerAngle ?? 0;
      for (const wg of ent.rig.wheelSpinGroups) {
        wg.rotation.x = ent.wheelSpin;
      }

      // Brake & reverse lights
      const braking = Boolean(sampled?.braking);
      if (ent.rig.brakeLightMats) {
        for (const m of ent.rig.brakeLightMats) {
          m.emissiveIntensity = braking ? 2.6 : 0.45;
        }
      }
      if (ent.rig.brakeGlowGroup) {
        ent.rig.brakeGlowGroup.visible = braking;
      }
      if (ent.reverseGlowGroup) {
        ent.reverseGlowGroup.visible = Boolean(sampled?.reversing);
      }

      // Headlights
      const lightsActive = ent.headlightsOn || params.nightFactor > 0.35;
      if (ent.rig.headlightMats) {
        for (const m of ent.rig.headlightMats) {
          m.emissiveIntensity = ent.headlightsOn
            ? 2.8
            : params.nightFactor > 0.35
              ? 1.5
              : 0.25;
        }
      }
      if (ent.headlightBeams) {
        ent.headlightBeams.visible = lightsActive && ent.headlightsOn;
      }

      // Nitro flames
      if (ent.flameGroup && ent.flameMat) {
        const firing = Boolean(sampled?.nitroActive && ent.player.connected);
        ent.flameGroup.visible = firing;
        if (firing && sampled) {
          ent.flameMat.color.setHex(NITRO_TIERS[sampled.nitroStage].colorHex);
          const flicker = 0.85 + Math.random() * 0.45 + (sampled.nitroStage - 1) * 0.2;
          for (const c of ent.flameGroup.children) {
            c.scale.set(1, 1, flicker);
          }
        }
      }

      // Distance-scaled nametag + LOD culling beyond 280m
      const dist = Math.hypot(
        ent.x - params.localCarX,
        ent.y - params.localCarY,
        ent.z - params.localCarZ
      );
      if (ent.nameSprite) {
        if (dist > 280) {
          ent.nameSprite.visible = false;
        } else {
          ent.nameSprite.visible = true;
          const distBucket = Math.round(dist / 10) * 10;
          const hornActive = nowMs < ent.hornUntilMs ? 1 : 0;
          const nextKey = `${ent.player.displayName}|${ent.player.isHost}|${ent.player.connected}|${distBucket}|${hornActive}`;
          if (nextKey !== ent.labelKey) {
            ent.labelKey = nextKey;
            ent.rig.group.remove(ent.nameSprite);
            ent.nameSprite.material.map?.dispose();
            ent.nameSprite.material.dispose();
            ent.nameSprite = this.buildNameSprite({
              displayName: ent.player.displayName,
              isHost: ent.player.isHost,
              connected: ent.player.connected,
              distanceMeters: dist,
              hornActive: hornActive === 1,
            });
            ent.rig.group.add(ent.nameSprite);
          }
          const scaleFactor = Math.max(1, Math.min(2.4, 1 + dist / 95));
          ent.nameSprite.scale.set(3.2 * scaleFactor, 0.72 * scaleFactor, 1);
        }
      }
    }
  }

  public getRemotePositions(): {
    playerId: string;
    displayName: string;
    x: number;
    y: number;
    z: number;
    speed: number;
    isHost: boolean;
  }[] {
    const out: {
      playerId: string;
      displayName: string;
      x: number;
      y: number;
      z: number;
      speed: number;
      isHost: boolean;
    }[] = [];
    for (const ent of this.entities.values()) {
      out.push({
        playerId: ent.player.playerId,
        displayName: ent.player.displayName,
        x: ent.x,
        y: ent.y,
        z: ent.z,
        speed: ent.speed,
        isHost: ent.player.isHost,
      });
    }
    return out;
  }

  public clear(): void {
    for (const ent of this.entities.values()) {
      this.disposeEntityVisuals(ent);
    }
    this.entities.clear();
  }

  public dispose(): void {
    this.clear();
    this.nitroFlameGeo?.dispose();
    this.nitroFlameGeo = null;
    this.headlightBeamGeo?.dispose();
    this.headlightBeamGeo = null;
    this.headlightBeamMat?.dispose();
    this.headlightBeamMat = null;
    this.reverseLampGeo?.dispose();
    this.reverseLampGeo = null;
    this.reverseLampMat?.dispose();
    this.reverseLampMat = null;
  }
}
