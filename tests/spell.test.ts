import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBattleState, playCard, resolveBattleQuiz } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { noteImpact } from '../src/core/impacts.js';
import { SeededRng } from '../src/core/prng.js';
import { createNewRun } from '../src/core/run-engine.js';
import { inferBaseUnitFromTopic } from '../src/core/types.js';
import { sound } from '../src/platform/sound.js';
import { spellProfile } from '../src/ui/spell-profile.js';
import { VfxManager } from '../src/ui/vfx.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const cat = getCatalogForUnit('U1+U4+U5');
function scene(defId: string, upgraded = false, pair = false) {
  const seedString = 'spell-cast';
  const rng = new SeededRng(seedString);
  const r = createNewRun({ unitId: 'U1+U4+U5', seedString, startedAtMs: 42 }, cat);
  r.phase = 'battle';
  r.floor = 15;
  r.relicIds = [];
  const enemy = cat.enemies.find((e) => e.tier === 'boss')!;
  const b = (r.battle = createBattleState(r, pair ? [enemy, enemy] : [enemy], cat, rng));
  for (const foe of b.enemies) foe.topicShield = undefined;
  b.hand = [{ uid: 'spell', defId, upgraded }];
  b.energy = 5;
  b.litCardUids = ['spell'];
  const fx = new VfxManager();
  const target = b.enemies.at(-1)!.uid;
  const cast = (answer?: boolean) => {
    if (answer === undefined) fx.watch(r);
    const action = playCard(r, 'spell', answer !== undefined, target, cat, rng);
    expect(action.error, defId).toBeUndefined();
    if (answer === undefined) fx.play({ type: 'play', uid: 'spell', target });
    else {
      const q = b.pendingQuiz!.question;
      fx.watch(r);
      const result = resolveBattleQuiz(
        r,
        !answer
          ? { kind: q.kind, timedOut: true }
          : q.kind === 'mcq'
            ? { kind: 'mcq', selectedIndex: q.correctIndex }
            : { kind: 'numeric', numericInput: q.numericAnswer, selectedUnit: q.correctUnit },
        cat,
        rng,
      );
      expect(result.correct, defId).toBe(answer);
      fx.play({ type: 'answer', correct: result.correct });
    }
    return fx.clip!;
  };
  return { r, b, rng, fx, target, cast };
}

