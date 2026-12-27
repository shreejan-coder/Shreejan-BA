# Drift Race Nepal — Development Progress Report

Last updated: 2026-12-25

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

## Last Turn — Old Tree Removal, New Mobile Controls, Anime Lighting/Clouds & Simplified Graphics UI
- **Status**: **COMPLETE & VERIFIED**
- **Old Procedural Trees Removed** (`src/game/ChunkManager.ts`, `src/game/models.ts`, `src/game/foliageParticles.ts`, `src/game/vegetationModels.ts`):
  - Removed all procedural tree geometry/material paths (`createTree` calls, pine stick-branch trunks, scalloped flat leaf cards, and the blocky flat-shaded chautara tree canopy while preserving the stone chautara plinth, steps, and shrine).
  - Mounted approved GLB green anime trees centered atop chautara platforms; preserved original exported GLB normals (removed unconditional `geo.computeVertexNormals()` on non-indexed geometry) and kept opaque RGB GLB textures intact with matte roughness (`0.80–0.86`), gentle wind sway, and subtle crown backlighting translucency.
  - Disabled falling green leaves completely; pink sakura petals emit strictly inside cherry blossom zones.
- **New Mobile Control Icons & Scoped Touch CSS** (`public/assets/controls/*.png`, `src/game/mobileControls.ts`, `src/components/TouchControlsOverlay.tsx`, `src/index.css`, `src/App.tsx`):
  - Sliced all 8 transparent painterly matte dark-grey buttons from the uploaded sprite sheet (`steer_left`, `steer_right`, `btn_drift`, `pause`, `camera`, `nitro`, `pedal_brake`, `pedal_gas`) with crisp de-fringed edges and matched aspect ratios.
  - Scoped `user-select: none`, `-webkit-touch-callout: none`, drag/tap-highlight rules strictly to active gameplay (`.gameplay-container`, `.mobile-controls`) so menus, lobby text, room codes, inputs, and chat remain selectable.
- **Anime Rendering, Shadows, Sky & Clouds** (`src/game/timeCycle.ts`, `src/game/worldBuilder.ts`, `src/game/skyShader.ts`, `src/game/RallyEngine.ts`):
  - Upgraded `driftingClouds` from faceted dodecahedrons to smooth semi-transparent `SphereGeometry(1, 14, 10)` puffs matching the dual-layer painterly sky shader.
  - Upgraded the Himalayan river to an animated stylized flow shader with ripples, Fresnel sky reflection, sun sparkle, and shoreline foam; replaced bright yellow distant hill tones with soft painterly greens.
  - Upgraded GPU shadows to `PCFSoftShadowMap` with refined bias/normalBias/radius.
  - Lifted shadow fill and horizon light in `morning`, `afternoon`, and `golden_hour` presets to eliminate crushed black hillside shadows while keeping `morning` sun elevation below one-third of `afternoon` (`timeCycle.test.ts` passes).
- **Simplified Graphics Settings** (`src/game/graphicsSettings.ts`, `src/components/SettingsModal.tsx`):
  - Added `'auto'` preset alongside `Low / Medium / High / Ultra`, and simplified the Graphics tab strictly to presets, Resolution Scale, FPS Limit, Auto Optimization, and Show FPS (no Bloom toggle).
- **Verification**:
  - `npx --yes tsx --test src/game/*.test.ts`: **97 / 97 PASS** (including `timeCycle.test.ts` 3/3 after lighting polish).
  - Playwright captures verified with 0 console/page errors across `.playwright-cli/desktop_afternoon_v2.png`, `.playwright-cli/mobile_morning_v2.png`, and `.playwright-cli/desktop_golden_hour_v2.png` (plus earlier Graphics Settings and 8/8 touch icon checks).
  - **Note**: Physical iPhone Safari touch/selection behavior could not be tested directly in the headless Linux container environment.

## Last Turn — Anime Sky, Real Circular Moon, Pinpoint Stars, Shader Nitro & Cinematic Preset
- **Status**: **COMPLETE & VERIFIED**
- **Mobile Controls & iPhone Safari Protection** (`src/components/TouchControlsOverlay.tsx`, `src/game/mobileControls.ts`, `src/index.css`, `src/App.tsx`):
  - Verified strictly one `TouchControlsOverlay` renders with all 8 extracted matte dark-grey PNG buttons (`public/assets/controls/*.png`) and added `?v=2` cache-busting so mobile browsers drop old cached buttons immediately.
  - Hardened CSS selectors across `.gameplay-container`, `canvas`, `.mobile-controls`, `.mobile-controls *`, `.game-hud`, and `.game-hud *`, explicitly exempting editable inputs (`input`, `textarea`, `select`, `[contenteditable="true"]`), and added gameplay-only `selectstart`, `contextmenu`, `dragstart`, and iOS Safari `gesturestart`/`gesturechange`/`gestureend` guards in `App.tsx`.
