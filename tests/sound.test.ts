import { afterEach, describe, expect, it, vi } from 'vitest';

// Record source scheduling without requiring a sound device in CI.
async function audio() {
  vi.resetModules();
  const { sound } = await import('../src/platform/sound.js');
  const parameter = {
    setValueAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  };
  function mockSource() {
    return {
      start: vi.fn(),
      stop: vi.fn(),
      disconnect: vi.fn(),
      connect() {},
      onended: null as (() => void) | null,
      frequency: parameter,
    };
  }
  const sources: ReturnType<typeof mockSource>[] = [];
  function source() {
    const node = mockSource();
    sources.push(node);
    return node;
  }
  const ctx = {
    currentTime: 0,
    sampleRate: 48000,
    state: 'running',
    resume: vi.fn(async () => {}),
    createBuffer: vi.fn(() => ({ getChannelData: () => new Float32Array(9600) })),
    createOscillator: source,
    createBufferSource: source,
    createBiquadFilter: () => ({ frequency: parameter, connect() {} }),
    createGain: () => ({ gain: parameter, connect() {} }),
  };
  const tab = Object.assign(new EventTarget(), {
    navigator: { userActivation: { hasBeenActive: true } },
    document: Object.assign(new EventTarget(), { hidden: false, hasFocus: () => true }),
    AudioContext: vi.fn(function () {
      return ctx;
    }),
  });
  vi.stubGlobal('window', tab);
  return { sound, ctx, tab, sources };
}

afterEach(() => vi.unstubAllGlobals());

describe('Card sound playback', () => {
  it('does not allocate audio before interaction, in a hidden tab, or while muted', async () => {
    const { sound, tab } = await audio();
    tab.navigator.userActivation.hasBeenActive = false;
    sound.playImpact(1, false, false, 1, 'arc');
    tab.navigator.userActivation.hasBeenActive = true;
    tab.document.hidden = true;
    sound.playBurn();
    tab.document.hidden = false;
    sound.muted = true;
    sound.playSwing(true, 'blade');
    expect(tab.AudioContext).not.toHaveBeenCalled();
    sound.muted = false;
    sound.playTap();
    expect(tab.AudioContext).toHaveBeenCalledTimes(1);
  });

  it('drops locked effects instead of replaying them together on resume', async () => {
    const { sound, ctx, sources } = await audio();
    ctx.state = 'suspended';
    sound.playBurn();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    expect(sources).toHaveLength(0);
    ctx.state = 'running';
    sound.playTap();
    expect(sources).toHaveLength(1);
  });

  it('cancels delayed embers on mute or focus loss and plays fresh effects on return', async () => {
    const { sound, tab, sources } = await audio();
    for (const stop of [
      () => (sound.muted = true),
      () => tab.dispatchEvent(new Event('blur')),
      () => tab.dispatchEvent(new Event('pagehide')),
      () => tab.document.dispatchEvent(new Event('visibilitychange')),
    ]) {
      sound.muted = false;
      sound.playBurn();
      expect(sources.some((s) => s.start.mock.calls[0]![0] > 0.1)).toBe(true);
      stop();
      for (const s of sources.splice(0)) {
        expect(s.disconnect).toHaveBeenCalledOnce();
        expect(s.stop).toHaveBeenLastCalledWith();
      }
    }
  });

  it('folds duplicate impacts, keeps reduced-motion hits, and reuses one noise buffer', async () => {
    const { sound, ctx, sources } = await audio();
    const hit = () => sound.playImpact(0.75, false, false, 1, 'arc');
    hit();
    const first = sources.length;
    expect(first).toBeGreaterThan(0);
    for (let i = 0; i < 8; i++) hit();
    expect(sources).toHaveLength(first);
    ctx.currentTime += 0.0264;
    hit();
    expect(sources).toHaveLength(first * 2);
    sound.playBurn();
    expect(ctx.createBuffer).toHaveBeenCalledOnce();
    for (const s of sources) s.onended?.();
    sound.muted = true;
    expect(sources.some((s) => s.disconnect.mock.calls.length)).toBe(false);
  });

  it('keeps turns playable when Web Audio is unavailable or denied', async () => {
    const { sound, tab, sources } = await audio();
    tab.AudioContext.mockImplementation(() => {
      throw Error('audio disabled');
    });
    expect(() => sound.playSwing(true, 'blade')).not.toThrow();
    vi.stubGlobal('window', {});
    expect(() => sound.playCard('draw')).not.toThrow();
    expect(sources).toHaveLength(0);
  });
});

