import * as THREE from 'three';

export interface SkyShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTopColor: THREE.IUniform<THREE.Color>;
  uMidColor: THREE.IUniform<THREE.Color>;
  uHorizonColor: THREE.IUniform<THREE.Color>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uSunGlow: THREE.IUniform<number>;
  uSunRays: THREE.IUniform<number>;
  uCloudMap: THREE.IUniform<THREE.Texture | null>;
  uCloudTime: THREE.IUniform<number>;
  uCloudColor: THREE.IUniform<THREE.Color>;
  uCloudOpacity: THREE.IUniform<number>;
  uCloudCoverage: THREE.IUniform<number>;
  uCloudQuality: THREE.IUniform<number>; // 0=Low (still all 3 layers!), 1=Medium, 2=High, 3=Ultra/Cinematic
}

/**
 * Unified 3-layer anime atmospheric sky & cloud system (PC + Mobile parity):
 * - Explicit highp float precision + safePow()/safeNormalize() preventing Apple Metal / iOS Safari NaNs
 * - True curved spherical cloud-shell projection (eliminates horizon stretching & ribbons)
 * - Combined billow + multi-octave Value FBM (organic irregular silhouettes)
 * - All 3 cloud altitude layers render on every quality tier (quality scales octave & self-shadow taps only)
 * - Smooth monotonic drift via `uCloudTime` with Mie silver lining & optional morning crepuscular rays
 */
