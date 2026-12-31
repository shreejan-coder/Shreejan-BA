# Drift Race Nepal — Mobile Repair Progress Checkpoint

## Completed Phases
- **Phase 1 (Backup)**: Created and verified `.backup/pre_complete_mobile_repair_20261231.tar.gz` (255 MB, `tar -tzf` passed). Existing backups in `.backup/` preserved untouched.
- **Phase 2 (Audit)**:
  - Verified all `Car 1..7.glb` and `jabami_anime_*.glb` headers/embedded RGB PNGs on disk.
  - Confirmed `public/models/attack/` (`01_Hornet.glb`..`07_Jackal.glb`, `fleet.json`) do not exist in the workspace.
  - Confirmed `DISABLE_CAR_COLOR_CUSTOMIZATION_ON_MOBILE = true` is wired across `carPaint.ts`, `WorkshopScreen.tsx`, `GarageModal.tsx`, `MultiplayerModal.tsx`, `RallyEngine.ts`, and `RemoteVehicleController.ts`.
  - Found and resolved remaining rendering, grounding, memory leak, adaptive-quality, multiplayer, and diagnostics gaps.
- **Phase 3 & 4 (Rendering, Lighting, Materials, Grounding)**:
  - `src/game/postProcessing.ts`: Added `uSdrMode` shadow-preserving lift for mobile `sdr-unsigned-byte` FBOs so OutputPass ACES does not over-darken clamped linear highlights.
  - `src/game/vegetationModels.ts`: Included variant kind in `customProgramCacheKey` (`v3`) and clamped final shader RGB to non-negative values on mobile WebGL2.
  - `src/game/ChunkManager.ts`: Fixed roadside bush grounding by sampling center + 4 footprint corners and embedding at `minBushY - 0.24` (prevents floating on steep snowy slopes).
  - `src/game/RallyEngine.ts`: Refreshed player, bot, AND remote vehicle materials whenever `envMap` toggles or WebGL context restores, and forced `shadowMap.needsUpdate = true` on context restore.
- **Phase 5 (Memory Leaks & Adaptive Quality)**:
  - `src/game/models.ts`: Added `ownedMaterials`/`ownedGeometries` tracking on `RallyCarRig` and exported safe `disposeRallyCarRig()` (never disposes shared GLB templates or shared textures).
  - `src/game/RallyEngine.ts`: Called `disposeRallyCarRig()` in `rebuildPlayerCarMeshOnly()` and `clearBotMeshes()`.
  - `src/multiplayer/RemoteVehicleController.ts`: Called `disposeRallyCarRig()` in `disposeEntityVisuals()`, reused per-entity nametag `<canvas>`/`CanvasTexture` in place, bumped distance bucket to 15 m, and exposed `applyMaterialQuality()`.
  - `src/game/graphicsSettings.ts` + `RallyEngine.ts`: Replaced permanent one-way `adaptiveLowQuality` lock with reversible hysteresis (`stepAdaptiveLowQuality`).
- **Phase 6 & 7 (Multiplayer & Attack Mode)**:
  - `src/multiplayer/RtdbTransport.ts`: Tuned `RTDB_TELEMETRY_INTERVAL_MS` from 65 ms (~15 Hz) to 95 ms (~10.5 Hz), recorded ping/sendRateHz/bytesSentKb/listener count, exposed `getDiagnostics()`.
  - `src/multiplayer/NetworkInterpolation.ts`: Added rolling inter-packet jitter tracking and `getDiagnostics()`.
  - `src/multiplayer/NetworkManager.ts`: Forwarded `getDiagnostics()`.
  - `src/game/attackVisuals.ts`: Switched `seenEventIds` eviction from full `.clear()` to FIFO half-eviction (prevents active event replay) and pooled ring `MeshBasicMaterial` + `Mesh` instances.
- **Phase 9 (Diagnostics)**:
  - `src/game/types.ts`, `src/game/particleSystem.ts`, `src/game/RallyEngine.ts`, `src/App.tsx`, `src/components/RaceHud.tsx`: Added `p95FrameTimeMs`, `activeParticles`, `adaptiveLowQuality`, live `net` stats, `shadow`/`ao` shader views, and a sanitized **Copy JSON** button in `?diag=1`.
  - Preserved `database.rules.json`, desktop brightness (`0.7`), mobile brightness (`1.5`), car color customization on PC, and existing assets untouched.

## Pending Verification
- Unit tests (`tsx --test`)
- `compile_applet` + `lint_applet`
- `restart_dev_server` + live `playwright-cli` checks (desktop + mobile landscape)
