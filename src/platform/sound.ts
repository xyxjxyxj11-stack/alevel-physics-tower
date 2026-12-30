import type { SpellStyle } from '../ui/spell-profile.js';

const VOICE_LIMIT = 24;

class SoundEngine {
  private ctx?: AudioContext;
  private noise?: AudioBuffer;
  private disabled = false;
  private active = new Set<AudioScheduledSourceNode>();
  private last = new Map<string, number>();

  get muted() {
    return this.disabled;
  }
  set muted(value: boolean) {
    this.disabled = value;
    if (value) this.silence();
  }

  // Cancel delayed layers as well as currently audible ones. Do not leave
  // listeners behind when a live update replaces an idle game at the menu.
  private silence = () => {
    for (const source of this.active) {
      source.onended = null;
      try {
        source.disconnect();
        source.stop();
      } catch {
        // A source may already have ended on the audio thread.
      }
    }
    this.active.clear();
    this.last.clear();
    this.detach();
  };

  private detach() {
    if (typeof window === 'undefined') return;
    window.removeEventListener?.('blur', this.silence);
    window.removeEventListener?.('pagehide', this.silence);
    window.document?.removeEventListener?.('visibilitychange', this.silence);
  }

  private cue(name: string, play: (ctx: AudioContext, interval: number) => void, minGap = 0.012) {
    if (
      this.muted ||
      typeof window === 'undefined' ||
      window.document?.hidden ||
      window.document?.hasFocus?.() === false ||
      window.navigator?.userActivation?.hasBeenActive === false
    )
      return;
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        if (this.ctx) this.silence();
        this.ctx = new Ctor();
        this.noise = undefined;
        this.ctx.onstatechange = () => {
          if (this.ctx?.state !== 'running') this.silence();
        };
      }
      const ctx = this.ctx;
      if (ctx.state !== 'running') {
        // A blocked browser can hold resume() indefinitely. Never queue
        // impacts that would all play together at the next user gesture.
        void ctx.resume().catch(() => {});
        return;
      }
      const now = ctx.currentTime;
      const interval = now - (this.last.get(name) ?? -Infinity);
      // Frames can span several targets. Fold simultaneous copies into one
      // sound, retaining even the 26 ms spacing in reduced motion.
      if (interval < minGap || this.active.size >= VOICE_LIMIT) return;
      this.last.set(name, now);
      play(ctx, interval);
    } catch {
      // Audio is optional in embedded browsers and must never abort a turn.
    }
  }

  private start(source: AudioScheduledSourceNode, at: number, duration: number) {
    if (this.active.size >= VOICE_LIMIT) return;
    source.start(at);
    source.stop(at + duration);
    if (!this.active.size) {
      window.addEventListener?.('blur', this.silence);
      window.addEventListener?.('pagehide', this.silence);
      window.document?.addEventListener?.('visibilitychange', this.silence);
    }
    this.active.add(source);
    source.onended = () => {
      this.active.delete(source);
      if (!this.active.size) this.detach();
    };
  }

  private tone(
    ctx: AudioContext,
    freq: number,
    duration: number,
    type: OscillatorType,
    peak: number,
    delay = 0,
  ) {
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    this.start(osc, at, duration + 0.02);
  }

  // One short deterministic noise buffer, independent of game and room RNG.
  private rush(
    ctx: AudioContext,
    from: number,
    to: number,
    duration: number,
    peak: number,
    attack: number,
    delay = 0,
    sustain = 0,
  ) {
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
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const at = ctx.currentTime + delay;
    source.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + duration);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    if (sustain) gain.gain.linearRampToValueAtTime(peak * 0.6, at + attack + sustain);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    this.start(source, at, duration);
  }

  private sweep(
    ctx: AudioContext,
    from: number,
    to: number,
    duration: number,
    peak: number,
    type: OscillatorType,
    attack = 0.009,
    delay = 0,
  ) {
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + duration);
    gain.gain.setValueAtTime(0.001, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    this.start(osc, at, duration);
  }

  playTap() {
    this.cue('tap', (ctx) => this.tone(ctx, 520, 0.045, 'triangle', 0.05));
  }

  playCard(style?: SpellStyle) {
    this.cue('card', (ctx) => {
      switch (style) {
        case 'shield':
          this.sweep(ctx, 306, 172, 0.15, 0.085, 'triangle');
          this.tone(ctx, 1265, 0.16, 'sine', 0.035);
          return;
        case 'draw':
          this.rush(ctx, 900, 4400, 0.09, 0.105, 0.028);
          this.rush(ctx, 3700, 1150, 0.085, 0.085, 0.01, 0.055);
          return;
        case 'field':
          this.rush(ctx, 1600, 400, 0.19, 0.09, 0.06);
          this.sweep(ctx, 466, 330, 0.2, 0.05, 'sine', 0.042);
          return;
        case 'charge':
          this.sweep(ctx, 320, 1120, 0.17, 0.056, 'triangle', 0.065);
          return;
      }
      this.tone(ctx, 330, 0.07, 'triangle', 0.07);
      this.tone(ctx, 495, 0.08, 'sine', 0.06, 0.04);
    });
  }

  playCorrect() {
    this.cue('correct', (ctx) => {
      this.tone(ctx, 587.33, 0.1, 'sine', 0.09);
      this.tone(ctx, 880, 0.18, 'sine', 0.1, 0.08);
    });
  }

  playWrong() {
    this.cue('wrong', (ctx) => {
      this.tone(ctx, 240, 0.14, 'sawtooth', 0.05);
      this.tone(ctx, 190, 0.18, 'sawtooth', 0.05, 0.1);
    });
  }

  playFusionLock() {
    this.cue(
      'fusion-lock',
      (ctx) => {
        // Two catches close, then the motor winds up under the quiz.
        this.sweep(ctx, 263, 87, 0.12, 0.123, 'triangle', 0.003);
        this.sweep(ctx, 169, 56, 0.32, 0.18, 'triangle', 0.005, 0.092);
        this.sweep(ctx, 128, 335, 0.359, 0.055, 'triangle', 0.254, 0.074);
        this.rush(ctx, 4700, 1320, 0.052, 0.21, 0.002, 0, 0.008);
        this.rush(ctx, 3200, 475, 0.116, 0.252, 0.002, 0.092, 0.024);
        this.tone(ctx, 1350, 0.11, 'sine', 0.049, 0.09);
        this.rush(ctx, 2840, 783, 0.074, 0.249, 0.002, 0.347, 0.015);
      },
      0.45,
    );
  }

  playFusionBurst(multiplier: 6 | 12) {
    this.cue(
      'fusion-burst',
      (ctx) => {
        // The four pilots meet 280 ms into the transformation. Queue the
        // impact first so the wind-up can be dropped on a busy audio graph.
        const hit = 0.28;
        const perfect = multiplier === 12;
        this.sweep(ctx, 129, 40, 0.43, 0.168, 'sine', 0.006, hit);
        this.sweep(ctx, perfect ? 694 : 416, 87, 0.215, 0.071, 'triangle', 0.002, hit);
        this.rush(ctx, perfect ? 5480 : 2850, 168, 0.195, 0.244, 0.003, hit, 0.078);
        this.sweep(ctx, 116, perfect ? 493 : 319, 0.266, 0.047, 'triangle', 0.216);
        this.rush(ctx, 620, 3650, 0.18, 0.139, 0.142, 0.08);
        if (perfect) {
          // A second, brighter discharge reads even on a small speaker.
          this.sweep(ctx, 213, 42, 0.39, 0.134, 'triangle', 0.004, hit + 0.1);
          this.sweep(ctx, 1471, 1220, 0.355, 0.041, 'sine', 0.015, hit + 0.1);
          this.rush(ctx, 6770, 434, 0.18, 0.229, 0.002, hit + 0.1, 0.046);
        } else {
          this.rush(ctx, 1340, 158, 0.196, 0.195, 0.032, hit + 0.075, 0.048);
        }
      },
      0.77,
    );
  }

  playFusionImpact(seat: number, power: 6 | 12, boss: boolean) {
    if (!Number.isInteger(seat) || seat < 0 || seat > 3) return;
    this.cue(
      'fusion-hit-' + seat,
      (ctx) => {
        // One strike per pilot, even on a group. Other pilots can hit on
        // the same frame, so lower overlapping hits and omit extra layers.
        const slots = VOICE_LIMIT - this.active.size;
        if (slots < 3) return;
        const crowded = ctx.currentTime - (this.last.get('fusion-hit') ?? -Infinity) < 0.1;
        this.last.set('fusion-hit', ctx.currentTime);
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
        const detail = !reduced && !crowded && slots >= 5;
        const gain = (crowded ? 0.38 : 1) * (reduced || this.active.size >= 5 ? 0.75 : 1);
        const echo = power === 12 && slots >= 4 ? (reduced ? 0.072 : 0.143) : 0;
        const heavy = seat === 1;
        this.sweep(
          ctx,
          (heavy ? 121 : 175) * (boss ? 0.78 : 1),
          boss ? 39 : 54,
          boss ? 0.58 : 0.435,
          (heavy ? 0.245 : 0.21) * gain,
          heavy ? 'sine' : 'triangle',
          0.004,
        );
        switch (seat) {
          case 0: // A broad cut and the metallic bite of the halberd.
            this.sweep(ctx, 837, 801, 0.338, 0.087 * gain, 'triangle', 0.003);
            this.rush(ctx, 5070, 337, 0.182, 0.267 * gain, 0.002, 0, 0.046);
            if (detail) this.tone(ctx, 2310, 0.257, 'sine', 0.056 * gain);
            if (echo) this.sweep(ctx, 826, 799, 0.282, 0.059 * gain, 'triangle', 0.003, echo);
            break;
          case 1: // A massive staff lands, then the shaft flexes.
            this.sweep(ctx, 385, 57, 0.236, 0.139 * gain, 'triangle', 0.002);
            this.rush(ctx, 1140, 105, 0.197, 0.327 * gain, 0.006, 0, 0.104);
            if (detail) this.rush(ctx, 1650, 279, 0.185, 0.191 * gain, 0.026, 0.062, 0.038);
            if (echo) this.sweep(ctx, 184, 68, 0.359, 0.148 * gain, 'triangle', 0.005, echo);
            break;
          case 2: // The sword array rings in staggered, overlapping partials.
            this.sweep(ctx, 1525, 1494, 0.49, 0.091 * gain, 'sine', 0.004);
            this.rush(ctx, 7350, 1960, 0.174, 0.209 * gain, 0.002, 0, 0.035);
            if (detail) this.tone(ctx, 2289, 0.357, 'sine', 0.071 * gain, 0.051);
            if (echo) this.tone(ctx, 1511, 0.415, 'sine', 0.062 * gain, echo);
            break;
          case 3: // Spear point, whirling tassel, then the lotus flame opens.
            this.sweep(ctx, 1385, 934, 0.154, 0.079 * gain, 'sine', 0.005);
            this.rush(ctx, 2440, 212, 0.198, 0.342 * gain, 0.028, 0.062, 0.113);
            if (detail) this.rush(ctx, 620, 5070, 0.153, 0.226 * gain, 0.053, 0, 0.028);
            if (echo) this.rush(ctx, 3010, 161, 0.19, 0.219 * gain, 0.014, echo + 0.061, 0.064);
        }
      },
      0.22,
    );
  }

  playBurn() {
    // One ignition per batch, with two quieter sparks as the cards curl.
    this.cue('burn', (ctx) => {
      this.rush(ctx, 3500, 580, 0.19, 0.116, 0.04, 0, 0.071);
      this.rush(ctx, 820, 2600, 0.19, 0.102, 0.068, 0.104, 0.057);
      this.rush(ctx, 5100, 1700, 0.032, 0.11, 0.002, 0.173);
      this.rush(ctx, 3900, 1350, 0.042, 0.08, 0.002, 0.265);
    });
  }

  playSwing(charged: boolean, style?: SpellStyle) {
    this.cue('swing', (ctx) => {
      if (style === 'blade') {
        this.rush(ctx, 2400, 7300, 0.178, charged ? 0.16 : 0.134, 0.047, 0, 0.066);
        this.rush(ctx, 760, 4440, 0.136, 0.145, 0.082, 0.048);
        this.sweep(ctx, 1740, 1910, 0.2, 0.027, 'sine', 0.092);
        this.tone(ctx, 2610, 0.125, 'sine', 0.018, 0.072);
      } else if (style === 'arc') {
        this.rush(ctx, 1450, 7800, 0.095, 0.11, 0.056);
        this.sweep(ctx, 390, 1800, 0.094, charged ? 0.038 : 0.027, 'triangle', 0.06);
      } else {
        this.rush(ctx, 475, charged ? 4900 : 2500, 0.135, charged ? 0.17 : 0.115, 0.075);
      }
    });
  }

  playImpact(weight: number, blocked: boolean, ongoing: boolean, unit: number, style?: SpellStyle) {
    this.cue('impact', (ctx, interval) => {
      if (ongoing) {
        this.tone(ctx, 285, 0.1, 'triangle', 0.045);
        return;
      }
      if (blocked) {
        this.rush(ctx, 6900, 1400, 0.115, 0.24, 0.002);
        this.tone(ctx, 1194, 0.17, 'sine', 0.072);
        this.tone(ctx, 1812, 0.12, 'sine', 0.03);
        this.tone(ctx, 397, 0.15, 'triangle', 0.065);
        return;
      }

      // Leave headroom for the tail of the previous target in an area hit.
      const power = Math.min(1.35, weight) * (interval < 0.08 ? 0.68 : 1);
      if (style === 'arc') {
        this.rush(ctx, 7100, 480, 0.098, 0.25 * power, 0.001);
        this.rush(ctx, 5200, 1230, 0.052, 0.175 * power, 0.001, 0.042);
        this.rush(ctx, 6600, 2130, 0.037, 0.125 * power, 0.001, 0.083);
        this.sweep(ctx, 1900, 95, 0.116, 0.052 * power, 'sawtooth', 0.002);
        this.sweep(ctx, 196, 48, 0.16, 0.095 * power, 'sine', 0.004);
        return;
      }
      if (style === 'blade') {
        this.rush(ctx, 5800, 370, 0.17, 0.31 * power, 0.002);
        this.sweep(ctx, 1480, 1210, 0.24, 0.059 * power, 'sine', 0.003);
        this.sweep(ctx, 172, 67, 0.21, 0.155 * power, 'triangle', 0.004);
        return;
      }
      if (style === 'nova') {
        this.rush(ctx, 1500, 180, 0.19, 0.31 * power, 0.008);
        this.sweep(ctx, 150, 44, 0.36, 0.2 * power, 'sine');
        this.sweep(ctx, 465, 108, 0.24, 0.066 * power, 'triangle');
        return;
      }
      this.rush(ctx, 3700, 240, 0.14, 0.34 * power, 0.003);
      if (power >= 1) {
        this.sweep(ctx, 112, 39, 0.43, 0.175, 'sine');
        this.rush(ctx, 945, 123, 0.193, 0.28, 0.019);
      }
      if (!style && unit === 1) this.sweep(ctx, 1770, 176, 0.155, 0.041 * power, 'sawtooth');
      if (!style && unit === 2) this.sweep(ctx, 489, 110, 0.28, 0.072 * power, 'sine');
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(315, now);
      osc.frequency.exponentialRampToValueAtTime(104, now + 0.029);
      osc.frequency.exponentialRampToValueAtTime(49, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24 * power, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.045 * power, now + 0.089);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.235);
      osc.connect(gain);
      gain.connect(ctx.destination);
      this.start(osc, now, 0.24);
    });
  }

  playShieldBreak() {
    this.cue('break', (ctx) => {
      this.sweep(ctx, 188, 50, 0.31, 0.2, 'triangle');
      this.rush(ctx, 7700, 900, 0.19, 0.32, 0.002);
      this.tone(ctx, 523.25, 0.09, 'triangle', 0.09);
      this.tone(ctx, 659.25, 0.09, 'triangle', 0.09, 0.07);
      this.tone(ctx, 1046.5, 0.22, 'sine', 0.11, 0.14);
    });
  }

  playVictory() {
    this.cue('victory', (ctx) => {
      this.tone(ctx, 523.25, 0.12, 'sine', 0.09);
      this.tone(ctx, 659.25, 0.12, 'sine', 0.09, 0.1);
      this.tone(ctx, 783.99, 0.12, 'sine', 0.09, 0.2);
      this.tone(ctx, 1046.5, 0.3, 'sine', 0.11, 0.3);
    });
  }
}

export const sound = new SoundEngine();