export function createAtmosphericSkyMaterial(
  cloudTexture: THREE.Texture
): THREE.ShaderMaterial {
  const uniforms: SkyShaderUniforms = {
    uTopColor: { value: new THREE.Color(0x3b8ed6) },
    uMidColor: { value: new THREE.Color(0x65b5e8) },
    uHorizonColor: { value: new THREE.Color(0xbde0f5) },
    uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.41).normalize() },
    uSunColor: { value: new THREE.Color(0xfff8ea) },
    uSunGlow: { value: 0.45 },
    uSunRays: { value: 0.0 },
    uCloudMap: { value: cloudTexture },
    uCloudTime: { value: 0.0 },
    uCloudColor: { value: new THREE.Color(0xffffff) },
    uCloudOpacity: { value: 0.92 },
    uCloudCoverage: { value: 0.46 },
    uCloudQuality: { value: 2.0 },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldDir;
      void main() {
        float pLen = length(position);
        vWorldDir = pLen > 1e-4 ? position / pLen : vec3(0.0, 1.0, 0.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunGlow;
      uniform float uSunRays;
      uniform float uCloudTime;
      uniform vec3 uCloudColor;
      uniform float uCloudOpacity;
      uniform float uCloudCoverage;
      uniform float uCloudQuality;
      varying vec3 vWorldDir;

      // Mobile / Apple Metal GLSL ES guards: pow(0.0, y) and normalize(vec3(0.0)) are undefined (NaN)
      float safePow(float x, float y) {
        return pow(max(1e-4, x), y);
      }

      vec3 safeNorm3(vec3 v, vec3 fallback) {
        float l = length(v);
        return l > 1e-4 ? v / l : fallback;
      }

      vec2 safeNorm2(vec2 v, vec2 fallback) {
        float l = length(v);
        return l > 1e-4 ? v / l : fallback;
      }

      // Fast deterministic hashes (zero trig banding across GPUs / iOS Safari)
      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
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

      // Multi-octave rotated FBM producing organic irregular cumulus clouds (never oval cells)
      float fbm4(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * valueNoise(p);
          p = rot * p * 2.09 + vec2(17.1, 31.7);
          a *= 0.50;
        }
        return v;
      }

      // Billow noise: inverted ridge creates crisp rounded cauliflower cumulus bumps clustered organically
      float billowFbm(vec2 p, int octaves) {
        float v = 0.0;
        float a = 0.52;
        float norm = 0.0;
        mat2 rot = mat2(0.76, 0.65, -0.65, 0.76);
        for (int i = 0; i < 5; i++) {
          if (i >= octaves) break;
          float n = valueNoise(p);
          float billow = 1.0 - abs(n * 2.0 - 1.0);
          v += a * billow;
          norm += a;
          p = rot * p * 2.13 + vec2(11.3, 23.9);
          a *= 0.52;
        }
        return norm > 0.0 ? v / norm : 0.0;
      }

      // True curved planetary shell intersection: prevents horizon stretching & ribbon artifacts
      vec2 projectToCloudShell(vec3 dir, float shellHeight) {
        const float earthR = 9.5;
        float dy = max(dir.y, 0.025);
        float b = earthR * dy;
        float c = earthR * earthR - (earthR + shellHeight) * (earthR + shellHeight);
        float t = -b + sqrt(max(0.0, b * b - c));
        return dir.xz * t;
      }

      float sampleCumulusDensity(vec2 uv, float coverage, float q) {
        // Two-stage domain warp breaks any geometric regularity into natural drifting cloud wisps
        vec2 w1 = vec2(
          fbm2(uv * 0.42 + vec2(3.1, 1.7)),
          fbm2(uv * 0.42 + vec2(8.4, 5.2))
        ) - 0.5;
        vec2 p = uv + w1 * 1.15;

        // Large-scale cloud bank clusters with wide open sky gaps
        float macro = q >= 0.8 ? fbm4(p * 0.46) : fbm3(p * 0.46);
        // Multi-scale cumulus tufts (no circular Voronoi ovals!)
        int bOct = q >= 1.5 ? 5 : q >= 0.8 ? 4 : 3;
        float tufts = billowFbm(p * 0.92 + w1 * 0.55, bOct);
        // High-frequency cottony edge erosion carves authentic ragged cumulus silhouettes
        float detail = q >= 0.8 ? fbm3(p * 2.65 + vec2(5.7, 13.2)) : fbm2(p * 2.5 + vec2(5.7, 13.2));

        float shape = macro * 0.58 + tufts * 0.42;
        // Subtract high-frequency erosion strongest near cloud borders so interiors stay full & edges stay wispy
        float eroded = shape - (1.0 - detail) * 0.24;
        float density = smoothstep(coverage, coverage + 0.145, eroded);

        if (q >= 1.5 && density > 0.004) {
          float fine = valueNoise(p * 6.8 + vec2(19.1, 4.3));
          density = smoothstep(0.05, 0.80, density - (1.0 - fine) * 0.12);
        }
        return clamp(density, 0.0, 1.0);
      }

      void main() {
        vec3 d = safeNorm3(vWorldDir, vec3(0.0, 1.0, 0.0));
        vec3 sunDir = safeNorm3(uSunDir, vec3(0.55, 0.72, 0.41));
        float h = clamp(d.y, -0.15, 1.0);
        float q = clamp(uCloudQuality, 0.0, 3.0);

        // 1. Atmospheric Rayleigh gradient tuned faithfully to existing time-of-day colors
        float horizonToMid = smoothstep(-0.04, 0.26, h);
        float midToZenith = smoothstep(0.18, 0.76, h);
        vec3 sky = mix(uHorizonColor, uMidColor, horizonToMid);
        sky = mix(sky, uTopColor, midToZenith);

        // 2. Controlled Mie forward-scattering solar glow (never NaN on pow(0.0, y))
        float sunDot = max(dot(d, sunDir), 0.0);
        float broadMie = safePow(sunDot, 5.0) * 0.18 * uSunGlow;
        float coreMie = safePow(sunDot, 52.0) * 0.42 * uSunGlow;
        float lowScatter = 1.0 - smoothstep(0.0, 0.56, max(h, 0.0)) * 0.50;
        sky += uSunColor * (broadMie * lowScatter + coreMie);

        // 2b. Soft anime crepuscular morning sun rays fanning out across the vivid blue sky
        if (uSunRays > 0.01 && sunDot > 0.08 && h > -0.02) {
          vec3 refUp = abs(sunDir.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
          vec3 sunRight = safeNorm3(cross(refUp, sunDir), vec3(1.0, 0.0, 0.0));
          vec3 sunUp = cross(sunDir, sunRight);
          vec3 ortho = d - sunDir * sunDot;
          float oUp = dot(ortho, sunUp);
          float oRight = dot(ortho, sunRight);
          float ang = (abs(oUp) + abs(oRight) > 1e-5) ? atan(oUp, oRight) : 0.0;
          float rayDrift = uCloudTime * 0.032;

          float r1 = safePow(max(0.0, sin(ang * 10.0 + rayDrift) * 0.5 + 0.5), 4.2);
          float r2 = safePow(max(0.0, sin(ang * 16.0 - rayDrift * 0.6 + 1.2) * 0.5 + 0.5), 4.8);
          float r3 = safePow(max(0.0, sin(ang * 24.0 + rayDrift * 0.35 + 2.7) * 0.5 + 0.5), 3.8);
          float modNoise = valueNoise(vec2(ang * 2.8 + rayDrift * 0.7, 1.7));
          float beamPattern = (r1 * 0.62 + r2 * 0.45 + r3 * 0.25) * (0.55 + 0.60 * modNoise);

          float radialMask = smoothstep(0.28, 0.96, sunDot) * (1.0 - smoothstep(0.996, 1.0, sunDot) * 0.18);
          float horizonFade = smoothstep(-0.01, 0.08, h);
          float rayStrength = beamPattern * radialMask * horizonFade * uSunRays;

          vec3 rayColor = mix(uSunColor, vec3(1.0, 0.95, 0.78), 0.45);
          sky += rayColor * (rayStrength * 0.26 + safePow(sunDot, 18.0) * horizonFade * uSunRays * 0.06);
        }

        // 3. Multi-layer realistic billowing white anime clouds (ALL 3 layers active across PC & Mobile!)
        if (uCloudOpacity > 0.01 && h > 0.025) {
          float tWind = uCloudTime;
          vec2 windDir = vec2(0.8601, 0.5101);
          vec2 crossDir = vec2(-windDir.y, windDir.x);

          // Derive mid & shadow tones from uCloudColor so sunny clouds stay crisp white while rain clouds turn light-black/charcoal
          float cloudLuma = dot(uCloudColor, vec3(0.333));
          float brightMask = clamp(cloudLuma * 1.45, 0.0, 1.0);
          float sunTint = clamp(0.05 + safePow(sunDot, 6.0) * 0.20 * uSunGlow, 0.0, 0.25) * brightMask;
          vec3 cloudLit = mix(uCloudColor, uSunColor, sunTint);
          vec3 cloudMid = mix(uMidColor * 0.22 + uCloudColor * 0.78, uCloudColor * 0.86, 0.55);
          float shadeMul = mix(0.68, 0.52, brightMask);
          vec3 cloudShade = mix(uCloudColor * shadeMul, uMidColor * 0.26, 0.22 * brightMask);

          // Soft atmospheric fade toward distant horizon so clouds slip naturally behind Himalayan peaks
          float distFade = smoothstep(0.02, 0.085, h);
          float globalAlpha = clamp(uCloudOpacity, 0.0, 1.0) * distFade;
          vec2 sunStep2D = safeNorm2(sunDir.xz, vec2(0.7071, 0.7071));
          float silverMask = safePow(sunDot, 8.0) * uSunGlow * brightMask;

          // --- Layer 3 (Highest): Delicate wispy cirrus streaks (ALL tiers for PC/mobile parity) ---
          if (h > 0.12) {
            vec2 cirrusP = projectToCloudShell(d, 2.35) * 0.36 + windDir * (tWind * 0.010);
            vec2 streakUv = vec2(dot(cirrusP, windDir) * 0.68, dot(cirrusP, crossDir) * 1.90);
            float warpC = valueNoise(streakUv * 0.95 + vec2(4.1, 1.9));
            float wisp = q >= 0.8
              ? fbm3(streakUv * 2.1 + vec2(warpC * 0.80, -warpC * 0.32))
              : fbm2(streakUv * 2.1 + vec2(warpC * 0.80, -warpC * 0.32));
            float cirrusAlpha = smoothstep(0.60, 0.82, wisp)
              * smoothstep(0.12, 0.28, h)
              * (1.0 - smoothstep(0.75, 0.98, h) * 0.35);
            vec3 cirrusCol = mix(cloudMid, cloudLit, 0.80);
            sky = mix(sky, cirrusCol, cirrusAlpha * globalAlpha * 0.28);
          }

          // --- Layer 2 (Medium Altitude): Scattered secondary cumulus wisps (ALL tiers for PC/mobile parity) ---
          if (h > 0.05) {
            vec2 midP = projectToCloudShell(d, 1.38) * 1.05
              + windDir * (tWind * 0.020)
              + crossDir * (tWind * 0.005)
              + vec2(19.4, -12.8);
            float midCov = clamp(uCloudCoverage + 0.03, 0.16, 0.65);
            float midDens = sampleCumulusDensity(midP, midCov, min(q, 1.2));
            if (midDens > 0.008) {
              float midLitDens = sampleCumulusDensity(midP + sunStep2D * 0.18, midCov, 0.0);
              float midLight = clamp((midDens - midLitDens) * 1.85 + 0.60 + h * 0.20, 0.0, 1.0);
              vec3 midCol = mix(cloudShade, cloudMid, smoothstep(0.14, 0.46, midLight));
              midCol = mix(midCol, cloudLit, smoothstep(0.50, 0.78, midLight));
              float midFade = smoothstep(0.05, 0.12, h) * 0.85;
              sky = mix(sky, midCol, midDens * globalAlpha * midFade);
            }
          }

          // --- Layer 1 (Main): Natural fluffy multi-lobed cumulus clouds ---
          vec2 heroP = projectToCloudShell(d, 0.92) * 0.92 + windDir * (tWind * 0.016) + vec2(3.7, 7.2);
          float heroCov = clamp(uCloudCoverage, 0.14, 0.62);
          float heroDens = sampleCumulusDensity(heroP, heroCov, q);
          if (heroDens > 0.006) {
            // Directional light attenuation & self-shadowing gives true 3D puffy cloud volume
            float shadowAcc = 0.0;
            if (q >= 2.5) {
              shadowAcc += sampleCumulusDensity(heroP + sunStep2D * 0.12, heroCov, 1.0) * 0.42;
              shadowAcc += sampleCumulusDensity(heroP + sunStep2D * 0.28, heroCov, 1.0) * 0.34;
              shadowAcc += sampleCumulusDensity(heroP + sunStep2D * 0.50, heroCov, 0.0) * 0.24;
            } else if (q >= 1.5) {
              shadowAcc += sampleCumulusDensity(heroP + sunStep2D * 0.16, heroCov, 1.0) * 0.62;
              shadowAcc += sampleCumulusDensity(heroP + sunStep2D * 0.36, heroCov, 0.0) * 0.38;
            } else {
              shadowAcc = sampleCumulusDensity(heroP + sunStep2D * 0.20, heroCov, 0.0);
            }

            // Crisp bright white sunlit crests & soft shaded lower bellies
            float transmittance = exp(-shadowAcc * 1.45);
            float crownLift = smoothstep(0.04, 0.26, h) * 0.26 + (1.0 - heroDens) * 0.22;
            float lightVal = clamp(transmittance * 0.72 + crownLift, 0.0, 1.0);

            vec3 heroCol = mix(cloudShade, cloudMid, smoothstep(0.14, 0.42, lightVal));
            heroCol = mix(heroCol, cloudLit, smoothstep(0.46, 0.76, lightVal));

            // Forward Mie silver lining along sunlit fluffy outer rims
            float rimMask = heroDens * (1.0 - smoothstep(0.22, 0.78, heroDens));
            heroCol += uSunColor * (rimMask * silverMask * 0.48);

            // Blend lower distant cloud bases softly into atmospheric horizon color
            heroCol = mix(uHorizonColor, heroCol, smoothstep(0.02, 0.10, h));
            sky = mix(sky, heroCol, heroDens * globalAlpha * 0.96);
          }
        }

        // 4. Clean subtle horizon brightness seam blending sky seamlessly behind Himalayan peaks
        float hGlow = exp(-abs(h - 0.008) * 14.0) * 0.18;
        sky = mix(sky, uHorizonColor + uSunColor * (0.09 * uSunGlow * safePow(sunDot, 2.0)), hGlow);

        gl_FragColor = vec4(max(sky, vec3(0.0)), 1.0);
      }
    `,
  });
}
