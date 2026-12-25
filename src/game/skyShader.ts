import * as THREE from 'three';

export interface SkyShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTopColor: THREE.IUniform<THREE.Color>;
  uMidColor: THREE.IUniform<THREE.Color>;
  uHorizonColor: THREE.IUniform<THREE.Color>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uSunGlow: THREE.IUniform<number>;
  uCloudMap: THREE.IUniform<THREE.Texture | null>;
  uCloudOffset: THREE.IUniform<number>;
  uCloudColor: THREE.IUniform<THREE.Color>;
  uCloudOpacity: THREE.IUniform<number>;
}

/**
 * Shinkai/anime-inspired procedural atmospheric sky dome with domain-warped FBM
 * painterly cumulus banks, stepped sunlit white crests & cool blue shadow bellies,
 * delicate high-altitude cirrus streaks, and smooth sunrise/afternoon/sunset/night blends.
 */
export function createAtmosphericSkyMaterial(
  cloudTexture: THREE.Texture
): THREE.ShaderMaterial {
  const uniforms: SkyShaderUniforms = {
    uTopColor: { value: new THREE.Color(0x1f6fe0) },
    uMidColor: { value: new THREE.Color(0x52aff7) },
    uHorizonColor: { value: new THREE.Color(0xbce8ff) },
    uSunDir: { value: new THREE.Vector3(0.65, 0.35, -0.45).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4d4) },
    uSunGlow: { value: 0.45 },
    uCloudMap: { value: cloudTexture },
    uCloudOffset: { value: 0.0 },
    uCloudColor: { value: new THREE.Color(0xffffff) },
    uCloudOpacity: { value: 0.88 },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunGlow;
      uniform sampler2D uCloudMap;
      uniform float uCloudOffset;
      uniform vec3 uCloudColor;
      uniform float uCloudOpacity;
      varying vec3 vWorldDir;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm3(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 3; i++) {
          v += a * noise2D(p);
          p = rot * p * 2.07 + vec2(13.1, 7.7);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        vec3 sunDir = normalize(uSunDir);
        float h = clamp(d.y, -0.15, 1.0);

        // Rich vibrant open anime sky gradient (deep clear blue -> crisp sky blue -> soft cyan horizon)
        float lowToMid = smoothstep(-0.04, 0.22, h);
        float midToTop = smoothstep(0.14, 0.68, h);
        vec3 sky = mix(uHorizonColor, uMidColor, lowToMid);
        sky = mix(sky, uTopColor, midToTop);

        // Soft warm Mie scatter halo around the sun direction
        float sunDot = max(dot(d, sunDir), 0.0);
        float broadGlow = pow(sunDot, 5.0) * 0.30 * uSunGlow;
        float tightGlow = pow(sunDot, 72.0) * 0.58 * uSunGlow;
        float horizonBoost = 1.0 - smoothstep(0.0, 0.50, max(h, 0.0)) * 0.45;
        sky += uSunColor * (broadGlow * horizonBoost + tightGlow);

        // Sparse scattered painterly anime clouds leaving wide open blue sky clearly visible
        if (uCloudOpacity > 0.01 && h > 0.01) {
          float az = atan(d.z, d.x);
          vec2 cyl = vec2(cos(az), sin(az));
          float drift = uCloudOffset * 1.6;

          // 1. Scattered clean cumulus clusters (much lower coverage so open sky dominates)
          vec2 domeP = d.xz / (max(h, 0.09) + 0.16);
          float warpX = fbm3(domeP * 0.58 + vec2(drift * 0.45, 2.1));
          vec2 warped = domeP * 0.78 + vec2(warpX * 0.42 + drift * 0.38, 1.1);
          float billow = fbm3(warped);

          float beltMask = smoothstep(0.03, 0.12, h) * (1.0 - smoothstep(0.28, 0.50, h));
          float density = smoothstep(0.56, 0.66, billow + (beltMask - 0.58) * 0.18) * beltMask;

          vec2 sunStep = normalize(sunDir.xz + vec2(1e-4)) * 0.15;
          float litSample = fbm3(warped + sunStep);
          float heightGrad = smoothstep(0.05, 0.28, h);
          float directShade = clamp(0.58 + (billow - litSample) * 2.5 + heightGrad * 0.46, 0.0, 1.0);
          float celLit = smoothstep(0.28, 0.58, directShade) * 0.65 + smoothstep(0.56, 0.82, directShade) * 0.35;

          vec3 cloudShadowTint = mix(uMidColor * 0.88 + vec3(0.10, 0.13, 0.20), uCloudColor, 0.42);
          float sunRim = pow(sunDot, 4.0) * 0.48 * uSunGlow;
          vec3 cloudLitColor = mix(cloudShadowTint, uCloudColor, celLit);
          cloudLitColor = mix(cloudLitColor, uSunColor, clamp(sunRim * (0.45 + 0.55 * celLit), 0.0, 0.56));

          // 2. Small sparse horizon cloud puffs
          float farP = fbm3(cyl * 2.5 + vec2(h * 10.0 + drift * 0.16, -drift * 0.1));
          float farMask = smoothstep(0.02, 0.07, h) * (1.0 - smoothstep(0.13, 0.22, h));
          float farDensity = smoothstep(0.64, 0.73, farP) * farMask * 0.65;
          vec3 farColor = mix(mix(uMidColor, uCloudColor, 0.68), uCloudColor, 0.68 + 0.32 * smoothstep(0.04, 0.15, h));

          // 3. Very subtle wispy cirrus accents
          vec2 cirrusP = domeP * vec2(0.52, 1.85) + vec2(drift * 0.75, -drift * 0.2);
          float cirrusNoise = fbm3(cirrusP * 1.35);
          float cirrusBand = smoothstep(0.20, 0.38, h) * (1.0 - smoothstep(0.65, 0.88, h));
          float cirrusAlpha = smoothstep(0.70, 0.86, cirrusNoise) * cirrusBand * 0.22;

          float alphaScale = clamp(uCloudOpacity, 0.0, 1.0);
          sky = mix(sky, farColor, farDensity * alphaScale * 0.78);
          sky = mix(sky, mix(uCloudColor, uSunColor, sunRim * 0.35), cirrusAlpha * alphaScale);
          sky = mix(sky, cloudLitColor, density * alphaScale * 0.94);
        }

        // Clean atmospheric horizon haze band
        float hBand = exp(-abs(h - 0.01) * 14.0) * 0.18;
        sky = mix(sky, uHorizonColor + uSunColor * (0.12 * uSunGlow * pow(sunDot, 2.0)), hBand);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}
