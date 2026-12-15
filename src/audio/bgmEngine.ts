import { connectAudioChain, safeResumeAudioContext, soundEngine } from './soundEngine.ts';

// 4-bar urban progression: Cmaj9 -> Am9 -> Fmaj9 -> G6
const CHORD_VOICINGS = [
  [261.63, 329.63, 392.0, 493.88], // Cmaj7
  [220.0, 261.63, 329.63, 392.0],  // Am7
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [196.0, 246.94, 293.66, 329.63]  // G6
];

const BASS_ROOTS = [
  130.81, // C3
  110.0,  // A2
  87.31,  // F2
  98.0    // G2
];

const ARP_PATTERNS = [
  [523.25, 659.25, 783.99, 987.77, 783.99, 659.25, 587.33, 659.25],
  [440.0, 523.25, 659.25, 783.99, 659.25, 523.25, 493.88, 523.25],
  [349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 392.0, 440.0],
  [392.0, 493.88, 587.33, 783.99, 587.33, 493.88, 440.0, 493.88]
];

const BASE_MASTER_GAIN = 0.28;

class BgmEngine {
  private masterGain: GainNode | null = null;
  private masterGainCtx: AudioContext | null = null;
  private currentGain = 0.0001;
  private schedulerId: ReturnType<typeof setInterval> | null = null;
  private fadeTimerId: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private pausedHidden = false;
  private pausedForAd = false;
  private pausedByUser = false;

  private floors = 0;
  private isFever = false;
  private currentStep = 0;
  private nextStepTime = 0;

