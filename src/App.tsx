import { useCallback, useEffect, useRef, useState } from 'react';
import type * as THREE from 'three';
import { FinishModal } from './components/FinishModal';
import { PauseModal } from './components/PauseModal';
import { RaceHud } from './components/RaceHud';
import { WorkshopScreen } from './components/WorkshopScreen';
import {
  applyStageCompletion,
  CAR_MODEL_OPTIONS,
  EVENTS_META,
  loadCareerState,
  saveCareerState,
  selectCareerUpgrade,
} from './game/career';
import {
  clearStoredCustomCarRecord,
  loadStoredCustomCarRecord,
  parseGlbCarBuffer,
  saveCustomCarRecord,
} from './game/customCarStore';
import { DEFAULT_CUSTOM_CAR_ADJUSTMENTS } from './game/customCarTransform';
import { RallyEngine, type StageFinishPayload } from './game/RallyEngine';
import type {
  BotDifficulty,
  CarColorId,
  CareerState,
  CarModelId,
  CustomCarAdjustments,
  CustomCarMetadata,
  EventId,
  FinishSummary,
  GameScreenState,
  HudSnapshot,
  UpgradeId,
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
  activePaceNote: null,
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
  boostCharges: 0,
  maxBoostCharges: 3,
  boostActive: false,
  boostProgress: 0,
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

  const [customCarMeta, setCustomCarMeta] = useState<CustomCarMetadata | null>(null);
  const [previewFileName, setPreviewFileName] = useState<string | null>(null);
  const [previewAdjustments, setPreviewAdjustments] = useState<CustomCarAdjustments>(() => ({
    ...DEFAULT_CUSTOM_CAR_ADJUSTMENTS,
  }));
  const [hasPendingPreview, setHasPendingPreview] = useState(false);
  const [isImportingCar, setIsImportingCar] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const previewModelRef = useRef<THREE.Group | null>(null);
  const previewBufferRef = useRef<ArrayBuffer | null>(null);
  const activeModelRef = useRef<THREE.Group | null>(null);
  const activeBufferRef = useRef<ArrayBuffer | null>(null);
  const activeFileNameRef = useRef<string | null>(null);

  const careerRef = useRef(career);
  careerRef.current = career;

  const updateAndSaveCareer = useCallback((updater: (prev: CareerState) => CareerState) => {
    setCareer((prev) => {
      const next = updater(prev);
      saveCareerState(next);
      engineRef.current?.updateCareer(next);
      return next;
    });
  }, []);

  const handleStageFinished = useCallback(
    (payload: StageFinishPayload) => {
      setCareer((prev) => {
        const { nextCareer, summary } = applyStageCompletion(
          prev,
          payload.eventId,
          payload.stageTime,
          {
            racePosition: payload.racePosition,
            totalRacers: payload.totalRacers,
            standings: payload.standings,
            botDifficulty: payload.botDifficulty,
          }
        );
        saveCareerState(nextCareer);
        setFinishSummary(summary);
        return nextCareer;
      });
    },
    []
  );

  const handleTogglePerf = useCallback(() => {
    setShowPerf((v) => !v);
  }, []);

  const callbacksRef = useRef({
    onHudUpdate: (snapshot: HudSnapshot) => setHud(snapshot),
    onStageFinished: handleStageFinished,
    onScreenChange: (nextScreen: GameScreenState) => setScreen(nextScreen),
    onTogglePerf: handleTogglePerf,
  });
  callbacksRef.current.onStageFinished = handleStageFinished;
  callbacksRef.current.onTogglePerf = handleTogglePerf;

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    document.body.dataset.state = 'title';
    const params = new URLSearchParams(window.location.search);
    const diffParam = params.get('difficulty');
    let bootCareer = careerRef.current;
    if (diffParam === 'easy' || diffParam === 'medium' || diffParam === 'hard') {
      bootCareer = { ...bootCareer, botDifficulty: diffParam };
      careerRef.current = bootCareer;
      setCareer(bootCareer);
      saveCareerState(bootCareer);
    }

    const engine = new RallyEngine(mount, bootCareer, {
      onHudUpdate: (s) => callbacksRef.current.onHudUpdate(s),
      onStageFinished: (payload) => callbacksRef.current.onStageFinished(payload),
      onScreenChange: (sc) => callbacksRef.current.onScreenChange(sc),
      onTogglePerf: () => callbacksRef.current.onTogglePerf(),
    });
    engineRef.current = engine;

    // Support ?autostart=1 / ?freeroam=1 / ?event=...&s=...&difficulty=... for instant gameplay boot & inspection
    const eventParam = params.get('event');
    const validEvent: EventId | undefined =
      eventParam === 'ridge_road' ||
      eventParam === 'after_the_rain' ||
      eventParam === 'wind_valley'
        ? eventParam
        : undefined;
    if (params.get('freeroam') === '1') {
      engine.startFreeRoam(validEvent ?? careerRef.current.selectedEvent);
    } else if (params.get('autostart') === '1') {
      engine.startStage(validEvent ?? careerRef.current.selectedEvent, true);
    }
    const sParam = Number(params.get('s'));
    if (Number.isFinite(sParam) && sParam > 0) {
      engine.jumpToS(sParam, validEvent);
    }

    let cancelled = false;
    (async () => {
      const record = await loadStoredCustomCarRecord();
      if (cancelled || !record || !record.active) return;
      try {
        const model = await parseGlbCarBuffer(record.buffer.slice(0), record.fileName);
        if (cancelled) return;
        activeModelRef.current = model;
        activeBufferRef.current = record.buffer;
        activeFileNameRef.current = record.fileName;
        setCustomCarMeta({
          fileName: record.fileName,
          adjustments: record.adjustments,
          active: true,
          updatedAt: record.updatedAt,
        });
        setPreviewAdjustments(record.adjustments);
        setPreviewFileName(null);
        setHasPendingPreview(false);
        engine.applyCustomCar(model, record.adjustments);
      } catch (err) {
        if (!cancelled) {
          setImportError(
            err instanceof Error
              ? err.message
              : 'Saved custom car could not be loaded.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const clearUnappliedPreviewState = useCallback(() => {
    if (!hasPendingPreview) return;
    previewModelRef.current = null;
    previewBufferRef.current = null;
    setPreviewFileName(null);
    setHasPendingPreview(false);
    if (customCarMeta?.active) {
      setPreviewAdjustments(customCarMeta.adjustments);
    } else {
      setPreviewAdjustments({ ...DEFAULT_CUSTOM_CAR_ADJUSTMENTS });
    }
  }, [hasPendingPreview, customCarMeta]);

  const handleStartStage = useCallback(
    (eventId: EventId) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      clearUnappliedPreviewState();
      setFinishSummary(null);
      updateAndSaveCareer((prev) => ({
        ...prev,
        selectedEvent: eventId,
      }));
      engineRef.current?.startStage(eventId);
    },
    [clearUnappliedPreviewState, updateAndSaveCareer]
  );

  const handleStartFreeRoam = useCallback(
    (eventId: EventId) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      clearUnappliedPreviewState();
      setFinishSummary(null);
      updateAndSaveCareer((prev) => ({
        ...prev,
        selectedEvent: eventId,
      }));
      engineRef.current?.startFreeRoam(eventId);
    },
    [clearUnappliedPreviewState, updateAndSaveCareer]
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
      updateAndSaveCareer((prev) => ({
        ...prev,
        selectedEvent: eventId,
      }));
      engineRef.current?.selectEvent(eventId);
    },
    [updateAndSaveCareer]
  );

  const handleSelectUpgrade = useCallback(
    (upgrade: UpgradeId | null) => {
      updateAndSaveCareer((prev) => selectCareerUpgrade(prev, upgrade));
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

  const handleSelectColor = useCallback(
    (selectedColor: CarColorId) => {
      updateAndSaveCareer((prev) => ({
        ...prev,
        selectedColor,
      }));
    },
    [updateAndSaveCareer]
  );

  const handleSelectCarModel = useCallback(
    (selectedCarModel: CarModelId) => {
      const modelMeta = CAR_MODEL_OPTIONS.find((m) => m.id === selectedCarModel);
      updateAndSaveCareer((prev) => ({
        ...prev,
        selectedCarModel,
        selectedColor: modelMeta ? modelMeta.defaultColor : prev.selectedColor,
      }));
    },
    [updateAndSaveCareer]
  );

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
    engineRef.current?.returnToWorkshop();
  }, []);

  const handleImportCarFile = useCallback(async (file: File) => {
    setImportError(null);
    setIsImportingCar(true);
    try {
      const rawBuffer = await file.arrayBuffer();
      const model = await parseGlbCarBuffer(rawBuffer.slice(0), file.name);
      const initialAdj = { ...DEFAULT_CUSTOM_CAR_ADJUSTMENTS };
      previewModelRef.current = model;
      previewBufferRef.current = rawBuffer;
      setPreviewFileName(file.name);
      setPreviewAdjustments(initialAdj);
      setHasPendingPreview(true);
      engineRef.current?.setPreviewCustomCar(model, initialAdj);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : String(err || 'Unable to load the selected .glb file.');
      setImportError(msg);
    } finally {
      setIsImportingCar(false);
    }
  }, []);

  const handleUpdateCustomAdjustments = useCallback(
    (adj: CustomCarAdjustments) => {
      setPreviewAdjustments(adj);
      engineRef.current?.updateCustomCarPreviewAdjustments(adj);

      if (
        !hasPendingPreview &&
        customCarMeta?.active &&
        activeBufferRef.current &&
        activeFileNameRef.current
      ) {
        const fileName = activeFileNameRef.current;
        const buffer = activeBufferRef.current;
        void saveCustomCarRecord({
          fileName,
          buffer,
          adjustments: adj,
          active: true,
        })
          .then((meta) => setCustomCarMeta(meta))
          .catch(() => {
            // Keep live adjustment even if background write fails
          });
      }
    },
    [hasPendingPreview, customCarMeta]
  );

  const handleUseCustomCar = useCallback(async () => {
    const model = previewModelRef.current ?? activeModelRef.current;
    const buffer = previewBufferRef.current ?? activeBufferRef.current;
    const fileName = previewFileName ?? activeFileNameRef.current;
    if (!model || !buffer || !fileName) return;

    try {
      const meta = await saveCustomCarRecord({
        fileName,
        buffer,
        adjustments: previewAdjustments,
        active: true,
      });
      activeModelRef.current = model;
      activeBufferRef.current = buffer;
      activeFileNameRef.current = fileName;
      previewModelRef.current = null;
      previewBufferRef.current = null;
      setPreviewFileName(null);
      setHasPendingPreview(false);
      setCustomCarMeta(meta);
      setImportError(null);
      engineRef.current?.applyCustomCar(model, previewAdjustments);
    } catch (err) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Failed to save custom car to browser storage.'
      );
    }
  }, [previewFileName, previewAdjustments]);

  const handleResetStockCar = useCallback(async () => {
    await clearStoredCustomCarRecord();
    previewModelRef.current = null;
    previewBufferRef.current = null;
    activeModelRef.current = null;
    activeBufferRef.current = null;
    activeFileNameRef.current = null;
    setPreviewFileName(null);
    setHasPendingPreview(false);
    setCustomCarMeta(null);
    setPreviewAdjustments({ ...DEFAULT_CUSTOM_CAR_ADJUSTMENTS });
    setImportError(null);
    engineRef.current?.clearCustomCar();
  }, []);

  // Enter / Space on Workshop screen launches selected stage
  useEffect(() => {
    if (screen !== 'title') return;
    const onKey = (e: KeyboardEvent) => {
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

  return (
    <main className="relative w-full h-full overflow-hidden bg-stone-950 select-none">
      {/* Isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        data-testid="rally-canvas-container"
        className="w-full h-full"
      />

      {screen === 'title' && (
        <WorkshopScreen
          career={career}
          customCarMeta={customCarMeta}
          previewFileName={previewFileName}
          previewAdjustments={previewAdjustments}
          hasPendingPreview={hasPendingPreview}
          isImportingCar={isImportingCar}
          importError={importError}
          onSelectEvent={handleSelectEvent}
          onSelectUpgrade={handleSelectUpgrade}
          onSelectDifficulty={handleSelectDifficulty}
          onSelectCarModel={handleSelectCarModel}
          onSelectColor={handleSelectColor}
          onStartStage={handleStartStage}
          onStartFreeRoam={handleStartFreeRoam}
          onToggleMute={handleToggleMute}
          onChangeVolume={handleChangeVolume}
          onImportCarFile={handleImportCarFile}
          onUpdateCustomAdjustments={handleUpdateCustomAdjustments}
          onUseCustomCar={handleUseCustomCar}
          onResetStockCar={handleResetStockCar}
          onDismissImportError={() => setImportError(null)}
        />
      )}

      {(screen === 'playing' || screen === 'paused') && (
        <RaceHud
          eventId={career.selectedEvent}
          hud={hud}
          muted={career.muted}
          showPerf={showPerf}
          onTogglePerf={handleTogglePerf}
          onToggleMute={handleToggleMute}
          onPause={() => engineRef.current?.pause()}
          onRecover={() => engineRef.current?.triggerRecover()}
          onTriggerBoost={() => engineRef.current?.triggerBoost()}
          onStartNearbyStage={handleStartNearbyStage}
        />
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
        />
      )}

      {screen === 'gameover' && finishSummary && (
        <FinishModal
          summary={finishSummary}
          career={career}
          onRetry={handleRetry}
          onReturnToWorkshop={handleReturnToWorkshop}
          onSelectUpgrade={handleSelectUpgrade}
          onStartNextEvent={handleStartStage}
        />
      )}
    </main>
  );
}
