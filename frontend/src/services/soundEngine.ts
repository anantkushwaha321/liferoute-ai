/**
 * Zero-dependency Web Audio API sound engine for LifeRoute AI:
 * - Dispatch alert chime on emergency assignment
 * - Gentle, warm low-volume siren while ambulance is en route
 * - Caution tone on dynamic auto re-routing
 * - Graceful browser autoplay unlock & mute toggle
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private sirenRunning = false;
  private sirenOsc: OscillatorNode | null = null;
  private sirenLfo: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenTargetGain = 0.028;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute) {
      this.stopSiren();
    }
  }

  public playDispatchAlert(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const tones = [
      { freq: 784, start: 0, dur: 0.16 },
      { freq: 1046.5, start: 0.14, dur: 0.28 },
    ];

    tones.forEach(({ freq, start, dur }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + start);

      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.11, now + start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    });
  }

  public playBoardingChime(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(659.25, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playRerouteAlert(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    [0, 0.18].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, now + offset);

      osc.frequency.setValueAtTime(680, now + offset);
      osc.frequency.setValueAtTime(540, now + offset + 0.08);

      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.06, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.15);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.16);
    });
  }

  /**
   * Starts a gentle, warm low-volume siren while ambulance is en route.
   * Uses a lowpass-filtered sine oscillator with slow LFO frequency sweep.
   */
  public startSiren(level: 'soft' | 'transit' = 'transit'): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const targetVol = level === 'soft' ? 0.018 : 0.032;
    this.sirenTargetGain = targetVol;

    if (this.sirenRunning && this.sirenGain) {
      this.sirenGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.25);
      return;
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const masterGain = ctx.createGain();

    // Warm smooth siren wail between 540 Hz and 700 Hz
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.75, now); // ~1.33s smooth wail cycle
    lfoDepth.gain.setValueAtTime(85, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1050, now);

    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(this.sirenTargetGain, now + 0.35);

    lfo.connect(lfoDepth);
    lfoDepth.connect(osc.frequency);
    osc.connect(filter);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    osc.start(now);
    lfo.start(now);

    this.sirenOsc = osc;
    this.sirenLfo = lfo;
    this.sirenGain = masterGain;
    this.sirenRunning = true;
  }

  public stopSiren(): void {
    if (!this.sirenRunning) return;
    const ctx = this.ctx;
    const osc = this.sirenOsc;
    const lfo = this.sirenLfo;
    const gain = this.sirenGain;

    this.sirenRunning = false;
    this.sirenOsc = null;
    this.sirenLfo = null;
    this.sirenGain = null;

    if (ctx && gain && osc && lfo) {
      const now = ctx.currentTime;
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0.0001, now, 0.08);
        osc.stop(now + 0.25);
        lfo.stop(now + 0.25);
      } catch {
        // ignore if already stopped
      }
    }
  }
}

export const soundEngine = new SoundEngine();
