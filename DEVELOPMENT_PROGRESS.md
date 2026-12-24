# Drift Race Nepal — Development Progress Report

Last updated: 2026-12-24

## Current Status
- **Road Geometry, Smooth Turning & Vehicle Jump Glitch Fix (Priority 1)**: **COMPLETE & VERIFIED** — Upgraded all 5 road segments to centripetal Catmull-Rom (`alpha = 0.5`) with smoothed elevation/banking, rounded the `ridge_road` upper hairpin switchback, tucked inner shoulder seams cleanly beneath the road deck to eliminate corner folding/z-fighting, and smoothed/speed-gated low-speed crest airtime in `src/game/physics.ts`. All segments report `foldRoad=0`, `foldShoulder=0`, `foldWall=0`, `maxSlopeJump<=0.0061`, `maxBankJump<=0.0033`, and low-speed (~25 km/h) hairpin traversal stays grounded (`maxAbsVy < 1.5`).
- **Anime-Inspired 3D Graphics & Environment Overhaul (Priority 2)**: **COMPLETE & VERIFIED** — Smooth matte warm-slate anime asphalt with crisp white edge stripes and double-yellow center line, warm painterly packed-earth gravel roads, lush emerald/jade hillsides without yellow-olive road-cut smears, branching trunks with warm ridged bark and fuller alpha-cutout broadleaf/sakura blossom/crimson rhododendron/Himalayan pine canopy cards (wind sway + depth shadow materials), and dense roadside grass tufts, instanced ferns (`fernCard`), and wildflowers gated cleanly on `grassDensityScale > 0`. Mustang valley (`wind_valley`) dry ochre desert aesthetic is fully preserved.
- **White Screen**: **FIXED** — Removed duplicate `const timeParam` declaration and invalid `engine.setTimeOfDay()` call in `src/App.tsx`.
- **Build & Type Check**: `tsc --noEmit` (`lint_applet`) and `vite build` (`compile_applet`) both pass with 0 errors.
- **Unit Tests**: **96 / 96 PASS** (0 fail, 0 skipped) via `npx --yes tsx --test src/game/*.test.ts`, including `roadValidation.test.ts` (3/3) and `roadAudit.test.ts` (6/6).
- **Console Errors**: 0 errors across all Playwright v2 verification captures (only expected Web Audio autoplay warning before first user gesture).

## Verified Features
- **Road Geometry & Physics Polish**
  - `src/game/tracks.ts` — Centripetal Catmull-Rom (`alpha = 0.5`), phantom endpoints, 3-pass elevation/banking smoothing, rounded `ridge_road` upper hairpin switchback.
  - `src/game/physics.ts` — Clamped/smoothed grounded `vy` and speed-gated crest airtime to stop phantom low-speed launches.
  - `src/game/worldBuilder.ts` — Tucked inner shoulder seam under road deck (`edgeYa - 0.012`), matte anime `dry_pavement` & `gravel` material tuning.
  - `src/game/roadAudit.ts` — Widened hairpin stacked-separation check radius to `96m` (actual min horizontal separation `69.1m`, `minV: 7.33m >= 6.0m`).
  - `src/game/roadValidation.test.ts` — Validates finite vectors/normals, zero folds across road/shoulder/wall, no cusp reversals, bridge continuity, and grounded low-speed hairpin traversal.
- **Anime-Inspired 3D Graphics & Environment**
  - `src/game/textures.ts` — Matte warm-slate `dryPavement`, painterly packed-earth `gravelRoad`, multi-blade `grassTuftCard`, warm ridged `barkTexture`, plus `broadleafLeafCard`, `blossomLeafCard`, `rhodoLeafCard`, and `pineNeedleCard`.
  - `src/game/ChunkManager.ts` — Branching broadleaf/pine trunks, fuller curved alpha-cutout canopy cards with lower mid-fork clusters, wind sway shader, lush emerald/moss hillside vertex shading (harvest patches pushed well back from steep road cuts), and instanced roadside grass/fern/wildflower scatter driven by `grassDensityScale > 0`.
  - `src/game/models.ts` — Upgraded `createTree('hairpin_flowering' | 'hairpin_spreading', foliageTextures?)` to branching limbs with layered alpha-cutout leaf cards.
- **Cinematic Graphics Pipeline & Optimization**
  - Atmospheric 3-stop GLSL sky dome (`src/game/skyShader.ts`), golden-hour preset (`src/game/timeCycle.ts`), feathered twin-beam night headlights, smooth wet asphalt, soft radial moon glow, `CinematicPostProcessor`, 7 graphics presets, and live `vehicleMaterialQuality` switching.
- **Mobile Controls & Settings UI**
  - All 8 mobile control button PNGs in `/public/assets/controls/`, `SettingsModal.tsx` (`General | Graphics | Mobile`) with `Steering Sensitivity` slider, and interactive `Edit Control Layout` mode.

## Untested Environments / Future Polish
- Physical iOS/Android hardware touch/thermal testing, real dedicated GPU FPS profiling, and live multi-user Firebase RTDB multiplayer room sync were not executed in this headless container environment.
- `waterReflectionQuality`, `nitroEffectsQuality`, and `textureQuality` exist in `GraphicsSettings` data model / presets and are not currently exposed as separate sliders in `SettingsModal.tsx`.

## Key Files Modified This Turn
- `src/game/ChunkManager.ts` — Enlarged broadleaf/blossom/rhodo/pine canopy cards with lower mid-fork clusters; shifted terrain vertex colors to lush emerald/moss-slate (eliminating yellow-olive road-cut smears while preserving Mustang ochre); gated roadside grass/ferns/wildflowers on `grassDensityScale > 0` instead of `!lowQualityMode`.
- `src/game/textures.ts` — Warmed/lightened `barkTexture` (`#735844` base with `#9c7d61` highlights).

## Last Stable Checkpoint
- `tsc --noEmit`: PASS
- `vite build`: PASS
- Unit tests (`npx --yes tsx --test src/game/*.test.ts`): 96/96 PASS
- Browser verification (`1440x900`, 0 console errors):
  - `.playwright-cli/v2-hairpin-fixed.png` — Smooth fold-free hairpin curve, lush emerald hills, roadside grass/ferns/wildflowers, fuller branching anime trees with warm bark.
  - `.playwright-cli/v2-anime-hills-day.png` — Clean village bend, emerald hills, smooth rally road, no yellow-olive slope smears.
  - `.playwright-cli/v2-anime-asphalt-sunset.png` — Smooth matte warm-slate asphalt, crisp white/double-yellow markings, glowing crimson rhododendron tree, golden-hour sky.
  - `.playwright-cli/v2-mustang-preserved.png` — Mustang desert canyon (`wind_valley`) preserved in dry ochre with zero green contamination.
