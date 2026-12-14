import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, RefreshCw, X } from 'lucide-react';
import { FinishModal } from './components/FinishModal';
import { GarageModal } from './components/GarageModal';
import { GuestMigrationModal } from './components/GuestMigrationModal';
import { MapMenuModal } from './components/MapMenuModal';
import { MultiplayerModal } from './components/MultiplayerModal';
import { OrientationOverlay } from './components/OrientationOverlay';
import { PauseModal } from './components/PauseModal';
import { RaceHud } from './components/RaceHud';
import { SettingsModal } from './components/SettingsModal';
import { TouchControlsOverlay } from './components/TouchControlsOverlay';
import { WorkshopScreen } from './components/WorkshopScreen';
import {
  getFirebaseAvailability,
  normalizeAuthError,
  signInWithGooglePopup,
  signOutFirebaseUser,
  subscribeToAuth,
  type FirebaseAvailability,
} from './firebase/client';
import {
  applyStageCompletion,
  createDefaultCareerState,
  EVENTS_META,
  loadCareerState,
  purchaseGlbCar,
  resetCareerProgress,
  saveCareerState,
  selectOwnedGlbCar,
  selectUnlockedEvent,
} from './game/career';
import {
  hasMeaningfulGuestProgress,
  loadUserCloudCareer,
  mergeGuestCareerWithCloud,
  saveUserCloudCareer,
  saveUserPrivateProfile,
} from './game/careerSync';
import {
  GLB_CAR_SPEC_BY_ID,
  GLB_CAR_SPECS,
  isValidGlbCarId,
} from './game/glbCarCatalog';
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
import {
  loadActiveLobbyRecord,
  normalizeLobbyError,
  RealtimeLobbyController,
  saveActiveLobbyRecord,
} from './game/multiplayerLobby';
import {
  buildMultiplayerStandings,
  canAwardMultiplayerResult,
  computeSyncedCountdownRemainingSec,
} from './game/multiplayerPure';
import type {
  CompactTelemetryPayload,
  LobbySnapshot,
  MultiplayerConnectionState,
  MultiplayerStandingsEntry,
  RemoteRacerState,
} from './game/multiplayerTypes';
import {
  RallyEngine,
  type GamepadMenuAction,
  type StageFinishPayload,
} from './game/RallyEngine';
import type {
  BotDifficulty,
  CameraViewId,
  CareerState,
  EventId,
  FinishSummary,
  GameScreenState,
  GlbCarId,
  GlbCarLoadInfo,
  HudSnapshot,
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
  cloudCreatedAt: unknown;
}

