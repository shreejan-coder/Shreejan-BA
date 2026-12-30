import * as THREE from 'three';

/**
 * Shared reactive uniform controlling subtle 10-20% snow dusting across
 * house roofs, trees, and bushes (updated smoothly from RallyEngine).
 */
export const worldSnowDustUniform: { value: number } = { value: 0.0 };

export function setWorldSnowDust(amount: number): void {
  worldSnowDustUniform.value = Math.max(0, Math.min(1, Number.isFinite(amount) ? amount : 0));
}

export interface SnowDustAttachOptions {
  kind: 'roof' | 'foliage';
  cacheKey: string;
}

const _SNOW_DUST_VERT_DECL = /* glsl */ `
varying vec3 vSnowWorldPos;
varying vec3 vSnowWorldNormal;
`;

const _SNOW_DUST_VERT_BODY = /* glsl */ `
vec3 _sNorm = objectNormal;
#ifdef USE_INSTANCING
  _sNorm = mat3(instanceMatrix) * _sNorm;
#endif
vec3 _sWorldN = mat3(modelMatrix) * _sNorm;
float _sLen = length(_sWorldN);
vSnowWorldNormal = _sLen > 1e-4 ? _sWorldN / _sLen : vec3(0.0, 1.0, 0.0);
vec4 _sWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  _sWp = instanceMatrix * _sWp;
#endif
vSnowWorldPos = (modelMatrix * _sWp).xyz;
`;

const _SNOW_DUST_FRAG_DECL = /* glsl */ `
uniform float uSnowDust;
varying vec3 vSnowWorldPos;
varying vec3 vSnowWorldNormal;
`;

function buildSnowDustFragBody(kind: 'roof' | 'foliage'): string {
  // Foliage catches snow on upward crown facets & pine boughs; roofs catch snow on flat/sloped tops.
  const minUp = kind === 'roof' ? '0.46' : '0.28';
  const maxUp = kind === 'roof' ? '0.80' : '0.72';
  // Crisp patchy frost-white snow covering ~10-20% of top surfaces so roofs, trees, and bushes stay mostly natural color.
  const baseAmt = kind === 'roof' ? '0.07' : '0.06';
  const patchAmt = kind === 'roof' ? '0.72' : '0.68';
  const maxCap = kind === 'roof' ? '0.80' : '0.76';

  return /* glsl */ `
if (uSnowDust > 0.005) {
  float _sTop = smoothstep(${minUp}, ${maxUp}, vSnowWorldNormal.y);
  if (_sTop > 0.005) {
    float _sp1 = sin(vSnowWorldPos.x * 0.78 + sin(vSnowWorldPos.z * 0.61) * 1.6) * 0.5 + 0.5;
    float _sp2 = sin(vSnowWorldPos.z * 1.73 - vSnowWorldPos.x * 1.27) * 0.5 + 0.5;
    float _sp3 = sin((vSnowWorldPos.x - vSnowWorldPos.z) * 3.1) * 0.5 + 0.5;
    float _spField = _sp1 * 0.46 + _sp2 * 0.34 + _sp3 * 0.20;
    // Sparse crisp patches covering ~15-20% of upward-facing tops without turning trees/houses fully white
    float _sPatch = smoothstep(0.56, 0.74, _spField);
    float _sRim = smoothstep(0.76, 0.98, vSnowWorldNormal.y) * ${baseAmt};
    float _sMix = clamp((_sTop * ${patchAmt} * _sPatch + _sRim) * uSnowDust, 0.0, ${maxCap});
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.98, 1.0), _sMix);
  }
}
`;
}

/**
 * Attaches subtle, world-lit 10-20% snow dusting on upward-facing top surfaces
 * of houses, trees, and bushes while preserving full PBR/Lambert shadows & night lighting.
 */
