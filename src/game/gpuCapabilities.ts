export const RENDER_BUILD_REV = 'mobile-unify-v1';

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
  desktopGlOverride?: boolean;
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
 * Note: THREE.PMREMGenerator always allocates an internal HalfFloatType cube render target.
 * On WebGL2, HALF_FLOAT linear filtering is core-mandated, and HdriEnvironmentCache verifies
 * real `gl.getError()` after baking so genuinely broken drivers still fall back cleanly.
 */
export function evaluateGpuCapabilities(probe: RawGpuProbe): GpuCapabilities {
  const activeFallbacks: string[] = [];
  const effectiveMobile = probe.desktopGlOverride ? false : probe.isMobilePerf;

  const isLowEndMobileRenderer =
    !probe.desktopGlOverride &&
    /mali-(4\d\d|t\d\d\d|g3\d|g5[12])|adreno.*(3\d\d|4\d\d|50\d)|powervr|apple a([7-9]|1[0-1])\b/i.test(
      probe.rendererName
    );
  const canUseFloatDataTextures =
    probe.isWebGL2 &&
    probe.extColorBufferFloat &&
    probe.oesTexFloatLinear &&
    !effectiveMobile &&
    !probe.isSoftwareGl;

  const canUseHalfFloatRenderTarget =
    probe.isWebGL2 &&
    probe.extColorBufferHalfFloat &&
    probe.oesTexHalfFloatLinear &&
    !isLowEndMobileRenderer &&
    !probe.isSoftwareGl;

  // Enable PMREM on WebGL2 whenever half-float/float color buffers exist (except known legacy GPUs).
  // HdriEnvironmentCache validates GL errors at bake time and degrades safely to hemi lighting if needed.
  const canUsePmremEnv = effectiveMobile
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
  } else if (canUseHalfFloatRenderTarget && !effectiveMobile) {
    recommendedPostFxMode = 'full-half-float';
  } else if (effectiveMobile) {
    // Keep unified color grading & vignette on mobile via SDR UnsignedByteType FBO when supported.
    recommendedPostFxMode =
      probe.isWebGL2 && probe.maxTextureSize >= 2048 ? 'sdr-unsigned-byte' : 'direct-render';
    activeFallbacks.push(`postfx:${recommendedPostFxMode}`);
  } else {
    recommendedPostFxMode = 'sdr-unsigned-byte';
    activeFallbacks.push('postfx:sdr-unsigned-byte');
  }

  const recommendedTextureMaxSize = effectiveMobile
    ? Math.min(2048, Math.max(512, probe.maxTextureSize))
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
  isSoftwareGl: boolean,
  desktopGlOverride = false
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
  // and linear filtering for HALF_FLOAT textures is core-mandated in the WebGL2 specification.
  const extColorBufferFloat = hasExt('EXT_color_buffer_float');
  const extColorBufferHalfFloat =
    hasExt('EXT_color_buffer_half_float') || (isWebGL2 && extColorBufferFloat);
  const oesTexFloatLinear = hasExt('OES_texture_float_linear');
  const oesTexHalfFloatLinear = isWebGL2
    ? true
    : hasExt('OES_texture_half_float_linear');

  return evaluateGpuCapabilities({
    isWebGL2,
    rendererName,
    vendorName,
    maxTextureSize: safeGetParam(gl.MAX_TEXTURE_SIZE, 2048),
    maxTextureUnits: safeGetParam(gl.MAX_TEXTURE_IMAGE_UNITS, 8),
    extColorBufferFloat,
    extColorBufferHalfFloat,
    oesTexFloatLinear,
    oesTexHalfFloatLinear,
    isMobilePerf,
    isSoftwareGl,
    desktopGlOverride,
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
