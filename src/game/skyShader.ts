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

export function createAtmosphericSkyMaterial(
  cloudTexture: THREE.Texture
): THREE.ShaderMaterial {
  const uniforms: SkyShaderUniforms = {
    uTopColor: { value: new THREE.Color(0x2867bd) },
    uMidColor: { value: new THREE.Color(0x69b2ee) },
    uHorizonColor: { value: new THREE.Color(0xc6e4fa) },
    uSunDir: { value: new THREE.Vector3(0.65, 0.35, -0.45).normalize() },
    uSunColor: { value: new THREE.Color(0xffdfa8) },
    uSunGlow: { value: 0.45 },
    uCloudMap: { value: cloudTexture },
    uCloudOffset: { value: 0.0 },
    uCloudColor: { value: new THREE.Color(0xffffff) },
    uCloudOpacity: { value: 0.55 },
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

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, -0.15, 1.0);

        // Smooth 3-stop Himalayan atmospheric sky gradient
        float lowToMid = smoothstep(-0.04, 0.24, h);
        float midToTop = smoothstep(0.18, 0.78, h);
        vec3 sky = mix(uHorizonColor, uMidColor, lowToMid);
        sky = mix(sky, uTopColor, midToTop);

        // Soft warm Mie scatter halo around the sun direction
        float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
        float broadGlow = pow(sunDot, 5.0) * 0.42 * uSunGlow;
        float tightGlow = pow(sunDot, 64.0) * 0.65 * uSunGlow;
        float horizonBoost = 1.0 - smoothstep(0.0, 0.55, max(h, 0.0)) * 0.45;
        sky += uSunColor * (broadGlow * horizonBoost + tightGlow);

        // Soft scrolling stylized clouds derived from alpha/luminance contrast of existing sky texture
        if (uCloudOpacity > 0.01 && h > -0.02) {
          vec2 cUv = vec2(vUv.x + uCloudOffset, vUv.y);
          vec3 cSample = texture2D(uCloudMap, cUv).rgb;
          float cloudLum = dot(cSample, vec3(0.299, 0.587, 0.114));
          // Isolate bright cirrus puffs above the painted background gradient
          float puff = smoothstep(0.68, 0.94, cloudLum);
          float bandMask = smoothstep(0.01, 0.14, h) * (1.0 - smoothstep(0.58, 0.92, h));
          vec3 litCloud = mix(uCloudColor, uSunColor, pow(sunDot, 6.0) * 0.55 * uSunGlow);
          sky = mix(sky, litCloud, puff * bandMask * uCloudOpacity);
        }

        // Subtle atmospheric horizon band so mountains meld seamlessly
        float hBand = exp(-abs(h - 0.01) * 14.0) * 0.18;
        sky = mix(sky, uHorizonColor + uSunColor * (0.15 * uSunGlow * pow(sunDot, 2.0)), hBand);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
}
