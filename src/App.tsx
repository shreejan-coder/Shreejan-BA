import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { FinishModal } from './components/FinishModal';
import { GarageModal } from './components/GarageModal';
import { PauseModal } from './components/PauseModal';
import { RaceHud } from './components/RaceHud';
import { SettingsModal } from './components/SettingsModal';
import { WorkshopScreen } from './components/WorkshopScreen';
import {
  applyStageCompletion,
  EVENTS_META,
  loadCareerState,
  purchaseGlbCar,
  resetCareerProgress,
  saveCareerState,
  selectOwnedGlbCar,
  selectUnlockedEvent,
} from './game/career';
import {
  GLB_CAR_SPEC_BY_ID,
  GLB_CAR_SPECS,
  isValidGlbCarId,
} from './game/glbCarCatalog';
import { RallyEngine, type StageFinishPayload } from './game/RallyEngine';
import type {
  BotDifficulty,
  CareerState,
  EventId,
  FinishSummary,
  GameScreenState,
  GlbCarId,
  GlbCarLoadInfo,
  HudSnapshot,
  TimeOfDayId,
} from './game/types';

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
  const [settingsOpen, setSettingsOpen] = useState(false);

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
  const overlayOpenRef = useRef(false);
  overlayOpenRef.current = garageOpen || settingsOpen;

  const updateAndSaveCareer = useCallback((updater: (prev: CareerState) => CareerState) => {
    setCareer((prev) => {
      const next = updater(prev);
      careerRef.current = next;
      saveCareerState(next);
      engineRef.current?.updateCareer(next);
      return next;
    });
  }, []);

  const handleStageFinished = useCallback((payload: StageFinishPayload) => {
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
      careerRef.current = nextCareer;
      saveCareerState(nextCareer);
      engineRef.current?.updateCareer(nextCareer);
      setFinishSummary(summary);
      return nextCareer;
    });
  }, []);

  const handleTogglePerf = useCallback(() => {
    setShowPerf((v) => !v);
  }, []);

  const handleGamepadMenuAction = useCallback(
    (action: 'prev_car' | 'next_car' | 'confirm') => {
      if (screenRef.current !== 'title' || overlayOpenRef.current) return;
      if (action === 'confirm') {
        const eventId = careerRef.current.selectedEvent;
        if (!careerRef.current.unlockedEvents.includes(eventId)) return;
        setGarageOpen(false);
        setSettingsOpen(false);
        setFinishSummary(null);
        setFocusedCarId(careerRef.current.selectedGlbCar);
        engineRef.current?.setPreviewGlbCar(null);
        updateAndSaveCareer((prev) => selectUnlockedEvent(prev, eventId));
        engineRef.current?.startStage(eventId);
        return;
      }
      const delta = action === 'prev_car' ? -1 : 1;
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

  const callbacksRef = useRef({
    onHudUpdate: (snapshot: HudSnapshot) => setHud(snapshot),
    onStageFinished: handleStageFinished,
    onScreenChange: (nextScreen: GameScreenState) => setScreen(nextScreen),
    onTogglePerf: handleTogglePerf,
    onGamepadMenuAction: handleGamepadMenuAction,
    onCarModelsStatusChange: (statuses: GlbCarLoadInfo[]) => {
      setGlbCarStatuses(statuses);
      if (statuses.some((s) => s.status === 'error')) {
        setCarErrorDismissed(false);
      }
    },
  });
  callbacksRef.current.onStageFinished = handleStageFinished;
  callbacksRef.current.onTogglePerf = handleTogglePerf;
  callbacksRef.current.onGamepadMenuAction = handleGamepadMenuAction;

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
      onScreenChange: (sc) => callbacksRef.current.onScreenChange(sc),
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
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStartStage = useCallback(
    (eventId: EventId) => {
      if (!careerRef.current.unlockedEvents.includes(eventId)) return;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setGarageOpen(false);
      setSettingsOpen(false);
      setFinishSummary(null);
      setFocusedCarId(careerRef.current.selectedGlbCar);
      engineRef.current?.setPreviewGlbCar(null);
      updateAndSaveCareer((prev) => selectUnlockedEvent(prev, eventId));
      engineRef.current?.startStage(eventId);
    },
    [updateAndSaveCareer]
  );

  const handleStartFreeRoam = useCallback(
    (eventId: EventId) => {
      if (!careerRef.current.unlockedEvents.includes(eventId)) return;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setGarageOpen(false);
      setSettingsOpen(false);
      setFinishSummary(null);
      setFocusedCarId(careerRef.current.selectedGlbCar);
      engineRef.current?.setPreviewGlbCar(null);
      updateAndSaveCareer((prev) => selectUnlockedEvent(prev, eventId));
      engineRef.current?.startFreeRoam(eventId);
    },
    [updateAndSaveCareer]
  );

  const handleStartNearbyStage = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setFinishSummary(null);
    engineRef.current?.startNearbyStage();
  }, []);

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
      }
      return { ok: result.ok, shortfall: result.shortfall };
    },
    []
  );

  const handlePreviewCar = useCallback((carId: GlbCarId | null) => {
    engineRef.current?.setPreviewGlbCar(carId);
  }, []);

  const handleResetCareer = useCallback(() => {
    setFinishSummary(null);
    setFocusedCarId('car_1');
    engineRef.current?.setPreviewGlbCar(null);
    updateAndSaveCareer((prev) => resetCareerProgress(prev));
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
    setFinishSummary(null);
    engineRef.current?.retryStage();
  }, []);

  const handleReturnToWorkshop = useCallback(() => {
    setFinishSummary(null);
    setFocusedCarId(careerRef.current.selectedGlbCar);
    engineRef.current?.setPreviewGlbCar(null);
    engineRef.current?.returnToWorkshop();
  }, []);

  // Enter / Space on Menu screen launches selected stage (disabled when Garage/Settings modal open)
  useEffect(() => {
    if (screen !== 'title') return;
    const onKey = (e: KeyboardEvent) => {
      if (overlayOpenRef.current) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'BUTTON') return;
        e.preventDefault();
        handleStartStage(careerRef.current.selectedEvent);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, handleStartStage]);

  const activeMeta =
    EVENTS_META.find((e) => e.id === career.selectedEvent) ?? EVENTS_META[0];
  const activeCarSpec =
    GLB_CAR_SPEC_BY_ID[career.selectedGlbCar] ?? GLB_CAR_SPECS[0];
  const carLoadErrors = glbCarStatuses.filter((s) => s.status === 'error');

  return (
    <main className="relative w-full h-full overflow-hidden bg-stone-950 select-none">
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
          onSelectEvent={handleSelectEvent}
          onSelectDifficulty={handleSelectDifficulty}
          onFocusCar={handleFocusCar}
          onSelectGlbCar={handleSelectGlbCar}
          onBuyGlbCar={handleBuyGlbCar}
          onOpenGarage={(focusId) => {
            setGarageFocusCarId(focusId ?? focusedCarId);
            setGarageOpen(true);
          }}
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

      {screen === 'title' && settingsOpen && (
        <SettingsModal
          career={career}
          onSelectDifficulty={handleSelectDifficulty}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onToggleMute={handleToggleMute}
          onChangeVolume={handleChangeVolume}
          onResetCareer={handleResetCareer}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {(screen === 'playing' || screen === 'paused') && (
        <>
          <RaceHud
            eventId={career.selectedEvent}
            carName={activeCarSpec.label}
            hud={hud}
            showPerf={showPerf}
            onPause={() => engineRef.current?.pause()}
            onStartNearbyStage={handleStartNearbyStage}
            onTouchNitro={(active) => engineRef.current?.setTouchNitro(active)}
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

      {screen === 'paused' && (
        <PauseModal
          eventName={activeMeta.name}
          freeRoam={hud.freeRoam}
          career={career}
          onResume={() => engineRef.current?.resume()}
          onRetry={handleRetry}
          onReturnToWorkshop={handleReturnToWorkshop}
          onToggleMute={handleToggleMute}
          onChangeVolume={handleChangeVolume}
          onSelectTimeOfDay={handleSelectTimeOfDay}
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
    </main>
  );
}
