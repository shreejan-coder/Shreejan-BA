import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw, X } from 'lucide-react';
import { AuthGateModal } from './components/AuthGateModal';
import { FinishModal } from './components/FinishModal';
import { GarageModal } from './components/GarageModal';
import { GuestMigrationModal } from './components/GuestMigrationModal';
import { LoadingScreen } from './components/LoadingScreen';
import { MapMenuModal } from './components/MapMenuModal';
import {
  MultiplayerHudOverlay,
  type AttackHudDisplayState,
} from './components/MultiplayerHudOverlay';
import { MultiplayerModal } from './components/MultiplayerModal';
import { OrientationOverlay } from './components/OrientationOverlay';
import { PauseModal } from './components/PauseModal';
import { RaceHud } from './components/RaceHud';
import { SettingsModal } from './components/SettingsModal';
import {
  TouchControlsOverlay,
  type AttackTouchControlsProps,
} from './components/TouchControlsOverlay';
import { WorkshopScreen } from './components/WorkshopScreen';
import {
  ATTACK_ABILITY_DEFS,
  ATTACK_ITEM_DEFS,
  type AttackAbilityId,
} from './game/attackConfig';
import { shouldBypassCarColorCustomization } from './game/carPaint';
import {
  clearPendingRedirect,
  consumeGoogleRedirectResult,
  getFirebaseAuth,
  getFirebaseAvailability,
  normalizeAuthError,
  signOutFirebaseUser,
  startGoogleSignIn,
  subscribeToAuth,
  type FirebaseAvailability,
  type RedirectResultOutcome,
} from './firebase/client';
import {
  shouldAttemptGuestAccountLink,
  shouldReportRedirectFailure,
} from './firebase/authFlow';
import {
  applyStageCompletion,
  createDefaultCareerState,
  EVENTS_META,
  getMapMeta,
  purchaseGlbCar,
  resetCareerProgress,
  selectOwnedGlbCar,
  selectUnlockedEvent,
} from './game/career';
import {
  hasMeaningfulGuestProgress,
  mergeGuestCareerWithCloud,
} from './game/careerSync';
import {
  clearAccountCareerCache,
  clearGuestCareerLocal,
  executeAtomicCarPurchaseRtdb,
  executeAtomicRaceRewardRtdb,
  initializeNewPlayerAtomic,
  loadGuestCareerLocal,
  loadPlayerProfileFromRtdb,
  saveAccountCareerCache,
  saveFullMigratedProfile,
  saveGuestCareerLocal,
  savePlayerCareerTargeted,
  shouldApplyIncomingCloudUpdate,
  subscribeToPlayerProfile,
  touchPlayerLastLogin,
  type CloudSaveStatusKind,
  type PlayerCloudMetadata,
} from './game/playerCloudStore';
import {
  GLB_CAR_SPEC_BY_ID,
  GLB_CAR_SPECS,
  isValidGlbCarId,
} from './game/glbCarCatalog';
import {
  loadGraphicsSettings,
  saveGraphicsSettings,
  type GraphicsSettings,
} from './game/graphicsSettings';
import {
  loadMobileControlsConfig,
  saveMobileControlsConfig,
  type MobileControlsConfig,
} from './game/mobileControls';
import {
  detectDeviceCapabilities,
  exitLandscapeFullscreen,
  isFullscreenActive,
  isIphoneBrowser,
  isMobileTouchDevice,
  isStandaloneAppMode,
  readViewportSize,
  shouldRequireLandscape,
  shouldShowTouchControls,
  shouldUseCompactWorkshopLandscape,
  tryEnterLandscapeFullscreen,
  type DeviceCapabilities,
  type InputSourceKind,
  type MergedTouchInputs,
} from './game/inputMode';
import { canAwardMultiplayerResult } from './game/multiplayerPure';
import type {
  CompactTelemetryPayload,
  PlayerRaceStatus,
} from './game/multiplayerTypes';
import {
  advanceLoadingState,
  computeStageProgressPct,
  createIdleLoadingState,
  failLoadingSession,
  startLoadingSession,
  type LoadingActionKind,
  type LoadingPlayerStatus,
  type LoadingScreenState,
  type LoadingStageId,
} from './game/loadingProgress';
import {
  resolveActiveInGameModal,
  resolveBackAction,
} from './game/menuState';
import {
  RallyEngine,
  type GamepadMenuAction,
  type StageFinishPayload,
} from './game/RallyEngine';
import { loadSavedNickname } from './multiplayer/ConnectionManager';
import { NetworkManager } from './multiplayer/NetworkManager';
import type {
  ConnectionStatus,
  CreateRoomPayload,
  JoinRoomPayload,
  PublicRoomSummary,
  QuickPlayPayload,
  RaceStandingsItem,
  RoomSettings,
  RoomStateSnapshot,
  VehicleCustomization,
} from './multiplayer/types';
import type {
  BotDifficulty,
  CameraViewId,
  CarColorId,
  CareerState,
  EventId,
  FinishSummary,
  GameScreenState,
  GlbCarId,
  GlbCarLoadInfo,
  HudSnapshot,
  LocalWeatherPreview,
  TimeOfDayId,
} from './game/types';
import {
  findNextFocusableIndex,
  pickInitialFocusableIndex,
  type FocusCandidate,
  type MenuNavDirection,
} from './utils/gamepadMenuNav';
import { TouchClickGuard } from './utils/touchGuards';

interface AuthProfile {
  uid: string;
  displayName: string;
  photoUrl: string | null;
  email: string | null;
}

interface PendingGuestMigration {
  uid: string;
  guestCareer: CareerState;
  cloudCareer: CareerState;
  cloudHasData: boolean;
  cloudMeta: PlayerCloudMetadata | null;
}

interface MultiplayerResultsSummary {
  standings: RaceStandingsItem[];
  coinsEarned: number;
  wonRace: boolean;
  stageTime: number;
  playerPosition: number;
  alreadyAwarded: boolean;
}

