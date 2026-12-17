import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBattleState, endPlayerTurn, playCard } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { beginImpacts, endImpacts, noteImpact } from '../src/core/impacts.js';
import { SeededRng } from '../src/core/prng.js';
import { createNewRun, withRunRng } from '../src/core/run-engine.js';
import { VfxManager } from '../src/ui/vfx.js';
import { sound } from '../src/platform/sound.js';

const cat = getCatalogForUnit('U1');
function fight() {
  const r = createNewRun({ unitId: 'U1', seedString: 'impact', startedAtMs: 42, rank: 'standard' }, cat);
  const def = cat.enemies.find((e) => e.id === 'enemy_friction_imp')!;
  r.phase = 'battle';
  r.battle = createBattleState(r, [def, def], cat, new SeededRng('impact'));
  r.battle.hand[0]!.defId = 'card_impulse_strike';
  return { r, b: r.battle, fx: new VfxManager(), uid: r.battle.hand[0]!.uid };
}
afterEach(() => vi.restoreAllMocks());

describe('Combat presentation', () => {
  it('keeps the run, damage, RNG and save identical with and without a renderer', () => {
    const { r, b, fx, uid } = fight();
    const other = structuredClone(r);
    fx.watch(r);
    expect(r).toEqual(other);
    for (const run of [r, other]) {
      withRunRng(run, (rng) => playCard(run, uid, false, b.enemies[1]!.uid, cat, rng));
    }
    fx.play({ type: 'play', uid });
    expect(fx.clip!.beats.map((h) => h.enemy)).toEqual([b.enemies[1]!.uid]);
    fx.update(0.23);
    expect(r).toEqual(other);
    fx.watch(r);
    for (const run of [r, other]) withRunRng(run, (rng) => endPlayerTurn(run, cat, rng));
    fx.play({ type: 'pass' });
    fx.update(2);
    expect(r).toEqual(other);
    expect(JSON.stringify(r)).toBe(JSON.stringify(other));
  });
  it('retains each player hit and only records the amount that actually left the target', () => {
    const { b, r, fx, uid } = fight();
    const enemy = b.enemies[0]!;
    enemy.hp = 2;
    enemy.buffer = 3;
    fx.watch(r);
    withRunRng(r, (rng) => playCard(r, uid, false, enemy.uid, cat, rng));
    fx.play({ type: 'play', uid });
    expect(fx.clip!.beats).toMatchObject([{ kind: 'strike', lost: 2, blocked: 3, lethal: true }]);
    expect(fx.finishing).toBe(false);
    expect(fx.enemies(b.enemies)[0]!.hp).toBe(2);
    fx.update(0.22);
    expect(fx.enemies(b.enemies)[0]!.hp).toBe(0);
  });
  it('merges a charged area effect by target, including non-adjacent bonus effects', () => {
    const { b, r, fx } = fight();
    const [first, second] = b.enemies.map((e) => e.uid);
    fx.watch(r);
    for (const [id, n] of [
      [first!, 4],
      [second!, 6],
      [first!, 7],
      [second!, 3],
    ] as const)
      noteImpact(b, 'strike', id, n);
    fx.play({ type: 'answer', correct: true });
    expect(fx.clip!.charged).toBe(true);
    expect(fx.clip!.beats).toMatchObject([
      { enemy: first, lost: 11 },
      { enemy: second, lost: 9 },
    ]);
  });
  it('plays sound exactly on contact even if a frame spans the hit and the next attack interrupts', () => {
    const { r, b, fx, uid } = fight();
    const voice = vi.spyOn(sound, 'playImpact');
    fx.watch(r);
    noteImpact(b, 'strike', b.enemies[0]!.uid, 7);
    fx.play({ type: 'play', uid });
    fx.update(fx.clip!.beats[0]!.at - 0.002);
    expect(voice).not.toHaveBeenCalled();
    fx.update(0.04);
    fx.update(0.02);
    expect(voice).toHaveBeenCalledTimes(1);
    fx.watch(r);
    noteImpact(b, 'retaliation', b.enemies[0]!.uid, 0, 4);
    fx.play({ type: 'pass' });
    fx.clearAll();
    fx.update(0.55);
    expect(voice).toHaveBeenCalledTimes(1);
  });
  it('distinguishes a failed charge, a block, a shield crack and a shield break', () => {
    const { r, b, fx } = fight();
    const impact = vi.spyOn(sound, 'playImpact');
    const shatter = vi.spyOn(sound, 'playShieldBreak');
    fx.watch(r);
    noteImpact(b, 'strike', 'a', 0, 3);
    fx.play({ type: 'answer', correct: false });
    expect(fx.clip!.charged).toBe(false);
    fx.update(0.3);
    expect(impact.mock.calls[0]![1]).toBe(true);
    for (const kind of ['crack', 'break'] as const) {
      fx.watch(r);
      noteImpact(b, kind, 'a', 5);
      fx.play({ type: 'answer', correct: true });
      fx.update(0.31);
      expect(shatter).toHaveBeenCalledTimes(kind === 'break' ? 1 : 0);
    }
  });
  it('does not leak events across independent battles, turn hand-offs or abandoned quizzes', () => {
    const { b, r, fx } = fight();
    const other = fight();
    const observed = beginImpacts(b);
    noteImpact(other.b, 'strike', 'other', 7);
    endImpacts(b);
    noteImpact(b, 'strike', 'late', 5);
    expect(observed).toHaveLength(0);
    fx.watch(r);
    fx.play({ type: 'pass' });
    expect(fx.clip).toBeUndefined();
    fx.watch(r);
    noteImpact(b, 'strike', 'old', 9);
    fx.clearAll();
    fx.play({ type: 'answer', correct: true });
    expect(fx.clip).toBeUndefined();
  });
});
