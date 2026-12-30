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
