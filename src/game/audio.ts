import type { GlbCarId } from './types';

interface EngineTuneProfile {
  url: string;
  idleRate: number;
  redlineRate: number;
  baseFilterHz: number;
  throttleFilterHz: number;
  gainScale: number;
}

const ENGINE_PROFILES: Record<GlbCarId, EngineTuneProfile> = {
  // Gold Mustang — Classic Muscle V8 (deep, throaty low-end rumble)
  car_1: {
    url: '/audio/engine_car_1.mp3',
    idleRate: 0.78,
    redlineRate: 1.72,
    baseFilterHz: 950,
    throttleFilterHz: 2600,
    gainScale: 0.95,
  },
  // Crimson Wing — Track GT Flat-6 (taut, punchy motorsport sweep)
  car_2: {
    url: '/audio/engine_car_2.mp3',
    idleRate: 0.84,
    redlineRate: 1.9,
    baseFilterHz: 1150,
    throttleFilterHz: 3200,
    gainScale: 0.9,
  },
  // Obsidian Stealth — Boxer Turbo Coupe (deep rhythmic turbo spool)
  car_3: {
    url: '/audio/engine_car_3.mp3',
    idleRate: 0.82,
    redlineRate: 1.88,
    baseFilterHz: 1000,
    throttleFilterHz: 3000,
    gainScale: 1.0,
  },
  // Scarlet Spyder — Exotic Ferrari (smooth, harmonic purr to scream)
  car_4: {
    url: '/audio/engine_car_4.mp3',
    idleRate: 0.86,
    redlineRate: 2.08,
    baseFilterHz: 1250,
    throttleFilterHz: 3600,
    gainScale: 0.96,
  },
  // Panda Drift 86 — Real Toyota 4A-GE (raw, raspy JDM drift rev)
  car_5: {
    url: '/audio/engine_car_5.mp3',
    idleRate: 0.68,
    redlineRate: 1.56,
    baseFilterHz: 1450,
    throttleFilterHz: 3800,
    gainScale: 0.82,
  },
  // Inferno Apex — AMG V8 Supercar (ferocious, barking modern V8)
  car_6: {
    url: '/audio/engine_car_6.mp3',
    idleRate: 0.72,
    redlineRate: 1.68,
    baseFilterHz: 1300,
    throttleFilterHz: 3500,
    gainScale: 0.88,
  },
  // Cobalt Hyperion — Lamborghini Hypercar (high-pitched screaming exotic)
  car_7: {
    url: '/audio/engine_car_7.mp3',
    idleRate: 0.62,
    redlineRate: 1.48,
    baseFilterHz: 1600,
    throttleFilterHz: 4600,
    gainScale: 0.76,
  },
};

const SFX_URLS = {
  drift: '/audio/drift.mp3',
  horn: '/audio/horn.mp3',
  brake: '/audio/brake.mp3',
  crash: '/audio/crash.mp3',
} as const;

/**
 * Sample-accurate Web Audio engine for Drift Race Nepal using real recorded
 * audio files under `/audio/` (zero AI-generated SFX):
 * - Unique real engine loop per vehicle (car_1..car_7) with RPM-mapped pitch & filter
 * - Real tire screech / drift loop modulated by slip angle & surface
 * - Real brake skid, car horn, and metallic collision impact samples
 */
