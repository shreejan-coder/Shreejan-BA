export type PostFxMode = 'full-half-float' | 'sdr-unsigned-byte' | 'direct-render';

export interface RawGpuProbe {
  isWebGL2: boolean;
  rendererName: string;
  vendorName: string;
  maxTextureSize: number;
  maxTextureUnits: number;
  extColorBufferFloat: boolean;
  extColorBufferHalfFloat: boolean;
  oesTexFloatLinear: boolean;
  oesTexHalfFloatLinear: boolean;
  isMobilePerf: boolean;
  isSoftwareGl: boolean;
}

export interface GpuCapabilities extends RawGpuProbe {
  canUseFloatDataTextures: boolean;
  canUseHalfFloatRenderTarget: boolean;
  canUsePmremEnv: boolean;
  recommendedPostFxMode: PostFxMode;
  recommendedTextureMaxSize: number;
  activeFallbacks: string[];
}

/**
 * Pure capability evaluator so fallback decisions are deterministic and unit-testable.
 * Note: THREE.PMREMGenerator always allocates an internal HalfFloatType cube render target,
 * and many mobile GPUs (Android Adreno/Mali/PowerVR, older iOS Safari) silently produce
 * black/NaN cubemaps without throwing JS errors when float/half-float extensions are missing.
 */
export function evaluateGpuCapabilities(probe: RawGpuProbe): GpuCapabilities {
  const activeFallbacks: string[] = [];

  const isLowEndMobileRenderer = /mali-[4gt]\d|adreno.*(3\d\d|4\d\d|50\d)|powervr|apple a([7-9]|1[0-1])\b/i.test(
    probe.rendererName
  );
  const canUseFloatDataTextures =
    probe.isWebGL2 &&
    probe.extColorBufferFloat &&
    probe.oesTexFloatLinear &&
    !probe.isMobilePerf &&
    !probe.isSoftwareGl;

  const canUseHalfFloatRenderTarget =
    probe.isWebGL2 &&
    probe.extColorBufferHalfFloat &&
    probe.oesTexHalfFloatLinear &&
    !isLowEndMobileRenderer &&
    !probe.isSoftwareGl;

  // On mobile, only enable PMREM when WebGL2 half-float render target + linear filtering
  // are genuinely supported AND the GPU is not a known legacy mobile chipset.
  // On desktop WebGL2, allow PMREM whenever half-float/float color buffers exist.
  const canUsePmremEnv = probe.isMobilePerf
    ? canUseHalfFloatRenderTarget
    : probe.isWebGL2 &&
      (probe.extColorBufferHalfFloat || probe.extColorBufferFloat) &&
      !probe.isSoftwareGl;

  if (!canUsePmremEnv) {
    activeFallbacks.push('pmrem:disabled-hemi-lighting');
  } else if (!canUseFloatDataTextures) {
    activeFallbacks.push('hdri:sdr-unsigned-byte');
  }

  let recommendedPostFxMode: PostFxMode;
  if (probe.isSoftwareGl || probe.maxTextureSize < 2048 || isLowEndMobileRenderer) {
    recommendedPostFxMode = 'direct-render';
    activeFallbacks.push('postfx:direct-render');
  } else if (canUseHalfFloatRenderTarget && !probe.isMobilePerf) {
    recommendedPostFxMode = 'full-half-float';
  } else if (probe.isMobilePerf) {
    // Mobile browsers avoid HalfFloat EffectComposer white/black framebuffers altogether.
    recommendedPostFxMode = canUseHalfFloatRenderTarget ? 'sdr-unsigned-byte' : 'direct-render';
    activeFallbacks.push(`postfx:${recommendedPostFxMode}`);
  } else {
    recommendedPostFxMode = 'sdr-unsigned-byte';
    activeFallbacks.push('postfx:sdr-unsigned-byte');
  }

  const recommendedTextureMaxSize = probe.isMobilePerf
    ? Math.min(1024, Math.max(512, probe.maxTextureSize))
    : Math.min(4096, Math.max(1024, probe.maxTextureSize));

  return {
    ...probe,
    canUseFloatDataTextures,
    canUseHalfFloatRenderTarget,
    canUsePmremEnv,
    recommendedPostFxMode,
    recommendedTextureMaxSize,
    activeFallbacks,
  };
}