const INITIAL_HUD: HudSnapshot = {
  screen: 'title',
  freeRoam: false,
  nearbyStartEvent: null,
  activeSegmentId: 'ridge_road',
  countdown: 3,
  countdownLabel: '3',
  elapsedTime: 0,
  speedKmh: 0,
  rpmNorm: 0.1,
  gear: 1,
  checkpointIndex: 0,
  totalCheckpoints: 7,
  progress: 0,
  surface: 'dry_pavement',
  carProgressS: 14,
  carX: -2220,
  carZ: 1120,
  carYaw: -Math.PI / 2,
  slipRatio: 0,
  isReversing: false,
  recoverHintVisible: false,
  racePosition: 7,
  totalRacers: 7,
  botDifficulty: 'medium',
  raceStandings: [],
  nitro: 0.5,
  nitroActive: false,
  nitroStage: 0,
  cameraMode: 'chase',
  gamepadConnected: false,
  perf: {
    fps: 60,
    frameTimeMs: 16.6,
    drawCalls: 0,
    loadedChunks: 0,
    triangles: 0,
  },
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RallyEngine | null>(null);
  const networkRef = useRef<NetworkManager | null>(null);

  const [career, setCareer] = useState<CareerState>(() => loadGuestCareerLocal());
  const [screen, setScreen] = useState<GameScreenState>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [finishSummary, setFinishSummary] = useState<FinishSummary | null>(null);
  const [showPerf, setShowPerf] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('diag') === '1';
    } catch {
      return false;
    }
  });
  const [garageOpen, setGarageOpen] = useState(false);
  const [garageFocusCarId, setGarageFocusCarId] = useState<GlbCarId | null>(null);
  const [focusedCarId, setFocusedCarId] = useState<GlbCarId>(
    () => loadGuestCareerLocal().selectedGlbCar
  );
  const [mapOpen, setMapOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'general' | 'graphics' | 'mobile'>('general');
  const [graphicsSettings, setGraphicsSettings] = useState<GraphicsSettings>(() =>
    loadGraphicsSettings()
  );
  const [mobileControlsConfig, setMobileControlsConfig] = useState<MobileControlsConfig>(() =>
    loadMobileControlsConfig()
  );
  const [editingTouchLayout, setEditingTouchLayout] = useState(false);
  const [weatherPreview, setWeatherPreview] = useState<LocalWeatherPreview>('clear');
  const [padToast, setPadToast] = useState<string | null>(null);

  // Firebase Auth & Cloud Sync State
  const [firebaseAvailability, setFirebaseAvailability] = useState<FirebaseAvailability>(
    () => {
      try {
        return getFirebaseAvailability();
      } catch (err) {
        return {
          configured: false,
          firestoreAvailable: false,
          rtdbAvailable: false,
          offline: true,
          reason:
            err instanceof Error
              ? err.message
              : 'Firebase is temporarily unavailable. Single-player works normally.',
          projectId: null,
        };
      }
    }
  );
  const [authUser, setAuthUser] = useState<AuthProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [guestSessionActive, setGuestSessionActive] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('drn_guest_session') === '1';
    } catch {
      return false;
    }
  });
  const [loadingState, setLoadingState] = useState<LoadingScreenState>(() =>
    createIdleLoadingState()
  );
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [linkingGuestOpen, setLinkingGuestOpen] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [cloudLoadError, setCloudLoadError] = useState<string | null>(null);
  const [cloudSaveStatus, setCloudSaveStatus] =
    useState<CloudSaveStatusKind>('idle');
  const [signingOut, setSigningOut] = useState(false);
  const [logoutWarning, setLogoutWarning] = useState<string | null>(null);
  const [purchaseBusy, setPurchaseBusy] = useState(false);
  const [authReloadNonce, setAuthReloadNonce] = useState(0);
  const authInFlightRef = useRef(false);
  const purchaseInFlightRef = useRef(false);
  const redirectResetTimerRef = useRef<number | null>(null);
  const redirectOutcomeRef = useRef<RedirectResultOutcome | null>(null);
  const authRestoredUserRef = useRef<boolean>(false);
  const redirectCheckCompletedRef = useRef<boolean>(false);
  const [pendingMigration, setPendingMigration] =
    useState<PendingGuestMigration | null>(null);

  // Real-Time Multiplayer State (Firebase Realtime Database)
  const [multiplayerOpen, setMultiplayerOpen] = useState(false);
  const [mpConnectionStatus, setMpConnectionStatus] =
    useState<ConnectionStatus>('disconnected');
  const [mpPingMs, setMpPingMs] = useState(0);
  const [mpSavedNickname, setMpSavedNickname] = useState<string>(() =>
    loadSavedNickname()
  );
  const [mpRoom, setMpRoom] = useState<RoomStateSnapshot | null>(null);
  const [mpPublicRooms, setMpPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [mpStandings, setMpStandings] = useState<RaceStandingsItem[]>([]);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpBusy, setMpBusy] = useState(false);
  const [mpFinalStandings, setMpFinalStandings] =
    useState<MultiplayerResultsSummary | null>(null);
  const [attackHud, setAttackHud] = useState<AttackHudDisplayState | null>(null);

  // Responsive / Capability Touch Detection & Orientation State
  const appShellRef = useRef<HTMLElement | null>(null);
  const [deviceCapabilities, setDeviceCapabilities] = useState<DeviceCapabilities>(
    () => detectDeviceCapabilities()
  );
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>(
    () => readViewportSize()
  );
  const [pausedByOrientation, setPausedByOrientation] = useState(false);
  const [fullscreenActive, setFullscreenActive] = useState(() => isFullscreenActive());
  const [standaloneMode, setStandaloneMode] = useState(() => isStandaloneAppMode());
  const [orientationHint, setOrientationHint] = useState<string | null>(null);
  const [lastInputSource, setLastInputSource] = useState<InputSourceKind>(() => {
    const caps = detectDeviceCapabilities();
    return caps.hasCoarsePointer || caps.isMobileViewportOrUa ? 'touch' : 'keyboard';
  });

  const [glbCarStatuses, setGlbCarStatuses] = useState<GlbCarLoadInfo[]>(() =>
    GLB_CAR_SPECS.map((s) => ({
      id: s.id,
      label: s.label,
      fileName: s.fileName,
      status: 'loading',
      error: null,
    }))
  );
  const [carErrorDismissed, setCarErrorDismissed] = useState(false);

  const careerRef = useRef(career);
  careerRef.current = career;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const focusedCarIdRef = useRef(focusedCarId);
  focusedCarIdRef.current = focusedCarId;
  const garageOpenRef = useRef(false);
  garageOpenRef.current = garageOpen;
  const mapOpenRef = useRef(false);
  mapOpenRef.current = mapOpen;
  const settingsOpenRef = useRef(false);
  settingsOpenRef.current = settingsOpen;
  const multiplayerOpenRef = useRef(false);
  multiplayerOpenRef.current = multiplayerOpen;
  const overlayOpenRef = useRef(false);
  overlayOpenRef.current =
    garageOpen || mapOpen || settingsOpen || multiplayerOpen || Boolean(pendingMigration);
  const prevPadConnectedRef = useRef(false);
  const gamepadFocusedElRef = useRef<HTMLElement | null>(null);
  const requiresLandscapeRef = useRef(false);

  const authUserRef = useRef<AuthProfile | null>(null);
  authUserRef.current = authUser;
  const authSessionTokenRef = useRef(0);
  const cloudMetaRef = useRef<PlayerCloudMetadata | null>(null);
  const profileLoadedRef = useRef(false);
  profileLoadedRef.current = profileLoaded;
  const profileUnsubRef = useRef<(() => void) | null>(null);
  const guestMigratedRef = useRef(false);
  const pendingMigrationRef = useRef<PendingGuestMigration | null>(null);
  pendingMigrationRef.current = pendingMigration;
  const cloudSaveTimerRef = useRef<number | null>(null);
  const saveRetryTimerRef = useRef<number | null>(null);
  const saveRetryAttemptRef = useRef(0);
  const pendingSaveCareerRef = useRef<CareerState | null>(null);
  const saveInFlightRef = useRef<Promise<boolean> | null>(null);

  const mpRoomRef = useRef<RoomStateSnapshot | null>(null);
  mpRoomRef.current = mpRoom;
  const activeMpRunIdRef = useRef<string | null>(null);
  const activeMpLoadingRunIdRef = useRef<string | null>(null);
  const loadingInFlightRef = useRef(false);
  const touchGuardRef = useRef<TouchClickGuard | null>(null);
  const lastLoadTaskRef = useRef<{
    action: LoadingActionKind;
    eventId: EventId;
    freeRoam: boolean;
  } | null>(null);
  const mpFinalStandingsRef = useRef<MultiplayerResultsSummary | null>(null);
  mpFinalStandingsRef.current = mpFinalStandings;
  const localRaceStateRef = useRef<{
    x: number;
    y: number;
    z: number;
    s: number;
    finishTimeSec: number | null;
  }>({ x: 0, y: 0, z: 0, s: 0, finishTimeSec: null });

  const persistLocalCareerScoped = useCallback((nextCareer: CareerState) => {
    const user = authUserRef.current;
    if (user) {
      saveAccountCareerCache(
        user.uid,
        nextCareer,
        cloudMetaRef.current?.lastSaved ?? Date.now()
      );
    } else {
      saveGuestCareerLocal(nextCareer);
    }
  }, []);

  const executePendingCloudSave = useCallback(async (): Promise<boolean> => {
    const user = authUserRef.current;
    if (!user || !profileLoadedRef.current || pendingMigrationRef.current) {
      return true;
    }
    const targetCareer = pendingSaveCareerRef.current;
    if (!targetCareer) return true;

    if (!getFirebaseAvailability().rtdbAvailable) {
      setCloudSaveStatus('offline_pending');
      return false;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setCloudSaveStatus('offline_pending');
      return false;
    }

    if (saveInFlightRef.current) {
      return saveInFlightRef.current;
    }

    const promise = (async () => {
      setCloudSaveStatus('saving');
      try {
        const res = await savePlayerCareerTargeted(user.uid, targetCareer, {
          displayName: user.displayName,
          email: user.email,
          photoUrl: user.photoUrl,
          guestMigrated: guestMigratedRef.current,
          existingMeta: cloudMetaRef.current,
        });
        if (cloudMetaRef.current) {
          cloudMetaRef.current = {
            ...cloudMetaRef.current,
            lastSaved: Math.max(cloudMetaRef.current.lastSaved, res.lastSaved),
          };
        }
        // Only clear pending if no newer state arrived during the write
        if (pendingSaveCareerRef.current === targetCareer) {
          pendingSaveCareerRef.current = null;
        }
        saveRetryAttemptRef.current = 0;
        if (saveRetryTimerRef.current !== null) {
          window.clearTimeout(saveRetryTimerRef.current);
          saveRetryTimerRef.current = null;
        }
        setCloudSaveStatus(
          pendingSaveCareerRef.current ? 'saving' : 'saved'
        );
        return true;
      } catch (err) {
        console.warn('[CloudSave] Unable to persist career to RTDB:', err);
        const offline =
          typeof navigator !== 'undefined' && navigator.onLine === false;
        setCloudSaveStatus(offline ? 'offline_pending' : 'error');
        // Bounded exponential backoff retry (1s, 2s, 4s, 8s, 15s max)
        const attempt = saveRetryAttemptRef.current;
        saveRetryAttemptRef.current = Math.min(attempt + 1, 5);
        const delayMs = Math.min(15_000, 1000 * 2 ** attempt);
        if (saveRetryTimerRef.current !== null) {
          window.clearTimeout(saveRetryTimerRef.current);
        }
        saveRetryTimerRef.current = window.setTimeout(() => {
          saveRetryTimerRef.current = null;
          if (authUserRef.current?.uid === user.uid && pendingSaveCareerRef.current) {
            void executePendingCloudSave();
          }
        }, delayMs);
        return false;
      } finally {
        saveInFlightRef.current = null;
      }
    })();

    saveInFlightRef.current = promise;
    return promise;
  }, []);

  const scheduleCloudSave = useCallback(
    (nextCareer: CareerState, immediate = false) => {
      const user = authUserRef.current;
      // Never write to cloud before existing cloud profile finishes loading!
      if (!user || !profileLoadedRef.current || pendingMigrationRef.current) {
        return;
      }
      pendingSaveCareerRef.current = nextCareer;

      if (cloudSaveTimerRef.current !== null) {
        window.clearTimeout(cloudSaveTimerRef.current);
        cloudSaveTimerRef.current = null;
      }

      if (immediate) {
        void executePendingCloudSave();
      } else {
        setCloudSaveStatus('saving');
        cloudSaveTimerRef.current = window.setTimeout(() => {
          cloudSaveTimerRef.current = null;
          void executePendingCloudSave();
        }, 900);
      }
    },
    [executePendingCloudSave]
  );

  // Flush pending cloud saves automatically when browser reconnects
  useEffect(() => {
    const onOnline = () => {
      if (authUserRef.current && pendingSaveCareerRef.current) {
        saveRetryAttemptRef.current = 0;
        void executePendingCloudSave();
      }
    };
    const onOffline = () => {
      if (authUserRef.current && pendingSaveCareerRef.current) {
        setCloudSaveStatus('offline_pending');
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [executePendingCloudSave]);

  const updateAndSaveCareer = useCallback(
    (updater: (prev: CareerState) => CareerState, immediateCloud = false) => {
      setCareer((prev) => {
        const next = updater(prev);
        careerRef.current = next;
        persistLocalCareerScoped(next);
        engineRef.current?.updateCareer(next);
        scheduleCloudSave(next, immediateCloud);
        return next;
      });
    },
    [persistLocalCareerScoped, scheduleCloudSave]
  );

  const handleStageFinished = useCallback(
    (payload: StageFinishPayload) => {
      const { nextCareer, summary } = applyStageCompletion(
        careerRef.current,
        payload.eventId,
        payload.stageTime,
        {
          runId: payload.runId,
          racePosition: payload.racePosition,
          totalRacers: payload.totalRacers,
          standings: payload.standings,
          botDifficulty: payload.botDifficulty,
          playerCarId: payload.playerCarId,
          playerCarName: payload.playerCarName,
          isCampaignRace: true,
        }
      );

      const user = authUserRef.current;
      if (user && profileLoadedRef.current) {
        // Optimistically display finish summary while committing idempotent RTDB transaction
        setFinishSummary(summary);
        setCloudSaveStatus('saving');
        void executeAtomicRaceRewardRtdb({
          uid: user.uid,
          eventId: payload.eventId,
          stageTime: payload.stageTime,
          displayName: user.displayName,
          raceResult: {
            runId: payload.runId,
            racePosition: payload.racePosition,
            totalRacers: payload.totalRacers,
            standings: payload.standings,
            botDifficulty: payload.botDifficulty,
            playerCarId: payload.playerCarId,
            playerCarName: payload.playerCarName,
            isCampaignRace: true,
          },
        }).then((txRes) => {
          if (authUserRef.current?.uid !== user.uid) return;
          if (txRes.ok && txRes.career) {
            careerRef.current = txRes.career;
            setCareer(txRes.career);
            engineRef.current?.updateCareer(txRes.career);
            if (cloudMetaRef.current && txRes.lastSaved) {
              cloudMetaRef.current = {
                ...cloudMetaRef.current,
                lastSaved: Math.max(
                  cloudMetaRef.current.lastSaved,
                  txRes.lastSaved
                ),
              };
            }
            if (txRes.summary) {
              setFinishSummary(txRes.summary);
            }
            setCloudSaveStatus('saved');
          } else {
            // Preserve offline/failure state honestly without losing already-computed summary
            setCloudSaveStatus(
              typeof navigator !== 'undefined' && navigator.onLine === false
                ? 'offline_pending'
                : 'error'
            );
          }
        });
        return;
      }

      careerRef.current = nextCareer;
      setCareer(nextCareer);
      saveGuestCareerLocal(nextCareer);
      engineRef.current?.updateCareer(nextCareer);
      setFinishSummary(summary);
    },
    []
  );

  const handleMultiplayerFinished = useCallback(
    (payload: StageFinishPayload) => {
      const net = networkRef.current;
      const room = mpRoomRef.current;
      const localId = net?.getLocalPlayerId() ?? 'local';
      localRaceStateRef.current.finishTimeSec = payload.stageTime;

      const isAttackFreeRoam =
        room?.settings.gameMode === 'attack' &&
        room.settings.attackFormat === 'free_roam';
      const eligible =
        !isAttackFreeRoam &&
        canAwardMultiplayerResult({
          finished: true,
          finishTimeSec: payload.stageTime,
          raceStatus: 'finished',
          runId: payload.runId,
          awardedRunIds: careerRef.current.awardedRunIds,
        });

      let coinsEarned = 0;
      let alreadyAwarded = !eligible;
      if (eligible) {
        const user = authUserRef.current;
        if (user && profileLoadedRef.current) {
          setCloudSaveStatus('saving');
          void executeAtomicRaceRewardRtdb({
            uid: user.uid,
            eventId: payload.eventId,
            stageTime: payload.stageTime,
            displayName: user.displayName,
            raceResult: {
              runId: payload.runId,
              racePosition: payload.racePosition,
              totalRacers: payload.totalRacers,
              standings: payload.standings,
              botDifficulty: payload.botDifficulty,
              playerCarId: payload.playerCarId,
              playerCarName: payload.playerCarName,
              isCampaignRace: false,
            },
          }).then((txRes) => {
            if (authUserRef.current?.uid !== user.uid) return;
            if (txRes.ok && txRes.career) {
              careerRef.current = txRes.career;
              setCareer(txRes.career);
              engineRef.current?.updateCareer(txRes.career);
              if (cloudMetaRef.current && txRes.lastSaved) {
                cloudMetaRef.current = {
                  ...cloudMetaRef.current,
                  lastSaved: Math.max(
                    cloudMetaRef.current.lastSaved,
                    txRes.lastSaved
                  ),
                };
              }
              if (txRes.summary) {
                setMpFinalStandings((prev) =>
                  prev
                    ? {
                        ...prev,
                        coinsEarned: txRes.summary!.coinsEarned,
                        alreadyAwarded: txRes.summary!.alreadyAwarded,
                      }
                    : prev
                );
              }
              setCloudSaveStatus('saved');
            } else {
              setCloudSaveStatus(
                typeof navigator !== 'undefined' && navigator.onLine === false
                  ? 'offline_pending'
                  : 'error'
              );
            }
          });
        } else {
          setCareer((prev) => {
            const { nextCareer, summary } = applyStageCompletion(
              prev,
              payload.eventId,
              payload.stageTime,
              {
                runId: payload.runId,
                racePosition: payload.racePosition,
                totalRacers: payload.totalRacers,
                standings: payload.standings,
                botDifficulty: payload.botDifficulty,
                playerCarId: payload.playerCarId,
                playerCarName: payload.playerCarName,
                isCampaignRace: false,
              }
            );
            coinsEarned = summary.coinsEarned;
            alreadyAwarded = summary.alreadyAwarded;
            careerRef.current = nextCareer;
            saveGuestCareerLocal(nextCareer);
            engineRef.current?.updateCareer(nextCareer);
            return nextCareer;
          });
        }
      }

      const fallbackStandings: RaceStandingsItem[] = payload.standings.map((s, idx) => {
        const rp = room?.players.find((p) => p.playerId === s.id);
        return {
          playerId: s.id,
          displayName: s.name,
          carId: rp?.customization.carId ?? payload.playerCarId,
          colorId: rp?.customization.colorId ?? 'crimson',
          slotIndex: rp?.slotIndex ?? idx,
          position: idx + 1,
          progressS: s.progressS,
          finished: s.finished,
          finishTimeSec: s.finishTimeSec,
          raceStatus: s.finished ? 'finished' : 'racing',
          connected: rp?.connected ?? true,
          speedKmh: 0,
        };
      });

      setMpFinalStandings({
        standings: fallbackStandings,
        coinsEarned,
        wonRace: payload.racePosition === 1,
        stageTime: payload.stageTime,
        playerPosition: payload.racePosition,
        alreadyAwarded,
      });

      if (net) {
        void net
          .submitRaceFinish(
            payload.stageTime,
            localRaceStateRef.current.s,
            7
          )
          .then((res) => {
            if (res.ok && res.data?.standings) {
              const rows = res.data.standings;
              const mine = rows.find((r) => r.playerId === localId);
              setMpStandings(rows);
              setMpFinalStandings((prev) =>
                prev
                  ? {
                      ...prev,
                      standings: rows,
                      playerPosition: mine?.position ?? prev.playerPosition,
                      wonRace: (mine?.position ?? prev.playerPosition) === 1,
                    }
                  : prev
              );
            }
          });
      }

      setFinishSummary(null);
      engineRef.current?.returnToWorkshop();
      setMultiplayerOpen(true);
    },
    [scheduleCloudSave]
  );

  const handleLocalTelemetry = useCallback(
    (payload: Omit<CompactTelemetryPayload, 'uid' | 'updatedAt'>) => {
      localRaceStateRef.current.x = payload.x;
      localRaceStateRef.current.y = payload.y;
      localRaceStateRef.current.z = payload.z;
      localRaceStateRef.current.s = payload.currentS;
    },
    []
  );

  const handleTogglePerf = useCallback(() => {
    setShowPerf((v) => !v);
  }, []);

  const handleGamepadMenuActionRef = useRef<(action: GamepadMenuAction) => void>(
    () => {}
  );

  const handleSelectCameraMode = useCallback(
    (cameraMode: CameraViewId) => {
      updateAndSaveCareer((prev) => ({
        ...prev,
        cameraMode,
      }));
      engineRef.current?.setCameraMode(cameraMode, false);
    },
    [updateAndSaveCareer]
  );

  const launchOnlineSession = useCallback(
    (payload: {
      room: RoomStateSnapshot;
      spawns: Record<string, import('./multiplayer/types').PlayerSpawnPoint>;
      spawnProtectionUntilMs: number;
      immediateActive: boolean;
    }) => {
      const net = networkRef.current;
      const localId = net?.getLocalPlayerId();
      if (!net || !localId) return;
      const me = payload.room.players.find((p) => p.playerId === localId);
      if (!me) return;
      const localSpawn =
        payload.spawns[localId] ?? Object.values(payload.spawns)[0];
      if (!localSpawn) return;

      activeMpRunIdRef.current = payload.room.runId;
      localRaceStateRef.current.finishTimeSec = null;
      setMpFinalStandings(null);
      setMpStandings([]);
      setAttackHud(null);
      setMultiplayerOpen(false);
      setGarageOpen(false);
      setMapOpen(false);
      setSettingsOpen(false);
      setFinishSummary(null);

      if (
        careerRef.current.selectedGlbCar !== me.customization.carId &&
        careerRef.current.ownedCars.includes(me.customization.carId)
      ) {
        const updated = selectOwnedGlbCar(
          careerRef.current,
          me.customization.carId
        );
        careerRef.current = updated;
        setCareer(updated);
        persistLocalCareerScoped(updated);
        engineRef.current?.updateCareer(updated);
      }

      const countdownRemainingSec =
        payload.immediateActive || !payload.room.raceStartAtMs
          ? 0
          : Math.max(
              0,
              (payload.room.raceStartAtMs - payload.room.serverNowMs) / 1000
            );

      engineRef.current?.startOnlineMultiplayerSession({
        runId: payload.room.runId,
        gameMode: payload.room.settings.gameMode,
        attackFormat: payload.room.settings.attackFormat,
        isHost: me.isHost,
        localAbility: me.selectedAbility,
        mapId: payload.room.settings.mapId,
        timeOfDay: payload.room.settings.timeOfDay,
        weather: payload.room.settings.weather,
        collisionsEnabled:
          payload.room.settings.gameMode === 'attack'
            ? false
            : payload.room.settings.collisionsEnabled,
        spawnProtectionUntilMs: payload.spawnProtectionUntilMs,
        localPlayerId: me.playerId,
        localDisplayName: me.displayName,
        localSlotIndex: me.slotIndex,
        localSpawn,
        players: payload.room.players,
        spawns: payload.spawns,
        countdownRemainingSec,
      });
      activeMpLoadingRunIdRef.current = null;
      loadingInFlightRef.current = false;
      setLoadingState((prev) =>
        prev.active
          ? advanceLoadingState(prev, prev.sessionId, 'complete', 1)
          : prev
      );
      window.setTimeout(() => {
        setLoadingState((prev) =>
          prev.active && !activeMpLoadingRunIdRef.current && !loadingInFlightRef.current
            ? createIdleLoadingState()
            : prev
        );
      }, 260);
    },
    []
  );

  const callbacksRef = useRef({
    onHudUpdate: (snapshot: HudSnapshot) => {
      setHud(snapshot);
      if (snapshot.gamepadConnected !== prevPadConnectedRef.current) {
        prevPadConnectedRef.current = snapshot.gamepadConnected;
        setPadToast(
          snapshot.gamepadConnected
            ? 'Xbox Controller Connected'
            : 'Controller Disconnected'
        );
        if (snapshot.gamepadConnected) {
          setLastInputSource('gamepad');
        } else {
          const caps = detectDeviceCapabilities();
          if (caps.hasCoarsePointer || caps.isMobileViewportOrUa) {
            setLastInputSource('touch');
          } else {
            setLastInputSource('keyboard');
          }
        }
      }
    },
    onStageFinished: handleStageFinished,
    onMultiplayerFinish: handleMultiplayerFinished,
    onLocalTelemetry: handleLocalTelemetry,
    onMultiplayerTelemetry: (
      dtSec: number,
      input: {
        car: import('./game/types').CarState;
        headlightsOn: boolean;
        driftScore: number;
        drifting: boolean;
        raceStatus: PlayerRaceStatus;
        finishTimeSec: number | null;
        wasRecovery?: boolean;
      },
      force?: boolean
    ) => {
      localRaceStateRef.current.x = input.car.x;
      localRaceStateRef.current.y = input.car.y;
      localRaceStateRef.current.z = input.car.z;
      localRaceStateRef.current.s = input.car.currentS;
      networkRef.current?.emitLocalTelemetry(dtSec, input, force);
    },
    onMultiplayerHorn: (active: boolean) => {
      networkRef.current?.sendHorn(active);
    },
    onMultiplayerHeadlights: (on: boolean) => {
      networkRef.current?.sendHeadlights(on);
    },
    onAttackAction: (action: import('./game/attackEngine').AttackActionRequest) => {
      networkRef.current?.submitAttackAction(action);
    },
    onAttackSnapshotPublish: (snap: import('./game/attackEngine').AttackCompactSnapshot) => {
      networkRef.current?.publishAttackState(snap);
    },
    onAttackHudUpdate: (next: AttackHudDisplayState | null) => {
      setAttackHud(next);
    },
    sampleRemotePlayer: (playerId: string) =>
      networkRef.current?.sampleRemotePlayer(playerId) ?? null,
    onScreenChange: (nextScreen: GameScreenState) => {
      setScreen(nextScreen);
      if (nextScreen !== 'paused') {
        setPausedByOrientation(false);
        setSettingsOpen(false);
        setEditingTouchLayout(false);
      }
    },
    onCameraModeChange: (mode: CameraViewId) => {
      updateAndSaveCareer((prev) => ({ ...prev, cameraMode: mode }));
    },
    onTogglePerf: handleTogglePerf,
    onGamepadMenuAction: (action: GamepadMenuAction) =>
      handleGamepadMenuActionRef.current(action),
    onCarModelsStatusChange: (statuses: GlbCarLoadInfo[]) => {
      setGlbCarStatuses(statuses);
      if (statuses.some((s) => s.status === 'error')) {
        setCarErrorDismissed(false);
      }
    },
  });
  callbacksRef.current.onStageFinished = handleStageFinished;
  callbacksRef.current.onMultiplayerFinish = handleMultiplayerFinished;
  callbacksRef.current.onLocalTelemetry = handleLocalTelemetry;
  callbacksRef.current.onCameraModeChange = (mode: CameraViewId) => {
    updateAndSaveCareer((prev) => ({ ...prev, cameraMode: mode }));
  };
  callbacksRef.current.onTogglePerf = handleTogglePerf;
  callbacksRef.current.onGamepadMenuAction = (action: GamepadMenuAction) =>
    handleGamepadMenuActionRef.current(action);

  useEffect(() => {
    if (!padToast) return;
    const t = window.setTimeout(() => setPadToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [padToast]);

  useEffect(() => {
    if (!orientationHint) return;
    const t = window.setTimeout(() => setOrientationHint(null), 3200);
    return () => window.clearTimeout(t);
  }, [orientationHint]);

  // Monitor capability, viewport size, orientation & input mode changes
  useEffect(() => {
    let settleTimers: number[] = [];
    const clearSettleTimers = () => {
      for (const id of settleTimers) {
        window.clearTimeout(id);
      }
      settleTimers = [];
    };

    const refreshViewportAndCaps = () => {
      setDeviceCapabilities(detectDeviceCapabilities());
      setViewportSize(readViewportSize());
      setFullscreenActive(isFullscreenActive());
      setStandaloneMode(isStandaloneAppMode());
      engineRef.current?.forceResize();
    };

    // iOS Safari and Android Chrome update innerWidth/innerHeight asynchronously after orientationchange/fullscreenchange
    const scheduleResyncAfterRotate = () => {
      refreshViewportAndCaps();
      clearSettleTimers();
      settleTimers = [80, 240, 480].map((delay) =>
        window.setTimeout(() => {
          refreshViewportAndCaps();
        }, delay)
      );
    };

    const mqCoarse =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    const mqLandscape =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(orientation: landscape)')
        : null;

    const onPointerDown = (e: PointerEvent) => {
      if (gamepadFocusedElRef.current) {
        gamepadFocusedElRef.current.classList.remove('gamepad-focus');
        gamepadFocusedElRef.current = null;
      }
      if (e.pointerType === 'touch') {
        setLastInputSource('touch');
      } else if (e.pointerType === 'mouse') {
        const caps = detectDeviceCapabilities();
        if (!caps.hasCoarsePointer && !caps.isMobileViewportOrUa) {
          setLastInputSource('keyboard');
        }
      }
    };
    const onKeyDown = () => {
      const caps = detectDeviceCapabilities();
      if (!caps.hasCoarsePointer && !caps.isMobileViewportOrUa) {
        setLastInputSource('keyboard');
      }
    };

    window.addEventListener('resize', refreshViewportAndCaps);
    window.addEventListener('orientationchange', scheduleResyncAfterRotate);
    window.visualViewport?.addEventListener('resize', refreshViewportAndCaps);
    document.addEventListener('fullscreenchange', scheduleResyncAfterRotate);
    document.addEventListener('webkitfullscreenchange', scheduleResyncAfterRotate);
    document.addEventListener('mozfullscreenchange', scheduleResyncAfterRotate);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('keydown', onKeyDown, { passive: true });
    mqCoarse?.addEventListener?.('change', refreshViewportAndCaps);
    mqLandscape?.addEventListener?.('change', scheduleResyncAfterRotate);
    return () => {
      clearSettleTimers();
      window.removeEventListener('resize', refreshViewportAndCaps);
      window.removeEventListener('orientationchange', scheduleResyncAfterRotate);
      window.visualViewport?.removeEventListener('resize', refreshViewportAndCaps);
      document.removeEventListener('fullscreenchange', scheduleResyncAfterRotate);
      document.removeEventListener('webkitfullscreenchange', scheduleResyncAfterRotate);
      document.removeEventListener('mozfullscreenchange', scheduleResyncAfterRotate);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      mqCoarse?.removeEventListener?.('change', refreshViewportAndCaps);
      mqLandscape?.removeEventListener?.('change', scheduleResyncAfterRotate);
    };
  }, []);

  // Prevent accidental long-press clicks, OS context callouts, and stuck button focus on mobile touch
  useEffect(() => {
    const touchGuard = new TouchClickGuard();
    touchGuardRef.current = touchGuard;

    const findInteractiveEl = (target: EventTarget | null): HTMLElement | null => {
      if (!(target instanceof Element)) return null;
      return target.closest('button, [role="button"], a') as HTMLElement | null;
    };

    const getControlKey = (el: HTMLElement | null): string | null => {
      if (!el) return null;
      return (
        el.dataset.testid ||
        el.getAttribute('aria-label') ||
        el.textContent?.trim().slice(0, 32) ||
        el.tagName
      );
    };

    const onCapturePointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      const interactive = findInteractiveEl(e.target);
      touchGuard.onPointerDown({
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        x: e.clientX,
        y: e.clientY,
        nowMs: performance.now(),
        allowLongPress: interactive?.dataset.allowLongpress === 'true',
        targetControlKey: getControlKey(interactive),
      });
    };

    const onCapturePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      touchGuard.onPointerMove({
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        x: e.clientX,
        y: e.clientY,
      });
    };

    const onCapturePointerEnd = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      const canceled = e.type === 'pointercancel';
      const suppressed = touchGuard.onPointerEnd({
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        x: e.clientX,
        y: e.clientY,
        nowMs: performance.now(),
        canceled,
      });
      const interactive = findInteractiveEl(e.target);
      if (interactive) {
        window.setTimeout(() => {
          interactive.blur();
        }, 0);
      }
      if (suppressed && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    };

    const onCaptureClick = (e: MouseEvent) => {
      // Never suppress synthetic clicks (keyboard Enter/Space or Xbox controller confirm)
      const isSyntheticClick =
        e.detail === 0 && e.clientX === 0 && e.clientY === 0;
      if (isSyntheticClick) return;
      const interactive = findInteractiveEl(e.target);
      if (
        touchGuard.shouldSuppressClick({
          x: e.clientX,
          y: e.clientY,
          nowMs: performance.now(),
          targetControlKey: getControlKey(interactive),
        })
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (interactive) {
          interactive.blur();
        }
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        target.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }
      e.preventDefault();
    };

    const onDragStart = (e: DragEvent) => {
      e.preventDefault();
    };

    const onWindowBlur = () => {
      touchGuard.clearAll();
    };

    document.addEventListener('pointerdown', onCapturePointerDown, true);
    document.addEventListener('pointermove', onCapturePointerMove, true);
    document.addEventListener('pointerup', onCapturePointerEnd, true);
    document.addEventListener('pointercancel', onCapturePointerEnd, true);
    document.addEventListener('click', onCaptureClick, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('dragstart', onDragStart, true);
    window.addEventListener('blur', onWindowBlur);

    return () => {
      document.removeEventListener('pointerdown', onCapturePointerDown, true);
      document.removeEventListener('pointermove', onCapturePointerMove, true);
      document.removeEventListener('pointerup', onCapturePointerEnd, true);
      document.removeEventListener('pointercancel', onCapturePointerEnd, true);
      document.removeEventListener('click', onCaptureClick, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
      document.removeEventListener('dragstart', onDragStart, true);
      window.removeEventListener('blur', onWindowBlur);
      touchGuardRef.current = null;
    };
  }, []);

  // Ensure lingering touch pointers across finish/pause never swallow first button taps
  useEffect(() => {
    if (screen === 'gameover' || screen === 'paused') {
      touchGuardRef.current?.clearAll();
      engineRef.current?.clearActiveInputs();
    }
  }, [screen]);

  // Real-time Firebase Realtime Database NetworkManager lifecycle (isolated so core game always loads)
  useEffect(() => {
    let net: NetworkManager | null = null;
    try {
      net = new NetworkManager({
        onStatusChange: (status, errorMessage) => {
          setMpConnectionStatus(status);
          if (errorMessage) {
            setMpError(errorMessage);
          } else if (status === 'connected') {
            setMpError(null);
          }
        },
        onPingUpdate: (pingMs) => {
          setMpPingMs(pingMs);
        },
        onPublicRoomsChange: (rooms) => {
          setMpPublicRooms(rooms);
        },
        onRoomChange: (nextRoom) => {
          mpRoomRef.current = nextRoom;
          setMpRoom(nextRoom);
          if (!nextRoom) {
            activeMpRunIdRef.current = null;
            activeMpLoadingRunIdRef.current = null;
            setMpStandings([]);
            setAttackHud(null);
            return;
          }
          if (nextRoom.phase === 'loading') {
            const localId = net?.getLocalPlayerId() ?? null;
            const players: LoadingPlayerStatus[] = nextRoom.players.map((p) => ({
              playerId: p.playerId,
              displayName: p.displayName,
              loadState: p.loadState ?? 'loading',
              loadPct: p.loadPct ?? 0,
              connected: p.connected,
              isLocal: p.playerId === localId,
              isHost: p.isHost,
            }));
            setLoadingState((prev) =>
              prev.active && activeMpLoadingRunIdRef.current === nextRoom.runId
                ? {
                    ...prev,
                    waitingForPlayers: true,
                    multiplayerPlayers: players,
                    isHost: localId !== null && nextRoom.hostId === localId,
                    mpLoadStartedAtMs: nextRoom.loadStartedAtMs ?? prev.mpLoadStartedAtMs,
                  }
                : prev
            );
          } else if (
            (nextRoom.phase === 'active' || nextRoom.phase === 'countdown') &&
            activeMpRunIdRef.current === nextRoom.runId &&
            (screenRef.current === 'playing' || screenRef.current === 'paused')
          ) {
            const localId = net?.getLocalPlayerId() ?? null;
            if (nextRoom.settings.gameMode === 'attack' && localId) {
              engineRef.current?.setAttackIsHost(nextRoom.hostId === localId);
            }
            engineRef.current?.syncOnlineRoster(
              nextRoom.players,
              net?.getSpawns() ?? {}
            );
          } else if (nextRoom.phase === 'lobby' && (activeMpRunIdRef.current !== null || activeMpLoadingRunIdRef.current !== null)) {
            activeMpRunIdRef.current = null;
            activeMpLoadingRunIdRef.current = null;
            setLoadingState((prev) => (prev.waitingForPlayers ? createIdleLoadingState() : prev));
            setMpFinalStandings(null);
            setMpStandings([]);
            setAttackHud(null);
          }
        },
        onLoadingSessionStart: (loadingRoom) => {
          const localId = net?.getLocalPlayerId() ?? null;
          if (!localId || activeMpLoadingRunIdRef.current === loadingRoom.runId) return;
          activeMpLoadingRunIdRef.current = loadingRoom.runId;
          loadingInFlightRef.current = true;
          const isHost = loadingRoom.hostId === localId;
          const mapMeta = getMapMeta(loadingRoom.settings.mapId);
          const carSpec =
            GLB_CAR_SPEC_BY_ID[careerRef.current.selectedGlbCar] ?? GLB_CAR_SPECS[0];
          const initialPlayers: LoadingPlayerStatus[] = loadingRoom.players.map((p) => ({
            playerId: p.playerId,
            displayName: p.displayName,
            loadState: p.loadState ?? 'loading',
            loadPct: p.loadPct ?? 0,
            connected: p.connected,
            isLocal: p.playerId === localId,
            isHost: p.isHost,
          }));
          let sessionId = 0;
          setMultiplayerOpen(false);
          setGarageOpen(false);
          setMapOpen(false);
          setSettingsOpen(false);
          setFinishSummary(null);
          const modeLabel =
            loadingRoom.settings.gameMode === 'attack'
              ? loadingRoom.settings.attackFormat === 'free_roam'
                ? 'Attack · Free Roam'
                : 'Attack · Race'
              : loadingRoom.settings.gameMode === 'free_roam'
                ? 'Free Roam'
                : 'Online Race';
          setLoadingState((prev) => {
            const next = startLoadingSession(prev, {
              action: isHost ? 'start_multiplayer' : 'join_multiplayer',
              mapName: mapMeta.name,
              difficultyLabel: modeLabel,
              vehicleName: carSpec.label,
              waitingForPlayers: true,
              multiplayerPlayers: initialPlayers,
              isHost,
              mpLoadStartedAtMs: loadingRoom.loadStartedAtMs ?? Date.now(),
            });
            sessionId = next.sessionId;
            return next;
          });

          const localSpawn = net?.getSpawns()?.[localId];
          let lastEmitMs = 0;
          void net?.reportLoadProgress(loadingRoom.runId, 10, 'loading');
          void (async () => {
            try {
              const engine = engineRef.current;
              if (!engine) throw new Error('Engine not initialized.');
              await engine.prepareSceneForLoad({
                eventId: loadingRoom.settings.mapId,
                spawnX: localSpawn?.x,
                spawnZ: localSpawn?.z,
                isMultiplayer: true,
                onStage: (stageId, frac, customLabel) => {
                  if (activeMpLoadingRunIdRef.current !== loadingRoom.runId) return;
                  setLoadingState((prev) =>
                    advanceLoadingState(prev, sessionId, stageId, frac, customLabel)
                  );
                  const nowMs = performance.now();
                  if (nowMs - lastEmitMs >= 180) {
                    lastEmitMs = nowMs;
                    const pct = computeStageProgressPct(stageId, frac);
                    void net?.reportLoadProgress(loadingRoom.runId, pct, 'loading');
                  }
                },
              });
              if (activeMpLoadingRunIdRef.current !== loadingRoom.runId) return;
              setLoadingState((prev) =>
                advanceLoadingState(
                  prev,
                  sessionId,
                  'multiplayer_sync',
                  0.6,
                  'Waiting for all racers to finish loading...'
                )
              );
              await net?.reportLoadProgress(loadingRoom.runId, 100, 'ready');
            } catch (err) {
              if (activeMpLoadingRunIdRef.current !== loadingRoom.runId) return;
              const msg =
                err instanceof Error ? err.message : 'Unable to prepare multiplayer scene.';
              loadingInFlightRef.current = false;
              setLoadingState((prev) => failLoadingSession(prev, sessionId, msg));
              void net?.reportLoadProgress(loadingRoom.runId, 0, 'error');
            }
          })();
        },
        onSessionLaunch: (launchPayload) => {
          launchOnlineSession(launchPayload);
        },
        onKicked: (reason) => {
          setMpError(reason);
          setMpFinalStandings(null);
          setMpStandings([]);
          if (activeMpRunIdRef.current) {
            activeMpRunIdRef.current = null;
            engineRef.current?.returnToWorkshop();
            setMultiplayerOpen(true);
          }
        },
        onError: (msg) => {
          setMpError(msg);
        },
        onRemoteHorn: (playerId, active) => {
          engineRef.current?.handleRemoteHorn(playerId, active);
        },
        onRemoteHeadlights: (playerId, on) => {
          engineRef.current?.handleRemoteHeadlights(playerId, on);
        },
        onAttackStateUpdate: (snapshot) => {
          engineRef.current?.ingestAttackSnapshot(snapshot);
        },
        onAttackAction: (action) => {
          engineRef.current?.ingestAttackAction(action);
        },
        onStandingsUpdate: (standings) => {
          setMpStandings(standings);
        },
        onRaceFinished: (standings) => {
          setMpStandings(standings);
          const localId = net?.getLocalPlayerId() ?? null;
          const mine = localId
            ? standings.find((r) => r.playerId === localId)
            : undefined;
          setMpFinalStandings((prev) =>
            prev
              ? {
                  ...prev,
                  standings,
                  playerPosition: mine?.position ?? prev.playerPosition,
                  wonRace: (mine?.position ?? prev.playerPosition) === 1,
                }
              : prev
          );
        },
      });
      networkRef.current = net;
    } catch (err) {
      console.warn('[Multiplayer] Failed to initialize multiplayer transport:', err);
      setMpConnectionStatus('error');
      setMpError(
        err instanceof Error
          ? err.message
          : 'Multiplayer unavailable. Single-player continues normally.'
      );
    }
    return () => {
      try {
        net?.dispose();
      } catch {
        // Ignore teardown errors
      }
      networkRef.current = null;
    };
  }, [launchOnlineSession]);

  // Connect multiplayer RTDB transport only after user signs in or explicitly enters as guest
  useEffect(() => {
    if (!authReady) return;
    if (authUser || guestSessionActive || screen !== 'title') {
      networkRef.current?.connect();
    }
  }, [authReady, authUser, guestSessionActive, screen]);

  // Subscribe to Firebase Auth state & safely wait for persistence + redirect settlement
  useEffect(() => {
    let unsub: (() => void) | null = null;
    let cancelled = false;
    authRestoredUserRef.current = false;
    redirectCheckCompletedRef.current = false;

    const finalizeRedirectCheckIfReady = () => {
      if (cancelled) return;
      if (!redirectCheckCompletedRef.current) return;
      const outcome = redirectOutcomeRef.current;
      if (!outcome) return;

      if (
        shouldReportRedirectFailure({
          hadPendingRedirect: outcome.hadPendingRedirect,
          redirectUserPresent: Boolean(outcome.user),
          restoredSignedInUserPresent: authRestoredUserRef.current,
          redirectError: outcome.error,
        })
      ) {
        clearPendingRedirect();
        setAuthError(
          outcome.error
            ? normalizeAuthError(outcome.error)
            : 'Google sign-in did not complete. Please tap "Continue with Google" again or open the game in your browser.'
        );
      } else if (outcome.hadPendingRedirect || outcome.user) {
        clearPendingRedirect();
      }
      setAuthLoading(false);
      authInFlightRef.current = false;
    };

    void consumeGoogleRedirectResult()
      .then((outcome) => {
        if (cancelled) return;
        redirectOutcomeRef.current = outcome;
        redirectCheckCompletedRef.current = true;
        if (outcome.error) {
          setAuthError(normalizeAuthError(outcome.error));
          setAuthLoading(false);
          authInFlightRef.current = false;
          return;
        }
        if (outcome.user) {
          setAuthError(null);
          setAuthLoading(false);
          authInFlightRef.current = false;
          return;
        }
        // Only evaluate null redirect result AFTER onAuthStateChanged fires!
        if (authRestoredUserRef.current) {
          finalizeRedirectCheckIfReady();
        }
      })
      .catch(() => {
        if (!cancelled) {
          redirectCheckCompletedRef.current = true;
          setAuthLoading(false);
          authInFlightRef.current = false;
        }
      });

    // Safety fallback only if Firebase SDK fails to emit initial auth event on a stalled connection
    const authTimeout = window.setTimeout(() => {
      if (!cancelled) {
        setAuthReady(true);
        finalizeRedirectCheckIfReady();
      }
    }, 6500);

    try {
      unsub = subscribeToAuth((fbUser) => {
        window.clearTimeout(authTimeout);
        if (!cancelled) setAuthReady(true);
        const token = ++authSessionTokenRef.current;
        try {
          setFirebaseAvailability(getFirebaseAvailability());
        } catch {
          // Ignore availability check failure
        }

        // Tear down any previous account's RTDB listener & timers before switching
        if (profileUnsubRef.current) {
          profileUnsubRef.current();
          profileUnsubRef.current = null;
        }
        if (cloudSaveTimerRef.current !== null) {
          window.clearTimeout(cloudSaveTimerRef.current);
          cloudSaveTimerRef.current = null;
        }
        if (saveRetryTimerRef.current !== null) {
          window.clearTimeout(saveRetryTimerRef.current);
          saveRetryTimerRef.current = null;
        }
        pendingSaveCareerRef.current = null;

        if (!fbUser) {
          authRestoredUserRef.current = false;
          setAuthUser(null);
          setProfileLoaded(false);
          setCloudLoadError(null);
          setCloudSaveStatus('idle');
          setPendingMigration(null);
          cloudMetaRef.current = null;
          guestMigratedRef.current = false;
          const guestCareer = loadGuestCareerLocal();
          careerRef.current = guestCareer;
          setCareer(guestCareer);
          setFocusedCarId(guestCareer.selectedGlbCar);
          engineRef.current?.updateCareer(guestCareer);
          networkRef.current?.setProfile(loadSavedNickname(), null);
          finalizeRedirectCheckIfReady();
          return;
        }

        if (fbUser.isAnonymous) {
          authRestoredUserRef.current = false;
          setAuthUser(null);
          setProfileLoaded(false);
          setCloudLoadError(null);
          setCloudSaveStatus('idle');
          setPendingMigration(null);
          cloudMetaRef.current = null;
          guestMigratedRef.current = false;
          const guestCareer = loadGuestCareerLocal();
          careerRef.current = guestCareer;
          setCareer(guestCareer);
          setFocusedCarId(guestCareer.selectedGlbCar);
          engineRef.current?.updateCareer(guestCareer);
          const savedNick = fbUser.displayName || loadSavedNickname();
          networkRef.current?.setProfile(savedNick, fbUser.uid);
          finalizeRedirectCheckIfReady();
          return;
        }

        // Genuine authenticated user (Google or Email/Password)
        authRestoredUserRef.current = true;
        setLinkingGuestOpen(false);
        finalizeRedirectCheckIfReady();

        const displayName =
          (fbUser.displayName ?? fbUser.email?.split('@')[0] ?? 'Driver')
            .trim()
            .slice(0, 60) || 'Driver';
        const profile: AuthProfile = {
          uid: fbUser.uid,
          displayName,
          photoUrl: fbUser.photoURL ?? null,
          email: fbUser.email ?? null,
        };
        setAuthUser(profile);
        setAuthError(null);
        setCloudLoadError(null);
        setProfileLoaded(false);
        setCloudSaveStatus('loading');
        networkRef.current?.setProfile(displayName, fbUser.uid);

        void (async () => {
          const loadRes = await loadPlayerProfileFromRtdb(fbUser.uid);
          if (authSessionTokenRef.current !== token) return;

          if (loadRes.status === 'error') {
            // NEVER initialize a new default profile on network or permission error!
            setCloudLoadError(loadRes.message);
            setCloudSaveStatus('error');
            return;
          }

          const attachCrossDeviceListener = (uid: string) => {
            if (profileUnsubRef.current) {
              profileUnsubRef.current();
            }
            profileUnsubRef.current = subscribeToPlayerProfile(
              uid,
              (remoteCareer, remoteMeta) => {
                if (authSessionTokenRef.current !== token) return;
                if (pendingMigrationRef.current || pendingSaveCareerRef.current) {
                  return;
                }
                const localLastSaved = cloudMetaRef.current?.lastSaved ?? 0;
                if (
                  !shouldApplyIncomingCloudUpdate(
                    localLastSaved,
                    remoteMeta.lastSaved
                  )
                ) {
                  return;
                }
                cloudMetaRef.current = remoteMeta;
                guestMigratedRef.current = remoteMeta.guestMigrated;
                careerRef.current = remoteCareer;
                setCareer(remoteCareer);
                setFocusedCarId(remoteCareer.selectedGlbCar);
                engineRef.current?.updateCareer(remoteCareer);
              },
              (_kind, msg) => {
                if (authSessionTokenRef.current !== token) return;
                console.warn('[CloudSync] Live listener warning:', msg);
                setCloudSaveStatus(
                  typeof navigator !== 'undefined' && navigator.onLine === false
                    ? 'offline_pending'
                    : 'error'
                );
              }
            );
          };

          if (loadRes.status === 'found') {
            cloudMetaRef.current = loadRes.meta;
            guestMigratedRef.current = loadRes.meta.guestMigrated;
            careerRef.current = loadRes.career;
            setCareer(loadRes.career);
            setFocusedCarId(loadRes.career.selectedGlbCar);
            engineRef.current?.updateCareer(loadRes.career);
            setProfileLoaded(true);
            setCloudSaveStatus('saved');
            void touchPlayerLastLogin(
              fbUser.uid,
              displayName,
              fbUser.email,
              fbUser.photoURL
            );
            attachCrossDeviceListener(fbUser.uid);
            return;
          }

          // status === 'missing': migrate legacy Firestore profile or ask to merge guest data,
          // otherwise initialize atomically via RTDB runTransaction (never overwrites existing data!).
          const localGuest = loadGuestCareerLocal();
          if (loadRes.legacyFirestoreCareer) {
            const initRes = await initializeNewPlayerAtomic({
              uid: fbUser.uid,
              initialCareer: loadRes.legacyFirestoreCareer,
              displayName,
              email: fbUser.email,
              photoUrl: fbUser.photoURL,
              guestMigrated: true,
              migratedFromLegacy: true,
              createdAtMs: loadRes.legacyFirestoreCreatedAt ?? undefined,
            });
            if (authSessionTokenRef.current !== token) return;
            cloudMetaRef.current = initRes.meta;
            guestMigratedRef.current = true;
            careerRef.current = initRes.career;
            setCareer(initRes.career);
            setFocusedCarId(initRes.career.selectedGlbCar);
            engineRef.current?.updateCareer(initRes.career);
            setProfileLoaded(true);
            setCloudSaveStatus('saved');
            attachCrossDeviceListener(fbUser.uid);
            return;
          }

          if (hasMeaningfulGuestProgress(localGuest)) {
            setPendingMigration({
              uid: fbUser.uid,
              guestCareer: localGuest,
              cloudCareer: createDefaultCareerState(),
              cloudHasData: false,
              cloudMeta: null,
            });
            setCloudSaveStatus('saved');
            return;
          }

          const initRes = await initializeNewPlayerAtomic({
            uid: fbUser.uid,
            initialCareer: createDefaultCareerState(),
            displayName,
            email: fbUser.email,
            photoUrl: fbUser.photoURL,
            guestMigrated: true,
          });
          if (authSessionTokenRef.current !== token) return;
          cloudMetaRef.current = initRes.meta;
          guestMigratedRef.current = true;
          careerRef.current = initRes.career;
          setCareer(initRes.career);
          setFocusedCarId(initRes.career.selectedGlbCar);
          engineRef.current?.updateCareer(initRes.career);
          setProfileLoaded(true);
          setCloudSaveStatus('saved');
          attachCrossDeviceListener(fbUser.uid);
        })().catch((err) => {
          if (authSessionTokenRef.current !== token) return;
          console.warn('[AuthSync] Cloud load failure:', err);
          setCloudLoadError(
            'Unable to load your cloud profile right now. Retry to protect your saved progress.'
          );
          setCloudSaveStatus('error');
        });
      });
    } catch (err) {
      window.clearTimeout(authTimeout);
      console.warn('[AuthSync] Failed to subscribe to Firebase Auth:', err);
      setAuthUser(null);
      setAuthReady(true);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(authTimeout);
      if (redirectResetTimerRef.current !== null) {
        window.clearTimeout(redirectResetTimerRef.current);
        redirectResetTimerRef.current = null;
      }
      if (profileUnsubRef.current) {
        profileUnsubRef.current();
        profileUnsubRef.current = null;
      }
      if (saveRetryTimerRef.current !== null) {
        window.clearTimeout(saveRetryTimerRef.current);
        saveRetryTimerRef.current = null;
      }
      try {
        unsub?.();
      } catch {
        // Ignore teardown errors
      }
    };
  }, [authReloadNonce]);

  // Block iPhone Safari copy/paste callout, selection, drag, and pinch-zoom strictly during active gameplay
  useEffect(() => {
    if (screen !== 'playing') return;
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return false;
      return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
    };
    const preventIfGameplay = (e: Event) => {
      if (!isEditableTarget(e.target)) {
        e.preventDefault();
      }
    };
    document.addEventListener('selectstart', preventIfGameplay, { passive: false });
    document.addEventListener('contextmenu', preventIfGameplay, { passive: false });
    document.addEventListener('dragstart', preventIfGameplay, { passive: false });
    document.addEventListener('gesturestart', preventIfGameplay, { passive: false });
    document.addEventListener('gesturechange', preventIfGameplay, { passive: false });
    document.addEventListener('gestureend', preventIfGameplay, { passive: false });
    return () => {
      document.removeEventListener('selectstart', preventIfGameplay);
      document.removeEventListener('contextmenu', preventIfGameplay);
      document.removeEventListener('dragstart', preventIfGameplay);
      document.removeEventListener('gesturestart', preventIfGameplay);
      document.removeEventListener('gesturechange', preventIfGameplay);
      document.removeEventListener('gestureend', preventIfGameplay);
    };
  }, [screen]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    document.body.dataset.state = 'title';
    const params = new URLSearchParams(window.location.search);
    const diffParam = params.get('difficulty');
    const carParam = params.get('car');
    const timeParam = params.get('time');
    let bootCareer = careerRef.current;
    if (diffParam === 'easy' || diffParam === 'medium' || diffParam === 'hard') {
      bootCareer = { ...bootCareer, botDifficulty: diffParam };
    }
    if (
      timeParam === 'auto' ||
      timeParam === 'morning' ||
      timeParam === 'afternoon' ||
      timeParam === 'golden_hour' ||
      timeParam === 'night'
    ) {
      bootCareer = { ...bootCareer, timeOfDay: timeParam };
    }
    // Never equip locked/unowned car via URL parameter
    if (carParam) {
      const normalized = /^[1-7]$/.test(carParam) ? `car_${carParam}` : carParam;
      if (isValidGlbCarId(normalized) && bootCareer.ownedCars.includes(normalized)) {
        bootCareer = { ...bootCareer, selectedGlbCar: normalized };
      }
    }
    if (bootCareer !== careerRef.current) {
      careerRef.current = bootCareer;
      setCareer(bootCareer);
      setFocusedCarId(bootCareer.selectedGlbCar);
      persistLocalCareerScoped(bootCareer);
    }

    const engine = new RallyEngine(mount, bootCareer, {
      onHudUpdate: (s) => callbacksRef.current.onHudUpdate(s),
      onStageFinished: (payload) => callbacksRef.current.onStageFinished(payload),
      onMultiplayerFinish: (payload) =>
        callbacksRef.current.onMultiplayerFinish(payload),
      onLocalTelemetry: (payload) =>
        callbacksRef.current.onLocalTelemetry(payload),
      onMultiplayerTelemetry: (dtSec, input, force) =>
        callbacksRef.current.onMultiplayerTelemetry(dtSec, input, force),
      onMultiplayerHorn: (active) =>
        callbacksRef.current.onMultiplayerHorn(active),
      onMultiplayerHeadlights: (on) =>
        callbacksRef.current.onMultiplayerHeadlights(on),
      onAttackAction: (action) =>
        callbacksRef.current.onAttackAction(action),
      onAttackSnapshotPublish: (snap) =>
        callbacksRef.current.onAttackSnapshotPublish(snap),
      onAttackHudUpdate: (next) =>
        callbacksRef.current.onAttackHudUpdate(next),
      sampleRemotePlayer: (playerId) =>
        callbacksRef.current.sampleRemotePlayer(playerId),
      onScreenChange: (sc) => callbacksRef.current.onScreenChange(sc),
      onCameraModeChange: (mode) => callbacksRef.current.onCameraModeChange(mode),
      onTogglePerf: () => callbacksRef.current.onTogglePerf(),
      onGamepadMenuAction: (act) => callbacksRef.current.onGamepadMenuAction(act),
      onCarModelsStatusChange: (statuses) =>
        callbacksRef.current.onCarModelsStatusChange(statuses),
      canEscapeResume: () => !settingsOpenRef.current && !loadingInFlightRef.current,
    });
    engineRef.current = engine;
    engine.setNetDiagnosticsProvider(() => networkRef.current?.getDiagnostics() ?? null);
    engine.setTouchSteeringSensitivity(mobileControlsConfig.steeringSensitivity);

    const autoPhaseParam = params.get('autophase');
    if (autoPhaseParam !== null) {
      const sec = Number(autoPhaseParam);
      if (Number.isFinite(sec)) {
        engine.setAutoCyclePhaseSeconds(sec);
      }
    }

    // Only allow auto-starting unlocked events
    const eventParam = params.get('event');
    const candidateEvent: EventId | undefined =
      eventParam === 'ridge_road' ||
      eventParam === 'after_the_rain' ||
      eventParam === 'wind_valley' ||
      eventParam === 'katunje_ridge'
        ? eventParam
        : undefined;
    const validUnlockedEvent =
      candidateEvent && careerRef.current.unlockedEvents.includes(candidateEvent)
        ? candidateEvent
        : undefined;

    const weatherParam = params.get('weather');
    if (
      weatherParam === 'clear' ||
      weatherParam === 'rain' ||
      weatherParam === 'mist' ||
      weatherParam === 'snow' ||
      weatherParam === 'random'
    ) {
      setWeatherPreview(weatherParam);
      engine.setWeatherOverride(weatherParam);
    }

    if (params.get('freeroam') === '1') {
      engine.startFreeRoam(validUnlockedEvent ?? careerRef.current.selectedEvent);
    } else if (params.get('autostart') === '1') {
      engine.startStage(validUnlockedEvent ?? careerRef.current.selectedEvent, true);
    }
    const sParam = Number(params.get('s'));
    if (Number.isFinite(sParam) && sParam > 0) {
      engine.jumpToS(sParam, validUnlockedEvent, params.get('grid') === 'ahead');
    }

    return () => {
      if (cloudSaveTimerRef.current !== null) {
        window.clearTimeout(cloudSaveTimerRef.current);
        cloudSaveTimerRef.current = null;
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSignIn = useCallback(() => {
    if (authInFlightRef.current) return;

    const currentFbUser = getFirebaseAuth()?.currentUser ?? null;
    const linkExistingGuest = shouldAttemptGuestAccountLink({
      isAnonymous: Boolean(currentFbUser?.isAnonymous),
      isLinkingGuest: linkingGuestOpen,
      hasMeaningfulGuestProgress: hasMeaningfulGuestProgress(
        loadGuestCareerLocal()
      ),
    });

    // Trigger signInWithPopup / signInWithRedirect synchronously BEFORE any state
    // updates or async work so browsers keep the transient user gesture active.
    authInFlightRef.current = true;
    const signInPromise = startGoogleSignIn({ linkExistingGuest });

    setAuthLoading(true);
    setAuthError(null);

    try {
      const avail = getFirebaseAvailability();
      setFirebaseAvailability(avail);
      if (!avail.configured) {
        setAuthError(
          avail.reason ??
            'Firebase is not configured yet. Configure Firebase Console settings first.'
        );
        authInFlightRef.current = false;
        setAuthLoading(false);
        return;
      }
    } catch {
      // Continue with active signInPromise
    }

    void signInPromise
      .then((outcome) => {
        if (outcome.status === 'redirecting') {
          if (redirectResetTimerRef.current !== null) {
            window.clearTimeout(redirectResetTimerRef.current);
          }
          redirectResetTimerRef.current = window.setTimeout(() => {
            redirectResetTimerRef.current = null;
            authInFlightRef.current = false;
            setAuthLoading(false);
          }, 10_000);
          return;
        }
        if (
          outcome.status === 'popup_blocked' ||
          outcome.status === 'already_in_use' ||
          outcome.status === 'error'
        ) {
          setAuthError(outcome.message);
        } else {
          setAuthError(null);
          setLinkingGuestOpen(false);
        }
        authInFlightRef.current = false;
        setAuthLoading(false);
      })
      .catch((err) => {
        setAuthError(normalizeAuthError(err));
        authInFlightRef.current = false;
        setAuthLoading(false);
      });
  }, [linkingGuestOpen]);

  const performCompleteSignOut = useCallback(async () => {
    const activeUid = authUserRef.current?.uid ?? null;
    if (profileUnsubRef.current) {
      profileUnsubRef.current();
      profileUnsubRef.current = null;
    }
    if (cloudSaveTimerRef.current !== null) {
      window.clearTimeout(cloudSaveTimerRef.current);
      cloudSaveTimerRef.current = null;
    }
    if (saveRetryTimerRef.current !== null) {
      window.clearTimeout(saveRetryTimerRef.current);
      saveRetryTimerRef.current = null;
    }
    pendingSaveCareerRef.current = null;

    if (activeUid) {
      clearAccountCareerCache(activeUid);
    }
    setGuestSessionActive(false);
    setLinkingGuestOpen(false);
    setProfileLoaded(false);
    setCloudLoadError(null);
    setLogoutWarning(null);
    setCloudSaveStatus('idle');
    setPendingMigration(null);
    cloudMetaRef.current = null;
    guestMigratedRef.current = false;

    const freshGuest = createDefaultCareerState();
    careerRef.current = freshGuest;
    setCareer(freshGuest);
    setFocusedCarId(freshGuest.selectedGlbCar);
    engineRef.current?.setPreviewGlbCar(null);
    engineRef.current?.updateCareer(freshGuest);

    try {
      sessionStorage.removeItem('drn_guest_session');
    } catch {
      // Ignore storage error
    }
    try {
      await signOutFirebaseUser();
    } catch (err) {
      setAuthError(normalizeAuthError(err));
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setAuthError(null);
    setLogoutWarning(null);
    setSigningOut(true);
    try {
      if (authUserRef.current && profileLoadedRef.current) {
        if (cloudSaveTimerRef.current !== null) {
          window.clearTimeout(cloudSaveTimerRef.current);
          cloudSaveTimerRef.current = null;
        }
        if (pendingSaveCareerRef.current) {
          const savedOk = await executePendingCloudSave();
          if (!savedOk) {
            setLogoutWarning(
              'Some recent settings have not finished syncing to the cloud. You can retry saving or sign out anyway.'
            );
            setSigningOut(false);
            return;
          }
        }
      }
      await performCompleteSignOut();
    } finally {
      setSigningOut(false);
    }
  }, [executePendingCloudSave, performCompleteSignOut, signingOut]);

  const handleImportGuestAndMerge = useCallback(() => {
    const mig = pendingMigrationRef.current;
    if (!mig) return;
    const merged = mergeGuestCareerWithCloud(mig.cloudCareer, mig.guestCareer);
    const activeUser = authUserRef.current;
    if (!activeUser || activeUser.uid !== mig.uid) return;

    setCloudSaveStatus('saving');
    void saveFullMigratedProfile(mig.uid, merged, {
      displayName: activeUser.displayName,
      email: activeUser.email,
      photoUrl: activeUser.photoUrl,
      existingMeta: mig.cloudMeta,
    })
      .then((res) => {
        guestMigratedRef.current = true;
        cloudMetaRef.current = {
          createdAt: mig.cloudMeta?.createdAt ?? res.lastSaved,
          lastSaved: res.lastSaved,
          totalCoinsEarned: Math.max(
            mig.cloudMeta?.totalCoinsEarned ?? 0,
            merged.coins
          ),
          totalWins: Math.max(
            mig.cloudMeta?.totalWins ?? 0,
            merged.wonEvents.length
          ),
          totalRaces: Math.max(
            mig.cloudMeta?.totalRaces ?? 0,
            merged.raceResults.length
          ),
          guestMigrated: true,
          schemaVersion: 1,
        };
        clearGuestCareerLocal();
        setPendingMigration(null);
        pendingMigrationRef.current = null;
        careerRef.current = merged;
        setCareer(merged);
        setFocusedCarId(merged.selectedGlbCar);
        engineRef.current?.updateCareer(merged);
        setProfileLoaded(true);
        setCloudSaveStatus('saved');
      })
      .catch((err) => {
        console.warn('[Migration] Failed saving merged profile:', err);
        setCloudLoadError(
          'Could not save merged progress to your cloud account. Please retry.'
        );
        setCloudSaveStatus('error');
      });
  }, []);

  const handleKeepCloudOnly = useCallback(() => {
    const mig = pendingMigrationRef.current;
    if (!mig) return;
    const activeUser = authUserRef.current;
    if (!activeUser || activeUser.uid !== mig.uid) return;
    const chosen = mig.cloudHasData ? mig.cloudCareer : createDefaultCareerState();

    setCloudSaveStatus('saving');
    const op = mig.cloudHasData
      ? Promise.resolve({
          career: chosen,
          meta: mig.cloudMeta ?? {
            createdAt: Date.now(),
            lastSaved: Date.now(),
            totalCoinsEarned: chosen.coins,
            totalWins: chosen.wonEvents.length,
            totalRaces: chosen.raceResults.length,
            guestMigrated: true,
            schemaVersion: 1,
          },
        })
      : initializeNewPlayerAtomic({
          uid: mig.uid,
          initialCareer: chosen,
          displayName: activeUser.displayName,
          email: activeUser.email,
          photoUrl: activeUser.photoUrl,
          guestMigrated: true,
        });

    void op
      .then((res) => {
        guestMigratedRef.current = true;
        cloudMetaRef.current = res.meta;
        setPendingMigration(null);
        pendingMigrationRef.current = null;
        careerRef.current = res.career;
        setCareer(res.career);
        setFocusedCarId(res.career.selectedGlbCar);
        engineRef.current?.updateCareer(res.career);
        setProfileLoaded(true);
        setCloudSaveStatus('saved');
      })
      .catch((err) => {
        console.warn('[Migration] Failed initializing cloud profile:', err);
        setCloudLoadError('Unable to initialize your cloud account. Please retry.');
        setCloudSaveStatus('error');
      });
  }, []);

  const handleSaveNickname = useCallback((name: string) => {
    const clean = name.trim().slice(0, 18);
    if (clean.length < 2) return;
    setMpSavedNickname(clean);
    networkRef.current?.setProfile(clean, authUserRef.current?.uid ?? null);
  }, []);

  const handleRefreshRooms = useCallback(async () => {
    const net = networkRef.current;
    if (!net) return;
    setMpBusy(true);
    try {
      net.connect();
      await net.refreshRooms();
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleQuickPlay = useCallback(async (payload: QuickPlayPayload) => {
    const net = networkRef.current;
    if (!net) return;
    setMpBusy(true);
    setMpError(null);
    try {
      const res = await net.quickPlay(payload);
      if (!res.ok) {
        setMpError(res.error ?? 'Unable to matchmake right now.');
      }
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleCreateRoom = useCallback(async (payload: CreateRoomPayload) => {
    const net = networkRef.current;
    if (!net) return;
    setMpBusy(true);
    setMpError(null);
    try {
      const res = await net.createRoom(payload);
      if (!res.ok) {
        setMpError(res.error ?? 'Unable to create room.');
      }
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleJoinRoom = useCallback(async (payload: JoinRoomPayload) => {
    const net = networkRef.current;
    if (!net) return;
    setMpBusy(true);
    setMpError(null);
    try {
      const res = await net.joinRoom(payload);
      if (!res.ok) {
        setMpError(res.error ?? 'Unable to join room.');
      }
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleLeaveRoom = useCallback(async () => {
    const net = networkRef.current;
    setMpBusy(true);
    setMpError(null);
    try {
      if (net) {
        await net.leaveRoom();
      }
      activeMpRunIdRef.current = null;
      mpRoomRef.current = null;
      setMpRoom(null);
      setMpStandings([]);
      setMpFinalStandings(null);
      setAttackHud(null);
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleToggleReady = useCallback(async (ready: boolean) => {
    const net = networkRef.current;
    if (!net) return;
    setMpBusy(true);
    setMpError(null);
    try {
      const res = await net.setReady(ready);
      if (!res.ok) {
        setMpError(res.error ?? 'Unable to update ready state.');
      }
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleUpdateRoomSettings = useCallback(
    async (patch: Partial<RoomSettings>) => {
      const net = networkRef.current;
      if (!net) return;
      setMpError(null);
      const res = await net.updateSettings(patch);
      if (!res.ok) {
        setMpError(res.error ?? 'Unable to update room settings.');
      }
    },
    []
  );

  const handleUpdateSelectedAbility = useCallback(
    async (abilityId: AttackAbilityId) => {
      const net = networkRef.current;
      const currentRoom = mpRoomRef.current;
      if (!net || !currentRoom) return;
      setMpError(null);
      const res =
        currentRoom.settings.gameMode === 'attack'
          ? await net.updateAttackCarId(ATTACK_ABILITY_DEFS[abilityId].attackCarId)
          : await net.updateSelectedAbility(abilityId);
      if (!res.ok) {
        setMpError(res.error ?? 'Unable to update Attack ability.');
      }
    },
    []
  );

  const handleUpdateCustomization = useCallback(
    async (patch: Partial<VehicleCustomization>) => {
      if (patch.carId && careerRef.current.ownedCars.includes(patch.carId)) {
        setFocusedCarId(patch.carId);
        engineRef.current?.setPreviewGlbCar(null);
        updateAndSaveCareer((prev) => selectOwnedGlbCar(prev, patch.carId!));
      }
      const bypassColorOnMobile = shouldBypassCarColorCustomization(
        isMobileTouchDevice(deviceCapabilities)
      );
      if (
        !bypassColorOnMobile &&
        patch.colorId &&
        patch.colorId !== careerRef.current.selectedColor
      ) {
        updateAndSaveCareer((prev) => ({
          ...prev,
          selectedColor: patch.colorId!,
        }));
      }
      const net = networkRef.current;
      if (!net || !mpRoomRef.current) return;
      setMpBusy(true);
      setMpError(null);
      try {
        const res = await net.updateCustomization(patch);
        if (!res.ok) {
          setMpError(res.error ?? 'Unable to update customization.');
        }
      } finally {
        setMpBusy(false);
      }
    },
    [updateAndSaveCareer]
  );

  const handleKickPlayer = useCallback(async (targetPlayerId: string) => {
    const net = networkRef.current;
    if (!net) return;
    setMpBusy(true);
    setMpError(null);
    try {
      const res = await net.kickPlayer(targetPlayerId);
      if (!res.ok) {
        setMpError(res.error ?? 'Unable to kick driver.');
      }
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleStartSession = useCallback(async () => {
    const net = networkRef.current;
    if (!net) return;
    setMpBusy(true);
    setMpError(null);
    try {
      const res = await net.startSession();
      if (!res.ok) {
        setMpError(res.error ?? 'Unable to start session.');
      }
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleResetToLobby = useCallback(async () => {
    const net = networkRef.current;
    if (!net) return;
    setMpBusy(true);
    setMpError(null);
    try {
      activeMpRunIdRef.current = null;
      setMpFinalStandings(null);
      setMpStandings([]);
      setAttackHud(null);
      const res = await net.resetToLobby();
      if (!res.ok) {
        setMpError(res.error ?? 'Unable to return to lobby.');
      }
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleToggleFullscreen = useCallback(async (showFallbackHint: boolean) => {
    if (isFullscreenActive()) {
      await exitLandscapeFullscreen();
      setFullscreenActive(isFullscreenActive());
      setOrientationHint(null);
      engineRef.current?.forceResize();
      return;
    }

    const res = await tryEnterLandscapeFullscreen(appShellRef.current);
    setFullscreenActive(res.fullscreenGranted);
    engineRef.current?.forceResize();
    if (res.fullscreenGranted) {
      setOrientationHint(null);
      return;
    }

    // Attempt subtle Safari scroll nudge cleanly before giving accurate fallback guidance
    if (isIphoneBrowser()) {
      try {
        window.scrollTo(0, 1);
      } catch {
        // Ignore
      }
    }

    if (showFallbackHint) {
      const vp = readViewportSize();
      const inLandscape = vp.width > vp.height;
      if (isIphoneBrowser() || !res.supported) {
        setOrientationHint(
          'iPhone Safari does not allow tab fullscreen. Tap Share -> Add to Home Screen to launch fullscreen.'
        );
      } else if (inLandscape) {
        setOrientationHint(
          'Fullscreen was blocked by your browser or embed window.'
        );
      } else {
        setOrientationHint(
          'Rotate your phone sideways for fullscreen landscape view.'
        );
      }
    }
  }, []);

  const clearGamepadFocus = useCallback(() => {
    if (gamepadFocusedElRef.current) {
      gamepadFocusedElRef.current.classList.remove('gamepad-focus');
      gamepadFocusedElRef.current = null;
    }
    for (const stale of document.querySelectorAll<HTMLElement>('.gamepad-focus')) {
      stale.classList.remove('gamepad-focus');
    }
  }, []);

  const runStagedLoad = useCallback(
    async (params: {
      action: LoadingActionKind;
      eventId: EventId;
      freeRoam: boolean;
      skipCountdown?: boolean;
    }) => {
      if (loadingInFlightRef.current) return;
      loadingInFlightRef.current = true;
      lastLoadTaskRef.current = {
        action: params.action,
        eventId: params.eventId,
        freeRoam: params.freeRoam,
      };
      const mapMeta = getMapMeta(params.eventId);
      const carSpec =
        GLB_CAR_SPEC_BY_ID[careerRef.current.selectedGlbCar] ?? GLB_CAR_SPECS[0];
      const diff = careerRef.current.botDifficulty;
      const diffLabel = params.freeRoam
        ? 'Free Roam'
        : diff.charAt(0).toUpperCase() + diff.slice(1);

      let sessionId = 0;
      setLoadingState((prev) => {
        const next = startLoadingSession(prev, {
          action: params.action,
          mapName: mapMeta.name,
          difficultyLabel: diffLabel,
          vehicleName: carSpec.label,
        });
        sessionId = next.sessionId;
        return next;
      });

      try {
        const engine = engineRef.current;
        if (!engine) {
          throw new Error('Game engine is still starting. Please try again.');
        }
        await engine.prepareSceneForLoad({
          eventId: params.eventId,
          isMultiplayer: false,
          onStage: (stageId: LoadingStageId, frac: number, customLabel?: string) => {
            setLoadingState((prev) =>
              advanceLoadingState(prev, sessionId, stageId, frac, customLabel)
            );
          },
        });
        if (params.freeRoam) {
          engine.startFreeRoam(params.eventId);
        } else {
          engine.startStage(params.eventId, params.skipCountdown);
        }
        setLoadingState((prev) =>
          advanceLoadingState(prev, sessionId, 'complete', 1)
        );
        window.setTimeout(() => {
          setLoadingState((prev) =>
            prev.sessionId === sessionId ? createIdleLoadingState() : prev
          );
        }, 260);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to load the race scene.';
        setLoadingState((prev) => failLoadingSession(prev, sessionId, msg));
      } finally {
        loadingInFlightRef.current = false;
      }
    },
    []
  );

  const handleStartStage = useCallback(
    (eventId: EventId, actionOverride?: LoadingActionKind) => {
      if (!careerRef.current.unlockedEvents.includes(eventId)) return;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      clearGamepadFocus();
      if (isMobileTouchDevice(deviceCapabilities) && !isFullscreenActive()) {
        void handleToggleFullscreen(false);
      }
      const action: LoadingActionKind =
        actionOverride ??
        (screenRef.current === 'gameover'
          ? 'next_race'
          : eventId !== careerRef.current.selectedEvent
            ? 'change_map'
            : 'start_race');
      setGarageOpen(false);
      setMapOpen(false);
      setSettingsOpen(false);
      setMultiplayerOpen(false);
      setFinishSummary(null);
      setFocusedCarId(careerRef.current.selectedGlbCar);
      engineRef.current?.setPreviewGlbCar(null);
      updateAndSaveCareer((prev) => selectUnlockedEvent(prev, eventId));
      void runStagedLoad({ action, eventId, freeRoam: false });
    },
    [
      clearGamepadFocus,
      deviceCapabilities,
      handleToggleFullscreen,
      runStagedLoad,
      updateAndSaveCareer,
    ]
  );

  const handleStartFreeRoam = useCallback(
    (eventId: EventId) => {
      if (!careerRef.current.unlockedEvents.includes(eventId)) return;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      clearGamepadFocus();
      if (isMobileTouchDevice(deviceCapabilities) && !isFullscreenActive()) {
        void handleToggleFullscreen(false);
      }
      setGarageOpen(false);
      setMapOpen(false);
      setSettingsOpen(false);
      setMultiplayerOpen(false);
      setFinishSummary(null);
      setFocusedCarId(careerRef.current.selectedGlbCar);
      engineRef.current?.setPreviewGlbCar(null);
      updateAndSaveCareer((prev) => selectUnlockedEvent(prev, eventId));
      void runStagedLoad({ action: 'free_roam', eventId, freeRoam: true });
    },
    [
      clearGamepadFocus,
      deviceCapabilities,
      handleToggleFullscreen,
      runStagedLoad,
      updateAndSaveCareer,
    ]
  );

  const handleStartNearbyStage = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    clearGamepadFocus();
    setFinishSummary(null);
    engineRef.current?.startNearbyStage();
  }, [clearGamepadFocus]);

  const handleSelectEvent = useCallback(
    (eventId: EventId) => {
      if (!careerRef.current.unlockedEvents.includes(eventId)) return;
      updateAndSaveCareer((prev) => selectUnlockedEvent(prev, eventId));
      engineRef.current?.selectEvent(eventId);
    },
    [updateAndSaveCareer]
  );

  const handleSelectDifficulty = useCallback(
    (botDifficulty: BotDifficulty) => {
      updateAndSaveCareer((prev) => ({
        ...prev,
        botDifficulty,
      }));
    },
    [updateAndSaveCareer]
  );

  const handleSelectTimeOfDay = useCallback(
    (timeOfDay: TimeOfDayId) => {
      updateAndSaveCareer((prev) => ({
        ...prev,
        timeOfDay,
      }));
    },
    [updateAndSaveCareer]
  );

  const handleFocusCar = useCallback((carId: GlbCarId) => {
    setFocusedCarId(carId);
    engineRef.current?.setPreviewGlbCar(
      carId === careerRef.current.selectedGlbCar ? null : carId
    );
  }, []);

  const handleSelectGlbCar = useCallback(
    (selectedGlbCar: GlbCarId) => {
      if (!careerRef.current.ownedCars.includes(selectedGlbCar)) return;
      setFocusedCarId(selectedGlbCar);
      engineRef.current?.setPreviewGlbCar(null);
      updateAndSaveCareer((prev) => selectOwnedGlbCar(prev, selectedGlbCar));
    },
    [updateAndSaveCareer]
  );

  const handleSelectCarColor = useCallback(
    (selectedColor: CarColorId) => {
      if (shouldBypassCarColorCustomization(isMobileTouchDevice(deviceCapabilities))) {
        return;
      }
      updateAndSaveCareer((prev) =>
        prev.selectedColor === selectedColor ? prev : { ...prev, selectedColor }
      );
      if (networkRef.current && mpRoomRef.current) {
        void networkRef.current.updateCustomization({ colorId: selectedColor });
      }
    },
    [deviceCapabilities, updateAndSaveCareer]
  );

  const handleBuyGlbCar = useCallback(
    async (
      carId: GlbCarId
    ): Promise<{ ok: boolean; shortfall: number; message?: string }> => {
      if (purchaseInFlightRef.current) {
        return {
          ok: false,
          shortfall: 0,
          message: 'Purchase already in progress...',
        };
      }

      const user = authUserRef.current;
      if (user) {
        if (!profileLoadedRef.current) {
          return {
            ok: false,
            shortfall: 0,
            message: 'Wait for your cloud save to finish loading.',
          };
        }
        purchaseInFlightRef.current = true;
        setPurchaseBusy(true);
        setCloudSaveStatus('saving');
        try {
          const txRes = await executeAtomicCarPurchaseRtdb(user.uid, carId);
          if (txRes.ok && txRes.career) {
            careerRef.current = txRes.career;
            setCareer(txRes.career);
            setFocusedCarId(txRes.career.selectedGlbCar);
            engineRef.current?.setPreviewGlbCar(null);
            engineRef.current?.updateCareer(txRes.career);
            if (cloudMetaRef.current && txRes.lastSaved) {
              cloudMetaRef.current = {
                ...cloudMetaRef.current,
                lastSaved: Math.max(
                  cloudMetaRef.current.lastSaved,
                  txRes.lastSaved
                ),
              };
            }
            setCloudSaveStatus('saved');
            return { ok: true, shortfall: 0, message: txRes.message };
          }
          if (txRes.career) {
            careerRef.current = txRes.career;
            setCareer(txRes.career);
            engineRef.current?.updateCareer(txRes.career);
          }
          setCloudSaveStatus(
            txRes.reason === 'offline' || txRes.reason === 'network_error'
              ? 'offline_pending'
              : 'saved'
          );
          return {
            ok: false,
            shortfall: txRes.shortfall,
            message: txRes.message,
          };
        } finally {
          purchaseInFlightRef.current = false;
          setPurchaseBusy(false);
        }
      }

      // Guest mode (device-local isolated storage)
      const result = purchaseGlbCar(careerRef.current, carId);
      if (result.ok) {
        careerRef.current = result.career;
        setCareer(result.career);
        setFocusedCarId(result.career.selectedGlbCar);
        saveGuestCareerLocal(result.career);
        engineRef.current?.setPreviewGlbCar(null);
        engineRef.current?.updateCareer(result.career);
      }
      return { ok: result.ok, shortfall: result.shortfall };
    },
    []
  );

  const handlePreviewCar = useCallback((carId: GlbCarId | null) => {
    engineRef.current?.setPreviewGlbCar(carId);
  }, []);

  const handleResetCareer = useCallback(() => {
    const user = authUserRef.current;
    setFinishSummary(null);
    setFocusedCarId('car_1');
    engineRef.current?.setPreviewGlbCar(null);
    const fresh = resetCareerProgress(careerRef.current);
    careerRef.current = fresh;
    setCareer(fresh);
    engineRef.current?.updateCareer(fresh);
    if (user && profileLoadedRef.current) {
      setCloudSaveStatus('saving');
      void saveFullMigratedProfile(user.uid, fresh, {
        displayName: user.displayName,
        email: user.email,
        photoUrl: user.photoUrl,
        existingMeta: cloudMetaRef.current,
      })
        .then((res) => {
          if (cloudMetaRef.current) {
            cloudMetaRef.current = {
              ...cloudMetaRef.current,
              lastSaved: res.lastSaved,
            };
          }
          setCloudSaveStatus('saved');
        })
        .catch(() => setCloudSaveStatus('error'));
    } else {
      saveGuestCareerLocal(fresh);
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    updateAndSaveCareer((prev) => ({
      ...prev,
      muted: !prev.muted,
    }));
  }, [updateAndSaveCareer]);

  const handleChangeVolume = useCallback(
    (vol: number) => {
      updateAndSaveCareer((prev) => ({
        ...prev,
        muted: vol <= 0.001,
        effectsVolume: Math.max(0, Math.min(1, vol)),
      }));
    },
    [updateAndSaveCareer]
  );

  const handleRetry = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    clearGamepadFocus();
    setFinishSummary(null);
    void runStagedLoad({
      action: 'retry',
      eventId: careerRef.current.selectedEvent,
      freeRoam: hud.freeRoam,
    });
  }, [clearGamepadFocus, hud.freeRoam, runStagedLoad]);

  const handleReturnToWorkshop = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    clearGamepadFocus();
    setFinishSummary(null);
    setFocusedCarId(careerRef.current.selectedGlbCar);
    engineRef.current?.setPreviewGlbCar(null);

    if (activeMpRunIdRef.current) {
      activeMpRunIdRef.current = null;
      mpRoomRef.current = null;
      setMpRoom(null);
      setMpStandings([]);
      setMpFinalStandings(null);
      setAttackHud(null);
      void networkRef.current?.leaveRoom();
    }

    engineRef.current?.returnToWorkshop();
  }, [clearGamepadFocus]);

  const handleTouchInputsChange = useCallback((inputs: MergedTouchInputs) => {
    engineRef.current?.setTouchInputs(inputs);
  }, []);

  const getActiveMenuContainer = useCallback((): HTMLElement | null => {
    if (screenRef.current === 'playing' || requiresLandscapeRef.current) {
      return null;
    }
    const dialogs = Array.from(
      document.querySelectorAll<HTMLElement>('[role="dialog"]')
    );
    if (dialogs.length > 0) {
      return dialogs[dialogs.length - 1];
    }
    return appShellRef.current;
  }, []);

  const collectFocusEntries = useCallback((root: HTMLElement) => {
    const raw = Array.from(
      root.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled])'
      )
    );
    const entries: { el: HTMLElement; candidate: FocusCandidate }[] = [];
    for (let i = 0; i < raw.length; i++) {
      const el = raw[i];
      const style = window.getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      if (el.offsetParent === null && style.position !== 'fixed') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      entries.push({
        el,
        candidate: {
          id:
            el.dataset.testid ||
            el.getAttribute('aria-label') ||
            `focus-${i}`,
          rect: {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          },
          isPrimary: el.dataset.start === 'true',
        },
      });
    }
    return entries;
  }, []);

  const applyGamepadFocus = useCallback(
    (el: HTMLElement | null) => {
      clearGamepadFocus();
      if (!el) return;
      el.classList.add('gamepad-focus');
      gamepadFocusedElRef.current = el;
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      try {
        el.focus({ preventScroll: true });
      } catch {
        // Ignore non-focusable fallback
      }
    },
    [clearGamepadFocus]
  );

  const cycleFocusedCarByDelta = useCallback(
    (delta: number) => {
      const curIdx = Math.max(
        0,
        GLB_CAR_SPECS.findIndex((s) => s.id === focusedCarIdRef.current)
      );
      const nextIdx =
        (curIdx + delta + GLB_CAR_SPECS.length) % GLB_CAR_SPECS.length;
      const nextSpec = GLB_CAR_SPECS[nextIdx];
      if (!nextSpec) return;
      setFocusedCarId(nextSpec.id);
      focusedCarIdRef.current = nextSpec.id;
      if (careerRef.current.ownedCars.includes(nextSpec.id)) {
        engineRef.current?.setPreviewGlbCar(null);
        updateAndSaveCareer((prev) => selectOwnedGlbCar(prev, nextSpec.id));
      } else {
        engineRef.current?.setPreviewGlbCar(nextSpec.id);
      }
    },
    [updateAndSaveCareer]
  );

  const handleGamepadMenuAction = useCallback(
    (action: GamepadMenuAction) => {
      if (requiresLandscapeRef.current) return;

      if (action === 'back') {
        clearGamepadFocus();
        if (screenRef.current === 'title') {
          if (multiplayerOpenRef.current) {
            setMultiplayerOpen(false);
          } else if (garageOpenRef.current) {
            setGarageOpen(false);
            setGarageFocusCarId(null);
            setFocusedCarId(careerRef.current.selectedGlbCar);
          } else if (mapOpenRef.current) {
            setMapOpen(false);
          } else if (settingsOpenRef.current) {
            setSettingsOpen(false);
          }
          return;
        }
        const backAction = resolveBackAction({
          screen: screenRef.current,
          settingsOpen: settingsOpenRef.current,
          editingTouchLayout: false,
          loadingActive: loadingInFlightRef.current,
        });
        if (backAction === 'close_settings') {
          setSettingsOpen(false);
        } else if (backAction === 'resume') {
          setPausedByOrientation(false);
          engineRef.current?.resume();
        } else if (backAction === 'return_to_menu') {
          handleReturnToWorkshop();
        }
        return;
      }

      if (
        action === 'lb' ||
        action === 'rb' ||
        action === 'prev_car' ||
        action === 'next_car'
      ) {
        if (
          screenRef.current === 'title' &&
          !multiplayerOpenRef.current &&
          !mapOpenRef.current &&
          !settingsOpenRef.current &&
          !pendingMigrationRef.current
        ) {
          cycleFocusedCarByDelta(
            action === 'lb' || action === 'prev_car' ? -1 : 1
          );
        }
        return;
      }

      const root = getActiveMenuContainer();
      if (!root) return;
      const entries = collectFocusEntries(root);
      if (entries.length === 0) return;

      const curEl =
        gamepadFocusedElRef.current && root.contains(gamepadFocusedElRef.current)
          ? gamepadFocusedElRef.current
          : document.activeElement instanceof HTMLElement &&
              root.contains(document.activeElement)
            ? document.activeElement
            : null;
      const curIdx = curEl ? entries.findIndex((entry) => entry.el === curEl) : -1;

      if (action === 'confirm') {
        const targetIdx =
          curIdx >= 0
            ? curIdx
            : pickInitialFocusableIndex(entries.map((entry) => entry.candidate));
        if (targetIdx >= 0 && entries[targetIdx]) {
          const targetEl = entries[targetIdx].el;
          applyGamepadFocus(targetEl);
          if (targetEl instanceof HTMLSelectElement) {
            const enabledOpts = Array.from(targetEl.options).filter((o) => !o.disabled);
            if (enabledOpts.length > 0) {
              const curPos = enabledOpts.findIndex((o) => o.value === targetEl.value);
              const nextOpt = enabledOpts[(curPos + 1) % enabledOpts.length];
              const setter = Object.getOwnPropertyDescriptor(
                HTMLSelectElement.prototype,
                'value'
              )?.set;
              setter?.call(targetEl, nextOpt.value);
              targetEl.dispatchEvent(new Event('change', { bubbles: true }));
            }
            return;
          }
          const prevRect = targetEl.getBoundingClientRect();
          const prevRoot = root;
          targetEl.click();
          window.requestAnimationFrame(() => {
            if (screenRef.current === 'playing' || requiresLandscapeRef.current) return;
            const nextRoot = getActiveMenuContainer();
            if (!nextRoot || nextRoot !== prevRoot) return;
            const focused = gamepadFocusedElRef.current;
            const stillUsable = Boolean(
              focused &&
                nextRoot.contains(focused) &&
                document.body.contains(focused) &&
                !(focused as HTMLButtonElement).disabled
            );
            if (stillUsable) return;
            const nextEntries = collectFocusEntries(nextRoot);
            if (nextEntries.length === 0) return;
            const prevCx = prevRect.left + prevRect.width * 0.5;
            const prevCy = prevRect.top + prevRect.height * 0.5;
            let nearestEl = nextEntries[0].el;
            let bestDist = Infinity;
            for (const entry of nextEntries) {
              const r = entry.candidate.rect;
              const cx = r.left + r.width * 0.5;
              const cy = r.top + r.height * 0.5;
              const dist = Math.hypot(cx - prevCx, cy - prevCy);
              if (dist < bestDist) {
                bestDist = dist;
                nearestEl = entry.el;
              }
            }
            applyGamepadFocus(nearestEl);
          });
        }
        return;
      }

      // Support Left/Right stepping when a volume range slider is focused
      if (
        curEl instanceof HTMLInputElement &&
        curEl.type === 'range' &&
        (action === 'nav_left' || action === 'nav_right')
      ) {
        const curVal = Number(curEl.value);
        const step = Number(curEl.step) || 0.05;
        const delta = action === 'nav_left' ? -step * 2 : step * 2;
        const nextVal = Math.max(0, Math.min(1, Math.round((curVal + delta) * 100) / 100));
        handleChangeVolume(nextVal);
        return;
      }

      const dirMap: Record<
        'nav_up' | 'nav_down' | 'nav_left' | 'nav_right',
        MenuNavDirection
      > = {
        nav_up: 'up',
        nav_down: 'down',
        nav_left: 'left',
        nav_right: 'right',
      };
      const dir = dirMap[action];
      const candidates = entries.map((entry) => entry.candidate);
      const nextIdx =
        curIdx < 0
          ? pickInitialFocusableIndex(candidates)
          : findNextFocusableIndex(candidates, curIdx, dir);
      if (nextIdx >= 0 && entries[nextIdx]) {
        applyGamepadFocus(entries[nextIdx].el);
      }
    },
    [
      applyGamepadFocus,
      clearGamepadFocus,
      collectFocusEntries,
      cycleFocusedCarByDelta,
      getActiveMenuContainer,
      handleChangeVolume,
      handleReturnToWorkshop,
    ]
  );
  handleGamepadMenuActionRef.current = handleGamepadMenuAction;

  const requiresLandscape = shouldRequireLandscape({
    capabilities: deviceCapabilities,
    width: viewportSize.width,
    height: viewportSize.height,
  });
  requiresLandscapeRef.current = requiresLandscape;

  // Automatically clear or initialize Xbox gamepad menu focus on modal / screen transitions
  useEffect(() => {
    if (screen === 'playing' || requiresLandscape) {
      clearGamepadFocus();
      return;
    }
    if (!hud.gamepadConnected) return;
    const raf = window.requestAnimationFrame(() => {
      const root = getActiveMenuContainer();
      if (!root) return;
      if (
        gamepadFocusedElRef.current &&
        root.contains(gamepadFocusedElRef.current) &&
        document.body.contains(gamepadFocusedElRef.current)
      ) {
        return;
      }
      const entries = collectFocusEntries(root);
      const idx = pickInitialFocusableIndex(entries.map((e) => e.candidate));
      if (idx >= 0 && entries[idx]) {
        applyGamepadFocus(entries[idx].el);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [
    screen,
    requiresLandscape,
    hud.gamepadConnected,
    finishSummary,
    mpFinalStandings,
    garageOpen,
    mapOpen,
    settingsOpen,
    multiplayerOpen,
    pendingMigration,
    applyGamepadFocus,
    clearGamepadFocus,
    collectFocusEntries,
    getActiveMenuContainer,
  ]);

  // Automatically pause active driving cleanly if phone turns back to portrait (preserves race & multiplayer)
  useEffect(() => {
    if (requiresLandscape && screen === 'playing') {
      engineRef.current?.pause();
      setPausedByOrientation(true);
    }
  }, [requiresLandscape, screen]);

  // Enter / Space on Menu screen launches selected stage (disabled when any modal or portrait overlay open)
  useEffect(() => {
    if (screen !== 'title' || requiresLandscape) return;
    const onKey = (e: KeyboardEvent) => {
      if (overlayOpenRef.current) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'SELECT') return;
        e.preventDefault();
        handleStartStage(careerRef.current.selectedEvent);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, requiresLandscape, handleStartStage]);

  const activeMeta =
    EVENTS_META.find((e) => e.id === career.selectedEvent) ?? EVENTS_META[0];
  const activeCarSpec =
    GLB_CAR_SPEC_BY_ID[career.selectedGlbCar] ?? GLB_CAR_SPECS[0];
  const carLoadErrors = glbCarStatuses.filter((s) => s.status === 'error');
  const multiplayerActive = Boolean(activeMpRunIdRef.current);
  const mobileTouchDevice = isMobileTouchDevice(deviceCapabilities);
  const hideColorCustomization = shouldBypassCarColorCustomization(mobileTouchDevice);
  const compactWorkshopLandscape = shouldUseCompactWorkshopLandscape(viewportSize);
  const showFullscreenControl = mobileTouchDevice && !standaloneMode;
  const handleChangeGraphicsSettings = useCallback((next: GraphicsSettings) => {
    setGraphicsSettings(next);
    saveGraphicsSettings(next);
    engineRef.current?.applyGraphicsSettings(next);
  }, []);

  const handleChangeMobileControlsConfig = useCallback((next: MobileControlsConfig) => {
    setMobileControlsConfig(next);
    saveMobileControlsConfig(next);
    engineRef.current?.setTouchSteeringSensitivity(next.steeringSensitivity);
  }, []);

  const handleSelectWeatherPreview = useCallback((weather: LocalWeatherPreview) => {
    setWeatherPreview(weather);
    engineRef.current?.setWeatherOverride(weather);
  }, []);

  const autoTouchActive = shouldShowTouchControls({
    capabilities: deviceCapabilities,
    gamepadConnected: hud.gamepadConnected,
    lastInputSource,
  });
  const touchHudActive =
    (screen === 'playing' || screen === 'paused') &&
    !requiresLandscape &&
    (mobileControlsConfig.inputMode === 'touch'
      ? true
      : mobileControlsConfig.inputMode === 'desktop'
        ? false
        : autoTouchActive);
  const touchControlsVisible =
    screen === 'playing' && touchHudActive && !editingTouchLayout && !settingsOpen;
  const activeInGameModal = resolveActiveInGameModal({
    loadingActive: loadingState.active,
    screen,
    settingsOpen,
    editingTouchLayout,
    hasFinishSummary: Boolean(finishSummary),
  });

  return (
    <main
      ref={appShellRef}
      className={`relative w-full h-full overflow-hidden bg-stone-950 ${
        screen === 'playing' ? 'gameplay-container' : ''
      }`}
    >
      {/* Isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        data-testid="rally-canvas-container"
        className={`w-full h-full ${screen === 'playing' ? 'game-canvas gameplay-area' : ''}`}
      />

      {screen === 'title' && !garageOpen && (
        <WorkshopScreen
          career={career}
          focusedCarId={focusedCarId}
          glbCarStatuses={glbCarStatuses}
          carErrorDismissed={carErrorDismissed}
          authUser={authUser}
          authLoading={authLoading}
          authError={authError}
          cloudSaveStatus={cloudSaveStatus}
          signingOut={signingOut}
          purchaseBusy={purchaseBusy}
          firebaseConfigured={firebaseAvailability.configured}
          compactLandscape={compactWorkshopLandscape}
          showFullscreenButton={showFullscreenControl}
          fullscreenActive={fullscreenActive}
          onRequestFullscreen={() => void handleToggleFullscreen(true)}
          onSignIn={() => {
            setAuthError(null);
            setLinkingGuestOpen(true);
          }}
          onSignOut={() => void handleSignOut()}
          onDismissAuthError={() => setAuthError(null)}
          onOpenMultiplayer={() => {
            setMultiplayerOpen(true);
            networkRef.current?.connect();
            void networkRef.current?.refreshRooms();
          }}
          onRetryCarModels={() => engineRef.current?.retryCarModels()}
          onSelectDifficulty={handleSelectDifficulty}
          onFocusCar={handleFocusCar}
          onSelectGlbCar={handleSelectGlbCar}
          onSelectColor={handleSelectCarColor}
          onBuyGlbCar={handleBuyGlbCar}
          onOpenGarage={(focusId) => {
            setGarageFocusCarId(focusId ?? focusedCarId);
            setGarageOpen(true);
          }}
          onOpenMap={() => setMapOpen(true)}
          onOpenSettings={() => {
            setSettingsInitialTab('general');
            setSettingsOpen(true);
          }}
          onStartStage={handleStartStage}
          onStartFreeRoam={handleStartFreeRoam}
          onToggleMute={handleToggleMute}
          onDismissCarErrors={() => setCarErrorDismissed(true)}
          hideColorCustomization={hideColorCustomization}
        />
      )}

      {screen === 'title' && garageOpen && (
        <GarageModal
          career={career}
          initialFocusCarId={garageFocusCarId}
          glbCarStatuses={glbCarStatuses}
          onPreviewCar={handlePreviewCar}
          onSelectOwnedCar={handleSelectGlbCar}
          onSelectColor={handleSelectCarColor}
          onBuyCar={handleBuyGlbCar}
          onClose={() => {
            setGarageOpen(false);
            setGarageFocusCarId(null);
            setFocusedCarId(careerRef.current.selectedGlbCar);
          }}
          hideColorCustomization={hideColorCustomization}
        />
      )}

      {screen === 'title' && mapOpen && (
        <MapMenuModal
          career={career}
          onSelectEvent={handleSelectEvent}
          onStartStage={handleStartStage}
          onStartFreeRoam={handleStartFreeRoam}
          onClose={() => setMapOpen(false)}
        />
      )}

      {((screen === 'title' && settingsOpen && !loadingState.active) ||
        activeInGameModal === 'SETTINGS') && (
        <SettingsModal
          career={career}
          graphicsSettings={graphicsSettings}
          mobileControlsConfig={mobileControlsConfig}
          weatherPreview={weatherPreview}
          gamepadConnected={hud.gamepadConnected}
          initialTab={settingsInitialTab}
          onSelectDifficulty={handleSelectDifficulty}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onSelectWeatherPreview={handleSelectWeatherPreview}
          onSelectCameraMode={handleSelectCameraMode}
          onChangeGraphicsSettings={handleChangeGraphicsSettings}
          onChangeMobileControlsConfig={handleChangeMobileControlsConfig}
          onOpenTouchLayoutEditor={() => {
            setSettingsOpen(false);
            setEditingTouchLayout(true);
          }}
          onToggleMute={handleToggleMute}
          onChangeVolume={handleChangeVolume}
          onResetCareer={handleResetCareer}
          onClose={() => {
            touchGuardRef.current?.clearAll();
            setSettingsOpen(false);
          }}
        />
      )}

      {screen === 'title' && multiplayerOpen && (
        <MultiplayerModal
          career={career}
          connectionStatus={mpConnectionStatus}
          pingMs={mpPingMs}
          localPlayerId={networkRef.current?.getLocalPlayerId() ?? null}
          savedNickname={mpSavedNickname}
          authDisplayName={authUser?.displayName ?? null}
          room={mpRoom}
          publicRooms={mpPublicRooms}
          standings={mpStandings}
          raceResultsSummary={mpFinalStandings}
          busyAction={mpBusy}
          errorMessage={mpError}
          onRetryConnection={() => {
            setMpError(null);
            networkRef.current?.reconnectActiveTransport();
          }}
          onSaveNickname={handleSaveNickname}
          onRefreshRooms={handleRefreshRooms}
          onQuickPlay={handleQuickPlay}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onToggleReady={handleToggleReady}
          onUpdateSettings={handleUpdateRoomSettings}
          onUpdateSelectedAbility={handleUpdateSelectedAbility}
          onUpdateCustomization={handleUpdateCustomization}
          onKickPlayer={handleKickPlayer}
          onStartSession={handleStartSession}
          onResetToLobby={handleResetToLobby}
          onClearError={() => setMpError(null)}
          onClose={() => setMultiplayerOpen(false)}
          hideColorCustomization={hideColorCustomization}
        />
      )}

      {pendingMigration && (
        <GuestMigrationModal
          guestCareer={pendingMigration.guestCareer}
          cloudCareer={pendingMigration.cloudCareer}
          cloudHasData={pendingMigration.cloudHasData}
          onImportAndMerge={handleImportGuestAndMerge}
          onKeepCloudOnly={handleKeepCloudOnly}
        />
      )}

      {(screen === 'playing' || screen === 'paused') && (
        <>
          <div className="game-hud contents">
            <RaceHud
              eventId={
                multiplayerActive && mpRoom
                  ? mpRoom.settings.mapId
                  : career.selectedEvent
              }
              carName={activeCarSpec.label}
              hud={hud}
              showPerf={showPerf || graphicsSettings.showPerfOverlay}
              diagControlsEnabled={
                typeof window !== 'undefined' &&
                new URLSearchParams(window.location.search).get('diag') === '1'
              }
              onSetDiagView={(v) => engineRef.current?.setDiagShaderView(v)}
              touchControlsVisible={touchHudActive}
              multiplayerConnectionState={null}
              onPause={() => engineRef.current?.pause()}
              onCycleCamera={() => engineRef.current?.cycleCameraMode()}
              onStartNearbyStage={handleStartNearbyStage}
            />
          </div>

          {screen === 'playing' &&
            multiplayerActive &&
            mpRoom &&
            networkRef.current?.getLocalPlayerId() && (
            <MultiplayerHudOverlay
              room={mpRoom}
              localPlayerId={networkRef.current.getLocalPlayerId()!}
              connectionStatus={mpConnectionStatus}
              pingMs={mpPingMs}
              headlightsOn={Boolean(hud.headlightsOn)}
              standings={mpStandings}
              touchControlsVisible={touchHudActive}
              attackHud={mpRoom.settings.gameMode === 'attack' ? attackHud : null}
              onToggleHeadlights={() => {
                engineRef.current?.toggleHeadlights();
              }}
              onHorn={() => {
                engineRef.current?.triggerHorn();
              }}
              onReconnect={() => {
                networkRef.current?.reconnectActiveTransport();
              }}
              onLeaveSession={handleReturnToWorkshop}
            />
          )}

          <TouchControlsOverlay
            visible={touchControlsVisible}
            editMode={editingTouchLayout}
            config={mobileControlsConfig}
            nitroPct={hud.nitro}
            nitroActive={hud.nitroActive}
            attackControls={
              screen === 'playing' &&
              multiplayerActive &&
              mpRoom?.settings.gameMode === 'attack' &&
              attackHud
                ? ({
                    enabled: true,
                    heldItemLabel: attackHud.heldItem
                      ? ATTACK_ITEM_DEFS[attackHud.heldItem].shortLabel
                      : null,
                    heldItemColor: attackHud.heldItem
                      ? ATTACK_ITEM_DEFS[attackHud.heldItem].colorHex
                      : undefined,
                    abilityLabel:
                      ATTACK_ABILITY_DEFS[attackHud.selectedAbility].shortLabel,
                    abilityColor:
                      ATTACK_ABILITY_DEFS[attackHud.selectedAbility].colorHex,
                    abilityCooldownSec: attackHud.abilityCooldownSec,
                    discardProgress: attackHud.discardProgress,
                    onItemDown: () => engineRef.current?.triggerAttackItemDown(),
                    onItemUp: () => engineRef.current?.triggerAttackItemUp(),
                    onAbilityTap: () => engineRef.current?.triggerAttackAbility(),
                  } satisfies AttackTouchControlsProps)
                : null
            }
            onChangeInputs={handleTouchInputsChange}
            onPause={() => engineRef.current?.pause()}
            onCycleCamera={() => engineRef.current?.cycleCameraMode()}
            onSaveConfig={(next) => {
              handleChangeMobileControlsConfig(next);
              setEditingTouchLayout(false);
            }}
            onCancelEdit={() => setEditingTouchLayout(false)}
          />

          {carLoadErrors.length > 0 && !carErrorDismissed && (
            <div
              role="alert"
              data-testid="car-model-error"
              className="fixed top-20 left-4 md:left-6 z-20 flex items-start gap-2 rounded-lg border border-red-500/70 px-3.5 py-2.5 text-xs text-red-100 max-w-sm"
              style={{ backgroundColor: 'rgba(55, 16, 16, 0.94)' }}
            >
              <AlertCircle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0 leading-snug break-words">
                <div className="font-semibold text-red-200">
                  Car model load error (using fallback car)
                </div>
                <p className="mt-0.5 text-red-100/95">
                  {carLoadErrors.map((e) => e.fileName).join(', ')} could not be loaded.
                </p>
                <button
                  type="button"
                  onClick={() => engineRef.current?.retryCarModels()}
                  className="mt-1.5 inline-flex items-center gap-1 rounded border border-red-300/60 bg-red-900/60 hover:bg-red-800 px-2 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Cars</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCarErrorDismissed(true)}
                aria-label="Dismiss car model error"
                className="p-0.5 rounded hover:bg-red-800/60 text-red-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </>
      )}

      {padToast && (
        <div
          data-testid="gamepad-toast"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-40 rounded-md border border-emerald-400/70 px-4 py-1.5 text-xs font-semibold tracking-wider uppercase text-emerald-100 shadow-lg pointer-events-none"
          style={{ backgroundColor: 'rgba(12, 18, 24, 0.92)' }}
        >
          {padToast}
        </div>
      )}

      {orientationHint && (
        <div
          role="status"
          data-testid="orientation-hint-toast"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-md border border-amber-400/75 px-3.5 py-2 text-xs font-semibold tracking-wide text-amber-100 shadow-2xl max-w-[92vw]"
          style={{ backgroundColor: 'rgba(14, 16, 22, 0.95)' }}
        >
          <span className="leading-snug">{orientationHint}</span>
          <button
            type="button"
            onClick={() => setOrientationHint(null)}
            aria-label="Dismiss fullscreen notice"
            className="p-0.5 rounded hover:bg-amber-400/20 text-amber-200 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeInGameModal === 'PAUSE' && (
        <PauseModal
          eventName={
            multiplayerActive && mpRoom
              ? getMapMeta(mpRoom.settings.mapId).name
              : activeMeta.name
          }
          freeRoam={hud.freeRoam}
          multiplayerActive={multiplayerActive}
          orientationPaused={pausedByOrientation}
          showFullscreenButton={showFullscreenControl}
          fullscreenActive={fullscreenActive}
          onToggleFullscreen={() => void handleToggleFullscreen(true)}
          career={career}
          onResume={() => {
            touchGuardRef.current?.clearAll();
            setPausedByOrientation(false);
            setSettingsOpen(false);
            engineRef.current?.resume();
          }}
          onRetry={handleRetry}
          onReturnToWorkshop={handleReturnToWorkshop}
          onToggleMute={handleToggleMute}
          onChangeVolume={handleChangeVolume}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onSelectCameraMode={handleSelectCameraMode}
          onOpenSettings={() => {
            touchGuardRef.current?.clearAll();
            engineRef.current?.clearActiveInputs();
            setSettingsInitialTab('graphics');
            setSettingsOpen(true);
          }}
        />
      )}

      {activeInGameModal === 'RESULTS' && finishSummary && (
        <FinishModal
          summary={finishSummary}
          onRetry={handleRetry}
          onReturnToWorkshop={handleReturnToWorkshop}
          onStartNextEvent={handleStartStage}
        />
      )}

      <OrientationOverlay
        visible={requiresLandscape}
        pausedMidRace={pausedByOrientation || screen === 'paused'}
      />

      {!authReady && (
        <div
          data-testid="auth-init-splash"
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-stone-950 text-zinc-200 select-none"
        >
          <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
          <p className="mt-3 text-xs uppercase tracking-[0.22em] text-zinc-400">
            Restoring Session...
          </p>
        </div>
      )}

      {authReady && authUser && !profileLoaded && !pendingMigration && (
        <div
          data-testid="cloud-profile-loading-gate"
          role="dialog"
          aria-modal="true"
          aria-label="Loading player cloud profile"
          className="fixed inset-0 z-[82] flex items-center justify-center p-4 bg-stone-950/92 text-zinc-100"
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/12 bg-zinc-950/95 p-6 text-center shadow-2xl">
            {cloudLoadError ? (
              <>
                <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
                <h2 className="mt-3 font-display text-xl font-bold text-white">
                  Could Not Load Cloud Save
                </h2>
                <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">
                  {cloudLoadError}
                </p>
                <p className="mt-2 text-[11px] text-zinc-500">
                  Your saved progress has not been reset or overwritten.
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  <button
                    type="button"
                    data-testid="btn-retry-cloud-load"
                    onClick={() => {
                      setCloudLoadError(null);
                      setAuthReloadNonce((n) => n + 1);
                    }}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-semibold text-sm cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Retry Loading Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void performCompleteSignOut()}
                    className="w-full min-h-[40px] rounded-lg border border-stone-700 bg-stone-900 hover:bg-stone-800 text-zinc-200 text-xs font-semibold cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </>
            ) : (
              <>
                <Loader2 className="w-7 h-7 animate-spin text-amber-400 mx-auto" />
                <h2 className="mt-3 font-display text-lg font-bold text-white">
                  Syncing Garage & Progress
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Loading your saved coins, cars, and races...
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {logoutWarning && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="logout-warning-modal"
          className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/75"
        >
          <div className="w-full max-w-sm rounded-2xl border border-amber-400/50 bg-zinc-950 p-5 text-zinc-100 shadow-2xl">
            <h2 className="font-display text-lg font-bold text-amber-300">
              Pending Changes Not Synced
            </h2>
            <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">
              {logoutWarning}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[40px] rounded-lg bg-amber-400 hover:bg-amber-300 text-stone-950 font-semibold text-xs cursor-pointer"
              >
                Retry Save
              </button>
              <button
                type="button"
                onClick={() => void performCompleteSignOut()}
                className="min-h-[40px] rounded-lg border border-stone-600 bg-stone-900 hover:bg-stone-800 text-zinc-200 font-semibold text-xs cursor-pointer"
              >
                Sign Out Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {authReady &&
        ((!authUser && !guestSessionActive && screen === 'title') ||
          (!authUser && linkingGuestOpen)) && (
          <AuthGateModal
            firebaseConfigured={firebaseAvailability.configured}
            authError={authError}
            authLoading={authLoading}
            isLinkingGuest={
              linkingGuestOpen &&
              guestSessionActive &&
              hasMeaningfulGuestProgress(career)
            }
            onGoogleSignIn={() => handleSignIn()}
            onCancelLink={() => {
              setLinkingGuestOpen(false);
              setAuthError(null);
            }}
            onGuestReady={(displayName) => {
              setGuestSessionActive(true);
              setLinkingGuestOpen(false);
              try {
                sessionStorage.setItem('drn_guest_session', '1');
              } catch {
                // Ignore storage error
              }
              if (displayName) {
                setMpSavedNickname(displayName);
                networkRef.current?.setProfile(displayName, null);
              }
            }}
            onClearError={() => setAuthError(null)}
          />
        )}

      <LoadingScreen
        state={loadingState}
        onRetry={() => {
          const last = lastLoadTaskRef.current;
          if (activeMpLoadingRunIdRef.current) {
            void handleResetToLobby();
            return;
          }
          if (last) {
            void runStagedLoad(last);
          } else {
            setLoadingState(createIdleLoadingState());
          }
        }}
        onReturnToMenu={() => {
          loadingInFlightRef.current = false;
          if (activeMpLoadingRunIdRef.current) {
            activeMpLoadingRunIdRef.current = null;
            void handleLeaveRoom();
          }
          setLoadingState(createIdleLoadingState());
          handleReturnToWorkshop();
        }}
        onKickSlowPlayer={(playerId) => {
          void handleKickPlayer(playerId);
        }}
      />
    </main>
  );
}