describe('Card-specific combat presentation', () => {
  it('plays every base and upgraded card, with and without its charged bonus', () => {
    const styles = new Set<string>();
    for (const card of cat.cards)
      for (const up of [false, true])
        for (const charged of [false, true]) {
          const { r, b, fx, cast } = scene(card.id, up);
          const hp = b.enemies[0]!.hp;
          const clip = cast(charged ? true : undefined);
          expect(clip.spell, card.id).toMatchObject({ defId: card.id, upgraded: up, charged });
          const profile = clip.spell!;
          styles.add(profile.style);
          expect(clip.unit).toBe(['U1', 'U4', 'U5'].indexOf(inferBaseUnitFromTopic(card.topic)));
          const stats = up ? card.upgraded : card.base;
          const effects = [
            ...stats.baseEffects,
            ...(charged ? (stats.chargeBonusEffects ?? []) : []),
          ];
          if (effects.some((e) => e.type === 'discharge')) expect(profile.arc, card.id).toBe(true);
          if (card.category === 'defense') expect(profile.style, card.id).toBe('shield');
          if (card.category === 'power') expect(profile.style, card.id).toBe('charge');
          const damaging = ['impact', 'arc', 'nova', 'blade'].includes(profile.style);
          expect(clip.beats.length > 0, card.id).toBe(damaging);
          expect(clip.beats.reduce((n, h) => n + h.lost, 0)).toBe(hp - b.enemies[0]!.hp);
          if (damaging) expect(clip.beats[0]!.at).toBe(profile.at);
          const state = JSON.stringify(r);
          fx.update(0.15);
          fx.update(1);
          expect(fx.clip, card.id).toBeUndefined();
          expect(JSON.stringify(r)).toBe(state);
        }
    expect([...styles].sort()).toEqual([
      'arc',
      'blade',
      'charge',
      'draw',
      'field',
      'impact',
      'nova',
      'shield',
    ]);
  });
  it('keeps missed charges at base strength and expands charged blades without losing discharge', () => {
    const base = scene('u4_card_fleming_lh').cast(false);
    const charged = scene('u4_card_fleming_lh').cast(true);
    expect(base.spell).toMatchObject({ style: 'arc', charged: false, hold: 0 });
    expect(charged.spell).toMatchObject({ style: 'blade', charged: true, arc: true, hold: 0.065 });
    expect(spellProfile('card_impulse_strike', true).style).toBe('impact');
    expect(spellProfile('em_switch').unit).toBe(1);
    expect(spellProfile('st_mass').unit).toBe(2);
  });
  it('keeps status-only casts on the selected enemy and counts only real healing and draws', () => {
    for (const charged of [true, undefined]) {
      const { target, cast, b } = scene('u4_card_bubble_spiral', false, true);
      const clip = cast(charged);
      expect(clip).toMatchObject({ target, beats: [], spell: { style: 'field' } });
      expect(b.enemies[0]!.statuses.turbulence).toBe(0);
      expect(b.enemies[1]!.statuses.turbulence).toBeGreaterThan(0);
    }
    const ward = scene('u5_card_white_dwarf_core');
    ward.r.hp = ward.r.maxHp - 1;
    expect(ward.cast().healed).toBe(1);
    const draw = scene('mx_trim');
    expect(draw.cast().drawn).toBe(2);
  });
  it('freezes an answered cast before another player contributes shield or damage', () => {
    const { r, b, rng, fx, target } = scene('card_freebody_guard');
    playCard(r, 'spell', true, target, cat, rng);
    fx.watch(r);
    resolveBattleQuiz(r, { kind: b.pendingQuiz!.question.kind, timedOut: true }, cat, rng);
    const guard = b.playerBuffer;
    fx.freeze();
    b.playerBuffer += 17;
    b.victory = true;
    noteImpact(b, 'strike', target, 9);
    fx.play({ type: 'answer', correct: false });
    expect(fx.clip).toMatchObject({
      guard,
      finishing: false,
      beats: [],
      spell: { style: 'shield' },
    });
  });
  it('preserves the pre-impact HP without reviving a spent card on knockout', () => {
    const { b, cast } = scene('mx_spin');
    b.enemies[0]!.hp = 1;
    const clip = cast();
    expect(clip.finishing).toBe(true);
    expect(clip.run.battle!.enemies[0]!.hp).toBe(1);
    expect(clip.run.battle!.hand).toEqual(b.hand);
    expect(clip.run.battle!.hand.some((card) => card.uid === 'spell')).toBe(false);
  });
  it('fires one blade draw before both hits and never schedules a second windup', () => {
    const swing = vi.spyOn(sound, 'playSwing');
    const impact = vi.spyOn(sound, 'playImpact');
    const { fx, cast } = scene('mx_spin', false, true);
    const clip = cast();
    fx.update(0.157);
    expect(swing).not.toHaveBeenCalled();
    fx.update(0.01);
    expect(swing).toHaveBeenCalledWith(false, 'blade');
    expect(impact).not.toHaveBeenCalled();
    fx.update(0.22);
    expect(impact).toHaveBeenCalledTimes(1);
    fx.update(0.11);
    expect(impact).toHaveBeenCalledTimes(2);
    expect(swing).toHaveBeenCalledTimes(1);
    expect(clip.age).toBeCloseTo(0.497);
    expect(fx.finishing).toBe(false);
  });
  it('respects reduced motion and clears stale effects on a rejected or abandoned action', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const swing = vi.spyOn(sound, 'playSwing');
    const { r, fx, cast } = scene('mx_spin');
    const clip = cast();
    expect(clip.reduced).toBe(true);
    expect(clip.beats[0]!.at).toBeLessThan(0.2);
    expect(clip.life).toBeLessThan(0.54);
    fx.update(0.17);
    expect(swing).not.toHaveBeenCalled();
    fx.watch(r);
    fx.unwatch();
    fx.play({ type: 'pass' });
    expect(fx.clip).toBeUndefined();
  });

  it('settles an interrupted blade exactly once while the next shield is already playable', () => {
    const impact = vi.spyOn(sound, 'playImpact');
    const shield = vi.spyOn(sound, 'playCard');
    for (const reduced of [false, true])
      for (const ms of [100, 200, 350, 450]) {
        vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) });
        impact.mockClear();
        shield.mockClear();
        const { r, b, cast, fx, target, rng } = scene('card_elastic_limit_break', true);
        b.hand.push({ uid: 'guard', defId: 'card_freebody_guard', upgraded: false });
        const old = cast();
        fx.update(ms / 1000);
        fx.watch(r);
        playCard(r, 'guard', false, target, cat, rng);
        fx.play({ type: 'play', uid: 'guard' });
        const clip = fx.clip!;
        expect(clip.spell?.style).toBe('shield');
        expect(clip.beats).toHaveLength(0);
        expect(clip.guard).toBeGreaterThan(0);
        if (ms / 1000 < old.beats[0]!.at)
          expect(clip.carry).toMatchObject([
            { enemy: target, lost: old.beats[0]!.lost, style: 'blade' },
          ]);
        expect(impact).toHaveBeenCalledTimes(1);
        expect(shield).toHaveBeenCalledWith('shield');
        expect(fx.enemies(b.enemies)[0]!.hp).toBe(b.enemies[0]!.hp);
        fx.update(0.2);
        expect(clip.carry).toHaveLength(0);
        expect(impact).toHaveBeenCalledTimes(1);
      }
  });

  it('bounds rapid chains through a pass and forgets an unrelated fight with identical UIDs', () => {
    const impact = vi.spyOn(sound, 'playImpact');
    const { r, b, fx, target } = scene('card_impulse_strike');
    for (let i = 0; i < 8; i++) {
      fx.watch(r);
      noteImpact(b, 'strike', target, i + 1);
      fx.play({ type: 'play', uid: 'spell' });
      fx.update(0.012);
      expect(fx.clip!.carry.length).toBeLessThanOrEqual(4);
    }
    fx.watch(r);
    noteImpact(b, 'retaliation', target, 3);
    fx.play({ type: 'pass' });
    expect(fx.clip!.carry.map((c) => c.lost)).toEqual([5, 6, 7, 8]);
    expect(impact).toHaveBeenCalledTimes(8);
    const next = scene('card_freebody_guard');
    expect(next.target).toBe(target);
    fx.watch(next.r);
    fx.play({ type: 'play', uid: 'spell' });
    expect(fx.clip!.carry).toHaveLength(0);
    expect(impact).toHaveBeenCalledTimes(8);
    fx.clearAll();
    fx.update(1);
    expect(fx.clip).toBeUndefined();
  });
});