- **Anime Sky, Cumulus Clouds, Real Moon & Pinpoint Stars** (`public/assets/moon.png`, `src/game/skyShader.ts`, `src/game/worldBuilder.ts`, `src/game/timeCycle.ts`, `src/game/RallyEngine.ts`):
  - Rebuilt `skyShader.ts` with domain-warped 4-octave FBM towering cumulus banks, stepped sunlit white crests and cool blue/lavender shadows, smaller distant cloud puffs, and delicate high-altitude cirrus streaks; hid the legacy 3D sphere cloud blobs completely.
  - Extracted the user's real full-moon photo onto a clean transparent circular 512×512 PNG (`public/assets/moon.png`) and replaced the oval disc mesh with a camera-facing `THREE.Sprite` + soft radial glow halos (100% circular from any viewing angle).
  - Replaced the giant 28m square `PointsMaterial` stars with a 780-star GLSL circular twinkling pinpoint starfield (`gl_PointCoord` radial falloff, varied sizes, subtle warm/cool tints).
  - Tuned clear-day `cloudOpacity` to `0.92` and clear-night to `0.22` so daytime clouds pop and night stars/moon stay crisp.
- **Layered Additive Nitro Exhaust Plumes** (`src/game/RallyEngine.ts`):
  - Replaced static blue `ConeGeometry` cones with crossed volumetric-style GLSL shader plumes (white-hot inner core, stage-tinted plasma sheath, pulsing shock diamonds, additive soft edges) plus a dynamic rear exhaust bounce `PointLight` on the player car (skipped on software GL / low effects tier) and synchronized remote multiplayer flames.
- **Simplified Graphics Settings with Cinematic Preset** (`src/game/graphicsSettings.ts`, `src/components/SettingsModal.tsx`, `src/game/graphicsSettings.test.ts`):
  - Added `Cinematic` preset alongside `Auto / Low / Medium / High / Ultra` with `Resolution Scale`, `Render Distance`, `FPS Limit`, `Shadow Quality`, `Effects Quality`, `Auto Optimization`, and `Show FPS` (zero Bloom toggle).
- **Verification**:
  - `npx --yes tsx --test src/game/*.test.ts`: **97 / 97 PASS**.
  - `compile_applet` (`vite build`) & `lint_applet` (`tsc --noEmit`): **PASS** (0 errors).
  - Playwright captures verified with 0 console/page errors: `.playwright-cli/anime_afternoon.png`, `.playwright-cli/anime_night_moon.png`, `.playwright-cli/anime_golden_hour.png`, `.playwright-cli/settings_cinematic.png` (`HAS_BLOOM_TEXT: false`), and `.playwright-cli/mobile_controls_v2.png` (8/8 `?v=2` buttons loaded, no duplicate overlays).
- **Remaining / Untested Scope**:
  - Physical iPhone Safari/Chrome & Android Chrome long-press/pinch testing, dedicated GPU FPS profiling, live Firebase multiplayer sync verification, and additional high-cost rock displacement mapping were not executed inside this container environment.

## Last Turn — Advanced Graphics & Rendering Upgrade (HDRI, FBM Particles, Ribbon Skids, Ridged Noise, Selective Bloom & Grading)
- **Status**: **COMPLETE & VERIFIED**
- **Sky-Matched HDRI Environment Lighting** (`src/game/hdriEnvironment.ts`):
  - Replaced neutral gray `RoomEnvironment()` with cached equirectangular anime sky-dome HDRI textures prefiltered through `PMREMGenerator` for `morning`, `afternoon`, `golden_hour`, and `night` (lower resolution on mobile/software GL, float->byte fallback, smooth phase swapping & `environmentIntensity` blending).
- **GPU-Instanced Animated Particle System** (`src/game/particleSystem.ts`):
  - Replaced static smoke billboard sprites with procedural 3-octave FBM noise erosion/turbulence drift smoke & surface dust (soft wind drift, rear-wheel placement, zero white circular blobs), bouncing gravel/dirt pebbles with gravity, HDR emissive cyan/violet/gold nitro sparks, and distance-culled river gorge mist near the steel bridge.
- **Continuous Curved Ribbon Skid Decals** (`src/game/skidDecals.ts`):
  - Replaced disconnected rectangular `InstancedMesh` quads with a pooled continuous ribbon `BufferGeometry` connecting consecutive left/right rear wheel contact samples with twin-groove tread shading, surface-matched tinting (rubber, mud/gravel ruts, snow), age-based fade, teleport/airborne breaks, and local remote multiplayer trail generation (zero Firebase payload).
