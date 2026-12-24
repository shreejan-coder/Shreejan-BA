# Drift Race Nepal — Development Progress Report

Last updated: 2026-12-24

## Current Status
- **White Screen**: **FIXED** — Removed duplicate `const timeParam` declaration and invalid `engine.setTimeOfDay()` call in `src/App.tsx` (time of day is applied cleanly via `bootCareer` before constructing `RallyEngine`).
- **Build & Type Check**: `tsc --noEmit` (`lint_applet`) and `vite build` (`compile_applet`) both pass with 0 errors.
- **Unit Tests**: All 16 tests pass across `carModels.test.ts`, `graphicsSettings.test.ts`, `licensePlate.test.ts`, `mobileControls.test.ts`, and `shrijanHouse.test.ts`.
- **Console Errors**: 0 errors on title, afternoon, golden hour, night + rain, and mobile touch gameplay (only standard browser autoplay warning for Web Audio before user gesture).

## Verified Features
- **Cinematic Graphics Pipeline**
  - Atmospheric 3-stop GLSL sky dome (`src/game/skyShader.ts`), refined warm Himalayan golden-hour preset (`src/game/timeCycle.ts`).
  - Feathered twin-beam night headlight ground pool (`src/game/textures.ts`) — eliminated rectangular clipped box edge.
  - Smooth wet asphalt texture & reduced normal banding (`src/game/textures.ts`, `src/game/worldBuilder.ts`) — eliminated repeating oval puddle discs and horizontal streetlight striping.
  - Soft radial moon glow halo (`src/game/worldBuilder.ts`) — eliminated hard concentric ring discs around the moon.
  - Camera-anchored rain streaks & snow points, surface-tinted dust/smoke & tire marks, wind-swaying crossed botanical grass/wildflower cards (`src/game/ChunkManager.ts`, `src/game/RallyEngine.ts`).
  - `CinematicPostProcessor` (`EffectComposer`, `UnrealBloomPass`, color grading, vignette, speed motion blur) with safe SwiftShader / software GL fallback.
- **Graphics & Performance Optimization**
  - 7 presets (`ultra_low`, `low`, `medium`, `high`, `ultra`, `cinematic`, `custom`) with hardware capability probe, FPS limiter, adaptive resolution scaling, render distance scaling, grass density scaling, shadow resolution/distance, and tire mark limit.
  - `vehicleMaterialQuality` (`standard` | `pbr` | `clearcoat`) wired live in `RallyEngine.applyVehicleMaterialQualityToRig()` including contact blob shadow boost when `shadowQuality === 'contact'`.
- **Mobile Controls & Settings UI**
  - All 8 mobile control button PNGs exist and load with zero 404s in `/public/assets/controls/`:
    - Existing: `steer_left.png`, `steer_right.png`, `btn_drift.png`, `pedal_brake.png`, `pedal_gas.png`
    - Newly generated matching beveled charcoal/sage PNGs: `nitro.png`, `pause.png`, `camera.png`
  - `SettingsModal.tsx` upgraded with `General | Graphics | Mobile` tabs including `Steering Sensitivity` (`50%–160%`) wired live into `RallyEngine.setTouchSteeringSensitivity()`.
  - Interactive draggable `Edit Control Layout` mode with per-button Size/Alpha sliders, overlap detection, Save, Reset, and Cancel.
  - `PauseModal` hidden cleanly while editing mobile control layout; fixed `Golden Hour` button label overflow on compact landscape screens.

## Partial / Remaining Items (Future Polish)
- `fernCard` texture is generated in `src/game/textures.ts` but not yet scattered as instanced ferns in `src/game/ChunkManager.ts`.
- `waterReflectionQuality`, `nitroEffectsQuality`, and `textureQuality` exist in `GraphicsSettings` data model / presets but are not currently exposed as separate sliders in `SettingsModal.tsx` (no dead UI controls shown).
- Physical iOS/Android hardware touch/thermal testing and live multi-user Firebase RTDB multiplayer room sync were not executed in this headless container environment.

## Key Files Modified This Session
- `src/App.tsx` — Fixed duplicate `timeParam` white screen; wired `steeringSensitivity`; hid `PauseModal` during touch layout editing.
- `src/game/ChunkManager.ts` — Widened `grassGeo`/`flowerGeo` types to `THREE.BufferGeometry`.
- `src/game/RallyEngine.ts` — Wired `applyVehicleMaterialQualityToRig()`, contact shadow disc boost, and `setTouchSteeringSensitivity()`.
- `src/game/mobileControls.ts` — Aligned all 8 asset paths to real files in `/public/assets/controls/`; added `steeringSensitivity`.
- `src/game/mobileControls.test.ts` — Added disk existence assertions for all 8 PNGs and `steeringSensitivity` clamp tests.
- `src/game/textures.ts` — Fixed boxy `headlightPool` with feathered twin beams; smoothed `wetPavement` puddles & normal strength.
- `src/game/timeCycle.ts` — Refined `golden_hour` palette to natural warm sunset tones.
- `src/game/worldBuilder.ts` — Softened moon glow halo and `wet_pavement` normalScale.
- `src/components/SettingsModal.tsx` — Added `Steering Sensitivity` slider under Mobile tab.
- `src/components/PauseModal.tsx` — Fixed `Time of Day` button wrapping/clipping on compact landscape viewports.
- `src/game/carModels.test.ts`, `src/game/licensePlate.test.ts`, `src/game/shrijanHouse.test.ts` — Added 14 new `ProceduralTextureSet` stub properties.
- `public/assets/controls/nitro.png`, `public/assets/controls/pause.png`, `public/assets/controls/camera.png` — Generated matching crisp transparent PNG button assets.

## Last Stable Checkpoint
- `tsc --noEmit`: PASS
- `vite build`: PASS
- Unit tests (`npx --yes tsx --test`): 16/16 PASS
- Browser verification: Desktop title, afternoon, golden hour, night+rain, mobile landscape controls (`844x390`), and touch layout editor checked.
