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
  uCloudDetail: THREE.IUniform<number>;
}

/**
 * Fast, crisp multi-layer animated anime sky dome:
 * - Wide open clear sky gradient (#3B8ED6 -> #65B5E8 -> #BDE0F5 in afternoon)
 * - Far horizon puffs tucked behind Himalayan peaks
 * - Sculpted billowing mid-altitude anime cumulus banks with sunlit #F3F5F3 crests,
 *   soft cool blue-gray undersides, and subtle Mie silver lining
 * - Delicate drifting high-altitude wispy cirrus streaks (Medium/High/Ultra/Cinematic)
 * - Scalable `uCloudDetail` uniform tied to graphics quality presets
 */
export function createAtmosphericSkyMaterial(
  cloudTexture: THREE.Texture
): THREE.ShaderMaterial {
  const uniforms: SkyShaderUniforms = {
    uTopColor: { value: new THREE.Color(0x3b8ed6) },
    uMidColor: { value: new THREE.Color(0x65b5e8) },
    uHorizonColor: { value: new THREE.Color(0xbde0f5) },
    uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.41).normalize() },
    uSunColor: { value: new THREE.Color(0xfff2d9) },
    uSunGlow: { value: 0.45 },
    uCloudMap: { value: cloudTexture },
    uCloudOffset: { value: 0.0 },
    uCloudColor: { value: new THREE.Color(0xf3f5f3) },
    uCloudOpacity: { value: 0.92 },
    uCloudDetail: { value: 1.0 },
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
      uniform float uCloudDetail;
      varying vec3 vWorldDir;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.17);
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

      float fbm2(vec2 p) {
        float v = 0.62 * noise2D(p);
        p = mat2(0.80, 0.60, -0.60, 0.80) * p * 2.05 + vec2(11.3, 5.7);
        v += 0.38 * noise2D(p);
        return v;
      }

      float fbm3(vec2 p) {
        float v = 0.54 * noise2D(p);
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        p = rot * p * 2.04 + vec2(13.1, 7.7);
        v += 0.30 * noise2D(p);
        p = rot * p * 2.08 + vec2(7.3, 19.2);
        v += 0.16 * noise2D(p);
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        vec3 sunDir = normalize(uSunDir);
        float h = clamp(d.y, -0.15, 1.0);

        // Open, clean anime sky gradient
        float lowToMid = smoothstep(-0.04, 0.24, h);
        float midToTop = smoothstep(0.16, 0.72, h);
        vec3 sky = mix(uHorizonColor, uMidColor, lowToMid);
        sky = mix(sky, uTopColor, midToTop);

        // Subtle atmospheric sun scatter
        float sunDot = max(dot(d, sunDir), 0.0);
        float broadGlow = pow(sunDot, 5.5) * 0.24 * uSunGlow;
        float tightGlow = pow(sunDot, 76.0) * 0.52 * uSunGlow;
        float horizonBoost = 1.0 - smoothstep(0.0, 0.52, max(h, 0.0)) * 0.48;
        sky += uSunColor * (broadGlow * horizonBoost + tightGlow);

        if (uCloudOpacity > 0.01 && h > 0.025) {
          float detailTier = clamp(uCloudDetail, 0.0, 1.0);
          float driftSlow = uCloudOffset * 0.85;
          float driftMid = uCloudOffset * 1.45;
          float driftHigh = uCloudOffset * 2.15;

          float projScale = 1.0 / max(h + 0.19, 0.19);
          vec2 domeUv = d.xz * projScale;

          float sunHighlight = clamp(0.12 + pow(sunDot, 6.0) * 0.40 * uSunGlow, 0.0, 0.42);
          vec3 cloudSunlit = mix(uCloudColor, uSunColor, sunHighlight);
          vec3 cloudMidTone = mix(uMidColor * 0.78 + vec3(0.14, 0.16, 0.20), uCloudColor, 0.58);
          vec3 cloudShadow = mix(uMidColor * 0.56 + vec3(0.14, 0.17, 0.23), uCloudColor, 0.26);
          float silverLining = pow(sunDot, 10.0) * uSunGlow;

          float horizonFade = smoothstep(0.025, 0.095, h);
          float zenithFade = 1.0 - smoothstep(0.76, 0.96, h) * 0.18;
          float alphaGlobal = clamp(uCloudOpacity, 0.0, 1.0) * horizonFade * zenithFade;

          // Layer 1: Distant horizon cloud banks framing the mountain silhouette
          float farBand = smoothstep(0.04, 0.09, h) * (1.0 - smoothstep(0.15, 0.25, h));
          if (farBand > 0.01) {
            float farBase = fbm2(domeUv * 0.22 + vec2(driftSlow * 1.6 + 3.2, -driftSlow * 0.4));
            float farDensity = smoothstep(0.56, 0.69, farBase) * farBand;
            vec3 farCol = mix(cloudShadow, cloudMidTone, smoothstep(0.04, 0.14, h));
            farCol = mix(farCol, cloudSunlit, 0.52 + 0.22 * smoothstep(0.58, 0.76, farBase));
            sky = mix(sky, farCol, farDensity * alphaGlobal * 0.58);
          }

          // Layer 2: Primary sculpted anime cumulus banks with crisp rounded silhouettes
          vec2 cumUv = domeUv * 0.46 + vec2(driftMid * 2.2 - 1.1, driftMid * 0.65);
          float macroShape = detailTier > 0.5 ? fbm3(cumUv) : fbm2(cumUv);
          float lobe = detailTier > 0.5
            ? (1.0 - abs(fbm2(cumUv * 2.18 + vec2(macroShape * 0.55, 1.8)) * 2.0 - 1.0))
            : noise2D(cumUv * 2.1 + vec2(1.4, -0.8));

          float rawDensity = macroShape * 0.72 + lobe * 0.34 - 0.58;
          float bandWeight = smoothstep(0.055, 0.125, h) * (1.0 - smoothstep(0.46, 0.80, h) * 0.55);
          float cumAlpha = smoothstep(0.012, 0.056, rawDensity * bandWeight + 0.008);

          if (cumAlpha > 0.005) {
            // Single cheap directional sample for crisp anime self-shadowing
            vec2 sunStep = normalize(sunDir.xz + vec2(1e-4)) * 0.12;
            float litMacro = fbm2(cumUv + sunStep);
            float lightGradient = clamp((macroShape - litMacro) * 4.8 + 0.54, 0.0, 1.0);
            float topMask = smoothstep(0.08, 0.34, h + (lobe - 0.5) * 0.10);
            float internalLit = clamp(lightGradient * 0.56 + topMask * 0.46 + (lobe - 0.42) * 0.32, 0.0, 1.0);

            float midStep = smoothstep(0.29, 0.47, internalLit);
            float hiStep = smoothstep(0.58, 0.75, internalLit);
            vec3 cumCol = mix(cloudShadow, cloudMidTone, midStep);
            cumCol = mix(cumCol, cloudSunlit, hiStep);
            float edgeMask = cumAlpha * (1.0 - smoothstep(0.16, 0.64, rawDensity * 8.0));
            cumCol += uSunColor * (edgeMask * silverLining * 0.46);
            sky = mix(sky, cumCol, cumAlpha * alphaGlobal * 0.94);
          }

          // Layer 3: Delicate high-altitude wispy cirrus streaks (Medium+)
          if (detailTier > 0.5 && h > 0.18) {
            vec2 cirrusUv = domeUv * vec2(0.45, 1.15) + vec2(driftHigh * 3.1 + 4.8, -driftHigh * 0.7);
            float warp = noise2D(cirrusUv * 1.4);
            float streaks = fbm2(cirrusUv * 2.5 + vec2(warp * 0.9, -warp * 0.32));
            float cirrusMask = smoothstep(0.62, 0.79, streaks)
              * smoothstep(0.18, 0.36, h)
              * (1.0 - smoothstep(0.68, 0.95, h) * 0.35);
            vec3 cirrusCol = mix(uCloudColor, uSunColor, 0.18 * uSunGlow);
            sky = mix(sky, cirrusCol, cirrusMask * alphaGlobal * 0.34 * detailTier);
          }
        }

        // Clean atmospheric horizon haze seam
        float hBand = exp(-abs(h - 0.008) * 16.0) * 0.16;
        sky = mix(sky, uHorizonColor + uSunColor * (0.08 * uSunGlow * pow(sunDot, 2.0)), hBand);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}
