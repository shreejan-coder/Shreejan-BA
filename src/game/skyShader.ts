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

        // Crisp cel-shaded anime summer cumulus clouds (flat bases, puffy layered domes, wide open blue sky)
        if (uCloudOpacity > 0.01 && h > 0.01) {
          float az = atan(d.z, d.x);
          float drift = uCloudOffset * 1.1;

          // Build clean horizontal-scrolling cylindrical sky coordinates (seamless across az seam)
          vec2 cylP = vec2(cos(az + drift * 0.25), sin(az + drift * 0.25));
          float bankMask = smoothstep(0.05, 0.085, h) * (1.0 - smoothstep(0.32, 0.48, h));

          // 1. Primary sculpted cumulus towers with flat horizontal bases & billowing puffy tops
          vec2 towerCoord = cylP * 2.15 + vec2(0.4, -0.3);
          float clusterShape = fbm3(towerCoord + vec2(drift * 0.06, 0.0));
          // Lift height profile to form distinct isolated cloud towers separated by wide open blue sky
          float towerTop = 0.085 + max(0.0, clusterShape - 0.51) * 0.88;
          // Secondary puffy cauliflower lobes along the silhouette
          float lobeNoise = fbm3(vec2(cylP.x * 6.2 + h * 7.5, cylP.y * 6.2 - h * 5.2));
          float puffyEdge = (lobeNoise - 0.5) * 0.085;

          // Crisp flat bottom condensation line (classic anime sky look)
          float flatBase = smoothstep(0.052, 0.068, h + (lobeNoise - 0.5) * 0.016);
          float topCut = 1.0 - smoothstep(towerTop + puffyEdge - 0.018, towerTop + puffyEdge + 0.008, h);
          float hasTower = smoothstep(0.50, 0.55, clusterShape);
          float cumulusAlpha = flatBase * topCut * hasTower * smoothstep(0.03, 0.06, h);

          // 2. Stepped 3-band cel shading inside cumulus bodies (pure white crest -> soft pale blue -> cool sky-blue belly)
          float heightInCloud = clamp((h - 0.058) / max(0.08, towerTop - 0.045), 0.0, 1.0);
          float sunSide = dot(normalize(vec2(d.x, d.z) + vec2(1e-4)), normalize(sunDir.xz + vec2(1e-4)));
          float puffShade = fbm3(vec2(cylP.x * 5.4 + 1.3, h * 11.0 + cylP.y * 5.4));
          float shadeField = heightInCloud * 0.72 + puffShade * 0.42 + sunSide * 0.16;

          float band1 = smoothstep(0.46, 0.52, shadeField); // mid blue -> pale ice blue
          float band2 = smoothstep(0.68, 0.74, shadeField); // pale ice blue -> crisp sunlit white

          vec3 shadowDeep = mix(uMidColor * 0.90 + vec3(0.08, 0.12, 0.22), uCloudColor, 0.36);
          vec3 shadowMid = mix(shadowDeep, uCloudColor, 0.58);
          vec3 crestWhite = mix(uCloudColor, uSunColor, clamp(0.10 + pow(sunDot, 5.0) * 0.32 * uSunGlow, 0.0, 0.38));

          vec3 cumulusCol = mix(shadowDeep, shadowMid, band1);
          cumulusCol = mix(cumulusCol, crestWhite, band2);

          // 3. Smaller high floating anime cloudlets & crisp wispy dots (echoing the reference composition)
          vec2 wispCoord = cylP * 3.8 + vec2(2.7 - drift * 0.11, 1.4);
          float wispBase = fbm3(wispCoord);
          float wispTop = 0.24 + max(0.0, wispBase - 0.58) * 0.48;
          float wispDetail = fbm3(vec2(cylP.x * 11.0 + h * 9.0, cylP.y * 11.0));
          float wispBottom = smoothstep(0.215, 0.228, h + (wispDetail - 0.5) * 0.01);
          float wispCut = 1.0 - smoothstep(wispTop + (wispDetail - 0.5) * 0.03 - 0.012, wispTop + (wispDetail - 0.5) * 0.03 + 0.005, h);
          float wispAlpha = wispBottom * wispCut * smoothstep(0.57, 0.62, wispBase) * (1.0 - smoothstep(0.36, 0.48, h));
          float wispLit = smoothstep(0.22, 0.29, h + (wispDetail - 0.5) * 0.04);
          vec3 wispCol = mix(shadowMid, crestWhite, 0.45 + 0.55 * wispLit);

          // 4. Tiny sparse flat distant puffs sitting right above the mountain horizon
          float farNoise = fbm3(cylP * 4.5 + vec2(4.1, -0.6));
          float farBand = smoothstep(0.015, 0.032, h) * (1.0 - smoothstep(0.058, 0.088, h));
          float farAlpha = smoothstep(0.62, 0.66, farNoise) * farBand * 0.65;
          vec3 farCol = mix(shadowMid, crestWhite, 0.65);

          float alphaScale = clamp(uCloudOpacity, 0.0, 1.0) * (0.85 + 0.15 * bankMask);
          sky = mix(sky, farCol, farAlpha * alphaScale * 0.85);
          sky = mix(sky, wispCol, wispAlpha * alphaScale * 0.96);
          sky = mix(sky, cumulusCol, cumulusAlpha * alphaScale * 0.98);
        }

        // Clean atmospheric horizon haze band
        float hBand = exp(-abs(h - 0.01) * 14.0) * 0.14;
        sky = mix(sky, uHorizonColor + uSunColor * (0.10 * uSunGlow * pow(sunDot, 2.0)), hBand);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}
