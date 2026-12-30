import type { GlbCarId, NitroStage } from './types';

interface EngineBankProfile {
  lowUrl: string;
  midUrl: string;
  highUrl: string;
  /** Playback rate range for low loop as rpmNorm sweeps 0..0.58 */
  lowRate: [number, number];
  /** Playback rate range for mid loop as rpmNorm sweeps 0.18..0.88 */
  midRate: [number, number];
  /** Playback rate range for high loop as rpmNorm sweeps 0.50..1.0 */
  highRate: [number, number];
  /** Subtle low-pass filter sweep on off-throttle -> full throttle */
  closedThrottleHz: number;
  openThrottleHz: number;
  /** Turbo spool whistle level (0 = naturally aspirated) */
  turboMix: number;
  /** Overall bank loudness balance */
  gainScale: number;
}

const ENGINE_BANKS: Record<GlbCarId, EngineBankProfile> = {
  // Gold Mustang — 6.6L Classic Muscle V8 (deep, throaty hot-rod rumble)
  car_1: {
    lowUrl: '/audio/engine_car_1_low.mp3',
    midUrl: '/audio/engine_car_1_mid.mp3',
    highUrl: '/audio/engine_car_1_high.mp3',
    lowRate: [0.76, 1.32],
    midRate: [0.78, 1.3],
    highRate: [0.78, 1.24],
    closedThrottleHz: 1100,
    openThrottleHz: 5200,
    turboMix: 0,
    gainScale: 1.02,
  },
  // Crimson Wing — 512hp Inline-6 Track GT (silky motorsport snarl)
  car_2: {
    lowUrl: '/audio/engine_car_2_low.mp3',
    midUrl: '/audio/engine_car_2_mid.mp3',
    highUrl: '/audio/engine_car_2_high.mp3',
    lowRate: [0.78, 1.34],
    midRate: [0.8, 1.3],
    highRate: [0.82, 1.26],
    closedThrottleHz: 1300,
    openThrottleHz: 6000,
    turboMix: 0.08,
    gainScale: 0.98,
  },
  // Obsidian Stealth — 500hp Turbo Boxer-4 (rumble + unmistakable turbo whistle)
  car_3: {
    lowUrl: '/audio/engine_car_3_low.mp3',
    midUrl: '/audio/engine_car_3_mid.mp3',
    highUrl: '/audio/engine_car_3_high.mp3',
    lowRate: [0.76, 1.32],
    midRate: [0.78, 1.3],
    highRate: [0.82, 1.28],
    closedThrottleHz: 1200,
    openThrottleHz: 5600,
    turboMix: 0.24,
    gainScale: 1.0,
  },
  // Scarlet Spyder — Twin-Turbo Flat-Plane V8 Exotic
  car_4: {
    lowUrl: '/audio/engine_car_4_low.mp3',
    midUrl: '/audio/engine_car_4_mid.mp3',
    highUrl: '/audio/engine_car_4_high.mp3',
    lowRate: [0.8, 1.32],
    midRate: [0.82, 1.3],
    highRate: [0.84, 1.28],
    closedThrottleHz: 1450,
    openThrottleHz: 6800,
    turboMix: 0.18,
    gainScale: 0.98,
  },
  // Panda Drift 86 — JDM Drift Coupe (crisp, lively, responsive)
  car_5: {
    lowUrl: '/audio/engine_car_5_low.mp3',
    midUrl: '/audio/engine_car_5_mid.mp3',
    highUrl: '/audio/engine_car_5_high.mp3',
    lowRate: [0.78, 1.34],
    midRate: [0.8, 1.32],
    highRate: [0.82, 1.28],
    closedThrottleHz: 1400,
    openThrottleHz: 6400,
    turboMix: 0.16,
    gainScale: 0.95,
  },
  // Inferno Apex — Modern V8 Supercar (ferocious, barking power)
  car_6: {
    lowUrl: '/audio/engine_car_6_low.mp3',
    midUrl: '/audio/engine_car_6_mid.mp3',
    highUrl: '/audio/engine_car_6_high.mp3',
    lowRate: [0.78, 1.34],
    midRate: [0.8, 1.32],
    highRate: [0.82, 1.28],
    closedThrottleHz: 1350,
    openThrottleHz: 6400,
    turboMix: 0.14,
    gainScale: 1.0,
  },
  // Cobalt Hyperion — 1206hp V12 Hypercar (high-RPM screaming symphony)
  car_7: {
    lowUrl: '/audio/engine_car_7_low.mp3',
    midUrl: '/audio/engine_car_7_mid.mp3',
    highUrl: '/audio/engine_car_7_high.mp3',
    lowRate: [0.82, 1.36],
    midRate: [0.84, 1.34],
    highRate: [0.86, 1.3],
    closedThrottleHz: 1600,
    openThrottleHz: 7800,
    turboMix: 0.12,
    gainScale: 0.96,
  },
};

