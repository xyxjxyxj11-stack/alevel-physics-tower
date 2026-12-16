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

  private tone(freq: number, durationSec: number, type: OscillatorType, gainPeak = 0.08, delaySec = 0): void {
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

  playShieldBreak(): void {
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
