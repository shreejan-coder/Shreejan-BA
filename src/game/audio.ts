/**
 * Procedural Web Audio synthesizer for Danda Rally:
 * - RPM-tracked multi-harmonic engine tone
 * - Speed- and slip-tracked gravel / wet tire surface noise
 * - Countdown tones, checkpoint chime, wall thud, finish fanfare, and pace-note cue
 */
export class RallyAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private gravelGain: GainNode | null = null;
  private gravelFilter: BiquadFilterNode | null = null;

  private muted = false;
  private volume = 0.75;
  private initialized = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.syncMasterGain();
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume * 0.55;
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
    }
    this.syncMasterGain();
  }

  private setupContinuousNodes(ctx: AudioContext): void {
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume * 0.55;
    this.masterGain.connect(ctx.destination);

    // Engine oscillators (sawtooth + sub triangle)
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 340;
    this.engineFilter.Q.value = 2.4;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 55;

    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 110;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc1.start();
    this.engineOsc2.start();

    // Gravel / tire noise loop
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    this.gravelFilter = ctx.createBiquadFilter();
    this.gravelFilter.type = 'bandpass';
    this.gravelFilter.frequency.value = 650;
    this.gravelFilter.Q.value = 0.85;

    this.gravelGain = ctx.createGain();
    this.gravelGain.gain.value = 0;

    noiseSrc.connect(this.gravelFilter);
    this.gravelFilter.connect(this.gravelGain);
    this.gravelGain.connect(this.masterGain);
    noiseSrc.start();
  }

  public updateContinuous(params: {
    active: boolean;
    rpm: number;
    throttle: number;
    speed: number;
    slipRatio: number;
    surface: string;
    grounded: boolean;
  }): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.gravelGain || !this.gravelFilter) {
      return;
    }
    const t = this.ctx.currentTime;
    if (!params.active) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
      this.gravelGain.gain.setTargetAtTime(0, t, 0.08);
      return;
    }

    const rpmNorm = Math.max(0, Math.min(1, (params.rpm - 1000) / 6200));
    const baseFreq = 38 + rpmNorm * 128;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, t, 0.03);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, t, 0.03);
    this.engineFilter.frequency.setTargetAtTime(
      240 + rpmNorm * 900 + params.throttle * 340,
      t,
      0.04
    );
    this.engineGain.gain.setTargetAtTime(
      0.09 + params.throttle * 0.11 + rpmNorm * 0.06,
      t,
      0.04
    );

    if (!params.grounded) {
      this.gravelGain.gain.setTargetAtTime(0, t, 0.04);
      return;
    }

    const speedNorm = Math.min(1, params.speed / 28);
    const isLoose = params.surface === 'gravel' || params.surface === 'mud';
    const isWet = params.surface === 'wet_pavement';
    const gravelBase = isLoose ? 0.16 : isWet ? 0.09 : 0.04;
    const slipBoost = Math.min(1, params.slipRatio * 1.6) * (isLoose ? 0.22 : 0.14);
    const targetGravelGain = speedNorm * gravelBase + slipBoost * speedNorm;
    const targetFilterFreq = isLoose ? 780 + speedNorm * 650 : isWet ? 1300 + speedNorm * 800 : 1050;

    this.gravelFilter.frequency.setTargetAtTime(targetFilterFreq, t, 0.05);
    this.gravelGain.gain.setTargetAtTime(targetGravelGain, t, 0.04);
  }

  public playTone(freq: number, duration: number, type: OscillatorType = 'triangle', gainVal = 0.22): void {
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
    this.playTone(isGo ? 880 : 440, isGo ? 0.28 : 0.14, 'triangle', isGo ? 0.28 : 0.2);
  }

  public playCheckpointChime(): void {
    this.playTone(587.33, 0.11, 'sine', 0.16);
    setTimeout(() => this.playTone(880, 0.16, 'sine', 0.18), 70);
  }

  public playPaceNoteCue(text: string): void {
    // Crisp co-driver radio double-chirp
    this.playTone(740, 0.06, 'sine', 0.12);
    setTimeout(() => this.playTone(987.77, 0.08, 'sine', 0.13), 65);

    // Optional clean Web Speech co-driver voice if supported and not muted
    if (
      !this.muted &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    ) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 1.16;
        utter.pitch = 1.02;
        utter.volume = Math.min(1, this.volume * 0.85);
        window.speechSynthesis.speak(utter);
      } catch {
        // Ignore speech synthesis failures in headless environments
      }
    }
  }

  public playWallImpact(strength: number): void {
    if (!this.ctx || !this.masterGain || this.muted || strength < 0.08) return;
    this.playTone(95, 0.14, 'sawtooth', Math.min(0.28, strength * 0.25));
  }

  public playBoostClaim(): void {
    this.playTone(659.25, 0.09, 'sine', 0.18);
    setTimeout(() => this.playTone(987.77, 0.11, 'sine', 0.18), 55);
    setTimeout(() => this.playTone(1318.5, 0.15, 'triangle', 0.2), 115);
  }

  public playBoostActivate(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.32);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  public playFinishFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.24, 'triangle', 0.2), i * 85);
    });
  }

  public silence(): void {
    if (!this.ctx || !this.engineGain || !this.gravelGain) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.03);
    this.gravelGain.gain.setTargetAtTime(0, t, 0.03);
  }

  public dispose(): void {
    this.silence();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