interface MultiplayerResultsSummary {
  standings: MultiplayerStandingsEntry[];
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

function buildRemoteRacersFromSnapshot(
  snap: LobbySnapshot,
  localUid: string
): RemoteRacerState[] {
  return Object.values(snap.players)
    .filter((p) => p.uid !== localUid)
    .sort((a, b) => a.slotIndex - b.slotIndex)
    .map((p) => ({
      uid: p.uid,
      displayName: p.displayName,
      carId: p.carId,
      slotIndex: p.slotIndex,
      connected: p.connected,
      raceStatus: p.raceStatus ?? 'grid',
      finishTimeSec: p.finishTimeSec ?? null,
      telemetry: snap.telemetry[p.uid] ?? null,
    }));
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RallyEngine | null>(null);
  const lobbyCtrlRef = useRef<RealtimeLobbyController>(new RealtimeLobbyController());

  const [career, setCareer] = useState<CareerState>(() => loadCareerState());
  const [screen, setScreen] = useState<GameScreenState>('title');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [finishSummary, setFinishSummary] = useState<FinishSummary | null>(null);
  const [showPerf, setShowPerf] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [garageFocusCarId, setGarageFocusCarId] = useState<GlbCarId | null>(null);
  const [focusedCarId, setFocusedCarId] = useState<GlbCarId>(
    () => loadCareerState().selectedGlbCar
  );
  const [mapOpen, setMapOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [padToast, setPadToast] = useState<string | null>(null);

  // Firebase Auth & Cloud Sync State
  const [firebaseAvailability, setFirebaseAvailability] = useState<FirebaseAvailability>(
    () => getFirebaseAvailability()
  );
  const [authUser, setAuthUser] = useState<AuthProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudSaving, setCloudSaving] = useState(false);
  const [pendingMigration, setPendingMigration] =
    useState<PendingGuestMigration | null>(null);

  // Online Multiplayer Lobby & Live Race State
  const [multiplayerOpen, setMultiplayerOpen] = useState(false);
  const [mpConnectionState, setMpConnectionState] =
    useState<MultiplayerConnectionState>(() =>
      lobbyCtrlRef.current.getConnectionState()
    );
  const [lobbySnapshot, setLobbySnapshot] = useState<LobbySnapshot | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [mpBusy, setMpBusy] = useState(false);
  const [mpFinalStandings, setMpFinalStandings] =
    useState<MultiplayerResultsSummary | null>(null);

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
  const cloudCreatedAtRef = useRef<unknown>(null);
  const guestMigratedRef = useRef(false);
  const pendingMigrationRef = useRef<PendingGuestMigration | null>(null);
  pendingMigrationRef.current = pendingMigration;
  const cloudSaveTimerRef = useRef<number | null>(null);

  const lobbySnapshotRef = useRef<LobbySnapshot | null>(null);
  lobbySnapshotRef.current = lobbySnapshot;
  const activeMpRunIdRef = useRef<string | null>(null);
  const mpFinalStandingsRef = useRef<MultiplayerResultsSummary | null>(null);
  mpFinalStandingsRef.current = mpFinalStandings;
  const localRaceStateRef = useRef<{
    x: number;
    y: number;
    z: number;
    s: number;
    finishTimeSec: number | null;
  }>({ x: 0, y: 0, z: 0, s: 0, finishTimeSec: null });

  const scheduleCloudSave = useCallback(
    (nextCareer: CareerState, immediate = false) => {
      const user = authUserRef.current;
      if (!user || pendingMigrationRef.current) return;
      if (!getFirebaseAvailability().firestoreAvailable) return;

      if (cloudSaveTimerRef.current !== null) {
        window.clearTimeout(cloudSaveTimerRef.current);
        cloudSaveTimerRef.current = null;
      }

      const executeSave = () => {
        if (!authUserRef.current || authUserRef.current.uid !== user.uid) return;
        setCloudSaving(true);
        void saveUserCloudCareer(user.uid, nextCareer, {
          guestMigrated: guestMigratedRef.current,
          existingCreatedAt: cloudCreatedAtRef.current,
        })
          .then((createdAtVal) => {
            if (createdAtVal && !cloudCreatedAtRef.current) {
              cloudCreatedAtRef.current = createdAtVal;
            }
          })
          .catch((err) => {
            console.warn('[CloudSave] Unable to persist career to Firestore:', err);
          })
          .finally(() => {
            setCloudSaving(false);
          });
      };

      if (immediate) {
        executeSave();
      } else {
        cloudSaveTimerRef.current = window.setTimeout(() => {
          cloudSaveTimerRef.current = null;
          executeSave();
        }, 1100);
      }
    },
    []
  );

  const updateAndSaveCareer = useCallback(
    (updater: (prev: CareerState) => CareerState, immediateCloud = false) => {
      setCareer((prev) => {
        const next = updater(prev);
        careerRef.current = next;
        saveCareerState(next);
        engineRef.current?.updateCareer(next);
        scheduleCloudSave(next, immediateCloud);
        return next;
      });
    },
    [scheduleCloudSave]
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
        }
      );
      careerRef.current = nextCareer;
      setCareer(nextCareer);
      saveCareerState(nextCareer);
      engineRef.current?.updateCareer(nextCareer);
      scheduleCloudSave(nextCareer, true);
      setFinishSummary(summary);
    },
    [scheduleCloudSave]
  );

  const handleMultiplayerFinished = useCallback(
    (payload: StageFinishPayload) => {
      const snap = lobbySnapshotRef.current;
      const user = authUserRef.current;
      const ctrl = lobbyCtrlRef.current;

      localRaceStateRef.current.finishTimeSec = payload.stageTime;

      if (snap && user) {
        void ctrl.markLocalFinished(snap.meta.roomCode, user.uid, payload.stageTime).catch(() => {});
        ctrl.publishTelemetry(
          snap.meta.roomCode,
          user.uid,
          {
            x: localRaceStateRef.current.x,
            y: localRaceStateRef.current.y,
            z: localRaceStateRef.current.z,
            yaw: 0,
            vx: 0,
            vz: 0,
            speed: 0,
            steerAngle: 0,
            brake: false,
            nitroActive: false,
            nitroStage: 0,
            currentS: localRaceStateRef.current.s,
            checkpointIndex: 7,
            finished: true,
            finishTimeSec: payload.stageTime,
            raceStatus: 'finished',
          },
          true
        );
      }

      const eligible = canAwardMultiplayerResult({
        finished: true,
        finishTimeSec: payload.stageTime,
        raceStatus: 'finished',
        runId: payload.runId,
        awardedRunIds: careerRef.current.awardedRunIds,
      });

      let coinsEarned = 0;
      let alreadyAwarded = !eligible;
      if (eligible) {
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
            }
          );
          coinsEarned = summary.coinsEarned;
          alreadyAwarded = summary.alreadyAwarded;
          careerRef.current = nextCareer;
          saveCareerState(nextCareer);
          engineRef.current?.updateCareer(nextCareer);
          scheduleCloudSave(nextCareer, true);
          return nextCareer;
        });
      }

      const mePlayer = snap && user ? snap.players[user.uid] : null;
      const remoteRacers =
        snap && user ? buildRemoteRacersFromSnapshot(snap, user.uid) : [];
      const built = buildMultiplayerStandings({
        localUid: user?.uid ?? 'local',
        localDisplayName: mePlayer?.displayName ?? user?.displayName ?? 'You',
        localCarId: payload.playerCarId,
        localSlotIndex: mePlayer?.slotIndex ?? 0,
        localX: localRaceStateRef.current.x,
        localZ: localRaceStateRef.current.z,
        localS: localRaceStateRef.current.s,
        localFinished: true,
        localFinishTimeSec: payload.stageTime,
        localRaceStatus: 'finished',
        remoteRacers,
      });

      setMpFinalStandings({
        standings: built.standings,
        coinsEarned,
        wonRace: built.localPosition === 1,
        stageTime: payload.stageTime,
        playerPosition: built.localPosition,
        alreadyAwarded,
      });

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

      const snap = lobbySnapshotRef.current;
      const user = authUserRef.current;
      if (!snap || !user) return;
      lobbyCtrlRef.current.publishTelemetry(snap.meta.roomCode, user.uid, payload);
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

  const subscribeToActiveLobby = useCallback(
    (roomCode: string, uid: string) => {
      const ctrl = lobbyCtrlRef.current;
      ctrl.subscribeLobby(roomCode, uid, {
        onSnapshot: (snap) => {
          lobbySnapshotRef.current = snap;
          setLobbySnapshot(snap);

          const user = authUserRef.current;
          if (!user || user.uid !== uid) return;

          const remoteRacers = buildRemoteRacersFromSnapshot(snap, uid);
          const serverNow = ctrl.getEstimatedServerNow();

          if (snap.meta.status === 'countdown' || snap.meta.status === 'racing') {
            if (activeMpRunIdRef.current !== snap.meta.runId) {
              const me = snap.players[uid];
              if (!me) return;
              activeMpRunIdRef.current = snap.meta.runId;
              localRaceStateRef.current.finishTimeSec = null;
              setMpFinalStandings(null);
              setMultiplayerOpen(false);
              setGarageOpen(false);
              setMapOpen(false);
              setSettingsOpen(false);
              setFinishSummary(null);

              // Ensure local career car matches the lobby vehicle chosen by player
              if (
                careerRef.current.selectedGlbCar !== me.carId &&
                careerRef.current.ownedCars.includes(me.carId)
              ) {
                const updated = selectOwnedGlbCar(careerRef.current, me.carId);
                careerRef.current = updated;
                setCareer(updated);
                saveCareerState(updated);
                engineRef.current?.updateCareer(updated);
              }

              const remainingSec = computeSyncedCountdownRemainingSec(
                snap.meta.raceStartAt,
                serverNow
              );
              engineRef.current?.startMultiplayerStage({
                runId: snap.meta.runId,
                eventId: snap.meta.eventId,
                difficulty: snap.meta.difficulty,
                localUid: me.uid,
                localDisplayName: me.displayName,
                localSlotIndex: me.slotIndex,
                countdownRemainingSec: remainingSec,
                initialRemoteRacers: remoteRacers,
                serverNowMs: serverNow,
                reconnectTelemetry: snap.telemetry[me.uid] ?? null,
              });
            } else if (
              screenRef.current === 'playing' ||
              screenRef.current === 'paused'
            ) {
              engineRef.current?.setRemoteRacers(remoteRacers, serverNow);
              if (snap.meta.status === 'countdown') {
                const remainingSec = computeSyncedCountdownRemainingSec(
                  snap.meta.raceStartAt,
                  serverNow
                );
                engineRef.current?.syncMultiplayerCountdown(remainingSec);
                if (snap.meta.hostUid === uid && remainingSec <= 0) {
                  void ctrl.markRaceActive(snap.meta.roomCode);
                }
              }
            } else if (mpFinalStandingsRef.current) {
              // Refresh live finish classification as other drivers cross the line
              const me = snap.players[uid];
              const prevFinal = mpFinalStandingsRef.current;
              const built = buildMultiplayerStandings({
                localUid: uid,
                localDisplayName: me?.displayName ?? user.displayName,
                localCarId: me?.carId ?? careerRef.current.selectedGlbCar,
                localSlotIndex: me?.slotIndex ?? 0,
                localX: localRaceStateRef.current.x,
                localZ: localRaceStateRef.current.z,
                localS: localRaceStateRef.current.s,
                localFinished: true,
                localFinishTimeSec: prevFinal.stageTime,
                localRaceStatus: 'finished',
                remoteRacers,
              });
              setMpFinalStandings({
                ...prevFinal,
                standings: built.standings,
                playerPosition: built.localPosition,
                wonRace: built.localPosition === 1,
              });
            }
          } else if (snap.meta.status === 'waiting') {
            if (activeMpRunIdRef.current !== null && screenRef.current === 'title') {
              activeMpRunIdRef.current = null;
              setMpFinalStandings(null);
            }
          }
        },
        onKickedOrClosed: (reason) => {
          lobbySnapshotRef.current = null;
          setLobbySnapshot(null);
          setMpFinalStandings(null);
          setLobbyError(reason);
          if (activeMpRunIdRef.current) {
            activeMpRunIdRef.current = null;
            engineRef.current?.returnToWorkshop();
            setMultiplayerOpen(true);
          }
        },
        onSessionReplaced: () => {
          ctrl.unsubscribeLobby();
          saveActiveLobbyRecord(null);
          lobbySnapshotRef.current = null;
          setLobbySnapshot(null);
          setMpFinalStandings(null);
          setLobbyError(
            'You opened this lobby in another browser tab or device, so this tab was disconnected.'
          );
          if (activeMpRunIdRef.current) {
            activeMpRunIdRef.current = null;
            engineRef.current?.returnToWorkshop();
            setMultiplayerOpen(true);
          }
        },
        onError: (msg) => {
          setLobbyError(msg);
        },
      });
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
    onScreenChange: (nextScreen: GameScreenState) => {
      setScreen(nextScreen);
      if (nextScreen !== 'paused') {
        setPausedByOrientation(false);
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
    };
  }, []);

  // Monitor RTDB connection status
  useEffect(() => {
    const ctrl = lobbyCtrlRef.current;
    const stop = ctrl.startConnectionMonitors((state) => {
      setMpConnectionState(state);
    });
    return () => {
      stop();
      ctrl.unsubscribeLobby();
    };
  }, []);

  // Subscribe to Firebase Auth state & sync Firestore profile / career + active lobby recovery
  useEffect(() => {
    const unsub = subscribeToAuth((fbUser) => {
      const token = ++authSessionTokenRef.current;
      setFirebaseAvailability(getFirebaseAvailability());

      if (!fbUser) {
        if (cloudSaveTimerRef.current !== null) {
          window.clearTimeout(cloudSaveTimerRef.current);
          cloudSaveTimerRef.current = null;
        }
        const prevUser = authUserRef.current;
        const prevLobby = lobbySnapshotRef.current;
        if (prevUser && prevLobby) {
          void lobbyCtrlRef.current.leaveLobby(
            prevLobby.meta.roomCode,
            prevUser.uid,
            prevLobby
          );
        } else {
          lobbyCtrlRef.current.unsubscribeLobby();
        }
        if (activeMpRunIdRef.current) {
          activeMpRunIdRef.current = null;
          engineRef.current?.returnToWorkshop();
        }
        lobbySnapshotRef.current = null;
        setLobbySnapshot(null);
        setMpFinalStandings(null);
        setAuthUser(null);
        setPendingMigration(null);
        cloudCreatedAtRef.current = null;
        guestMigratedRef.current = false;
        return;
      }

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

      void (async () => {
        try {
          await saveUserPrivateProfile({
            uid: fbUser.uid,
            displayName: fbUser.displayName,
            email: fbUser.email,
            photoURL: fbUser.photoURL,
          });
          if (authSessionTokenRef.current !== token) return;

          const cloudSnap = await loadUserCloudCareer(fbUser.uid);
          if (authSessionTokenRef.current !== token) return;

          cloudCreatedAtRef.current = cloudSnap.createdAtValue;
          guestMigratedRef.current = cloudSnap.guestMigrated;

          const localGuest = careerRef.current;
          if (hasMeaningfulGuestProgress(localGuest) && !cloudSnap.guestMigrated) {
            setPendingMigration({
              uid: fbUser.uid,
              guestCareer: localGuest,
              cloudCareer: cloudSnap.career,
              cloudHasData: cloudSnap.exists,
              cloudCreatedAt: cloudSnap.createdAtValue,
            });
          } else if (cloudSnap.exists) {
            careerRef.current = cloudSnap.career;
            setCareer(cloudSnap.career);
            setFocusedCarId(cloudSnap.career.selectedGlbCar);
            saveCareerState(cloudSnap.career);
            engineRef.current?.updateCareer(cloudSnap.career);
          } else {
            guestMigratedRef.current = true;
            const createdVal = await saveUserCloudCareer(fbUser.uid, localGuest, {
              guestMigrated: true,
              existingCreatedAt: null,
            });
            if (createdVal) cloudCreatedAtRef.current = createdVal;
          }

          // Reconnect cleanly into an active lobby/race after browser refresh
          const savedLobby = loadActiveLobbyRecord();
          if (
            savedLobby &&
            savedLobby.uid === fbUser.uid &&
            !lobbySnapshotRef.current &&
            getFirebaseAvailability().rtdbAvailable
          ) {
            try {
              const res = await lobbyCtrlRef.current.joinLobby({
                rawCode: savedLobby.roomCode,
                uid: profile.uid,
                displayName: profile.displayName,
                photoUrl: profile.photoUrl,
                carId: careerRef.current.selectedGlbCar,
              });
              if (authSessionTokenRef.current !== token) return;
              subscribeToActiveLobby(res.roomCode, profile.uid);
              if (!res.reconnected) {
                setMultiplayerOpen(true);
              }
            } catch {
              saveActiveLobbyRecord(null);
            }
          }
        } catch (err) {
          if (authSessionTokenRef.current !== token) return;
          console.warn('[AuthSync] Failed loading cloud profile:', err);
          setAuthError(
            'Could not load cloud save (check Firestore rules/network). Local progress remains safe.'
          );
        }
      })();
    });

    return () => unsub();
  }, [subscribeToActiveLobby]);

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
      saveCareerState(bootCareer);
    }

    const engine = new RallyEngine(mount, bootCareer, {
      onHudUpdate: (s) => callbacksRef.current.onHudUpdate(s),
      onStageFinished: (payload) => callbacksRef.current.onStageFinished(payload),
      onMultiplayerFinish: (payload) =>
        callbacksRef.current.onMultiplayerFinish(payload),
      onLocalTelemetry: (payload) =>
        callbacksRef.current.onLocalTelemetry(payload),
      onScreenChange: (sc) => callbacksRef.current.onScreenChange(sc),
      onCameraModeChange: (mode) => callbacksRef.current.onCameraModeChange(mode),
      onTogglePerf: () => callbacksRef.current.onTogglePerf(),
      onGamepadMenuAction: (act) => callbacksRef.current.onGamepadMenuAction(act),
      onCarModelsStatusChange: (statuses) =>
        callbacksRef.current.onCarModelsStatusChange(statuses),
    });
    engineRef.current = engine;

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
      eventParam === 'wind_valley'
        ? eventParam
        : undefined;
    const validUnlockedEvent =
      candidateEvent && careerRef.current.unlockedEvents.includes(candidateEvent)
        ? candidateEvent
        : undefined;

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

  const handleSignIn = useCallback(async () => {
    const avail = getFirebaseAvailability();
    setFirebaseAvailability(avail);
    if (!avail.configured) {
      setMultiplayerOpen(true);
      setAuthError(
        avail.reason ??
          'Firebase is not configured yet. Configure Firebase Console settings first.'
      );
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setAuthError(normalizeAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    try {
      await signOutFirebaseUser();
    } catch (err) {
      setAuthError(normalizeAuthError(err));
    }
  }, []);

  const handleImportGuestAndMerge = useCallback(() => {
    const mig = pendingMigrationRef.current;
    if (!mig) return;
    const merged = mergeGuestCareerWithCloud(mig.cloudCareer, mig.guestCareer);
    guestMigratedRef.current = true;
    cloudCreatedAtRef.current = mig.cloudCreatedAt;
    setPendingMigration(null);
    pendingMigrationRef.current = null;
    careerRef.current = merged;
    setCareer(merged);
    setFocusedCarId(merged.selectedGlbCar);
    saveCareerState(merged);
    engineRef.current?.updateCareer(merged);
    scheduleCloudSave(merged, true);
  }, [scheduleCloudSave]);

  const handleKeepCloudOnly = useCallback(() => {
    const mig = pendingMigrationRef.current;
    if (!mig) return;
    const chosen = mig.cloudHasData ? mig.cloudCareer : createDefaultCareerState();
    guestMigratedRef.current = true;
    cloudCreatedAtRef.current = mig.cloudCreatedAt;
    setPendingMigration(null);
    pendingMigrationRef.current = null;
    careerRef.current = chosen;
    setCareer(chosen);
    setFocusedCarId(chosen.selectedGlbCar);
    saveCareerState(chosen);
    engineRef.current?.updateCareer(chosen);
    scheduleCloudSave(chosen, true);
  }, [scheduleCloudSave]);

  const handleRetryAvailability = useCallback(() => {
    setFirebaseAvailability(getFirebaseAvailability());
    setMpConnectionState(lobbyCtrlRef.current.getConnectionState());
    setAuthError(null);
    setLobbyError(null);
  }, []);

  const handleCreateLobby = useCallback(
    async (opts: {
      eventId: EventId;
      difficulty: BotDifficulty;
      maxPlayers: number;
    }) => {
      const user = authUserRef.current;
      if (!user) return;
      setMpBusy(true);
      setLobbyError(null);
      try {
        const roomCode = await lobbyCtrlRef.current.createLobby({
          uid: user.uid,
          displayName: user.displayName,
          photoUrl: user.photoUrl,
          carId: careerRef.current.selectedGlbCar,
          eventId: opts.eventId,
          difficulty: opts.difficulty,
          maxPlayers: opts.maxPlayers,
        });
        subscribeToActiveLobby(roomCode, user.uid);
      } catch (err) {
        setLobbyError(normalizeLobbyError(err));
      } finally {
        setMpBusy(false);
      }
    },
    [subscribeToActiveLobby]
  );

  const handleJoinLobby = useCallback(
    async (code: string) => {
      const user = authUserRef.current;
      if (!user) return;
      setMpBusy(true);
      setLobbyError(null);
      try {
        const res = await lobbyCtrlRef.current.joinLobby({
          rawCode: code,
          uid: user.uid,
          displayName: user.displayName,
          photoUrl: user.photoUrl,
          carId: careerRef.current.selectedGlbCar,
        });
        subscribeToActiveLobby(res.roomCode, user.uid);
      } catch (err) {
        setLobbyError(normalizeLobbyError(err));
      } finally {
        setMpBusy(false);
      }
    },
    [subscribeToActiveLobby]
  );

  const handleLeaveLobby = useCallback(async () => {
    const snap = lobbySnapshotRef.current;
    const user = authUserRef.current;
    setMpBusy(true);
    setLobbyError(null);
    try {
      if (snap && user) {
        await lobbyCtrlRef.current.leaveLobby(snap.meta.roomCode, user.uid, snap);
      } else {
        lobbyCtrlRef.current.unsubscribeLobby();
        saveActiveLobbyRecord(null);
      }
      activeMpRunIdRef.current = null;
      lobbySnapshotRef.current = null;
      setLobbySnapshot(null);
      setMpFinalStandings(null);
    } catch (err) {
      setLobbyError(normalizeLobbyError(err));
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleToggleReady = useCallback(async (ready: boolean) => {
    const snap = lobbySnapshotRef.current;
    const user = authUserRef.current;
    if (!snap || !user) return;
    setMpBusy(true);
    setLobbyError(null);
    try {
      await lobbyCtrlRef.current.setPlayerReady(snap.meta.roomCode, user.uid, ready);
    } catch (err) {
      setLobbyError(normalizeLobbyError(err));
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleSelectMultiplayerCar = useCallback(
    async (carId: GlbCarId) => {
      if (!careerRef.current.ownedCars.includes(carId)) return;
      setFocusedCarId(carId);
      engineRef.current?.setPreviewGlbCar(null);
      updateAndSaveCareer((prev) => selectOwnedGlbCar(prev, carId));

      const snap = lobbySnapshotRef.current;
      const user = authUserRef.current;
      if (!snap || !user) return;
      setMpBusy(true);
      setLobbyError(null);
      try {
        await lobbyCtrlRef.current.setPlayerCar(snap.meta.roomCode, user.uid, carId);
      } catch (err) {
        setLobbyError(normalizeLobbyError(err));
      } finally {
        setMpBusy(false);
      }
    },
    [updateAndSaveCareer]
  );

  const handleUpdateHostConfig = useCallback(
    async (patch: {
      eventId?: EventId;
      difficulty?: BotDifficulty;
      maxPlayers?: number;
    }) => {
      const snap = lobbySnapshotRef.current;
      const user = authUserRef.current;
      if (!snap || !user || snap.meta.hostUid !== user.uid) return;
      setLobbyError(null);
      try {
        await lobbyCtrlRef.current.updateHostConfig(snap.meta.roomCode, patch);
      } catch (err) {
        setLobbyError(normalizeLobbyError(err));
      }
    },
    []
  );

  const handleKickPlayer = useCallback(
    async (targetUid: string, slotIndex: number) => {
      const snap = lobbySnapshotRef.current;
      const user = authUserRef.current;
      if (!snap || !user || snap.meta.hostUid !== user.uid) return;
      setMpBusy(true);
      setLobbyError(null);
      try {
        await lobbyCtrlRef.current.kickPlayer(snap.meta.roomCode, targetUid, slotIndex);
      } catch (err) {
        setLobbyError(normalizeLobbyError(err));
      } finally {
        setMpBusy(false);
      }
    },
    []
  );

  const handleStartMultiplayerRace = useCallback(async () => {
    const snap = lobbySnapshotRef.current;
    const user = authUserRef.current;
    if (!snap || !user) return;
    setMpBusy(true);
    setLobbyError(null);
    try {
      await lobbyCtrlRef.current.startRace(snap.meta.roomCode, snap, user.uid);
    } catch (err) {
      setLobbyError(normalizeLobbyError(err));
    } finally {
      setMpBusy(false);
    }
  }, []);

  const handleResetLobbyForNextRace = useCallback(async () => {
    const snap = lobbySnapshotRef.current;
    const user = authUserRef.current;
    if (!snap || !user) return;
    setMpBusy(true);
    setLobbyError(null);
    try {
      activeMpRunIdRef.current = null;
      setMpFinalStandings(null);
      await lobbyCtrlRef.current.resetLobbyForNextRace(
        snap.meta.roomCode,
        snap,
        user.uid
      );
    } catch (err) {
      setLobbyError(normalizeLobbyError(err));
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

  const handleStartStage = useCallback(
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
      engineRef.current?.startStage(eventId);
    },
    [clearGamepadFocus, deviceCapabilities, handleToggleFullscreen, updateAndSaveCareer]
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
      engineRef.current?.startFreeRoam(eventId);
    },
    [clearGamepadFocus, deviceCapabilities, handleToggleFullscreen, updateAndSaveCareer]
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

  const handleBuyGlbCar = useCallback(
    (carId: GlbCarId): { ok: boolean; shortfall: number } => {
      const result = purchaseGlbCar(careerRef.current, carId);
      if (result.ok) {
        careerRef.current = result.career;
        setCareer(result.career);
        setFocusedCarId(result.career.selectedGlbCar);
        saveCareerState(result.career);
        engineRef.current?.setPreviewGlbCar(null);
        engineRef.current?.updateCareer(result.career);
        scheduleCloudSave(result.career, true);
      }
      return { ok: result.ok, shortfall: result.shortfall };
    },
    [scheduleCloudSave]
  );

  const handlePreviewCar = useCallback((carId: GlbCarId | null) => {
    engineRef.current?.setPreviewGlbCar(carId);
  }, []);

  const handleResetCareer = useCallback(() => {
    setFinishSummary(null);
    setFocusedCarId('car_1');
    engineRef.current?.setPreviewGlbCar(null);
    updateAndSaveCareer((prev) => resetCareerProgress(prev), true);
  }, [updateAndSaveCareer]);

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
    engineRef.current?.retryStage();
  }, [clearGamepadFocus]);

  const handleReturnToWorkshop = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    clearGamepadFocus();
    setFinishSummary(null);
    setFocusedCarId(careerRef.current.selectedGlbCar);
    engineRef.current?.setPreviewGlbCar(null);

    if (activeMpRunIdRef.current && lobbySnapshotRef.current && authUserRef.current) {
      const snap = lobbySnapshotRef.current;
      const user = authUserRef.current;
      activeMpRunIdRef.current = null;
      lobbySnapshotRef.current = null;
      setLobbySnapshot(null);
      setMpFinalStandings(null);
      void lobbyCtrlRef.current.leaveLobby(snap.meta.roomCode, user.uid, snap);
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
        } else if (screenRef.current === 'paused') {
          setPausedByOrientation(false);
          engineRef.current?.resume();
        } else if (screenRef.current === 'gameover') {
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
  const compactWorkshopLandscape = shouldUseCompactWorkshopLandscape(viewportSize);
  const showFullscreenControl = mobileTouchDevice && !standaloneMode;
  const touchHudActive =
    (screen === 'playing' || screen === 'paused') &&
    !requiresLandscape &&
    shouldShowTouchControls({
      capabilities: deviceCapabilities,
      gamepadConnected: hud.gamepadConnected,
      lastInputSource,
    });
  const touchControlsVisible = screen === 'playing' && touchHudActive;

  return (
    <main
      ref={appShellRef}
      className="relative w-full h-full overflow-hidden bg-stone-950 select-none"
    >
      {/* Isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        data-testid="rally-canvas-container"
        className="w-full h-full"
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
          cloudSaving={cloudSaving}
          firebaseConfigured={firebaseAvailability.configured}
          compactLandscape={compactWorkshopLandscape}
          showFullscreenButton={showFullscreenControl}
          fullscreenActive={fullscreenActive}
          onRequestFullscreen={() => void handleToggleFullscreen(true)}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onDismissAuthError={() => setAuthError(null)}
          onOpenMultiplayer={() => setMultiplayerOpen(true)}
          onRetryCarModels={() => engineRef.current?.retryCarModels()}
          onSelectDifficulty={handleSelectDifficulty}
          onFocusCar={handleFocusCar}
          onSelectGlbCar={handleSelectGlbCar}
          onBuyGlbCar={handleBuyGlbCar}
          onOpenGarage={(focusId) => {
            setGarageFocusCarId(focusId ?? focusedCarId);
            setGarageOpen(true);
          }}
          onOpenMap={() => setMapOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onStartStage={handleStartStage}
          onStartFreeRoam={handleStartFreeRoam}
          onToggleMute={handleToggleMute}
          onDismissCarErrors={() => setCarErrorDismissed(true)}
        />
      )}

      {screen === 'title' && garageOpen && (
        <GarageModal
          career={career}
          initialFocusCarId={garageFocusCarId}
          glbCarStatuses={glbCarStatuses}
          onPreviewCar={handlePreviewCar}
          onSelectOwnedCar={handleSelectGlbCar}
          onBuyCar={handleBuyGlbCar}
          onClose={() => {
            setGarageOpen(false);
            setGarageFocusCarId(null);
            setFocusedCarId(careerRef.current.selectedGlbCar);
          }}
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

      {screen === 'title' && settingsOpen && (
        <SettingsModal
          career={career}
          gamepadConnected={hud.gamepadConnected}
          onSelectDifficulty={handleSelectDifficulty}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onSelectCameraMode={handleSelectCameraMode}
          onToggleMute={handleToggleMute}
          onChangeVolume={handleChangeVolume}
          onResetCareer={handleResetCareer}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {screen === 'title' && multiplayerOpen && (
        <MultiplayerModal
          career={career}
          user={authUser}
          authLoading={authLoading}
          authError={authError}
          firebaseAvailability={firebaseAvailability}
          connectionState={mpConnectionState}
          lobbySnapshot={lobbySnapshot}
          lobbyError={lobbyError}
          busyAction={mpBusy}
          finalStandings={mpFinalStandings}
          onSignIn={() => void handleSignIn()}
          onRetryAvailability={handleRetryAvailability}
          onCreateLobby={handleCreateLobby}
          onJoinLobby={handleJoinLobby}
          onLeaveLobby={handleLeaveLobby}
          onToggleReady={handleToggleReady}
          onSelectCar={handleSelectMultiplayerCar}
          onUpdateHostConfig={handleUpdateHostConfig}
          onKickPlayer={handleKickPlayer}
          onStartRace={handleStartMultiplayerRace}
          onResetLobbyForNextRace={handleResetLobbyForNextRace}
          onClearError={() => {
            setLobbyError(null);
            setAuthError(null);
          }}
          onClose={() => setMultiplayerOpen(false)}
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
          <RaceHud
            eventId={
              multiplayerActive && lobbySnapshot
                ? lobbySnapshot.meta.eventId
                : career.selectedEvent
            }
            carName={activeCarSpec.label}
            hud={hud}
            showPerf={showPerf}
            touchControlsVisible={touchHudActive}
            multiplayerConnectionState={
              multiplayerActive ? mpConnectionState : null
            }
            onReconnectMultiplayer={handleRetryAvailability}
            onPause={() => engineRef.current?.pause()}
            onCycleCamera={() => engineRef.current?.cycleCameraMode()}
            onStartNearbyStage={handleStartNearbyStage}
          />

          <TouchControlsOverlay
            visible={touchControlsVisible}
            nitroPct={hud.nitro}
            nitroActive={hud.nitroActive}
            onChangeInputs={handleTouchInputsChange}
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

      {screen === 'paused' && (
        <PauseModal
          eventName={
            multiplayerActive && lobbySnapshot
              ? EVENTS_META.find((e) => e.id === lobbySnapshot.meta.eventId)?.name ??
                activeMeta.name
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
            setPausedByOrientation(false);
            engineRef.current?.resume();
          }}
          onRetry={handleRetry}
          onReturnToWorkshop={handleReturnToWorkshop}
          onToggleMute={handleToggleMute}
          onChangeVolume={handleChangeVolume}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onSelectCameraMode={handleSelectCameraMode}
        />
      )}

      {screen === 'gameover' && finishSummary && (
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
    </main>
  );
}