describe('Four-player fusion cues', () => {
  it('gives each weapon a distinct hit, a heavier boss tail and a 12× echo', async () => {
    const { sound, ctx, sources, tab } = await audio();
    let reducedMotion = false;
    Object.assign(tab, { matchMedia: () => ({ matches: reducedMotion }) });
    const hit = (seat: number, power: 6 | 12, boss: boolean, reduced = false) => {
      reducedMotion = reduced;
      ctx.currentTime += 1;
      sound.playFusionImpact(seat, power, boss);
      return sources.splice(0).map((s) => {
        s.onended?.();
        return [
          s.start.mock.calls[0]![0] - ctx.currentTime,
          s.stop.mock.calls[0]![0] - ctx.currentTime,
        ] as const;
      });
    };
    const patterns = new Set<string>();
    for (let seat = 0; seat < 4; seat++) {
      const base = hit(seat, 6, false);
      const boss = hit(seat, 6, true);
      const perfect = hit(seat, 12, true);
      expect(base.some(([t]) => t === 0)).toBe(true);
      expect(boss[0]![1]).toBeGreaterThan(base[0]![1]);
      expect(perfect).toHaveLength(boss.length + 1);
      expect(perfect.length).toBeLessThanOrEqual(5);
      expect(perfect.some(([t]) => t > 0.1)).toBe(true);
      patterns.add(base.map(([, end]) => end.toFixed(3)).join(','));
      const reduced = hit(seat, 12, true, true);
      expect(reduced.length).toBeLessThan(perfect.length);
      expect(Math.max(...reduced.map(([t]) => t))).toBeLessThan(
        Math.max(...perfect.map(([t]) => t)),
      );
    }
    expect(patterns.size).toBe(4);
    expect(ctx.createBuffer).toHaveBeenCalledOnce();
  });

  it('folds group hits per seat while allowing four simultaneous pilots and cancelling echoes', async () => {
    const { sound, ctx, sources, tab } = await audio();
    sound.playFusionImpact(-1, 12, true);
    sound.playFusionImpact(4, 6, false);
    expect(tab.AudioContext).not.toHaveBeenCalled();
    const volley = () => {
      for (let seat = 0; seat < 4; seat++) sound.playFusionImpact(seat, 12, true);
    };
    volley();
    const initial = sources.length;
    ctx.currentTime += 0.055;
    volley();
    expect(sources).toHaveLength(initial);
    tab.dispatchEvent(new Event('blur'));
    sources.splice(0);
    sound.playFusionBurst(12);
    for (let seat = 0; seat < 4; seat++) {
      const count = sources.length;
      sound.playFusionImpact(seat, 12, true);
      expect(sources.length).toBeGreaterThan(count);
    }
    expect(sources.length).toBeLessThanOrEqual(24);
    const count = sources.length;
    tab.dispatchEvent(new Event('pagehide'));
    expect(sources.every((node) => node.disconnect.mock.calls.length === 1)).toBe(true);
    sound.muted = true;
    volley();
    expect(sources).toHaveLength(count);
  });

  it('plays a single lock and a timed burst, with a second strike only for 12×', async () => {
    const { sound, ctx, sources } = await audio();
    sound.playFusionLock();
    const count = sources.length;
    expect(count).toBeGreaterThan(0);
    ctx.currentTime = 0.08;
    sound.playFusionLock();
    expect(sources).toHaveLength(count);
    for (const multiplier of [6, 12] as const) {
      for (const source of sources.splice(0)) source.onended?.();
      ctx.currentTime += 5;
      sound.playFusionBurst(multiplier);
      const starts = sources.map((s) => s.start.mock.calls[0]![0] - ctx.currentTime);
      expect(starts.length).toBeLessThanOrEqual(8);
      expect(starts.some((t) => t === 0)).toBe(true);
      expect(starts.some((t) => Math.abs(t - 0.28) < 0.001)).toBe(true);
      expect(starts.some((t) => Math.abs(t - 0.38) < 0.001)).toBe(multiplier === 12);
      ctx.currentTime += 0.1;
      sound.playFusionBurst(multiplier);
      expect(sources).toHaveLength(starts.length);
    }
    expect(ctx.createBuffer).toHaveBeenCalledOnce();
  });

  it('shares the combat voice limit and cancels the pending explosion on mute', async () => {
    const { sound, ctx, sources } = await audio();
    for (let i = 0; i < 4; i++) {
      ctx.currentTime += 0.0264;
      sound.playImpact(1, false, false, 1, 'arc');
    }
    sound.playFusionBurst(12);
    const playing = sources.filter((s) => s.start.mock.calls.length);
    expect(playing).toHaveLength(24);
    expect(playing.some((s) => s.start.mock.calls[0]![0] > ctx.currentTime + 0.27)).toBe(true);
    sound.muted = true;
    for (const source of playing) {
      expect(source.disconnect).toHaveBeenCalledOnce();
      expect(source.stop).toHaveBeenLastCalledWith();
    }
    const count = sources.length;
    sound.playFusionLock();
    expect(sources).toHaveLength(count);
  });

  it('supports prefixed Web Audio and silently skips runtimes without a window', async () => {
    const { sound, tab, sources } = await audio();
    vi.stubGlobal('window', undefined);
    sound.playFusionLock();
    sound.playFusionBurst(12);
    expect(sources).toHaveLength(0);
    vi.stubGlobal('window', { webkitAudioContext: tab.AudioContext });
    sound.playFusionBurst(6);
    expect(tab.AudioContext).toHaveBeenCalledOnce();
    expect(sources.length).toBeGreaterThan(0);
  });
});
