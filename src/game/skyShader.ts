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
  uCloudTime: THREE.IUniform<number>;
  uCloudColor: THREE.IUniform<THREE.Color>;
  uCloudOpacity: THREE.IUniform<number>;
  uCloudQuality: THREE.IUniform<number>; // 0=Low, 1=Medium, 2=High, 3=Ultra/Cinematic
}

/**
 * Premium 3-layer anime atmospheric sky & cloud system:
 * - True curved spherical cloud-shell projection (eliminates horizon stretching & ribbons)
 * - Combined Worley (rounded billowing lobes) + multi-octave Value FBM (irregular silhouettes)
 * - Three altitude layers drifting smoothly via monotonic delta-time `uCloudTime` (no wrap pops)
 * - Volumetric sunlight absorption approximation, directional self-shadowing, and Mie silver lining
 * - Matches existing approved morning / afternoon / golden_hour / night palettes faithfully
 * - Scalable `uCloudQuality` (0..3) driven by existing graphics presets (zero extra UI sliders)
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
    uCloudTime: { value: 0.0 },
    uCloudColor: { value: new THREE.Color(0xf3f5f3) },
    uCloudOpacity: { value: 0.92 },
    uCloudQuality: { value: 2.0 },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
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
      uniform float uCloudTime;
      uniform vec3 uCloudColor;
      uniform float uCloudOpacity;
      uniform float uCloudQuality;
      varying vec3 vWorldDir;

      // Fast deterministic hashes (zero trig banding across GPUs / iOS Safari)
      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      vec2 hash22(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.xx + p3.yz) * p3.zy);
      }

      float valueNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      // Inverted Worley cellular noise producing unmistakable rounded billowing anime cloud lobes
      float worleyPuff(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        float minDist = 1.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec2 nb = vec2(float(x), float(y));
            vec2 pt = hash22(i + nb);
            vec2 diff = nb + pt - f;
            minDist = min(minDist, dot(diff, diff));
          }
        }
        return clamp(1.0 - sqrt(minDist), 0.0, 1.0);
      }

      float fbm2(vec2 p) {
        float v = 0.62 * valueNoise(p);
        p = mat2(0.80, 0.60, -0.60, 0.80) * p * 2.05 + vec2(17.1, 31.7);
        v += 0.38 * valueNoise(p);
        return v;
      }

      float fbm3(vec2 p) {
        float v = 0.54 * valueNoise(p);
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        p = rot * p * 2.03 + vec2(13.1, 27.3);
        v += 0.30 * valueNoise(p);
        p = rot * p * 2.07 + vec2(7.7, 19.4);
        v += 0.16 * valueNoise(p);
        return v;
      }

      // True curved planetary shell intersection: prevents horizon stretching & ribbon artifacts
      vec2 projectToCloudShell(vec3 dir, float shellHeight) {
        const float earthR = 9.5;
        float dy = max(dir.y, 0.015);
        float b = earthR * dy;
        float c = earthR * earthR - (earthR + shellHeight) * (earthR + shellHeight);
        float t = -b + sqrt(max(0.0, b * b - c));
        return dir.xz * t;
      }

      float sampleCumulusDensity(vec2 uv, float coverage, float q) {
        // Gentle domain warp (strictly capped to prevent liquid/stretched shapes)
        vec2 warp = q >= 1.5
          ? (vec2(valueNoise(uv * 0.42 + vec2(3.1, 1.7)), valueNoise(uv * 0.42 + vec2(8.4, 5.2))) - 0.5) * 0.38
          : vec2(0.0);
        vec2 p = uv + warp;

        // Low-frequency cluster layout (wide open blue sky separation)
        float macro = q >= 1.5 ? fbm3(p * 0.58) : fbm2(p * 0.58);
        // Worley billows carve crisp rounded anime cauliflower silhouettes
        float puff = q >= 0.9
          ? (worleyPuff(p * 1.15) * 0.65 + worleyPuff(p * 2.35 + vec2(4.2, 2.1)) * 0.35)
          : worleyPuff(p * 1.25);

        float baseShape = macro * 0.56 + puff * 0.44;
        float density = smoothstep(coverage, coverage + 0.105, baseShape);

        // High-frequency crisp edge erosion on High / Ultra / Cinematic
        if (q >= 1.5 && density > 0.005) {
          float erode = valueNoise(p * 4.4 + vec2(11.3, 6.9));
          density = smoothstep(0.08, 0.70, density - (1.0 - erode) * 0.18);
        }
        return clamp(density, 0.0, 1.0);
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        vec3 sunDir = normalize(uSunDir);
        float h = clamp(d.y, -0.15, 1.0);
        float q = clamp(uCloudQuality, 0.0, 3.0);

        // 1. Atmospheric Rayleigh gradient tuned faithfully to existing time-of-day colors
        float horizonToMid = smoothstep(-0.04, 0.26, h);
        float midToZenith = smoothstep(0.18, 0.76, h);
        vec3 sky = mix(uHorizonColor, uMidColor, horizonToMid);
        sky = mix(sky, uTopColor, midToZenith);

        // 2. Controlled Mie forward-scattering solar glow (never washed-out or oversized)
        float sunDot = max(dot(d, sunDir), 0.0);
        float broadMie = pow(sunDot, 5.0) * 0.18 * uSunGlow;
        float coreMie = pow(sunDot, 52.0) * 0.42 * uSunGlow;
        float lowScatter = 1.0 - smoothstep(0.0, 0.56, max(h, 0.0)) * 0.50;
        sky += uSunColor * (broadMie * lowScatter + coreMie);

        // 3. Multi-layer world-locked anime clouds (monotonic wind drift, zero wrap snap)
        if (uCloudOpacity > 0.01 && h > 0.025) {
          float tWind = uCloudTime;
          vec2 windDir = normalize(vec2(0.86, 0.51));
          vec2 crossDir = vec2(-windDir.y, windDir.x);

          // Cloud palette derived directly from the active approved TOD lighting preset
          float sunTint = clamp(0.10 + pow(sunDot, 6.0) * 0.34 * uSunGlow, 0.0, 0.38);
          vec3 cloudLit = mix(uCloudColor, uSunColor, sunTint);
          vec3 cloudMid = mix(uMidColor * 0.72 + vec3(0.14, 0.16, 0.20), uCloudColor, 0.58);
          vec3 cloudShade = mix(uMidColor * 0.46 + vec3(0.13, 0.16, 0.22), uCloudColor, 0.24);

          // Soft atmospheric fade toward distant horizon so clouds slip naturally behind Himalayan peaks
          float distFade = smoothstep(0.02, 0.085, h);
          float globalAlpha = clamp(uCloudOpacity, 0.0, 1.0) * distFade;
          vec2 sunStep2D = normalize(sunDir.xz + vec2(1e-4));
          float silverMask = pow(sunDot, 9.0) * uSunGlow;

          // --- Layer 3 (Highest): Delicate wispy cirrus streaks (Medium+) ---
          if (q >= 0.9 && h > 0.10) {
            vec2 cirrusP = projectToCloudShell(d, 2.35) * 0.24 + windDir * (tWind * 0.012);
            vec2 streakUv = vec2(dot(cirrusP, windDir) * 0.62, dot(cirrusP, crossDir) * 1.65);
            float warpC = valueNoise(streakUv * 0.9 + vec2(4.1, 1.9));
            float wisp = fbm2(streakUv * 1.85 + vec2(warpC * 0.85, -warpC * 0.35));
            float cirrusAlpha = smoothstep(0.60, 0.82, wisp)
              * smoothstep(0.10, 0.26, h)
              * (1.0 - smoothstep(0.75, 0.98, h) * 0.35);
            vec3 cirrusCol = mix(cloudMid, cloudLit, 0.68);
            sky = mix(sky, cirrusCol, cirrusAlpha * globalAlpha * 0.28);
          }

          // --- Layer 2 (Medium Altitude): Smaller scattered airy cumulus puffs (Medium+) ---
          if (q >= 0.9 && h > 0.05) {
            vec2 midP = projectToCloudShell(d, 1.25) * 0.30
              + windDir * (tWind * 0.020)
              + crossDir * (tWind * 0.005)
              + vec2(19.4, -12.8);
            float midDens = sampleCumulusDensity(midP, 0.64, min(q, 1.2));
            if (midDens > 0.01) {
              float midLitDens = sampleCumulusDensity(midP + sunStep2D * 0.18, 0.64, 0.0);
              float midLight = clamp((midDens - midLitDens) * 2.1 + 0.54 + h * 0.24, 0.0, 1.0);
              vec3 midCol = mix(cloudShade, cloudMid, smoothstep(0.18, 0.52, midLight));
              midCol = mix(midCol, cloudLit, smoothstep(0.56, 0.84, midLight));
              float midFade = smoothstep(0.05, 0.13, h) * 0.78;
              sky = mix(sky, midCol, midDens * globalAlpha * midFade);
            }
          }

          // --- Layer 1 (Low Altitude): Hero billowing anime cumulus formations ---
          vec2 heroP = projectToCloudShell(d, 0.72) * 0.31 + windDir * (tWind * 0.014) + vec2(3.7, 7.2);
          float heroDens = sampleCumulusDensity(heroP, 0.60, q);
          if (heroDens > 0.006) {
            // Directional light attenuation & self-shadowing (multi-step march on Ultra/Cinematic)
            float shadowAcc = 0.0;
            if (q >= 2.5) {
              shadowAcc += sampleCumulusDensity(heroP + sunStep2D * 0.10, 0.60, 1.0) * 0.42;
              shadowAcc += sampleCumulusDensity(heroP + sunStep2D * 0.26, 0.60, 1.0) * 0.34;
              shadowAcc += sampleCumulusDensity(heroP + sunStep2D * 0.48, 0.60, 0.0) * 0.24;
            } else if (q >= 1.5) {
              shadowAcc += sampleCumulusDensity(heroP + sunStep2D * 0.14, 0.60, 1.0) * 0.62;
              shadowAcc += sampleCumulusDensity(heroP + sunStep2D * 0.34, 0.60, 0.0) * 0.38;
            } else {
              shadowAcc = sampleCumulusDensity(heroP + sunStep2D * 0.20, 0.60, 0.0);
            }

            // Soft Beer-Lambert-inspired transmittance + crisp vertical crown illumination
            float transmittance = exp(-shadowAcc * 1.55);
            float crownLift = smoothstep(0.05, 0.32, h) * 0.30 + (1.0 - heroDens) * 0.16;
            float lightVal = clamp(transmittance * 0.76 + crownLift, 0.0, 1.0);

            // Painterly 3-tone anime shading (cool blue-gray belly -> mid bounce -> crisp sunlit crown)
            vec3 heroCol = mix(cloudShade, cloudMid, smoothstep(0.16, 0.46, lightVal));
            heroCol = mix(heroCol, cloudLit, smoothstep(0.50, 0.80, lightVal));

            // Forward Mie silver lining along sunlit outer edges
            float rimMask = heroDens * (1.0 - smoothstep(0.28, 0.82, heroDens));
            heroCol += uSunColor * (rimMask * silverMask * 0.64);

            // Blend lower distant cloud bases softly into atmospheric horizon color
            heroCol = mix(uHorizonColor, heroCol, smoothstep(0.02, 0.14, h));
            sky = mix(sky, heroCol, heroDens * globalAlpha * 0.96);
          }
        }

        // 4. Clean subtle horizon brightness seam blending sky seamlessly behind Himalayan peaks
        float hGlow = exp(-abs(h - 0.008) * 14.0) * 0.18;
        sky = mix(sky, uHorizonColor + uSunColor * (0.09 * uSunGlow * pow(sunDot, 2.0)), hGlow);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}