export class RallyAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Real sample engine loop chain
  private engineSource: AudioBufferSourceNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private activeEngineCarId: GlbCarId = 'car_1';
  private engineLoopStartedCarId: GlbCarId | null = null;

  // Real tire screech / drift loop chain
  private driftSource: AudioBufferSourceNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;

  // Subtle loose-surface gravel rolling noise (filtered pink-ish bed)
  private gravelGain: GainNode | null = null;
  private gravelFilter: BiquadFilterNode | null = null;

  // Decoded buffer caches & in-flight deduplication
  private bufferCache = new Map<string, AudioBuffer>();
  private bufferLoads = new Map<string, Promise<AudioBuffer | null>>();

  private muted = false;
  private volume = 0.75;
  private initialized = false;
  private lastBrakeSfxAt = 0;
  private lastImpactSfxAt = 0;
  private prevBrakingActive = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.syncMasterGain();
  }

  public setCarModel(carId: GlbCarId): void {
    if (!(carId in ENGINE_PROFILES)) return;
    if (this.activeEngineCarId === carId && this.engineLoopStartedCarId === carId) {
      return;
    }
    this.activeEngineCarId = carId;
    if (this.ctx && this.initialized) {
      void this.ensureEngineLoopForCar(carId);
    }
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume * 0.68;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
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
      this.setupContinuousNodes(this.ctx);
      this.initialized = true;
      this.preloadCoreBuffers();
    }
    void this.ensureEngineLoopForCar(this.activeEngineCarId);
    void this.ensureDriftLoop();
    this.syncMasterGain();
  }

  private setupContinuousNodes(ctx: AudioContext): void {
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume * 0.68;
    this.masterGain.connect(ctx.destination);

    // Real engine loop filter + gain
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 1100;
    this.engineFilter.Q.value = 0.8;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    // Real tire screech / drift loop filter + gain
    this.driftFilter = ctx.createBiquadFilter();
    this.driftFilter.type = 'bandpass';
    this.driftFilter.frequency.value = 2100;
    this.driftFilter.Q.value = 0.7;

    this.driftGain = ctx.createGain();
    this.driftGain.gain.value = 0;

    this.driftFilter.connect(this.driftGain);
    this.driftGain.connect(this.masterGain);

    // Subtle gravel / wet rolling texture bed beneath real tire screech
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.12 * white) / 1.12;
      data[i] = last * 2.2;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    this.gravelFilter = ctx.createBiquadFilter();
    this.gravelFilter.type = 'bandpass';
    this.gravelFilter.frequency.value = 680;
    this.gravelFilter.Q.value = 0.75;

    this.gravelGain = ctx.createGain();
    this.gravelGain.gain.value = 0;

    noiseSrc.connect(this.gravelFilter);
    this.gravelFilter.connect(this.gravelGain);
    this.gravelGain.connect(this.masterGain);
    noiseSrc.start();
  }

  private preloadCoreBuffers(): void {
    void this.loadBuffer(ENGINE_PROFILES[this.activeEngineCarId].url);
    void this.loadBuffer(SFX_URLS.drift);
    void this.loadBuffer(SFX_URLS.horn);
    void this.loadBuffer(SFX_URLS.brake);
    void this.loadBuffer(SFX_URLS.crash);
    // Warm remaining car engine samples gently in background
    (Object.keys(ENGINE_PROFILES) as GlbCarId[]).forEach((id) => {
      if (id !== this.activeEngineCarId) {
        void this.loadBuffer(ENGINE_PROFILES[id].url);
      }
    });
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

  private async ensureEngineLoopForCar(carId: GlbCarId): Promise<void> {
    if (!this.ctx || !this.engineFilter) return;
    if (this.engineLoopStartedCarId === carId && this.engineSource) return;

    const profile = ENGINE_PROFILES[carId] ?? ENGINE_PROFILES.car_1;
    const buf = await this.loadBuffer(profile.url);
    // Bail if disposed or user switched to another car while fetching
    if (!buf || !this.ctx || !this.engineFilter || this.activeEngineCarId !== carId) {
      return;
    }

    if (this.engineSource) {
      try {
        this.engineSource.stop();
        this.engineSource.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
      this.engineSource = null;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = profile.idleRate;
    src.connect(this.engineFilter);
    src.start(0);
    this.engineSource = src;
    this.engineLoopStartedCarId = carId;
  }

  private async ensureDriftLoop(): Promise<void> {
    if (!this.ctx || !this.driftFilter || this.driftSource) return;
    const buf = await this.loadBuffer(SFX_URLS.drift);
    if (!buf || !this.ctx || !this.driftFilter || this.driftSource) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = 1.0;
    src.connect(this.driftFilter);
    src.start(0);
    this.driftSource = src;
  }

  private playOneShotBuffer(
    url: string,
    opts?: { gain?: number; rate?: number; filterHz?: number }
  ): boolean {
    if (!this.ctx || !this.masterGain || this.muted) return false;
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
      g.gain.setValueAtTime(opts?.gain ?? 0.55, now);

      if (opts?.filterHz) {
        const f = this.ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(opts.filterHz, now);
        src.connect(f);
        f.connect(g);
      } else {
        src.connect(g);
      }
      g.connect(this.masterGain);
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
    braking?: boolean;
    carId?: GlbCarId;
  }): void {
    if (params.carId && params.carId !== this.activeEngineCarId) {
      this.setCarModel(params.carId);
    }

    if (!this.ctx || !this.engineGain || !this.engineFilter || !this.gravelGain || !this.gravelFilter) {
      return;
    }
    const t = this.ctx.currentTime;
    if (!params.active) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.gravelGain.gain.setTargetAtTime(0, t, 0.08);
      this.driftGain?.gain.setTargetAtTime(0, t, 0.06);
      this.prevBrakingActive = false;
      return;
    }

    const profile = ENGINE_PROFILES[this.activeEngineCarId] ?? ENGINE_PROFILES.car_1;
    const rpmNorm = Math.max(0, Math.min(1, (params.rpm - 1000) / 6200));
    const nitroLift = params.nitroActive ? 1.18 : 1.0;

    if (this.engineSource) {
      const targetRate =
        (profile.idleRate + rpmNorm * (profile.redlineRate - profile.idleRate)) *
        nitroLift;
      this.engineSource.playbackRate.setTargetAtTime(
        Math.max(0.4, Math.min(2.6, targetRate)),
        t,
        0.04
      );
    }

    this.engineFilter.frequency.setTargetAtTime(
      profile.baseFilterHz +
        params.throttle * (profile.throttleFilterHz - profile.baseFilterHz) +
        rpmNorm * 850 +
        (params.nitroActive ? 900 : 0),
      t,
      0.045
    );
    const engineTargetGain =
      (0.28 + params.throttle * 0.24 + rpmNorm * 0.14 + (params.nitroActive ? 0.1 : 0)) *
      profile.gainScale;
    this.engineGain.gain.setTargetAtTime(engineTargetGain, t, 0.045);

    if (!params.grounded) {
      this.gravelGain.gain.setTargetAtTime(0, t, 0.04);
      this.driftGain?.gain.setTargetAtTime(0, t, 0.04);
      this.prevBrakingActive = false;
      return;
    }

    const speedNorm = Math.min(1, params.speed / 28);
    const isLoose = params.surface === 'gravel' || params.surface === 'mud';
    const isWet = params.surface === 'wet_pavement';

    // Real tire screech / drift loop scales cleanly with lateral slip angle & speed
    const slipThreshold = isLoose ? 0.16 : 0.11;
    const slipIntensity = Math.max(
      0,
      Math.min(1, (params.slipRatio - slipThreshold) / 0.36)
    );
    const hardBrake = Boolean(params.braking && params.speed > 7.5);
    const driftMix = Math.max(
      slipIntensity * speedNorm * (isLoose ? 0.42 : isWet ? 0.62 : 0.92),
      hardBrake ? speedNorm * 0.34 : 0
    );

    if (this.driftGain && this.driftFilter && this.driftSource) {
      const pitch = 0.88 + speedNorm * 0.24 + slipIntensity * 0.12;
      this.driftSource.playbackRate.setTargetAtTime(pitch, t, 0.05);
      this.driftFilter.frequency.setTargetAtTime(
        isLoose ? 1350 + speedNorm * 450 : isWet ? 1800 + speedNorm * 600 : 2150 + slipIntensity * 750,
        t,
        0.05
      );
      this.driftGain.gain.setTargetAtTime(driftMix * 0.38, t, 0.045);
    }

    // Play real gravel/asphalt brake bite sample once on fresh hard-brake press
    const nowMs = performance.now();
    if (hardBrake && !this.prevBrakingActive && nowMs - this.lastBrakeSfxAt > 520) {
      this.lastBrakeSfxAt = nowMs;
      this.playOneShotBuffer(SFX_URLS.brake, {
        gain: Math.min(0.45, 0.2 + speedNorm * 0.28),
        rate: 0.92 + Math.random() * 0.16,
      });
    }
    this.prevBrakingActive = hardBrake;

    // Subtle rolling gravel / wet spray bed
    const gravelBase = isLoose ? 0.14 : isWet ? 0.07 : 0.015;
    const slipBoost = Math.min(1, params.slipRatio * 1.3) * (isLoose ? 0.18 : 0.06);
    this.gravelFilter.frequency.setTargetAtTime(
      isLoose ? 720 + speedNorm * 580 : isWet ? 1200 + speedNorm * 700 : 880,
      t,
      0.05
    );
    this.gravelGain.gain.setTargetAtTime(
      speedNorm * gravelBase + slipBoost * speedNorm,
      t,
      0.045
    );
  }

  public playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.22
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playCountdownBeep(isGo: boolean): void {
    this.playTone(isGo ? 880 : 440, isGo ? 0.28 : 0.14, 'triangle', isGo ? 0.24 : 0.16);
  }

  public playCheckpointChime(): void {
    this.playTone(587.33, 0.1, 'sine', 0.14);
    setTimeout(() => this.playTone(880, 0.15, 'sine', 0.15), 65);
  }

  public playWallImpact(strength: number): void {
    if (!this.ctx || !this.masterGain || this.muted || strength < 0.08) return;
    const nowMs = performance.now();
    if (nowMs - this.lastImpactSfxAt < 180) return;
    this.lastImpactSfxAt = nowMs;

    const vol = Math.max(0.18, Math.min(0.88, 0.22 + strength * 0.72));
    const played = this.playOneShotBuffer(SFX_URLS.crash, {
      gain: vol,
      rate: 0.88 + Math.random() * 0.22,
      filterHz: 2600 + strength * 5200,
    });
    if (!played) {
      this.playTone(95, 0.14, 'sawtooth', Math.min(0.24, strength * 0.22));
    }
  }

  public playFinishFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.24, 'triangle', 0.18), i * 85);
    });
  }

  public playNitroActivate(stage: 1 | 2 | 3): void {
    const base = stage === 3 ? 620 : stage === 2 ? 480 : 340;
    this.playTone(base, 0.14, 'sawtooth', 0.12);
    setTimeout(() => this.playTone(base * 1.45, 0.2, 'triangle', 0.1), 40);
  }

  public playNitroPickup(): void {
    this.playTone(698.46, 0.09, 'sine', 0.14);
    setTimeout(() => this.playTone(1046.5, 0.14, 'sine', 0.15), 55);
  }

  public playHorn(isRemote = false): void {
    const played = this.playOneShotBuffer(SFX_URLS.horn, {
      gain: isRemote ? 0.36 : 0.78,
      rate: isRemote ? 0.96 : 1.0,
    });
    if (!played) {
      const scale = isRemote ? 0.55 : 1;
      this.playTone(415.3, 0.18, 'triangle', 0.14 * scale);
      this.playTone(523.25, 0.18, 'sawtooth', 0.09 * scale);
    }
  }

  public silence(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, t, 0.03);
    this.driftGain?.gain.setTargetAtTime(0, t, 0.03);
    this.gravelGain?.gain.setTargetAtTime(0, t, 0.03);
    this.prevBrakingActive = false;
  }

  public dispose(): void {
    this.silence();
    try {
      this.engineSource?.stop();
      this.driftSource?.stop();
    } catch {
      // Ignore already-stopped nodes
    }
    this.engineSource = null;
    this.driftSource = null;
    this.engineLoopStartedCarId = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
