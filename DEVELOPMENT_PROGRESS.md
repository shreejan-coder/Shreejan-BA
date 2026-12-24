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

## Last Turn — Custom Anime GLB Vegetation Import, Matte Roads & Simplified Graphics UI
- **Status**: **COMPLETE & VERIFIED**
- **Imported GLB Vegetation** (`src/game/vegetationModels.ts`, wired in `src/game/ChunkManager.ts` and `src/game/RallyEngine.ts`):
  - Loads all 5 uploaded assets once from `/public/models/` (`200 OK` verified in browser): `jabami_anime_tree_v3.glb`, `jabami_anime_tree_v4.glb`, `jabami_anime_tree_v5.glb`, `jabami_anime_sakura_blossom.glb` (split into 3 individual sakura trees), and `jabami_anime_bush_v1.glb` (split into 4 individual bush variants).
  - Converted foliage materials to crisp `alphaTest` cutout with matching `MeshDepthMaterial` leaf shadows, preserved original colors/textures/shapes, centered bases at `y=0`, and kept wind sway anchored at ground level.
  - Natural green GLB trees dominate (~90%+ of hills); curated GLB sakura zones aligned to real track/temple coordinates (`Katunje Entrance`, `Dandagaun Temple`, `Hairpin Blossom Bend`, `Ridge Viewpoint`, `Rain Temple Bend`); GLB bushes scattered in irregular clusters around trees and roadsides; Mustang desert (`wind_valley`) preserved with grounded scrub (`localSlope < 0.52`, minimum surrounding height anchor).
- **Falling Petals & Fallen Roadside Petals** (`src/game/foliageParticles.ts`, `src/game/ChunkManager.ts`):
  - Pooled drifting small soft-pink sakura petals near curated sakura zones and subtle green leaves in lush forests (zero in Mustang desert), plus flat matte fallen roadside petals.
- **Matte Roads & Short Anime Grass** (`src/game/textures.ts`, `src/game/worldBuilder.ts`, `src/game/ChunkManager.ts`):
  - Eliminated all circular white/dark spots, puddles, clearcoat, and glossy reflections across dry asphalt, wet asphalt, and gravel roads.
  - Upgraded terrain texture to soft painterly meadow strokes, softened hillside vertex colors to natural sage/meadow/olive greens, and shortened roadside grass tufts.
- **Bloom Removed & Simplified Graphics Settings** (`src/game/postProcessing.ts`, `src/game/timeCycle.ts`, `src/game/graphicsSettings.ts`, `src/components/SettingsModal.tsx`):
  - Completely removed `UnrealBloomPass` and all Bloom settings/UI (`hasBloomText: 0`).
  - Simplified presets to 4 tiers (`Low`, `Medium`, `High`, `Ultra` + `Auto Detect` + `Reset Default`, label shows `Custom` when tweaked) with clean grouped controls (`Display & Performance`, `Environment`, `Lighting`, `Driving Effects`).
  - Fixed `loadGraphicsSettings` so partial saved preset entries merge cleanly on top of their named preset config rather than falling back to a different hardware preset.
- **Verification**:
  - `compile_applet` (`vite build`): PASS
  - `lint_applet` (`tsc --noEmit`): PASS
  - Unit tests (`npx --yes tsx --test src/game/*.test.ts`): 97 / 97 PASS (re-verified `graphicsSettings.test.ts` 5/5 PASS after final `loadGraphicsSettings` fix)
  - Playwright captures (`1440x900`, 0 console errors, all 5 GLBs returned `200 OK`):
    - `.playwright-cli/v4-katunje.png` — GLB sakura framing Katunje entrance, matte asphalt, zero road spots/shine.
    - `.playwright-cli/v4-hills-green.png` — GLB green anime trees lining both sides of sweeping hills, matte dirt road, distant temple & sakura bend.
    - `.playwright-cli/v5-mustang.png` — Clean Mustang desert canyon with grounded scrub (zero floating bushes).
    - `.playwright-cli/v5-settings-gfx.png` — Clean 4-preset Graphics settings tab (`HIGH` populates all `High` / `100%` / `115%` values accurately, zero Bloom option).

