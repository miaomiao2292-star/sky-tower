import { getWx } from '../platform/wxAdapter.ts';

// Major pentatonic climb from C5 -> D5 -> E5 -> G5 -> A5 -> C6 -> D6 -> E6
const PERFECT_SCALE_HZ = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66, // D6
  1318.51 // E6
];

/**
 * Connects AudioNodes sequentially without relying on `node.connect()` returning
 * the destination node (which is `undefined` on iPhone WeChat WebAudioContext).
 */
export function connectAudioChain(...nodes: AudioNode[]): void {
  for (let i = 0; i < nodes.length - 1; i++) {
    nodes[i].connect(nodes[i + 1]);
  }
}

/**
 * Safely resumes an AudioContext even if `ctx.resume()` returns `undefined` instead of a Promise.
 */
export function safeResumeAudioContext(ctx: AudioContext | null | undefined): void {
  if (!ctx || typeof ctx.resume !== 'function') return;
  try {
    const res = ctx.resume() as Promise<void> | undefined;
    if (res && typeof res.catch === 'function') {
      void res.catch(() => undefined);
    }
  } catch {
    // Ignore resume errors on restricted hosts
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private unlocked = false;
  private adPauseDepth = 0;
  private muteListeners: Array<(muted: boolean) => void> = [];
  private adPauseListeners: Array<(paused: boolean) => void> = [];

  public isMuted(): boolean {
    return this.muted;
  }

  public isAdPaused(): boolean {
    return this.adPauseDepth > 0;
  }

  public onMuteChange(listener: (muted: boolean) => void): () => void {
    this.muteListeners.push(listener);
    return () => {
      const idx = this.muteListeners.indexOf(listener);
      if (idx >= 0) this.muteListeners.splice(idx, 1);
    };
  }

  public onAdPauseChange(listener: (paused: boolean) => void): () => void {
    this.adPauseListeners.push(listener);
    return () => {
      const idx = this.adPauseListeners.indexOf(listener);
      if (idx >= 0) this.adPauseListeners.splice(idx, 1);
    };
  }

  private notifyMuteChange(): void {
    for (const listener of this.muteListeners) {
      listener(this.muted);
    }
  }

  private notifyAdPauseChange(paused: boolean): void {
    for (const listener of this.adPauseListeners) {
      try {
        listener(paused);
      } catch {
        // Never allow audio listener error to block ad lifecycle
      }
    }
  }

  /**
   * Idempotent / nest-safe audio pause prior to opening a native WeChat ad.
   * Preserves the user's own mute preference while silencing BGM & SFX.
   */
  public pauseForAd(): void {
    this.adPauseDepth += 1;
    if (this.adPauseDepth > 1) return;

    this.notifyAdPauseChange(true);
    try {
      if (this.ctx && typeof this.ctx.suspend === 'function' && this.ctx.state === 'running') {
        const res = this.ctx.suspend() as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          void res.catch(() => undefined);
        }
      }
    } catch {
      // Ignore host WebAudio suspend restrictions
    }
  }

  /**
   * Idempotent / nest-safe audio restore after a native WeChat ad closes or errors.
   * Respects the player's own mute setting and wakes iOS-interrupted AudioContexts.
   */
  public resumeFromAd(): void {
    if (this.adPauseDepth <= 0) {
      this.adPauseDepth = 0;
      return;
    }
    this.adPauseDepth -= 1;
    if (this.adPauseDepth > 0) return;

    if (!this.muted && this.ctx) {
      safeResumeAudioContext(this.ctx);
    }
    this.notifyAdPauseChange(false);
  }

  public setMuted(value: boolean): void {
    if (this.muted === value) return;
    this.muted = value;
    this.notifyMuteChange();
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.notifyMuteChange();
    return this.muted;
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public getNoiseBuffer(): AudioBuffer | null {
    return this.noiseBuffer;
  }

  public unlock(): void {
    try {
      if (typeof window === 'undefined') return;
      const wxApi = getWx();

      if (!this.ctx) {
        if (wxApi && typeof wxApi.createWebAudioContext === 'function') {
          this.ctx = wxApi.createWebAudioContext();
        } else {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!AudioCtx) return;
          this.ctx = new AudioCtx();
        }
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      }

      if (this.ctx.state === 'suspended') {
        safeResumeAudioContext(this.ctx);
      }

      if (!this.unlocked) {
        const silent = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = silent;
        src.connect(this.ctx.destination);
        src.start(0);
        this.unlocked = true;
      }
    } catch {
      // Ignore host WebAudio restrictions so UI/scene navigation never stalls
    }
  }

  private ensureReady(): AudioContext | null {
    if (this.muted || this.adPauseDepth > 0) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx) return null;
    if (this.ctx.state === 'suspended') {
      safeResumeAudioContext(this.ctx);
    }
    return this.ctx;
  }

  private withReadyCtx(fn: (ctx: AudioContext) => void): void {
    try {
      const ctx = this.ensureReady();
      if (!ctx) return;
      fn(ctx);
    } catch {
      // Never let host WebAudio quirks block scene navigation or gameplay
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    try {
      const sampleRate = ctx.sampleRate || 44100;
      const length = Math.floor(sampleRate * 0.6);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    } catch {
      return null;
    }
  }

  public playRelease(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const clickOsc = ctx.createOscillator();
      const clickGain = ctx.createGain();
      clickOsc.type = 'triangle';
      clickOsc.frequency.setValueAtTime(640, now);
      clickOsc.frequency.exponentialRampToValueAtTime(190, now + 0.055);
      clickGain.gain.setValueAtTime(0.16, now);
      clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      connectAudioChain(clickOsc, clickGain, ctx.destination);
      clickOsc.start(now);
      clickOsc.stop(now + 0.065);

      if (this.noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 1.6;
        filter.frequency.setValueAtTime(1350, now + 0.01);
        filter.frequency.exponentialRampToValueAtTime(340, now + 0.22);

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.001, now);
        nGain.gain.linearRampToValueAtTime(0.11, now + 0.04);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

        connectAudioChain(noise, filter, nGain, ctx.destination);
        noise.start(now);
        noise.stop(now + 0.24);
      }
    });
  }

  public playNormalLand(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(145, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.16);
      subGain.gain.setValueAtTime(0.32, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      connectAudioChain(sub, subGain, ctx.destination);
      sub.start(now);
      sub.stop(now + 0.19);

      if (this.noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(460, now);
        filter.frequency.exponentialRampToValueAtTime(120, now + 0.12);

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.16, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

        connectAudioChain(noise, filter, nGain, ctx.destination);
        noise.start(now);
        noise.stop(now + 0.14);
      }
    });
  }

  public playPerfectLand(combo: number): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(160, now);
      sub.frequency.exponentialRampToValueAtTime(55, now + 0.12);
      subGain.gain.setValueAtTime(0.22, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      connectAudioChain(sub, subGain, ctx.destination);
      sub.start(now);
      sub.stop(now + 0.14);

      const safeCombo = Math.max(1, combo);
      const idx = (safeCombo - 1) % PERFECT_SCALE_HZ.length;
      const root = PERFECT_SCALE_HZ[idx];
      const isMilestoneCombo = safeCombo % 5 === 0;
      const chord = isMilestoneCombo
        ? [root, root * 1.25, root * 1.5, root * 2, root * 2.5]
        : [root, root * 1.25, root * 1.5];

      chord.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.016;
        const duration = (isMilestoneCombo ? 0.44 : 0.32) - i * 0.025;

        osc.type = i >= 2 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        const peak =
          i === 0
            ? 0.17
            : isMilestoneCombo && i >= 3
            ? 0.085
            : i === 2
            ? 0.095
            : 0.11;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, start + Math.max(0.12, duration));

        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + Math.max(0.14, duration) + 0.02);
      });
    });
  }

  public playMissFall(grazed: boolean): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      if (grazed && this.noiseBuffer) {
        const scrape = ctx.createBufferSource();
        scrape.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(950, now);
        const sGain = ctx.createGain();
        sGain.gain.setValueAtTime(0.18, now);
        sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        connectAudioChain(scrape, filter, sGain, ctx.destination);
        scrape.start(now);
        scrape.stop(now + 0.1);
      }

      const fall = ctx.createOscillator();
      const fallGain = ctx.createGain();
      fall.type = 'sine';
      fall.frequency.setValueAtTime(460, now + 0.03);
      fall.frequency.exponentialRampToValueAtTime(135, now + 0.38);
      fallGain.gain.setValueAtTime(0.12, now + 0.03);
      fallGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      connectAudioChain(fall, fallGain, ctx.destination);
      fall.start(now + 0.03);
      fall.stop(now + 0.42);

      const impactTime = now + 0.34;
      const thud = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thud.type = 'sawtooth';
      thud.frequency.setValueAtTime(100, impactTime);
      thud.frequency.exponentialRampToValueAtTime(34, impactTime + 0.2);

      const thudFilter = ctx.createBiquadFilter();
      thudFilter.type = 'lowpass';
      thudFilter.frequency.setValueAtTime(240, impactTime);

      thudGain.gain.setValueAtTime(0.24, impactTime);
      thudGain.gain.exponentialRampToValueAtTime(0.001, impactTime + 0.22);
      connectAudioChain(thud, thudFilter, thudGain, ctx.destination);
      thud.start(impactTime);
      thud.stop(impactTime + 0.24);
    });
  }

  public playClick(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.045);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      connectAudioChain(osc, gain, ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    });
  }

  public playResidentEnter(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.075);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.075, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      connectAudioChain(osc, gain, ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    });
  }

  public playFeverActivate(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.045;
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.44);
      });
    });
  }

  public playCloseCall(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const wobble = ctx.createOscillator();
      const wGain = ctx.createGain();
      wobble.type = 'sawtooth';
      wobble.frequency.setValueAtTime(195, now);
      wobble.frequency.linearRampToValueAtTime(135, now + 0.11);
      wobble.frequency.linearRampToValueAtTime(245, now + 0.22);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, now);

      wGain.gain.setValueAtTime(0.001, now);
      wGain.gain.linearRampToValueAtTime(0.14, now + 0.02);
      wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
      connectAudioChain(wobble, filter, wGain, ctx.destination);
      wobble.start(now);
      wobble.stop(now + 0.24);

      const snap = ctx.createOscillator();
      const sGain = ctx.createGain();
      snap.type = 'triangle';
      snap.frequency.setValueAtTime(540, now + 0.2);
      snap.frequency.exponentialRampToValueAtTime(820, now + 0.26);
      sGain.gain.setValueAtTime(0.12, now + 0.2);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      connectAudioChain(snap, sGain, ctx.destination);
      snap.start(now + 0.2);
      snap.stop(now + 0.29);
    });
  }

  public playMilestone(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const notes = [783.99, 987.77, 1174.66];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.07;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.12, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.4);
      });
    });
  }

  public playRecordBreak(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.05;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.016);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.48);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.5);
      });
    });
  }

  public playCityVictory(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const fanfare = [523.25, 659.25, 783.99, 1046.5, 1174.66, 1567.98];
      fanfare.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.075;
        osc.type = i >= 4 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(i === fanfare.length - 1 ? 0.16 : 0.13, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.72);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.75);
      });
    });
  }

  public playDemolish(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      connectAudioChain(osc, filter, gain, ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    });
  }

  public playStabilizeLock(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const latch = ctx.createOscillator();
      const lGain = ctx.createGain();
      latch.type = 'square';
      latch.frequency.setValueAtTime(320, now);
      latch.frequency.exponentialRampToValueAtTime(140, now + 0.06);
      lGain.gain.setValueAtTime(0.08, now);
      lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      connectAudioChain(latch, lGain, ctx.destination);
      latch.start(now);
      latch.stop(now + 0.075);

      const sweep = ctx.createOscillator();
      const sGain = ctx.createGain();
      sweep.type = 'sine';
      sweep.frequency.setValueAtTime(920, now + 0.03);
      sweep.frequency.exponentialRampToValueAtTime(220, now + 0.34);
      sGain.gain.setValueAtTime(0.001, now + 0.03);
      sGain.gain.linearRampToValueAtTime(0.14, now + 0.07);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      connectAudioChain(sweep, sGain, ctx.destination);
      sweep.start(now + 0.03);
      sweep.stop(now + 0.38);
    });
  }

  public playLaserActivate(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(840, now);
      osc.frequency.exponentialRampToValueAtTime(1480, now + 0.11);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      connectAudioChain(osc, gain, ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    });
  }

  public playReviveSuccess(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.055;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.13, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.4);
      });
    });
  }

  public playRankUp(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.07;
        osc.type = i === 3 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.13, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.48);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.5);
      });
    });
  }

  public playHealChime(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const notes = [659.25, 830.61, 987.77, 1318.51];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.055;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.13, start + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.44);
      });
    });
  }

  public playSparkScrape(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(2200, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        connectAudioChain(src, filter, gain, ctx.destination);
        src.start(now);
        src.stop(now + 0.15);
      }

      const ping = ctx.createOscillator();
      const pGain = ctx.createGain();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(1420, now);
      ping.frequency.exponentialRampToValueAtTime(420, now + 0.11);
      pGain.gain.setValueAtTime(0.12, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      connectAudioChain(ping, pGain, ctx.destination);
      ping.start(now);
      ping.stop(now + 0.13);
    });
  }

  public playShieldGain(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const notes = [659.25, 987.77, 1318.51];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.048;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.12, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.36);
      });
    });
  }

  public playShieldBreak(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(2800, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        connectAudioChain(src, filter, gain, ctx.destination);
        src.start(now);
        src.stop(now + 0.24);
      }

      const notes = [1174.66, 880.0, 587.33];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.035;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.72, start + 0.16);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    });
  }

  public playAchievementUnlock(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const notes = [587.33, 739.99, 880.0, 1174.66];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.065;
        osc.type = i === 3 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.016);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.48);
      });
    });
  }

  public playBlueprintOpen(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const notes = [440, 587.33, 880];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.048;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.11, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.3);
      });
    });
  }

  public playBlueprintSelect(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 1046.5];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.042;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.32);
      });
    });
  }

  public playHydraulicPress(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.22);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      connectAudioChain(osc, gain, ctx.destination);
      osc.start(now);
      osc.stop(now + 0.28);

      const lockPing = ctx.createOscillator();
      const pingGain = ctx.createGain();
      lockPing.type = 'triangle';
      lockPing.frequency.setValueAtTime(740, now + 0.14);
      lockPing.frequency.exponentialRampToValueAtTime(1120, now + 0.26);
      pingGain.gain.setValueAtTime(0.001, now + 0.14);
      pingGain.gain.linearRampToValueAtTime(0.13, now + 0.16);
      pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      connectAudioChain(lockPing, pingGain, ctx.destination);
      lockPing.start(now + 0.14);
      lockPing.stop(now + 0.38);
    });
  }

  public playCollapseRumble(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      // Low-pass filtered seismic rumble noise
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(340, now);
        filter.frequency.exponentialRampToValueAtTime(110, now + 0.95);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.24, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
        connectAudioChain(src, filter, gain, ctx.destination);
        src.start(now);
        src.stop(now + 1.08);
      }

      // Cascading concrete sub-bass thuds
      const thudOffsets = [0, 0.14, 0.29, 0.46, 0.65];
      thudOffsets.forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = now + offset;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(115 - i * 10, t);
        osc.frequency.exponentialRampToValueAtTime(36, t + 0.18);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18 - i * 0.02, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(t);
        osc.stop(t + 0.24);
      });
    });
  }

  public playStampThud(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      // Heavy rubber stamp impact thud
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.26, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      connectAudioChain(osc, gain, ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);

      // Crisp paper snap
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1250, now);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.14, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        connectAudioChain(src, filter, nGain, ctx.destination);
        src.start(now);
        src.stop(now + 0.07);
      }
    });
  }

  public playCoinCollect(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const notes = [987.77, 1318.51, 1567.98, 2093.0];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = now + i * 0.045;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.13, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    });
  }

  public playTechUpgrade(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const notes = [440, 554.37, 659.25, 880, 1108.73];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = now + i * 0.05;
        osc.type = i >= 3 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.13, t + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(t);
        osc.stop(t + 0.4);
      });
    });
  }

  public playGoldenCritLand(isPerfect: boolean): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const notes = isPerfect
        ? [783.99, 987.77, 1174.66, 1567.98, 2093.0]
        : [659.25, 880.0, 1174.66, 1567.98];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.028;
        osc.type = i >= 2 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(isPerfect ? 0.15 : 0.11, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.48);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.5);
      });
    });
  }

  public playSprintAlarm(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const notes = [659.25, 880.0, 1174.66];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.068;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.26);
      });
    });
  }

  public playGrandVictorySymphony(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      // Warm orchestral bass root foundation (C3 + G3)
      const bassRoots = [130.81, 196.0];
      bassRoots.forEach((freq) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(480, now);
        filter.frequency.exponentialRampToValueAtTime(1200, now + 0.45);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.11, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
        connectAudioChain(osc, filter, gain, ctx.destination);
        osc.start(now);
        osc.stop(now + 1.4);
      });

      // Triumphant brassy arpeggio -> soaring major climax chord
      const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0];
      fanfare.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.065;
        osc.type = i >= 4 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        const peak = i === fanfare.length - 1 ? 0.16 : 0.135;
        const dur = i >= 4 ? 1.05 : 0.72;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.04);
      });
    });
  }

  public playRollTick(progress: number): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const p = Math.max(0, Math.min(1, progress));
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620 + p * 680, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.065, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
      connectAudioChain(osc, gain, ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    });
  }

  public playRollFinish(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const notes = [1046.5, 1318.51, 1567.98];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.028;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.11, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.36);
      });
    });
  }

  public playSurpassChime(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;
      const notes = [659.25, 880.0, 1046.5, 1318.51, 1567.98];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.042;
        osc.type = i >= 3 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.44);
      });
    });
  }

  public playGameOver(): void {
    this.withReadyCtx((ctx) => {
      const now = ctx.currentTime;

      const notes = [392.0, 349.23, 311.13, 261.63];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + i * 0.095;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);
        connectAudioChain(osc, gain, ctx.destination);
        osc.start(start);
        osc.stop(start + 0.38);
      });
    });
  }
}

export const soundEngine = new SoundEngine();