const SFX_URLS = {
  turbo: '/audio/turbo.mp3',
  gearShift: '/audio/gear_shift.mp3',
  nitroStart: '/audio/nitro_start.mp3',
  nitroShockwave: '/audio/nitro_shockwave.mp3',
  nitroLoop: '/audio/nitro_loop.mp3',
  nitroEnd: '/audio/nitro_end.mp3',
  drift: '/audio/drift.mp3',
  gravel: '/audio/gravel.mp3',
  wind: '/audio/wind.mp3',
  brake: '/audio/brake.mp3',
  horn: '/audio/horn.mp3',
  crashLight: '/audio/crash_light.mp3',
  crashHeavy: '/audio/crash_heavy.mp3',
} as const;

interface ActiveEngineRig {
  carId: GlbCarId;
  lowSrc: AudioBufferSourceNode;
  midSrc: AudioBufferSourceNode;
  highSrc: AudioBufferSourceNode;
  lowGain: GainNode;
  midGain: GainNode;
  highGain: GainNode;
  busGain: GainNode;
  busFilter: BiquadFilterNode;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

/**
 * Multi-layer Web Audio engine for Drift Race Nepal using 44.1 kHz
 * racing-game audio loops (Stunt Rally 3 `engine-sim`, VDrift, OpenGameArt,
 * and Freesound CC0):
 * - 3 matched steady-RPM engine loops (low / mid / high) crossfaded per car
 * - Real turbo spool whistle & mechanical gear-upshift thump
 * - Full 3-phase Nitro audio (ignition burst, roaring flame loop, purge release)
 * - Real tire squeal, gravel rolling bed, cockpit wind rush
 * - Real warm dual-tone car horn, brake skid, and layered metal crash impacts
 */
export class RallyAudio {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  private engineRig: ActiveEngineRig | null = null;
  private activeEngineCarId: GlbCarId = 'car_1';
  private engineLoadToken = 0;

  // Continuous real loop beds
  private turboSrc: AudioBufferSourceNode | null = null;
  private turboGain: GainNode | null = null;

  private nitroLoopSrc: AudioBufferSourceNode | null = null;
  private nitroLoopFilter: BiquadFilterNode | null = null;
  private nitroLoopGain: GainNode | null = null;

  private driftSrc: AudioBufferSourceNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  private gravelSrc: AudioBufferSourceNode | null = null;
  private gravelFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;

  private windSrc: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private bufferCache = new Map<string, AudioBuffer>();
  private bufferLoads = new Map<string, Promise<AudioBuffer | null>>();

  private muted = false;
  private volume = 0.78;
  private initialized = false;

  private lastBrakeSfxAt = 0;
  private lastImpactSfxAt = 0;
  private lastShiftSfxAt = 0;
  private prevBrakingActive = false;
  private prevNitroActive = false;
  private prevGear = 1;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
  }

  public setVolume(volume: number): void {
    this.volume = clamp01(volume);
    this.syncMasterGain();
  }