  constructor() {
    soundEngine.onMuteChange((muted) => {
      this.syncMuteGain(muted);
    });
    soundEngine.onAdPauseChange((paused) => {
      this.setAdPaused(paused);
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.running) return;
        if (document.hidden) {
          this.pausedHidden = true;
          this.rampGain(0.0001, 0.15);
        } else {
          this.pausedHidden = false;
          const ctx = soundEngine.getContext();
          if (ctx) {
            if (ctx.state === 'suspended') safeResumeAudioContext(ctx);
            this.nextStepTime = Math.max(this.nextStepTime, ctx.currentTime + 0.05);
          }
          if (!soundEngine.isMuted()) {
            this.rampGain(BASE_MASTER_GAIN, 0.25);
          }
        }
      });
    }
  }

  public isRunning(): boolean {
    return this.running;
  }

  private ensureMasterGain(ctx: AudioContext): GainNode {
    // Track context reference directly because WeChat GainNode omits .context
    if (!this.masterGain || this.masterGainCtx !== ctx) {
      const gainNode = ctx.createGain();
      this.masterGain = gainNode;
      this.masterGainCtx = ctx;
      this.currentGain = 0.0001;
      try {
        gainNode.gain.setValueAtTime?.(0.0001, ctx.currentTime);
      } catch {
        // Ignore if host rejects initial automation
      }
      try {
        gainNode.gain.value = 0.0001;
      } catch {
        // Ignore read-only value quirk
      }
      connectAudioChain(gainNode, ctx.destination);
    }
    return this.masterGain;
  }

  private rampGain(target: number, durationSec: number): void {
    const safeTarget = Math.max(0.0001, target);
    try {
      const ctx = soundEngine.getContext();
      if (!ctx || !this.masterGain || this.masterGainCtx !== ctx) return;
      const gainParam = this.masterGain.gain;
      const now = ctx.currentTime ?? 0;
      if (
        durationSec > 0.05 &&
        typeof gainParam.setValueAtTime === 'function' &&
        typeof gainParam.linearRampToValueAtTime === 'function'
      ) {
        try {
          gainParam.cancelScheduledValues?.(now);
          gainParam.setValueAtTime(Math.max(0.0001, this.currentGain), now);
          gainParam.linearRampToValueAtTime(safeTarget, now + durationSec);
        } catch {
          gainParam.value = safeTarget;
        }
      } else {
        try {
          gainParam.cancelScheduledValues?.(now);
        } catch {
          // Ignore
        }
        gainParam.value = safeTarget;
      }
      this.currentGain = safeTarget;
    } catch {
      try {
        if (this.masterGain) {
          this.masterGain.gain.value = safeTarget;
          this.currentGain = safeTarget;
        }
      } catch {
        // Ignore host WebAudio gain scheduling quirks
      }
    }
  }

  private syncMuteGain(muted: boolean): void {
    if (!this.running) return;
    if (muted || this.pausedHidden || this.pausedForAd || this.pausedByUser) {
      this.rampGain(0.0001, 0.08);
    } else {
      this.rampGain(BASE_MASTER_GAIN, 0.12);
    }
  }

  public setAdPaused(paused: boolean): void {
    try {
      this.pausedForAd = paused;
      if (!paused && !soundEngine.isMuted()) {
        const ctx = soundEngine.getContext();
        if (ctx) {
          if (ctx.state === 'suspended') safeResumeAudioContext(ctx);
          this.nextStepTime = Math.max(this.nextStepTime, ctx.currentTime + 0.05);
        }
      }
      this.syncMuteGain(soundEngine.isMuted());
    } catch {
      // Never block ad resume on BGM quirks
    }
  }

  public setUserPaused(paused: boolean): void {
    try {
      this.pausedByUser = paused;
      if (!paused) {
        const ctx = soundEngine.getContext();
        if (ctx) {
          if (ctx.state === 'suspended') safeResumeAudioContext(ctx);
          this.nextStepTime = Math.max(this.nextStepTime, ctx.currentTime + 0.05);
        }
      }
      this.syncMuteGain(soundEngine.isMuted());
    } catch {
      // Never block pause/resume on audio failure
    }
  }

  private getTier(): 1 | 2 | 3 {
    if (this.floors >= 26) return 3;
    if (this.floors >= 11) return 2;
    return 1;
  }

  private getBpm(): number {
    const tier = this.getTier();
    const base = tier === 3 ? 130 : tier === 2 ? 115 : 100;
    return this.isFever ? base + 5 : base;
  }

  public start(initialFloors = 0): void {
    try {
      soundEngine.unlock();
      const ctx = soundEngine.getContext();
      if (!ctx) return;

      if (this.fadeTimerId !== null) {
        clearTimeout(this.fadeTimerId);
        this.fadeTimerId = null;
      }

      this.floors = initialFloors;
      this.isFever = false;
      this.pausedByUser = false;
      this.ensureMasterGain(ctx);

      if (!this.running) {
        this.running = true;
        this.currentStep = 0;
        this.nextStepTime = ctx.currentTime + 0.06;
        this.schedulerId = setInterval(() => this.tick(), 25);
      } else {
        this.nextStepTime = Math.max(this.nextStepTime, ctx.currentTime + 0.04);
      }

      if (!soundEngine.isMuted() && !this.pausedHidden) {
        this.rampGain(BASE_MASTER_GAIN, 0.32);
      } else {
        this.rampGain(0.0001, 0.05);
      }
    } catch {
      // Never block scene startup on BGM quirks
    }
  }

  public setState(floors: number, isFever: boolean): void {
    this.floors = floors;
    this.isFever = isFever;
    if (!this.running && soundEngine.getContext()) {
      this.start(floors);
      this.isFever = isFever;
    }
  }

  public fadeOut(durationSec = 0.85): void {
    if (!this.running) return;
    this.rampGain(0.0001, durationSec);
    if (this.fadeTimerId !== null) {
      clearTimeout(this.fadeTimerId);
    }
    this.fadeTimerId = setTimeout(() => {
      this.fadeTimerId = null;
      this.stop();
    }, Math.round(durationSec * 1000) + 60);
  }

  public stop(): void {
    this.running = false;
    this.pausedByUser = false;
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    if (this.fadeTimerId !== null) {
      clearTimeout(this.fadeTimerId);
      this.fadeTimerId = null;
    }
  }

  private tick(): void {
    try {
      if (!this.running || this.pausedHidden || this.pausedForAd || this.pausedByUser || soundEngine.isMuted()) return;
      const ctx = soundEngine.getContext();
      if (!ctx || ctx.state === 'closed') return;
      if (ctx.state === 'suspended') {
        safeResumeAudioContext(ctx);
        return;
      }

      if (this.nextStepTime < ctx.currentTime - 0.5) {
        this.nextStepTime = ctx.currentTime + 0.04;
      }

      const lookahead = 0.12;
      while (this.nextStepTime < ctx.currentTime + lookahead) {
        this.scheduleStep(ctx, this.currentStep, this.nextStepTime);
        const secPer16th = 60 / this.getBpm() / 4;
        this.nextStepTime += secPer16th;
        this.currentStep = (this.currentStep + 1) % 64; // 4 bars of 16th notes
      }
    } catch {
      // Ignore BGM tick scheduling errors
    }
  }

  private scheduleStep(ctx: AudioContext, step: number, time: number): void {
    if (!this.masterGain) return;

    const tier = this.getTier();
    const bar = Math.floor(step / 16); // 0..3
    const stepInBar = step % 16;
    const stepDur = 60 / this.getBpm() / 4;

    // 1. Kick drum
    const isKick =
      tier === 1
        ? stepInBar === 0 || stepInBar === 8
        : tier === 2
        ? stepInBar === 0 || stepInBar === 6 || stepInBar === 8
        : stepInBar % 4 === 0;
    if (isKick) {
      try {
        this.triggerKick(ctx, time, tier === 3 ? 0.34 : 0.25);
      } catch {
        // Ignore single voice failure
      }
    }

    // 2. Subtle rim / clap on beats 2 & 4 (step 4 & 12)
    if (stepInBar === 4 || stepInBar === 12) {
      try {
        this.triggerRim(ctx, time, tier === 1 ? 0.08 : 0.11);
      } catch {
        // Ignore single voice failure
      }
    }

    // 3. Ambient warm chord pad/stabs on downbeat (and offbeat stab in Tier 2+)
    if (stepInBar === 0 || (tier >= 2 && stepInBar === 10)) {
      try {
        const chord = CHORD_VOICINGS[bar];
        const dur = stepInBar === 0 ? stepDur * 10 : stepDur * 4;
        const vol = stepInBar === 0 ? 0.042 : 0.028;
        this.triggerChord(ctx, chord, time, dur, vol);
      } catch {
        // Ignore single voice failure
      }
    }

    // 4. Tier 2+ (11F+): Syncopated Bassline & 16th Hi-Hat Groove
    if (tier >= 2) {
      const bassPattern = [0, 3, 6, 8, 11, 14];
      if (bassPattern.includes(stepInBar)) {
        try {
          const root = BASS_ROOTS[bar];
          const freq = stepInBar === 11 ? root * 1.5 : root;
          this.triggerBass(ctx, freq, time, stepDur * 1.8, tier === 3 ? 0.16 : 0.13);
        } catch {
          // Ignore single voice failure
        }
      }

      if (stepInBar % 2 === 0 || (tier === 3 && stepInBar % 2 === 1)) {
        try {
          const isOpen = stepInBar % 4 === 2;
          const hatVol = isOpen ? 0.065 : stepInBar % 2 === 0 ? 0.036 : 0.022;
          this.triggerHiHat(ctx, time, isOpen ? 0.07 : 0.03, hatVol);
        } catch {
          // Ignore single voice failure
        }
      }
    }

    // 5. Tier 3 (26F+) or FEVER: High-energy electronic arpeggio
    if (tier >= 3 || this.isFever) {
      if (stepInBar % 2 === 0) {
        try {
          const pattern = ARP_PATTERNS[bar];
          const baseFreq = pattern[(stepInBar / 2) % pattern.length];
          const freq = this.isFever && stepInBar % 4 === 2 ? baseFreq * 2 : baseFreq;
          this.triggerArp(ctx, freq, time, stepDur * 1.4, this.isFever ? 0.08 : 0.058);
        } catch {
          // Ignore single voice failure
        }
      }
    }
  }

  private triggerKick(ctx: AudioContext, time: number, level: number): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(124, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.11);
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.15);
    connectAudioChain(osc, gain, this.masterGain);
    osc.start(time);
    osc.stop(time + 0.16);
  }

  private triggerRim(ctx: AudioContext, time: number, level: number): void {
    if (!this.masterGain) return;
    const noiseBuf = soundEngine.getNoiseBuffer();
    if (!noiseBuf) return;

    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, time);
    filter.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.07);
    connectAudioChain(src, filter, gain, this.masterGain);
    src.start(time);
    src.stop(time + 0.08);
  }

  private triggerHiHat(ctx: AudioContext, time: number, dur: number, level: number): void {
    if (!this.masterGain) return;
    const noiseBuf = soundEngine.getNoiseBuffer();
    if (!noiseBuf) return;

    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6800, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(level, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    connectAudioChain(src, filter, gain, this.masterGain);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private triggerChord(
    ctx: AudioContext,
    freqs: number[],
    time: number,
    dur: number,
    level: number
  ): void {
    if (!this.masterGain) return;
    for (const freq of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(level, time + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      connectAudioChain(osc, gain, this.masterGain);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
  }

  private triggerBass(
    ctx: AudioContext,
    freq: number,
    time: number,
    dur: number,
    level: number
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, time);
    filter.frequency.exponentialRampToValueAtTime(180, time + dur);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    connectAudioChain(osc, filter, gain, this.masterGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerArp(
    ctx: AudioContext,
    freq: number,
    time: number,
    dur: number,
    level: number
  ): void {
    if (!this.masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    connectAudioChain(osc, gain, this.masterGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }
}

export const bgmEngine = new BgmEngine();
