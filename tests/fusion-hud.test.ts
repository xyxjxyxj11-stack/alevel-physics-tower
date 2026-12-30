import { describe, expect, it } from 'vitest';
import { newFusion } from '../src/core/fusion.js';
import { makeTeam, type PartySize } from '../src/core/team.js';
import { partySeatLayout } from '../src/ui/arena.js';
import { fusionReadout, visibleFusion } from '../src/ui/fusion-hud.js';

function party(size: PartySize = 4, online = true) {
  return makeTeam({
    unitId: 'U1+U4+U5',
    seed: 'fusion-hud',
    rank: 'study',
    simultaneous: true,
    size,
    fusion: online && size === 4,
  });
}

describe('Four-player fusion HUD', () => {
  it('keeps the seat badges clear of both enemy targets and HP bars', () => {
    for (const count of [2, 3, 4]) {
      const base = 245;
      const layout = partySeatLayout(count, true, base);
      const right = 10 + count * layout.step - 3;
      expect(right + 1).toBeLessThan(215 - 131 / 2); // include the seat pulse outline
      expect(right).toBeLessThan(215 - 106 / 2);
      expect(layout.y + layout.height).toBeLessThanOrEqual(base + 26);
      expect(layout.stacked).toBe(count === 4);
      expect(partySeatLayout(count, false, base)).toEqual({
        step: 232 / count,
        y: base + 2,
        height: 22,
        stacked: false,
      });
    }
  });
  it('never adds a readout in solo, smaller groups or ordinary hotseat games', () => {
    expect(visibleFusion()).toBeUndefined();
    expect(visibleFusion(party(4, false))).toBeUndefined();
    for (const n of [2, 3] as const) {
      const t = party(n);
      t.fusion = { ...newFusion(), phase: 'active', multiplier: 6 };
      expect(visibleFusion(t)).toBeUndefined();
    }
  });

  it('reveals personal progress first and counts only complete streaks as stars', () => {
    const t = party(),
      f = t.fusion!;
    expect(visibleFusion(t)).toBeUndefined();
    f.streaks = [1, 4, 3, 2];
    expect(visibleFusion(t)).toBe(f);
    expect(fusionReadout(f, 0)).toBeUndefined();
    f.streaks = [5, 4, 5, 0];
    f.roundCorrect = [true, true, true, false];
    expect(fusionReadout(f, 0)?.title).toContain('近3战');
    expect(fusionReadout(f, 0)?.status).toContain('2/4');
    f.roundCorrect.fill(false);
    expect(fusionReadout(f, 0)?.status).toContain('0/4');
    expect(fusionReadout(f, 0)?.hint).toContain('本轮独立答对 1 道新题');
    expect(fusionReadout(f, 1)?.hint).toBeUndefined();
    f.roundCorrect[2] = true;
    f.streaks[0] = 0;
    expect(fusionReadout(f, 0)?.compact).toContain('1/4');
    f.phase = 'armed';
    expect(fusionReadout(f, 0)?.status).toContain('等待合体');
  });

  it('counts locked submissions without revealing answers or showing zero seconds early', () => {
    const f = newFusion();
    f.phase = 'trial';
    f.locked = [true, false, true, false];
    expect(f.answers).toEqual([null, null, null, null]);
    const readout = fusionReadout(f, 0, 4101);
    expect(readout?.status).toContain('2/4 · 5 秒');
    expect(readout?.compact).toContain('2/4 · 5 秒');
    expect(fusionReadout(f, 0, 1)?.status).toContain('1 秒');
    expect(fusionReadout(f, 0, -1000)?.status).toContain('0 秒');
    expect(fusionReadout(f, 0)?.status).not.toContain('秒');
  });

  it.each([6, 12] as const)('tracks each seat’s ×%i strike until everyone is spent', (n) => {
    const t = party(),
      f = t.fusion!;
    f.phase = 'active';
    f.multiplier = n;
    f.used = [true, false, true, false];
    expect(fusionReadout(f, 0)?.title).toContain('×' + n);
    expect(fusionReadout(f, 0)?.status).toContain('已用');
    expect(fusionReadout(f, 1)?.status).toContain('可用');
    expect(fusionReadout(f, 2)?.compact).toContain('×' + n + ' · 剩 2 人');
    f.used.fill(true);
    f.phase = 'spent';
    expect(visibleFusion(t)).toBeUndefined();
    expect(fusionReadout(f, 3)).toBeUndefined();
  });

  it('shows the local weapon only while that seat can still use it', () => {
    const f = newFusion();
    f.phase = 'trial';
    expect(fusionReadout(f, 0)?.weapon).toBeUndefined();
    f.phase = 'active';
    f.multiplier = 12;
    const weapons = ['三尖两刃戟', '定海金箍棒', '如意神剑', '火尖枪'];
    for (const [seat, weapon] of weapons.entries()) {
      expect(fusionReadout(f, seat)?.weapon).toBe(weapon);
      f.used[seat] = true;
      expect(fusionReadout(f, seat)?.weapon).toBeUndefined();
      expect(fusionReadout(f, seat)?.hint).toBeUndefined();
    }
  });
});
