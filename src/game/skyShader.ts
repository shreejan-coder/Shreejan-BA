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

      float fbm4(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise2D(p);
          p = rot * p * 2.07 + vec2(13.1, 7.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        vec3 sunDir = normalize(uSunDir);
        float h = clamp(d.y, -0.15, 1.0);

        // Rich vibrant 3-stop anime atmospheric sky gradient (deep azure -> crisp sky blue -> soft cyan horizon)
        float lowToMid = smoothstep(-0.04, 0.25, h);
        float midToTop = smoothstep(0.18, 0.78, h);
        vec3 sky = mix(uHorizonColor, uMidColor, lowToMid);
        sky = mix(sky, uTopColor, midToTop);

        // Soft warm Mie scatter halo around the sun direction
        float sunDot = max(dot(d, sunDir), 0.0);
        float broadGlow = pow(sunDot, 5.0) * 0.36 * uSunGlow;
        float tightGlow = pow(sunDot, 72.0) * 0.68 * uSunGlow;
        float horizonBoost = 1.0 - smoothstep(0.0, 0.55, max(h, 0.0)) * 0.45;
        sky += uSunColor * (broadGlow * horizonBoost + tightGlow);

        // Layered painterly anime clouds (towering flat-bottom cumulus banks + distant puffs + delicate cirrus wisps)
        if (uCloudOpacity > 0.01 && h > 0.005) {
          float az = atan(d.z, d.x); // -PI..PI seamless wrap via cos/sin mapping
          vec2 cyl = vec2(cos(az), sin(az));
          float drift = uCloudOffset * 1.8;

          // 1. Towering painterly cumulus banks along the horizon-to-mid-sky belt
          vec2 domeP = d.xz / (max(h, 0.075) + 0.14);
          vec2 warp = vec2(
            fbm4(domeP * 0.72 + vec2(drift * 0.55, 2.1)),
            fbm4(domeP * 0.72 + vec2(5.4, -drift * 0.35))
          );
          float baseNoise = fbm4(domeP * 0.88 + warp * 0.52 + vec2(drift * 0.45, 0.0));
          float detailNoise = fbm4(domeP * 2.15 + warp * 0.4 - vec2(drift * 0.65, 1.3));
          float billow = baseNoise * 0.72 + detailNoise * 0.28;

          // Flat cumulus bases rising into rounded cauliflower tops matching anime cloud reference
          float beltMask = smoothstep(0.02, 0.11, h) * (1.0 - smoothstep(0.32, 0.62, h));
          float density = smoothstep(0.47, 0.58, billow + (beltMask - 0.55) * 0.24) * beltMask;

          // Sunward directional shadow offset for crisp anime cloud shading
          vec2 sunStep = normalize(sunDir.xz + vec2(1e-4)) * 0.16;
          float litSample = fbm4((domeP + sunStep) * 0.88 + warp * 0.52 + vec2(drift * 0.45, 0.0));
          float heightGrad = smoothstep(0.04, 0.32, h);
          float directShade = clamp(0.55 + (baseNoise - litSample) * 2.8 + heightGrad * 0.48, 0.0, 1.0);
          // Stepped painterly anime transition between cool blue underside & creamy white crown
          float celLit = smoothstep(0.28, 0.58, directShade) * 0.65 + smoothstep(0.56, 0.82, directShade) * 0.35;

          // Subtle cool sky-blue shadows in daytime, rose/lavender in dawn & sunset
          vec3 cloudShadowTint = mix(uMidColor * 0.88 + vec3(0.10, 0.13, 0.20), uCloudColor, 0.38);
          float sunRim = pow(sunDot, 4.0) * 0.55 * uSunGlow;
          vec3 cloudLitColor = mix(cloudShadowTint, uCloudColor, celLit);
          cloudLitColor = mix(cloudLitColor, uSunColor, clamp(sunRim * (0.45 + 0.55 * celLit), 0.0, 0.62));

          // 2. Smaller distant sunlit cloud puffs near the lower sky belt
          float farP = fbm4(cyl * 2.8 + vec2(h * 11.0 + drift * 0.18, -drift * 0.12));
          float farMask = smoothstep(0.015, 0.07, h) * (1.0 - smoothstep(0.16, 0.28, h));
          float farDensity = smoothstep(0.58, 0.68, farP) * farMask * 0.78;
          vec3 farColor = mix(mix(uMidColor, uCloudColor, 0.68), uCloudColor, 0.65 + 0.35 * smoothstep(0.05, 0.18, h));

          // 3. Delicate high-altitude wispy cirrus streaks (matches Makoto Shinkai sky ref)
          vec2 cirrusP = domeP * vec2(0.55, 1.95) + vec2(drift * 0.9, -drift * 0.25);
          float cWarp = fbm4(cirrusP * 0.9);
          float cirrusNoise = fbm4(cirrusP * 1.65 + vec2(cWarp * 1.4, -cWarp * 0.5));
          float cirrusBand = smoothstep(0.16, 0.34, h) * (1.0 - smoothstep(0.72, 0.96, h));
          float cirrusAlpha = smoothstep(0.62, 0.82, cirrusNoise) * cirrusBand * 0.42;

          // Composite distant puffs -> cirrus -> hero cumulus banks cleanly
          float alphaScale = clamp(uCloudOpacity, 0.0, 1.0);
          sky = mix(sky, farColor, farDensity * alphaScale * 0.85);
          sky = mix(sky, mix(uCloudColor, uSunColor, sunRim * 0.4), cirrusAlpha * alphaScale);
          sky = mix(sky, cloudLitColor, density * alphaScale * 0.96);
        }

        // Clean atmospheric horizon haze band so mountain silhouettes sit gently in depth
        float hBand = exp(-abs(h - 0.01) * 14.0) * 0.20;
        sky = mix(sky, uHorizonColor + uSunColor * (0.14 * uSunGlow * pow(sunDot, 2.0)), hBand);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}