/**
 * Probes the live WebGL context safely without throwing or causing side effects.
 */
export function probeGpuCapabilities(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  isMobilePerf: boolean,
  isSoftwareGl: boolean
): GpuCapabilities {
  const isWebGL2 =
    typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

  let rendererName = '';
  let vendorName = '';
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      vendorName = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '');
    } else {
      rendererName = String(gl.getParameter(gl.RENDERER) || '');
      vendorName = String(gl.getParameter(gl.VENDOR) || '');
    }
  } catch {
    rendererName = 'Unknown';
    vendorName = 'Unknown';
  }

  const safeGetParam = (param: number, fallback: number): number => {
    try {
      const val = Number(gl.getParameter(param));
      return Number.isFinite(val) && val > 0 ? val : fallback;
    } catch {
      return fallback;
    }
  };

  const hasExt = (name: string): boolean => {
    try {
      return Boolean(gl.getExtension(name));
    } catch {
      return false;
    }
  };

  // In WebGL2, EXT_color_buffer_float implies half-float renderability on spec-compliant drivers,
  // while EXT_color_buffer_half_float specifically exposes half-float color buffers on WebGL2/1.
  const extColorBufferFloat = hasExt('EXT_color_buffer_float');
  const extColorBufferHalfFloat =
    hasExt('EXT_color_buffer_half_float') || (isWebGL2 && extColorBufferFloat);
  const oesTexFloatLinear = hasExt('OES_texture_float_linear');
  const oesTexHalfFloatLinear = isWebGL2
    ? true // WebGL2 core mandates linear filtering for HALF_FLOAT textures (OES_texture_half_float_linear optional/always on)
    : hasExt('OES_texture_half_float_linear');

  // If the driver explicitly returns false on WebGL2 getExtension for a non-core float linear check, keep safe.
  const verifiedHalfFloatLinear = isWebGL2
    ? hasExt('OES_texture_half_float_linear') || (!isSoftwareGl && !isMobilePerf)
    : oesTexHalfFloatLinear;

  return evaluateGpuCapabilities({
    isWebGL2,
    rendererName,
    vendorName,
    maxTextureSize: safeGetParam(gl.MAX_TEXTURE_SIZE, 2048),
    maxTextureUnits: safeGetParam(gl.MAX_TEXTURE_IMAGE_UNITS, 8),
    extColorBufferFloat,
    extColorBufferHalfFloat,
    oesTexFloatLinear,
    oesTexHalfFloatLinear: verifiedHalfFloatLinear,
    isMobilePerf,
    isSoftwareGl,
  });
}

/**
 * Sanitizes GLB PBR metalness so cars missing `metallicFactor` (glTF 2.0 default = 1.0 pure metal!)
 * never render solid black when environment reflections are off or unavailable on mobile.
 */
export function sanitizeGlbCarMetalness(params: {
  rawMetalness: number;
  hasMetalnessMap: boolean;
  isGlassOrChrome: boolean;
  hasEnvMap: boolean;
}): number {
  const safeRaw = Number.isFinite(params.rawMetalness)
    ? Math.max(0, Math.min(1, params.rawMetalness))
    : 0;
  if (params.isGlassOrChrome) {
    return params.hasEnvMap ? Math.min(0.65, safeRaw) : 0.16;
  }
  if (!params.hasMetalnessMap) {
    // Painted car bodies with no metalnessMap default to 1.0 in glTF 2.0 spec when omitted.
    // Clamp to realistic automotive metallic clearcoat range so direct diffuse light always illuminates the paint.
    const clamped = safeRaw >= 0.9 ? 0.24 : Math.min(0.35, safeRaw);
    return params.hasEnvMap ? clamped : Math.min(0.14, clamped);
  }
  return params.hasEnvMap ? Math.min(0.85, safeRaw) : Math.min(0.18, safeRaw);
}
