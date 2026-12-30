import { afterEach, describe, expect, it, vi } from 'vitest';
import { endPlayerTurn, playCard, resolveBattleQuiz } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { createCircuitPractice } from '../src/core/practice.js';
import { withRunRng } from '../src/core/run-engine.js';
import type { RunState } from '../src/core/types.js';
import * as art from '../src/ui/card-departure.js';
import { CardFlames } from '../src/ui/card-flames.js';
import type { Paint } from '../src/ui/paint.js';

function cast(r: RunState, uid: string, charge = false) {
  return withRunRng(r, (rng) =>
    playCard(r, uid, charge, undefined, getCatalogForUnit(r.unitId), rng),
  );
}

function visible(fx: CardFlames) {
  const draw = vi.spyOn(art, 'drawDeparture').mockImplementation(() => {});
  fx.draw({} as Paint);
  return draw.mock.calls.map(([, d]) => [d.def.id, d.slot, d.burn]);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('card departures', () => {
  it('keeps a discarded trigger and its two exhausted copies distinct, without changing the run', () => {
    const r = createCircuitPractice('U1');
    const uid = r.battle!.hand[0]!.uid;
    const control = structuredClone(r);
    const fx = new CardFlames();
    fx.watch(r, 0, uid);
    for (const run of [control, r]) expect(cast(run, uid).error).toBeUndefined();
    expect(fx.play(uid)).toBe(2);
    expect(fx.play(uid)).toBe(0);
    expect(visible(fx)).toEqual([
      ['mx_trim', 0, false],
      ['card_vector_strike', 3, true],
      ['card_vector_strike', 4, true],
    ]);
    fx.update(0.28);
    expect(fx.count).toBe(2);
    fx.update(0.35);
    expect(fx.active).toBe(false);
    expect(r).toEqual(control);
  });

  it('burns both a self-exhausting card and its target once, even after leaving battle', () => {
    const r = createCircuitPractice('U1');
    const card = r.battle!.hand[2]!;
    card.defId = 'mx_spring';
    const fx = new CardFlames();
    fx.watch(r);
    expect(cast(r, card.uid).error).toBeUndefined();
    r.battle = null;
    expect(fx.play(card.uid)).toBe(2);
    expect(visible(fx)).toEqual([
      ['card_vector_strike', 3, true],
      ['mx_spring', 2, true],
    ]);
  });

  it('uses miniatures for off-page and pile purges on a replacement board', () => {
    const r = createCircuitPractice('U1');
    const b = r.battle!;
    const uid = b.hand[0]!.uid;
    b.hand[0]!.upgraded = true;
    b.discardPile.push(b.hand.pop()!);
    b.hand.unshift(
      ...Array.from({ length: 5 }, (_, i) => ({ ...b.hand[i ? 1 : 3]!, uid: 'old' + i })),
    );
    const fx = new CardFlames();
    fx.watch(r, 1, uid);
    const replay = structuredClone(r);
    expect(cast(replay, uid).error).toBeUndefined();
    expect(fx.play(uid, replay.battle)).toBe(3);
    expect(visible(fx)).toEqual([
      ['mx_trim', 0, false],
      ['card_vector_strike', -1, true],
      ['card_vector_strike', 3, true],
      ['card_vector_strike', -2, true],
    ]);
  });

  it('waits for quiz resolution, including a wrong answer, then consumes the pending power', () => {
    const r = createCircuitPractice('U1');
    const b = r.battle!;
    const card = b.hand[1]!;
    card.defId = 'card_inertia_law';
    const fx = new CardFlames();
    fx.watch(r);
    expect(cast(r, card.uid, true).startedQuiz).toBe(true);
    expect(fx.play(card.uid)).toBe(0);
    expect(fx.active).toBe(false);
    fx.watch(r);
    const answer = { kind: b.pendingQuiz!.question.kind, timedOut: true };
    withRunRng(r, (rng) => resolveBattleQuiz(r, answer, getCatalogForUnit(r.unitId), rng));
    expect(fx.active).toBe(false);
    expect(fx.play()).toBe(1);
    expect(visible(fx)).toEqual([['card_inertia_law', 1, true]]);
  });

  it('ignores rejected actions, turn-end discards and an abandoned watch', () => {
    const r = createCircuitPractice('U1');
    const b = r.battle!;
    const uid = b.hand[0]!.uid;
    const fx = new CardFlames();
    b.energy = 0;
    fx.watch(r);
    expect(cast(r, uid).error).toBeTruthy();
    expect(fx.play(uid)).toBe(0);
    fx.watch(r);
    withRunRng(r, (rng) => endPlayerTurn(r, getCatalogForUnit(r.unitId), rng));
    expect(fx.play(uid)).toBe(0);
    fx.watch(r);
    fx.clearAll();
    expect(fx.play(uid)).toBe(0);
    expect(fx.active).toBe(false);
  });

  it('expires a reduced-motion burst without a stagger', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const r = createCircuitPractice('U1');
    const fx = new CardFlames();
    const uid = r.battle!.hand[0]!.uid;
    fx.watch(r);
    expect(cast(r, uid).error).toBeUndefined();
    expect(fx.play(uid)).toBe(2);
    expect(fx.count).toBe(3);
    fx.update(0.17);
    expect(fx.active).toBe(false);
  });

  it('limits overlapping departures and clears them on navigation', () => {
    const r = createCircuitPractice('U1');
    const b = r.battle!;
    const fx = new CardFlames();
    b.hand = Array.from({ length: 10 }, (_, i) => ({
      uid: 'pow' + i,
      defId: 'card_inertia_law',
      upgraded: false,
    }));
    b.energy = 12;
    for (const card of b.hand.slice()) {
      fx.watch(r);
      expect(cast(r, card.uid).error).toBeUndefined();
      expect(fx.play(card.uid)).toBe(1);
    }
    expect(fx.count).toBe(8);
    fx.clearAll();
    expect(fx.active).toBe(false);
  });
});
