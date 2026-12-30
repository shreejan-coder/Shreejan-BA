import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateGpuCapabilities,
  sanitizeGlbCarMetalness,
} from './gpuCapabilities.ts';

test('desktop WebGL2 with float/half-float uses full pipeline', () => {
  const caps = evaluateGpuCapabilities({
    isWebGL2: true,
    rendererName: 'NVIDIA GeForce RTX 4070',
    vendorName: 'NVIDIA',
    maxTextureSize: 16384,
    maxTextureUnits: 32,
    extColorBufferFloat: true,
    extColorBufferHalfFloat: true,
    oesTexFloatLinear: true,
    oesTexHalfFloatLinear: true,
    isMobilePerf: false,
    isSoftwareGl: false,
  });
  assert.equal(caps.canUseFloatDataTextures, true);
  assert.equal(caps.canUsePmremEnv, true);
  assert.equal(caps.recommendedPostFxMode, 'full-half-float');
  assert.equal(caps.activeFallbacks.length, 0);
});

test('mobile without half-float linear disables PMREM but preserves WebGL2 SDR color grading', () => {
  const caps = evaluateGpuCapabilities({
    isWebGL2: true,
    rendererName: 'Mali-G68 MC4',
    vendorName: 'ARM',
    maxTextureSize: 4096,
    maxTextureUnits: 16,
    extColorBufferFloat: false,
    extColorBufferHalfFloat: true,
    oesTexFloatLinear: false,
    oesTexHalfFloatLinear: false,
    isMobilePerf: true,
    isSoftwareGl: false,
  });
  assert.equal(caps.canUseFloatDataTextures, false);
  assert.equal(caps.canUsePmremEnv, false);
  assert.equal(caps.recommendedPostFxMode, 'sdr-unsigned-byte');
  assert.ok(caps.activeFallbacks.includes('pmrem:disabled-hemi-lighting'));
});

test('desktopGlOverride runs full desktop pipeline on mobile hardware for parity testing', () => {
  const caps = evaluateGpuCapabilities({
    isWebGL2: true,
    rendererName: 'Apple GPU',
    vendorName: 'Apple',
    maxTextureSize: 8192,
    maxTextureUnits: 16,
    extColorBufferFloat: true,
    extColorBufferHalfFloat: true,
    oesTexFloatLinear: true,
    oesTexHalfFloatLinear: true,
    isMobilePerf: true,
    isSoftwareGl: false,
    desktopGlOverride: true,
  });
  assert.equal(caps.canUsePmremEnv, true);
  assert.equal(caps.recommendedPostFxMode, 'full-half-float');
  assert.equal(caps.activeFallbacks.length, 0);
});

test('mobile with capable WebGL2 half-float uses SDR HDRI & SDR postFX safely', () => {
  const caps = evaluateGpuCapabilities({
    isWebGL2: true,
    rendererName: 'Adreno (TM) 740',
    vendorName: 'Qualcomm',
    maxTextureSize: 4096,
    maxTextureUnits: 16,
    extColorBufferFloat: true,
    extColorBufferHalfFloat: true,
    oesTexFloatLinear: true,
    oesTexHalfFloatLinear: true,
    isMobilePerf: true,
    isSoftwareGl: false,
  });
  assert.equal(caps.canUseFloatDataTextures, false);
  assert.equal(caps.canUsePmremEnv, true);
  assert.equal(caps.recommendedPostFxMode, 'sdr-unsigned-byte');
  assert.ok(caps.activeFallbacks.includes('hdri:sdr-unsigned-byte'));
});

test('software GL uses safe direct render and disables PMREM', () => {
  const caps = evaluateGpuCapabilities({
    isWebGL2: true,
    rendererName: 'SwiftShader Device',
    vendorName: 'Google',
    maxTextureSize: 8192,
    maxTextureUnits: 16,
    extColorBufferFloat: true,
    extColorBufferHalfFloat: true,
    oesTexFloatLinear: true,
    oesTexHalfFloatLinear: false,
    isMobilePerf: false,
    isSoftwareGl: true,
  });
  assert.equal(caps.canUsePmremEnv, false);
  assert.equal(caps.recommendedPostFxMode, 'direct-render');
});

test('sanitizeGlbCarMetalness prevents omitted glTF metallicFactor=1.0 from blacking out cars', () => {
  assert.ok(
    sanitizeGlbCarMetalness({
      rawMetalness: 1.0,
      hasMetalnessMap: false,
      isGlassOrChrome: false,
      hasEnvMap: true,
    }) <= 0.35
  );
  assert.ok(
    sanitizeGlbCarMetalness({
      rawMetalness: 1.0,
      hasMetalnessMap: false,
      isGlassOrChrome: false,
      hasEnvMap: false,
    }) <= 0.14
  );
  assert.ok(
    sanitizeGlbCarMetalness({
      rawMetalness: 0.95,
      hasMetalnessMap: false,
      isGlassOrChrome: true,
      hasEnvMap: false,
    }) <= 0.2
  );
});