export function attachSnowDustingShader(
  mat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial,
  options: SnowDustAttachOptions
): void {
  const prevCompile = mat.onBeforeCompile;
  const prevCacheKey = mat.customProgramCacheKey;
  const fragBody = buildSnowDustFragBody(options.kind);

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(mat, shader, renderer);
    shader.uniforms.uSnowDust = worldSnowDustUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${_SNOW_DUST_VERT_DECL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${_SNOW_DUST_VERT_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${_SNOW_DUST_FRAG_DECL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${fragBody}`);
  };
  mat.customProgramCacheKey = () =>
    `${prevCacheKey ? prevCacheKey.call(mat) : ''}|snow_dust_${options.kind}_${options.cacheKey}`;
}

export function shouldDustLandmarkMaterial(
  key: string,
  params: THREE.MeshStandardMaterialParameters
): boolean {
  if (params.transparent) return false;
  if (params.emissiveIntensity && params.emissiveIntensity > 0.25) return false;
  if (
    /glass|window|glow|bulb|light|lamp|sign|board|banner|flag|water|neon|door|grille|rim|chrome|metal_trim|emissive|scooter|tire|wheel/i.test(
      key
    )
  ) {
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Velocity-stretched motion-blur Snow Streak Rig (soft crystalline streaks)
// ---------------------------------------------------------------------------

export interface MotionBlurSnowRig {
  mesh: THREE.InstancedMesh;
  update: (
    dt: number,
    timeSec: number,
    activeCount: number,
    camPos: THREE.Vector3,
    camRight: THREE.Vector3,
    camUp: THREE.Vector3,
    carVelX: number,
    carVelY: number,
    carVelZ: number,
    opacity: number
  ) => void;
  dispose: () => void;
}

export function createMotionBlurSnowRig(maxFlakes: number): MotionBlurSnowRig {
  const geo = new THREE.PlaneGeometry(1, 1);
  const offsets = new Float32Array(maxFlakes * 3);
  const speeds = new Float32Array(maxFlakes);
  const swayFreqs = new Float32Array(maxFlakes);
  const sizes = new Float32Array(maxFlakes);
  const phases = new Float32Array(maxFlakes);
  const alphas = new Float32Array(maxFlakes);

  for (let i = 0; i < maxFlakes; i++) {
    // Layered distribution: foreground crisp flakes + wide distant flakes
    const far = i >= Math.floor(maxFlakes * 0.65);
    const spanXZ = far ? 115 : 54;
    const spanY = far ? 34 : 26;
    offsets[i * 3] = (Math.random() - 0.5) * spanXZ;
    offsets[i * 3 + 1] = Math.random() * spanY;
    offsets[i * 3 + 2] = (Math.random() - 0.5) * spanXZ;

    const tier = Math.random();
    sizes[i] = far
      ? 0.095 + Math.random() * 0.08
      : tier > 0.82
        ? 0.155 + Math.random() * 0.065
        : tier > 0.38
          ? 0.095 + Math.random() * 0.05
          : 0.065 + Math.random() * 0.035;
    alphas[i] = far ? 0.56 + Math.random() * 0.25 : tier > 0.82 ? 0.92 : 0.78;
    speeds[i] = 2.4 + Math.random() * 2.8;
    swayFreqs[i] = 0.65 + Math.random() * 0.9;
    phases[i] = Math.random() * Math.PI * 2;
  }

  const instPosAttr = new THREE.InstancedBufferAttribute(new Float32Array(maxFlakes * 3), 3);
  instPosAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aCenter', instPosAttr);
  geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(alphas, 1));
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
      uApparentVel: { value: new THREE.Vector3(0, -2.5, 0) },
      uGlobalOpacity: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aCenter;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aPhase;
      uniform vec3 uCamRight;
      uniform vec3 uCamUp;
      uniform vec3 uApparentVel;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vStretch;
      varying float vPhase;

      void main() {
        vUv = uv;
        vPhase = aPhase;
        vStretch = 0.0;

        vec4 mvCenter = modelViewMatrix * vec4(aCenter, 1.0);
        float dist = max(1.6, -mvCenter.z);

        // Clean crisp round snowflakes with zero velocity stretching / motion blur
        float distFade = smoothstep(1.5, 4.0, dist) * (1.0 - smoothstep(46.0, 102.0, dist));
        vAlpha = aAlpha * distFade;

        vec3 worldPos = aCenter
          + uCamRight * (position.x * aSize)
          + uCamUp * (position.y * aSize);

        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uGlobalOpacity;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vStretch;
      varying float vPhase;

      void main() {
        vec2 p = vUv - 0.5;
        float d = length(p * 2.0);
        if (d > 1.0 || vAlpha <= 0.01) discard;

        // Soft circular crisp snowflake (no motion-blur tail)
        float core = smoothstep(1.0, 0.15, d);
        float bright = smoothstep(0.45, 0.0, d) * 0.45;
        float alpha = clamp((core * 0.85 + bright) * vAlpha * uGlobalOpacity, 0.0, 0.94);
        if (alpha <= 0.01) discard;
        gl_FragColor = vec4(0.97, 0.99, 1.0, alpha);
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, maxFlakes);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;

  // Identity instance matrices (all positioning handled by aCenter in vertex shader)
  const ident = new THREE.Matrix4();
  for (let i = 0; i < maxFlakes; i++) {
    mesh.setMatrixAt(i, ident);
  }
  mesh.instanceMatrix.needsUpdate = true;

  const farStart = Math.floor(maxFlakes * 0.65);

  const update: MotionBlurSnowRig['update'] = (
    dt,
    timeSec,
    activeCount,
    camPos,
    camRight,
    camUp,
    carVelX,
    carVelY,
    carVelZ,
    opacity
  ) => {
    const count = Math.min(maxFlakes, Math.max(0, activeCount));
    mesh.count = count;
    if (count === 0 || opacity <= 0.01) return;

    const u = mat.uniforms;
    (u.uCamRight.value as THREE.Vector3).copy(camRight);
    (u.uCamUp.value as THREE.Vector3).copy(camUp);
    // Apparent flake velocity relative to moving car camera (stronger motion blur streaking)
    (u.uApparentVel.value as THREE.Vector3).set(-carVelX * 1.25 - 1.35, -4.2 - carVelY * 0.5, -carVelZ * 1.25 + 0.75);
    u.uGlobalOpacity.value = opacity;

    const posArr = instPosAttr.array as Float32Array;
    const cx = camPos.x;
    const cy = camPos.y;
    const cz = camPos.z;

    for (let i = 0; i < count; i++) {
      const oi = i * 3;
      const far = i >= farStart;
      const spanY = far ? 34 : 26;
      const minY = far ? -8 : -6;
      const speed = speeds[i];
      const freq = swayFreqs[i];

      let oy = offsets[oi + 1] - speed * dt;
      if (oy < minY) oy += spanY;
      offsets[oi + 1] = oy;

      const swayX =
        Math.sin(timeSec * freq + i * 0.73) * 1.1 +
        Math.sin(timeSec * 0.35 + i * 0.19) * 0.55;
      const swayZ =
        Math.cos(timeSec * (freq * 0.85) + i * 0.51) * 0.85 +
        Math.cos(timeSec * 0.28 + i * 0.27) * 0.42;

      posArr[oi] = cx + offsets[oi] + swayX;
      posArr[oi + 1] = cy + oy;
      posArr[oi + 2] = cz + offsets[oi + 2] + swayZ;
    }
    instPosAttr.needsUpdate = true;
  };

  return {
    mesh,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Distant Rain Curtain Rig (fills valleys & hillsides with far-field rain)
// ---------------------------------------------------------------------------

export interface RainCurtainRig {
  group: THREE.Group;
  update: (
    timeSec: number,
    camPos: THREE.Vector3,
    carSpeed: number,
    fogColor: THREE.Color,
    opacity: number
  ) => void;
  dispose: () => void;
}

export function createRainCurtainRig(): RainCurtainRig {
  const group = new THREE.Group();
  group.visible = false;
  group.frustumCulled = false;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSlant: { value: 0.16 },
      uColor: { value: new THREE.Color(0xc4d4e2) },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSlant;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vDist;

      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        // Two overlapping drifting rain-sheet layers across the entire far horizon cylinder
        vec2 uv1 = vec2(vUv.x * 46.0 + vUv.y * uSlant * 8.0, vUv.y * 6.5 + uTime * 3.8);
        vec2 id1 = floor(uv1);
        vec2 f1 = fract(uv1);
        float h1 = hash21(id1);
        float streak1 = smoothstep(0.18, 0.0, abs(f1.x - h1 * 0.7 - 0.15))
          * smoothstep(0.0, 0.25, f1.y)
          * smoothstep(1.0, 0.35, f1.y)
          * step(0.38, hash21(id1 + 17.3));

        vec2 uv2 = vec2(vUv.x * 82.0 + vUv.y * uSlant * 12.0 + 3.7, vUv.y * 10.5 + uTime * 5.2);
        vec2 id2 = floor(uv2);
        vec2 f2 = fract(uv2);
        float h2 = hash21(id2);
        float streak2 = smoothstep(0.20, 0.0, abs(f2.x - h2 * 0.7 - 0.15))
          * smoothstep(0.0, 0.25, f2.y)
          * smoothstep(1.0, 0.35, f2.y)
          * step(0.42, hash21(id2 + 41.9));

        // Soft vertical mist sheet veil so distant hills genuinely look storm-drenched
        float vertFade = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));
        float hazeVeil = (1.0 - smoothstep(0.0, 0.88, vUv.y)) * 0.22;
        float alpha = (streak1 * 0.32 + streak2 * 0.25 + hazeVeil) * vertFade * uOpacity;
        if (alpha <= 0.004) discard;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.48));
      }
    `,
  });

  // Two concentric open cylinders around the camera: mid-valley (68m) & far-valley (142m)
  const midGeo = new THREE.CylinderGeometry(68, 68, 56, 32, 1, true);
  const midCyl = new THREE.Mesh(midGeo, mat);
  midCyl.renderOrder = 4;
  midCyl.frustumCulled = false;

  const farGeo = new THREE.CylinderGeometry(142, 142, 82, 32, 1, true);
  const farCyl = new THREE.Mesh(farGeo, mat);
  farCyl.renderOrder = 4;
  farCyl.frustumCulled = false;

  group.add(midCyl, farCyl);

  const update: RainCurtainRig['update'] = (timeSec, camPos, carSpeed, fogColor, opacity) => {
    group.visible = opacity > 0.015;
    if (!group.visible) return;
    group.position.set(camPos.x, camPos.y + 8, camPos.z);
    mat.uniforms.uTime.value = timeSec;
    mat.uniforms.uSlant.value = 0.14 + Math.min(0.45, carSpeed * 0.011);
    (mat.uniforms.uColor.value as THREE.Color).copy(fogColor).lerp(_cRainTint, 0.28);
    mat.uniforms.uOpacity.value = opacity;
  };

  return {
    group,
    update,
    dispose: () => {
      midGeo.dispose();
      farGeo.dispose();
      mat.dispose();
    },
  };
}

const _cRainTint = new THREE.Color(0xc2d2e2);

// ---------------------------------------------------------------------------
// Volumetric Road & Valley Fog Rig (actual swirling fog banks on roads)
// ---------------------------------------------------------------------------

export interface VolumetricRoadFogRig {
  group: THREE.Group;
  update: (
    dt: number,
    timeSec: number,
    camPos: THREE.Vector3,
    carPos: { x: number; y: number; z: number; yaw: number },
    fogColor: THREE.Color,
    opacity: number,
    sampleGroundY: (x: number, z: number) => number
  ) => void;
  dispose: () => void;
}

interface FogBankSlot {
  offsetX: number;
  offsetZ: number;
  heightOffset: number;
  width: number;
  depth: number;
  driftSpeed: number;
  seed: number;
  isVertical: boolean;
  x: number;
  y: number;
  z: number;
}

export function createVolumetricRoadFogRig(bankCount = 26): VolumetricRoadFogRig {
  const group = new THREE.Group();
  group.visible = false;
  group.frustumCulled = false;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uFogColor: { value: new THREE.Color(0xcfd9e3) },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aIsVert;
      varying vec2 vUv;
      varying float vSeed;
      varying float vDist;
      varying float vViewAngleFade;
      varying float vIsVert;

      void main() {
        vUv = uv;
        vSeed = aSeed;
        vIsVert = aIsVert;

        vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 toCam = normalize(cameraPosition - worldPos.xyz);
        vec3 worldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        // Smooth grazing-angle fade so horizontal fog sheets NEVER reveal hard flat edges
        vViewAngleFade = mix(
          smoothstep(0.06, 0.36, abs(dot(worldNormal, toCam))),
          smoothstep(0.08, 0.42, abs(dot(worldNormal, toCam))),
          aIsVert
        );

        vec4 mv = viewMatrix * worldPos;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uFogColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vSeed;
      varying float vDist;
      varying float vViewAngleFade;
      varying float vIsVert;

      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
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

      float fbm(vec2 p) {
        float v = 0.56 * vnoise(p);
        p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.07 + vec2(11.3, 7.1);
        v += 0.30 * vnoise(p);
        p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.11 + vec2(3.7, 17.9);
        v += 0.14 * vnoise(p);
        return v;
      }

      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p * 2.0);
        if (r > 1.0) discard;

        // Animated billowing curl-like volumetric fog density
        vec2 drift = vec2(uTime * 0.045 + vSeed * 13.7, uTime * 0.02 + vSeed * 5.3);
        float n1 = fbm(vUv * 3.1 + drift);
        float n2 = fbm(vUv * 5.2 - drift * 0.6 + vec2(n1 * 0.7, 0.0));
        float billow = smoothstep(0.24, 0.78, n1 * 0.62 + n2 * 0.38);

        // Very soft radial & vertical fade so fog banks blend seamlessly into roads & hills
        float radialFade = pow(clamp(1.0 - r, 0.0, 1.0), 1.45);
        float vertBottom = mix(1.0, smoothstep(0.0, 0.26, vUv.y) * smoothstep(1.0, 0.42, vUv.y), vIsVert);
        // Smooth fade right near camera lens while keeping swirling banks clearly visible on the road ahead
        float nearFade = smoothstep(5.0, 15.0, vDist);
        float farFade = 1.0 - smoothstep(110.0, 195.0, vDist);

        float alpha = billow * radialFade * vertBottom * nearFade * farFade * vViewAngleFade * uOpacity * mix(0.62, 0.56, vIsVert);
        if (alpha <= 0.004) discard;
        // Subtle top-lit volumetric brightening so fog looks lush & layered
        vec3 col = uFogColor * (0.96 + 0.14 * n1);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.66));
      }
    `,
  });

  const geo = new THREE.PlaneGeometry(1, 1);
  const seeds = new Float32Array(bankCount);
  const isVerts = new Float32Array(bankCount);
  const banks: FogBankSlot[] = [];

  for (let i = 0; i < bankCount; i++) {
    const isVertical = i % 2 === 0;
    const angle = (i / bankCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
    const radius = isVertical ? 22 + Math.random() * 68 : 12 + Math.random() * 62;
    const seed = Math.random() * 100;
    seeds[i] = seed;
    isVerts[i] = isVertical ? 1 : 0;
    banks.push({
      offsetX: Math.cos(angle) * radius,
      offsetZ: Math.sin(angle) * radius,
      heightOffset: isVertical ? 2.8 + Math.random() * 4.8 : 0.45 + Math.random() * 1.45,
      width: isVertical ? 36 + Math.random() * 28 : 34 + Math.random() * 26,
      depth: isVertical ? 13 + Math.random() * 10 : 28 + Math.random() * 22,
      driftSpeed: 0.55 + Math.random() * 1.1,
      seed,
      isVertical,
      x: 0,
      y: -1000,
      z: 0,
    });
  }

  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  geo.setAttribute('aIsVert', new THREE.InstancedBufferAttribute(isVerts, 1));

  const mesh = new THREE.InstancedMesh(geo, mat, bankCount);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  group.add(mesh);

  const _dummy = new THREE.Object3D();
  const _cFogCol = new THREE.Color();

  const update: VolumetricRoadFogRig['update'] = (
    dt,
    timeSec,
    camPos,
    carPos,
    fogColor,
    opacity,
    sampleGroundY
  ) => {
    group.visible = opacity > 0.015;
    if (!group.visible) return;

    mat.uniforms.uTime.value = timeSec;
    (mat.uniforms.uFogColor.value as THREE.Color).copy(
      _cFogCol.copy(fogColor).lerp(_cMistWhite, 0.22)
    );
    mat.uniforms.uOpacity.value = opacity;

    const fwdX = -Math.sin(carPos.yaw);
    const fwdZ = -Math.cos(carPos.yaw);
    const anchorX = carPos.x + fwdX * 36;
    const anchorZ = carPos.z + fwdZ * 36;

    for (let i = 0; i < banks.length; i++) {
      const b = banks[i];
      // Drift lazily across the road & valleys
      b.offsetX += Math.sin(timeSec * 0.14 + b.seed) * b.driftSpeed * dt;
      b.offsetZ += Math.cos(timeSec * 0.11 + b.seed * 0.7) * b.driftSpeed * dt;

      const dx = b.x - anchorX;
      const dz = b.z - anchorZ;
      if (b.y < -500 || dx * dx + dz * dz > 118 * 118) {
        // Concentrate volumetric fog banks along the road corridor ahead so drivers actually drive through swirling mist
        const aheadBias = Math.random() < 0.82;
        if (aheadBias) {
          const dist = 14 + Math.random() * 84;
          const side = (Math.random() - 0.5) * (b.isVertical ? 44 : 34);
          const rightX = Math.cos(carPos.yaw);
          const rightZ = -Math.sin(carPos.yaw);
          b.x = carPos.x + fwdX * dist + rightX * side;
          b.z = carPos.z + fwdZ * dist + rightZ * side;
        } else {
          const ang = Math.random() * Math.PI * 2;
          const rad = 16 + Math.random() * 76;
          b.x = anchorX + Math.cos(ang) * rad;
          b.z = anchorZ + Math.sin(ang) * rad;
        }
        const groundY = sampleGroundY(b.x, b.z);
        b.y = Math.max(groundY, carPos.y - 2) + b.heightOffset;
      }

      _dummy.position.set(b.x, b.y, b.z);
      if (b.isVertical) {
        // Billboard vertically facing camera
        const yawToCam = Math.atan2(camPos.x - b.x, camPos.z - b.z);
        _dummy.rotation.set(0, yawToCam, 0);
        _dummy.scale.set(b.width, b.depth, 1);
      } else {
        // Low-lying horizontal road-hugging fog sheet
        _dummy.rotation.set(-Math.PI / 2, 0, b.seed * 0.1 + timeSec * 0.015);
        _dummy.scale.set(b.width, b.depth, 1);
      }
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

const _cMistWhite = new THREE.Color(0xe6edf4);