- **Ridged Procedural Noise & Strata Vertex Shading** (`src/game/terrainHeight.ts`, `src/game/ChunkManager.ts`):
  - Added deterministic `ridgedFbm` and `domainWarpedFbm`, sculpted strictly onto off-road mountain crests, Mustang sandstone canyon walls, and northern Himalayan foothills (road corridors 100% preserved).
- **Selective HDR Bloom, Regional/TOD Color Grading & Smoothed Peripheral Motion Blur** (`src/game/postProcessing.ts`, `src/game/RallyEngine.ts`):
  - Integrated high-threshold (`1.04`) selective `UnrealBloomPass` strictly on `Ultra` (`0.22`) & `Cinematic` (`0.28`) presets when `!isSoftwareGl` (**no Bloom UI toggle added to `SettingsModal.tsx`**).
  - Upgraded `CINEMATIC_GRADE_SHADER` with regional/time-of-day split-tone shadows/highlights and smoothed peripheral speed blur that resets cleanly on camera switch/stage reset.
  - Tuned directional shadow softness radius per tier (`ultra`: `2.4`, `high`: `1.8`, `medium`: `1.2`, `low`: `1.0`).
- **Verification**:
  - `npx --yes tsx --test src/game/*.test.ts`: **105 / 105 PASS** (including `advancedGraphics.test.ts`, `roadAudit.test.ts`, `roadValidation.test.ts`, and `timeCycle.test.ts`).

## Last Turn — Mountain, Road Material, Cloud & Afternoon Color Correction Overhaul
- **Status**: **COMPLETE & VERIFIED**
- **Procedural Himalayan Mountain Ranges** (`src/game/himalayanMountains.ts`, `src/game/worldBuilder.ts`, `src/game/showroom.ts`):
  - Removed all `ConeGeometry` pyramid background mountains across both the open world (`Outer_Ridge_*`, `Northern_Foothill_*`, `Himalayan_Peak_*`, `Himalayan_Shoulder_*`) and the garage bay window (`showroom.ts`).
  - Replaced them with layered continuous vertex-colored heightfield ridges (`inner_foothills`, `mid_ridges`, `far_himalayas`) using `ridgedFbm`, `domainWarpedFbm`, erosion gullies, true triangle-slope rock/snow shedding, linear RGB conversion, and `#8CABB9` / `#F3F5F3` Himalayan hues.
- **Matte Road Materials & Zero Dry Glare** (`src/game/textures.ts`, `src/game/worldBuilder.ts`):
  - Rebuilt `dryPavement`, `wetPavement`, and `gravelRoad` diffuse/roughness/normal maps: neutral `#62666B` anime asphalt with organic patches, aggregate grain, hairline cracks, dusty edge bleed, and `#B6A080` matte dirt/gravel.
  - Enforced `roughness: 1.0`, `metalness: 0.0`, and `envMapIntensity: 0.0–0.02` on clear weather (`wet_pavement` only gains subtle damp reflection when `weather === 'rain'`). Zero road geometry or collision changes.
- **Layered Animated Anime Clouds & Subtle Cloud Shadows** (`src/game/skyShader.ts`, `src/game/ChunkManager.ts`, `src/game/RallyEngine.ts`):
  - Rebuilt the sky dome shader into 3 wind-animated layers (distant horizon puffs, sculpted billowing cumulus banks with `#F3F5F3` sunlit tops / soft blue-gray undersides / Mie silver lining, and delicate high cirrus wisps) with optimized octave counts and `uCloudDetail` scaled automatically by existing graphics presets (no new UI sliders).
  - Added lightweight drifting world-space cloud shadows on desktop/high-end terrain (`!isSoftwareGl && !isMobilePerf`).
- **Afternoon-Only Palette & Color Grading** (`src/game/timeCycle.ts`, `src/game/hdriEnvironment.ts`, `src/game/postProcessing.ts`, `src/game/ChunkManager.ts`):
  - Updated strictly the `afternoon` preset (`#65B5E8` sky, `#F3F5F3` clouds, `#FFF2D9` sunlight, `#7DA84D` grass, `#3F763C` foliage, `#345747` vegetation shadows, `#8CABB9` distant mountains, `#62666B` asphalt, `#B6A080` dirt) and neutralized the cyan cast on white vehicle paint. `morning`, `golden_hour`, and `night` presets were left 100% untouched.
- **Verification**:
  - `compile_applet` (`vite build`) & `lint_applet` (`tsc --noEmit`): **PASS**.
  - Unit tests: **107 / 107 PASS** (including `himalayanMountains.test.ts`, `roadAudit.test.ts`, `roadValidation.test.ts`, `timeCycle.test.ts`).
  - Live Playwright Chromium captures verified with **0 console errors** across afternoon dirt road, afternoon dry asphalt, garage showroom bay, golden hour + rain, and moonlit night.
