class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        try {
          this.ctx = new Ctor();
        } catch {
          this.ctx = null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak = 0.08,
    delaySec = 0,
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore audio errors on restricted environments
    }
  }

  playTap(): void {
    this.tone(520, 0.045, 'triangle', 0.05);
  }

  playCard(): void {
    this.tone(330, 0.07, 'triangle', 0.07, 0);
    this.tone(495, 0.08, 'sine', 0.06, 0.04);
  }

  playCorrect(): void {
    this.tone(587.33, 0.1, 'sine', 0.09, 0);
    this.tone(880, 0.18, 'sine', 0.1, 0.08);
  }

  playWrong(): void {
    this.tone(240, 0.14, 'sawtooth', 0.05, 0);
    this.tone(190, 0.18, 'sawtooth', 0.05, 0.1);
  }

  // Short filtered noise for the edge of a hit. Generated once, independent
  // of both the game seed and Math.random used for room codes.
  private noise?: AudioBuffer;
  private rush(from: number, to: number, duration: number, peak: number, attack: number) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      if (!this.noise) {
        const b = ctx.createBuffer(1, Math.ceil(0.2 * ctx.sampleRate), ctx.sampleRate);
        const samples = b.getChannelData(0);
        let x = 4917;
        for (let i = 0; i < samples.length; i++) {
          x = (x * 16807) % 2147483647;
          samples[i] = x / 1073741824 - 1;
        }
        this.noise = b;
      }
      const s = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        volume = ctx.createGain(),
        now = ctx.currentTime;
      s.buffer = this.noise;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(from, now);
      filter.frequency.exponentialRampToValueAtTime(to, now + duration);
      volume.gain.setValueAtTime(0.0001, now);
      volume.gain.linearRampToValueAtTime(peak, now + attack);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      s.connect(filter);
      filter.connect(volume);
      volume.connect(ctx.destination);
      s.start(now);
      s.stop(now + duration);
    } catch {
      /* Audio can be disabled in embedded browsers. */
    }
  }
  playSwing(charged: boolean) {
    this.rush(475, charged ? 4900 : 2500, 0.135, charged ? 0.17 : 0.115, 0.075);
  }
  private sweep(from: number, to: number, duration: number, peak: number, type: OscillatorType) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    try {
      const t = ctx.currentTime,
        osc = ctx.createOscillator(),
        gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + duration);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + duration);
    } catch {
      /* Restricted Web Audio environment. */
    }
  }
  playImpact(weight: number, blocked: boolean, ongoing: boolean, unit: number) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    if (ongoing) {
      this.tone(285, 0.1, 'triangle', 0.045);
      return;
    }
    if (blocked) {
      this.rush(6900, 1400, 0.115, 0.24, 0.002);
      this.tone(1194, 0.17, 'sine', 0.072);
      this.tone(1812, 0.12, 'sine', 0.03);
      this.tone(397, 0.15, 'triangle', 0.065);
      return;
    }
    this.rush(3700, 240, 0.14, 0.39 * weight, 0.003);
    if (weight >= 1) {
      this.sweep(112, 39, 0.43, 0.175, 'sine');
      this.rush(945, 123, 0.193, 0.28, 0.019);
    }
    if (unit === 1) this.sweep(1770, 176, 0.155, 0.041 * weight, 'sawtooth');
    if (unit === 2) this.sweep(489, 110, 0.28, 0.072 * weight, 'sine');
    try {
      const now = ctx.currentTime,
        osc = ctx.createOscillator(),
        gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(315, now);
      osc.frequency.exponentialRampToValueAtTime(104, now + 0.029);
      osc.frequency.exponentialRampToValueAtTime(49, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24 * weight, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.045 * weight, now + 0.089);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.235);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    } catch {
      /* Visual contact still works without Web Audio. */
    }
  }
  playShieldBreak(): void {
    this.sweep(188, 50, 0.31, 0.2, 'triangle');
    this.rush(7700, 900, 0.19, 0.32, 0.002);

    this.tone(523.25, 0.09, 'triangle', 0.09, 0);
    this.tone(659.25, 0.09, 'triangle', 0.09, 0.07);
    this.tone(1046.5, 0.22, 'sine', 0.11, 0.14);
  }

  playVictory(): void {
    this.tone(523.25, 0.12, 'sine', 0.09, 0);
    this.tone(659.25, 0.12, 'sine', 0.09, 0.1);
    this.tone(783.99, 0.12, 'sine', 0.09, 0.2);
    this.tone(1046.5, 0.3, 'sine', 0.11, 0.3);
  }
}

export const sound = new SoundEngine();