  public setCarModel(carId: GlbCarId): void {
    if (!(carId in ENGINE_BANKS)) return;
    if (this.activeEngineCarId === carId && this.engineRig?.carId === carId) {
      return;
    }
    this.activeEngineCarId = carId;
    if (this.ctx && this.initialized) {
      void this.ensureEngineRigForCar(carId);
    }
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume * 0.78;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.035);
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.initialized && this.ctx) {
      this.setupMasterAndBuses(this.ctx);
      this.initialized = true;
      this.preloadCoreBuffers();
    }
    void this.ensureEngineRigForCar(this.activeEngineCarId);
    void this.ensureSharedLoops();
    this.syncMasterGain();
  }

  private setupMasterAndBuses(ctx: AudioContext): void {
    // Gentle master dynamics compressor keeps V12 + Nitro + Drift + Crash thick & unclipped
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -10;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.14;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume * 0.78;

    this.compressor.connect(this.masterGain);
    this.masterGain.connect(ctx.destination);

    // Pre-create gain/filter buses for shared continuous loops
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboGain.connect(this.compressor);

    this.nitroLoopFilter = ctx.createBiquadFilter();
    this.nitroLoopFilter.type = 'lowpass';
    this.nitroLoopFilter.frequency.value = 2600;
    this.nitroLoopFilter.Q.value = 0.85;
    this.nitroLoopGain = ctx.createGain();
    this.nitroLoopGain.gain.value = 0;
    this.nitroLoopFilter.connect(this.nitroLoopGain);
    this.nitroLoopGain.connect(this.compressor);

    this.driftFilter = ctx.createBiquadFilter();
    this.driftFilter.type = 'lowpass';
    this.driftFilter.frequency.value = 4600;
    this.driftFilter.Q.value = 0.65;
    this.driftGain = ctx.createGain();
    this.driftGain.gain.value = 0;
    this.driftFilter.connect(this.driftGain);
    this.driftGain.connect(this.compressor);

    this.gravelFilter = ctx.createBiquadFilter();
    this.gravelFilter.type = 'lowpass';
    this.gravelFilter.frequency.value = 2400;
    this.gravelFilter.Q.value = 0.6;
    this.gravelGain = ctx.createGain();
    this.gravelGain.gain.value = 0;
    this.gravelFilter.connect(this.gravelGain);
    this.gravelGain.connect(this.compressor);

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 1800;
    this.windFilter.Q.value = 0.5;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.compressor);
  }

  private preloadCoreBuffers(): void {
    const bank = ENGINE_BANKS[this.activeEngineCarId];
    void this.loadBuffer(bank.lowUrl);
    void this.loadBuffer(bank.midUrl);
    void this.loadBuffer(bank.highUrl);
    Object.values(SFX_URLS).forEach((url) => void this.loadBuffer(url));
    // Warm remaining cars quietly after active car starts fetching
    setTimeout(() => {
      if (!this.ctx) return;
      (Object.keys(ENGINE_BANKS) as GlbCarId[]).forEach((id) => {
        if (id === this.activeEngineCarId) return;
        const b = ENGINE_BANKS[id];
        void this.loadBuffer(b.lowUrl);
        void this.loadBuffer(b.midUrl);
        void this.loadBuffer(b.highUrl);
      });
    }, 900);
  }

  private loadBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return Promise.resolve(null);
    const cached = this.bufferCache.get(url);
    if (cached) return Promise.resolve(cached);

    const pending = this.bufferLoads.get(url);
    if (pending) return pending;

    const ctx = this.ctx;
    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => ctx.decodeAudioData(arr))
      .then((decoded) => {
        this.bufferCache.set(url, decoded);
        return decoded;
      })
      .catch(() => null)
      .finally(() => {
        this.bufferLoads.delete(url);
      });

    this.bufferLoads.set(url, promise);
    return promise;
  }

  private createLoopSource(
    buf: AudioBuffer,
    destination: AudioNode,
    initialRate = 1.0
  ): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    // Slight guard past potential encoder-padding edge only when buffer is long enough
    if (buf.duration > 0.6) {
      src.loopStart = 0.015;
      src.loopEnd = Math.max(0.3, buf.duration - 0.02);
    }
    src.playbackRate.value = initialRate;
    src.connect(destination);
    src.start(0, src.loopStart || 0);
    return src;
  }

  private stopRig(rig: ActiveEngineRig | null): void {
    if (!rig) return;
    [rig.lowSrc, rig.midSrc, rig.highSrc].forEach((s) => {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // Already stopped
      }
    });
    try {
      rig.busGain.disconnect();
      rig.busFilter.disconnect();
    } catch {
      // Ignore
    }
  }

  private async ensureEngineRigForCar(carId: GlbCarId): Promise<void> {
    if (!this.ctx || !this.compressor) return;
    if (this.engineRig?.carId === carId) return;

    const token = ++this.engineLoadToken;
    const bank = ENGINE_BANKS[carId] ?? ENGINE_BANKS.car_1;
    const [lowBuf, midBuf, highBuf] = await Promise.all([
      this.loadBuffer(bank.lowUrl),
      this.loadBuffer(bank.midUrl),
      this.loadBuffer(bank.highUrl),
    ]);
    if (
      token !== this.engineLoadToken ||
      !this.ctx ||
      !this.compressor ||
      !lowBuf ||
      !midBuf ||
      !highBuf ||
      this.activeEngineCarId !== carId
    ) {
      return;
    }

    this.stopRig(this.engineRig);

    const busFilter = this.ctx.createBiquadFilter();
    busFilter.type = 'lowpass';
    busFilter.frequency.value = bank.closedThrottleHz + 400;
    busFilter.Q.value = 0.65;

    const busGain = this.ctx.createGain();
    busGain.gain.value = 0;

    busFilter.connect(busGain);
    busGain.connect(this.compressor);

    const lowGain = this.ctx.createGain();
    const midGain = this.ctx.createGain();
    const highGain = this.ctx.createGain();
    lowGain.gain.value = 1;
    midGain.gain.value = 0;
    highGain.gain.value = 0;

    lowGain.connect(busFilter);
    midGain.connect(busFilter);
    highGain.connect(busFilter);

    const lowSrc = this.createLoopSource(lowBuf, lowGain, bank.lowRate[0]);
    const midSrc = this.createLoopSource(midBuf, midGain, bank.midRate[0]);
    const highSrc = this.createLoopSource(highBuf, highGain, bank.highRate[0]);

    this.engineRig = {
      carId,
      lowSrc,
      midSrc,
      highSrc,
      lowGain,
      midGain,
      highGain,
      busGain,
      busFilter,
    };
  }

  private async ensureSharedLoops(): Promise<void> {
    if (!this.ctx) return;

    if (!this.turboSrc && this.turboGain) {
      const buf = await this.loadBuffer(SFX_URLS.turbo);
      if (buf && this.ctx && this.turboGain && !this.turboSrc) {
        this.turboSrc = this.createLoopSource(buf, this.turboGain, 0.9);
      }
    }
    if (!this.nitroLoopSrc && this.nitroLoopFilter) {
      const buf = await this.loadBuffer(SFX_URLS.nitroLoop);
      if (buf && this.ctx && this.nitroLoopFilter && !this.nitroLoopSrc) {
        this.nitroLoopSrc = this.createLoopSource(buf, this.nitroLoopFilter, 1.0);
      }
    }
    if (!this.driftSrc && this.driftFilter) {
      const buf = await this.loadBuffer(SFX_URLS.drift);
      if (buf && this.ctx && this.driftFilter && !this.driftSrc) {
        this.driftSrc = this.createLoopSource(buf, this.driftFilter, 1.0);
      }
    }
    if (!this.gravelSrc && this.gravelFilter) {
      const buf = await this.loadBuffer(SFX_URLS.gravel);
      if (buf && this.ctx && this.gravelFilter && !this.gravelSrc) {
        this.gravelSrc = this.createLoopSource(buf, this.gravelFilter, 1.0);
      }
    }
    if (!this.windSrc && this.windFilter) {
      const buf = await this.loadBuffer(SFX_URLS.wind);
      if (buf && this.ctx && this.windFilter && !this.windSrc) {
        this.windSrc = this.createLoopSource(buf, this.windFilter, 0.9);
      }
    }
  }

  private playOneShotBuffer(
    url: string,
    opts?: { gain?: number; rate?: number; filterHz?: number; highpassHz?: number }
  ): boolean {
    if (!this.ctx || !this.compressor || this.muted) return false;
    const buf = this.bufferCache.get(url);
    if (!buf) {
      void this.loadBuffer(url);
      return false;
    }
    try {
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = opts?.rate ?? 1.0;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(opts?.gain ?? 0.58, now);

      let tail: AudioNode = src;
      if (opts?.highpassHz) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(opts.highpassHz, now);
        tail.connect(hp);
        tail = hp;
      }
      if (opts?.filterHz) {
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(opts.filterHz, now);
        tail.connect(lp);
        tail = lp;
      }
      tail.connect(g);
      g.connect(this.compressor);
      src.start(now);
      return true;
    } catch {
      return false;
    }
  }

  public updateContinuous(params: {
    active: boolean;
    rpm: number;
    throttle: number;
    speed: number;
    slipRatio: number;
    surface: string;
    grounded: boolean;
    nitroActive?: boolean;
    nitroStage?: NitroStage;
    braking?: boolean;
    gear?: number;
    carId?: GlbCarId;
  }): void {
    if (params.carId && params.carId !== this.activeEngineCarId) {
      this.setCarModel(params.carId);
    }
    if (!this.ctx) return;

    const t = this.ctx.currentTime;
    if (!params.active) {
      this.silence();
      return;
    }

    const bank = ENGINE_BANKS[this.activeEngineCarId] ?? ENGINE_BANKS.car_1;
    const rpmNorm = clamp01((params.rpm - 1100) / 6100);
    const throttle = clamp01(params.throttle);
    const nitroOn = Boolean(params.nitroActive);
    const stage = params.nitroStage ?? (nitroOn ? 1 : 0);
    const speedNorm = clamp01(params.speed / 30);
    const nowMs = performance.now();

    // 1. Multi-layer real engine crossfade (low / mid / high)
    if (this.engineRig) {
      // Equal-power triangle/cosine crossfade windows:
      // low dominates 0..0.38, fades out by 0.62
      // mid rises 0.16..0.48, fades out 0.66..0.92
      // high rises 0.48..0.82, dominates to 1.0
      const wLow = rpmNorm <= 0.62 ? Math.cos(clamp01(rpmNorm / 0.62) * Math.PI * 0.5) : 0;
      const wMidIn = clamp01((rpmNorm - 0.12) / 0.34);
      const wMidOut = 1 - clamp01((rpmNorm - 0.62) / 0.32);
      const wMid = Math.sin(wMidIn * Math.PI * 0.5) * Math.sin(wMidOut * Math.PI * 0.5);
      const wHigh = rpmNorm >= 0.44 ? Math.sin(clamp01((rpmNorm - 0.44) / 0.46) * Math.PI * 0.5) : 0;

      // Normalize total weight so volume never dips during crossfades
      const wSum = Math.max(0.001, Math.hypot(wLow, wMid, wHigh));
      this.engineRig.lowGain.gain.setTargetAtTime(wLow / wSum, t, 0.03);
      this.engineRig.midGain.gain.setTargetAtTime(wMid / wSum, t, 0.03);
      this.engineRig.highGain.gain.setTargetAtTime(wHigh / wSum, t, 0.03);

      // Modest, natural RPM-mapped playback rate per layer (no chipmunk stretching!)
      const nitroPitch = nitroOn ? 1.04 + stage * 0.025 : 1.0;
      this.engineRig.lowSrc.playbackRate.setTargetAtTime(
        lerp(bank.lowRate[0], bank.lowRate[1], rpmNorm / 0.64) * nitroPitch,
        t,
        0.035
      );
      this.engineRig.midSrc.playbackRate.setTargetAtTime(
        lerp(bank.midRate[0], bank.midRate[1], (rpmNorm - 0.12) / 0.78) * nitroPitch,
        t,
        0.035
      );
      this.engineRig.highSrc.playbackRate.setTargetAtTime(
        lerp(bank.highRate[0], bank.highRate[1], (rpmNorm - 0.42) / 0.58) * nitroPitch,
        t,
        0.035
      );

      // Throttle load shapes tone brightness & volume naturally
      const loadHz =
        lerp(bank.closedThrottleHz, bank.openThrottleHz, throttle * 0.8 + rpmNorm * 0.25) +
        (nitroOn ? 1100 + stage * 350 : 0);
      this.engineRig.busFilter.frequency.setTargetAtTime(Math.min(11500, loadHz), t, 0.04);

      const engineVol =
        (0.28 + throttle * 0.28 + rpmNorm * 0.14 + (nitroOn ? 0.08 : 0)) * bank.gainScale;
      this.engineRig.busGain.gain.setTargetAtTime(engineVol, t, 0.04);
    }

    // 2. Real turbo spool whistle
    if (this.turboSrc && this.turboGain) {
      const turboSpool =
        bank.turboMix > 0
          ? clamp01((rpmNorm - 0.22) * 1.35) * (0.35 + throttle * 0.65 + (nitroOn ? 0.3 : 0))
          : 0;
      this.turboSrc.playbackRate.setTargetAtTime(
        0.86 + rpmNorm * 0.44 + (nitroOn ? 0.12 : 0),
        t,
        0.06
      );
      this.turboGain.gain.setTargetAtTime(turboSpool * bank.turboMix * 0.75, t, 0.06);
    }

    // 3. Gear upshift mechanical exhaust thump
    const gear = params.gear ?? this.prevGear;
    if (gear > this.prevGear && params.speed > 7 && nowMs - this.lastShiftSfxAt > 280) {
      this.lastShiftSfxAt = nowMs;
      this.playOneShotBuffer(SFX_URLS.gearShift, {
        gain: Math.min(0.42, 0.22 + throttle * 0.2),
        rate: 0.92 + Math.random() * 0.14,
      });
    }
    this.prevGear = gear;

    // 4. Arcade Asphalt-style Nitro sustain jet/turbine rush + power-down purge
    if (this.nitroLoopSrc && this.nitroLoopGain && this.nitroLoopFilter) {
      if (nitroOn) {
        const stageGain = stage === 3 ? 0.58 : stage === 2 ? 0.46 : 0.36;
        const stageRate = stage === 3 ? 1.24 : stage === 2 ? 1.08 : 0.96;
        const stageHz = stage === 3 ? 8200 : stage === 2 ? 6000 : 4200;
        this.nitroLoopSrc.playbackRate.setTargetAtTime(stageRate + speedNorm * 0.08, t, 0.045);
        this.nitroLoopFilter.frequency.setTargetAtTime(stageHz, t, 0.045);
        this.nitroLoopGain.gain.setTargetAtTime(stageGain, t, 0.035);
      } else {
        this.nitroLoopGain.gain.setTargetAtTime(0, t, 0.07);
      }
    }
    if (this.prevNitroActive && !nitroOn) {
      this.playOneShotBuffer(SFX_URLS.nitroEnd, { gain: 0.42, rate: 0.96 + Math.random() * 0.08 });
    }
    this.prevNitroActive = nitroOn;

    // 5. Real cockpit wind rush (scales above ~45 km/h & surges with nitro)
    if (this.windSrc && this.windGain && this.windFilter) {
      const windLevel = Math.pow(speedNorm, 1.35) * (nitroOn ? 0.28 : 0.16);
      this.windSrc.playbackRate.setTargetAtTime(0.84 + speedNorm * 0.34 + (nitroOn ? 0.12 : 0), t, 0.08);
      this.windFilter.frequency.setTargetAtTime(900 + speedNorm * 2200 + (nitroOn ? 1100 : 0), t, 0.08);
      this.windGain.gain.setTargetAtTime(windLevel, t, 0.08);
    }

    if (!params.grounded) {
      this.gravelGain?.gain.setTargetAtTime(0, t, 0.04);
      this.driftGain?.gain.setTargetAtTime(0, t, 0.04);
      this.prevBrakingActive = false;
      return;
    }

    const isLoose = params.surface === 'gravel' || params.surface === 'mud';
    const isWet = params.surface === 'wet_pavement';

    // 6. Drift tire squeal (only when actually sliding sideways — silent on straight braking)
    const slipThreshold = isLoose ? 0.17 : 0.1;
    const slipIntensity = clamp01((params.slipRatio - slipThreshold) / 0.34);
    const hardBrake = Boolean(params.braking && params.speed > 6.5);
    const brakeOnly = hardBrake && slipIntensity < 0.24;
    const driftMix = brakeOnly
      ? 0
      : slipIntensity * speedNorm * (isLoose ? 0.3 : isWet ? 0.52 : 0.92);
    if (this.driftSrc && this.driftGain && this.driftFilter) {
      const targetPitch = 0.88 + speedNorm * 0.24 + slipIntensity * 0.14;
      const targetHz = isLoose ? 2000 : isWet ? 3000 : 3600 + slipIntensity * 1600;
      this.driftSrc.playbackRate.setTargetAtTime(targetPitch, t, 0.05);
      this.driftFilter.frequency.setTargetAtTime(targetHz, t, 0.05);
      this.driftGain.gain.setTargetAtTime(driftMix * 0.4, t, 0.04);
    }

    // Crisp arcade brake-bite scrub on fresh press & gentle pulse while holding hard brake
    const brakeCooldown = !this.prevBrakingActive ? 220 : 540;
    if (hardBrake && nowMs - this.lastBrakeSfxAt > brakeCooldown) {
      this.lastBrakeSfxAt = nowMs;
      this.playOneShotBuffer(SFX_URLS.brake, {
        gain: Math.min(0.68, (!this.prevBrakingActive ? 0.38 : 0.22) + speedNorm * 0.3),
        rate: 0.94 + Math.random() * 0.1,
      });
    }
    this.prevBrakingActive = hardBrake;

    // 7. Real gravel / dirt rolling loop
    if (this.gravelSrc && this.gravelGain && this.gravelFilter) {
      const gravelBase = isLoose ? 0.24 : isWet ? 0.08 : 0.02;
      const slipBoost = clamp01(params.slipRatio * 1.4) * (isLoose ? 0.26 : 0.08);
      this.gravelSrc.playbackRate.setTargetAtTime(0.85 + speedNorm * 0.36, t, 0.06);
      this.gravelFilter.frequency.setTargetAtTime(
        isLoose ? 1800 + speedNorm * 1400 : isWet ? 2200 + speedNorm * 1000 : 1200,
        t,
        0.06
      );
      this.gravelGain.gain.setTargetAtTime((gravelBase + slipBoost) * speedNorm, t, 0.05);
    }
  }

  public playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.22
  ): void {
    if (!this.ctx || !this.compressor || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.compressor);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playCountdownBeep(isGo: boolean): void {
    this.playTone(isGo ? 880 : 440, isGo ? 0.28 : 0.14, 'triangle', isGo ? 0.24 : 0.16);
  }

  public playCheckpointChime(): void {
    this.playTone(587.33, 0.1, 'sine', 0.13);
    setTimeout(() => this.playTone(880, 0.15, 'sine', 0.14), 65);
  }

  public playWallImpact(strength: number): void {
    if (!this.ctx || !this.compressor || this.muted || strength < 0.08) return;
    const nowMs = performance.now();
    if (nowMs - this.lastImpactSfxAt < 180) return;
    this.lastImpactSfxAt = nowMs;

    const s = clamp01(strength);
    const rate = 0.9 + Math.random() * 0.18;
    if (s < 0.42) {
      const ok = this.playOneShotBuffer(SFX_URLS.crashLight, {
        gain: 0.26 + s * 0.65,
        rate,
      });
      if (!ok) this.playTone(100, 0.12, 'sawtooth', 0.14);
    } else {
      const ok = this.playOneShotBuffer(SFX_URLS.crashHeavy, {
        gain: Math.min(0.95, 0.42 + s * 0.56),
        rate: 0.88 + Math.random() * 0.16,
      });
      if (!ok) this.playTone(85, 0.18, 'sawtooth', 0.2);
    }
  }

  public playFinishFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.24, 'triangle', 0.17), i * 85);
    });
  }

  public playNitroActivate(stage: 1 | 2 | 3): void {
    if (stage === 3) {
      // Asphalt Shockwave Nitro blast
      const played = this.playOneShotBuffer(SFX_URLS.nitroShockwave, {
        gain: 0.96,
        rate: 1.0,
      });
      if (!played) void this.loadBuffer(SFX_URLS.nitroShockwave);
      return;
    }
    const gain = stage === 2 ? 0.86 : 0.72;
    const rate = stage === 2 ? 1.08 : 0.96;
    const played = this.playOneShotBuffer(SFX_URLS.nitroStart, { gain, rate });
    if (!played) {
      void this.loadBuffer(SFX_URLS.nitroStart);
    }
  }

  public playNitroPickup(): void {
    this.playTone(698.46, 0.09, 'sine', 0.13);
    setTimeout(() => this.playTone(1046.5, 0.14, 'sine', 0.14), 55);
  }

  public playHorn(isRemote = false): void {
    const played = this.playOneShotBuffer(SFX_URLS.horn, {
      gain: isRemote ? 0.34 : 0.82,
      rate: isRemote ? 0.96 : 1.0,
    });
    if (!played) {
      void this.loadBuffer(SFX_URLS.horn);
    }
  }

  public playAttackPickup(): void {
    this.playTone(523.25, 0.08, 'triangle', 0.14);
    setTimeout(() => this.playTone(783.99, 0.11, 'sine', 0.15), 55);
  }

  public playAttackUseItem(): void {
    this.playTone(392.0, 0.07, 'triangle', 0.13);
    setTimeout(() => this.playTone(587.33, 0.1, 'triangle', 0.12), 45);
  }

  public playAttackDiscard(): void {
    this.playTone(260, 0.1, 'sine', 0.11);
  }

  public playAttackMissileWarning(): void {
    this.playTone(980, 0.09, 'square', 0.09);
  }

  public playAttackShieldShatter(): void {
    this.playTone(1320, 0.08, 'sawtooth', 0.11);
    setTimeout(() => this.playTone(660, 0.14, 'triangle', 0.12), 50);
  }

  public playAttackHit(): void {
    this.playTone(145, 0.16, 'sawtooth', 0.18);
    setTimeout(() => this.playTone(92, 0.14, 'triangle', 0.15), 60);
  }

  public silence(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineRig?.busGain.gain.setTargetAtTime(0, t, 0.04);
    this.turboGain?.gain.setTargetAtTime(0, t, 0.04);
    this.nitroLoopGain?.gain.setTargetAtTime(0, t, 0.05);
    this.driftGain?.gain.setTargetAtTime(0, t, 0.04);
    this.gravelGain?.gain.setTargetAtTime(0, t, 0.04);
    this.windGain?.gain.setTargetAtTime(0, t, 0.05);
    this.prevBrakingActive = false;
    this.prevNitroActive = false;
  }

  public dispose(): void {
    this.silence();
    this.stopRig(this.engineRig);
    this.engineRig = null;
    [this.turboSrc, this.nitroLoopSrc, this.driftSrc, this.gravelSrc, this.windSrc].forEach(
      (s) => {
        try {
          s?.stop();
          s?.disconnect();
        } catch {
          // Ignore
        }
      }
    );
    this.turboSrc = null;
    this.nitroLoopSrc = null;
    this.driftSrc = null;
    this.gravelSrc = null;
    this.windSrc = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
