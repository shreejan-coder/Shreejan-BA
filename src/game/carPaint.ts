import * as THREE from 'three';
import { CAR_COLOR_OPTIONS } from './career';
import type { CarColorId } from './types';

function isExcludedPaintMaterial(matName: string, meshName: string): boolean {
  const combined = `${matName.toLowerCase()} ${meshName.toLowerCase()}`;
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
}

/**
 * Centralized, reversible flag to disable custom car paint recoloring on mobile
 * devices ONLY. When true:
 * - Mobile UI hides all paint/color pickers with no empty space left behind.
 * - Mobile rendering bypasses all `onBeforeCompile` repaint shader hooks and
 *   uses original embedded GLB / factory materials for local, preview, and
 *   remote vehicles.
 * - Saved player colors in localStorage / Firebase are NEVER deleted or overwritten.
 * - Desktop / PC retains 100% full color customization.
 */
export const DISABLE_CAR_COLOR_CUSTOMIZATION_ON_MOBILE = true;

export function shouldBypassCarColorCustomization(isMobile: boolean): boolean {
  return DISABLE_CAR_COLOR_CUSTOMIZATION_ON_MOBILE && isMobile;
}

export function getEffectiveCarColorId(
  colorId: CarColorId,
  isMobile: boolean
): CarColorId {
  return shouldBypassCarColorCustomization(isMobile) ? 'crimson' : colorId;
}

export interface TintGlbCarPaintOptions {
  isMobile?: boolean;
}

/**
 * Applies a live vehicle paint color tint to a GLB car mesh hierarchy while
 * preserving glass, tires, wheels, rims, chrome, grilles, lights, and plates.
 * `'crimson'` preserves the car's original baked factory paint color.
 * On mobile when `DISABLE_CAR_COLOR_CUSTOMIZATION_ON_MOBILE` is enabled, this
 * function returns immediately without cloning materials or attaching shaders.
 */
export function tintGlbCarPaint(
  root: THREE.Object3D,
  colorId: CarColorId,
  options?: TintGlbCarPaintOptions
): THREE.Material[] {
  if (shouldBypassCarColorCustomization(Boolean(options?.isMobile))) {
    return [];
  }
  const colorOption = CAR_COLOR_OPTIONS.find((c) => c.id === colorId);
  if (!colorOption || colorId === 'crimson') return [];

  const tintColor = new THREE.Color(colorOption.primaryHex);
  const clonedBySource = new Map<THREE.Material, THREE.Material>();
  const created: THREE.Material[] = [];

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
    if (isExcludedPaintMaterial(matName, meshName)) {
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
    cloned.customProgramCacheKey = () => `car-glb-paint-${colorId}`;
    cloned.onBeforeCompile = (shader) => {
      shader.uniforms.uCarPaintColor = { value: tintColor.clone() };
      shader.fragmentShader = `uniform vec3 uCarPaintColor;\n${shader.fragmentShader}`;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          float cpMax = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          float cpMin = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
          float cpSat = (cpMax - cpMin) / max(cpMax, 0.001);
          if (cpMax > 0.12 && cpSat > 0.18) {
            float cpMask = smoothstep(0.18, 0.36, cpSat);
            vec3 cpRepaint = uCarPaintColor * mix(0.58, 1.18, cpMax);
            diffuseColor.rgb = mix(diffuseColor.rgb, cpRepaint, cpMask * 0.94);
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
