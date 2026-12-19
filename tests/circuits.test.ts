import { proveNormalLoop } from './route-proof.js';
import { describe, it, expect } from 'vitest';
import { getCatalogForUnit } from '../src/core/catalog.js';
import {
  createBattleState,
  playCard,
  resolveBattleQuiz,
  hasFixedCharge,
} from '../src/core/battle-engine.js';
import { drawCards, purge, linkCounters, resetCircuit } from '../src/core/circuits.js';
import { bossTactic } from '../src/core/difficulty.js';
import { createCircuitPractice } from '../src/core/practice.js';
import { engineIds, expansionCards, expansionRelics } from '../src/core/expansion.js';
import { createNewRun } from '../src/core/run-engine.js';
import { SeededRng } from '../src/core/prng.js';
import type { BattleState, CardInstance, RunState } from '../src/core/types.js';
const all = 'U1+U4+U5',
  cat = getCatalogForUnit(all);
const units = ['U1', 'U4', 'U5'] as const;
let n = 0;
function card(defId: string, upgraded = false): CardInstance {
  return { uid: 'test-' + ++n, defId, upgraded };
}
function battle(devices: string[] = []) {
  const r = createNewRun({ unitId: all, seedString: 'CHAIN' }, cat);
  const rng = new SeededRng(777);
  r.relicIds = devices.map((id) => 'loop_' + id);
  r.phase = 'battle';
  r.floor = 1;
  const b = (r.battle = createBattleState(r, [cat.enemies.find((e) => e.tier === 'normal')!], cat, rng));
  b.enemies[0]!.hp = b.enemies[0]!.maxHp = 9999;
  b.hand = [];
  b.discardPile = [];
  b.drawPile = [];
  return { r, b, rng };
}
function direct(r: RunState, id: string, rng: SeededRng) {
  const hand = r.battle!.hand;
  const selected = hand.find((c) => c.defId === id);
  expect(selected).toBeDefined();
  expect(playCard(r, selected!.uid, false, undefined, cat, rng).error).toBeUndefined();
}
const pool = (b: BattleState) =>
  [...b.hand, ...b.drawPile, ...b.discardPile, ...b.exhaustPile].map((c) => c.uid).sort();
describe('circuit cards, relics and retention', () => {
  it('includes 36 new cards and 18 distinct relics, every upgrade supports charge', () => {
    const cards = units.flatMap(expansionCards),
      relics = units.flatMap(expansionRelics);
    expect(new Set(cards.map((d) => d.id)).size).toBe(36);
    expect(new Set(relics.map((d) => d.id)).size).toBe(18);
    expect(new Set(cat.cards.map((d) => d.id)).size).toBe(132);
    expect(new Set(cat.relics.map((d) => d.id)).size).toBe(48);
    for (const d of cards) {
      expect(d.base.chargeBonusEffects?.length).toBeGreaterThan(0);
      expect(hasFixedCharge(card(d.id, true), d)).toBe(true);
      const { r, b, rng } = battle();
      const c = card(d.id, true);
      b.hand = [c, card('card_vector_strike'), card('card_vector_strike')];
      const before = pool(b);
      expect(playCard(r, c.uid, true, undefined, cat, rng).startedQuiz, d.name).toBe(true);
      const q = b.pendingQuiz!.question;
      const ans =
        q.kind === 'mcq'
          ? { kind: q.kind, selectedIndex: q.correctIndex }
          : { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit };
      expect(resolveBattleQuiz(r, ans, cat, rng).correct).toBe(true);
      expect(pool(b)).toEqual(before);
      expect(Number.isFinite(b.enemies[0]!.hp + b.energy + b.playerBuffer)).toBe(true);
    }
  });
  for (const u of units) {
    it(u + ' acquires the loop with real rewards, a first shop and a camp, and wins on standard', () => {
      // No hand, deck, opponent, room or reward edits in this case. Always choose a
      // normal combat over events, keep a small deck and answer the quizzes correctly.
      const { r, best, gained, bestPlays } = proveNormalLoop(u, 'SPIN-83');
      expect(r.phase).toBe('victory');
      expect(r.practice).toBeUndefined();
      expect(r.relicIds).toContain('loop_dynamo');
      expect(engineIds(u).every((id) => r.deck.some((c) => c.defId === id))).toBe(true);
      expect(r.stats.bossesDefeated).toBe(3);
      expect(r.stats.questionsCorrect).toBeGreaterThan(0);
      expect(best).toBeGreaterThanOrEqual(20);
      expect(gained).toBeGreaterThanOrEqual(best);
      expect(bestPlays).toBeGreaterThanOrEqual(20);
    });
    it(u + ' alternates direct and charged plays for 36 cards without an energy or charge cap', () => {
      const { r, b, rng } = battle(['dynamo', 'cadence']);
      const [strike, shield] = engineIds(u);
      b.hand = [card(strike!, true)];
      b.discardPile = [card(shield!, true)];
      const initial = b.energy;
      const uids = pool(b);
      for (let i = 1; i <= 36; i++) {
        const c = b.hand[0]!;
        expect(c.defId).toBe(i % 2 ? strike : shield);
        if (i % 2) direct(r, c.defId, rng);
        else {
          expect(playCard(r, c.uid, true, undefined, cat, rng).startedQuiz).toBe(true);
          expect(b.playsThisTurn).toBe(i - 1);
          expect(pool(b)).toEqual(uids);
          const q = b.pendingQuiz!.question;
          const answer =
            q.kind === 'mcq'
              ? { kind: q.kind, selectedIndex: q.correctIndex }
              : { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit };
          resolveBattleQuiz(r, answer, cat, rng);
        }
        expect(pool(b)).toEqual(uids);
        expect(b.circuit!.shuffles).toBe(i);
        expect(b.playsThisTurn).toBe(i);
        expect(b.energy).toBe(initial + Math.floor(i / 3));
      }
      expect(r.stats.chargeAttempts).toBe(18);
      expect(r.stats.bestChain).toBe(36);
      expect(b.circuit!.energyGained).toBe(48);
      expect(b.turn).toBe(1);
    });
    it(u + ' has a first-turn practice solution using ordinary direct plays', () => {
      const r = createCircuitPractice(u),
        b = r.battle!,
        rng = new SeededRng(r.rngState);
      const [attack, guard, trim] = engineIds(u);
      const original = pool(b);
      direct(r, trim!, rng);
      expect(b.exhaustPile).toHaveLength(2);
      for (let i = 0; i < 40 && !b.victory; i++) direct(r, i % 2 ? guard! : attack!, rng);
      expect(b.victory).toBe(true);
      expect(b.energy).toBeGreaterThan(3);
      expect(b.circuit!.shuffles).toBe(b.playsThisTurn - 1);
      expect(pool(b)).toEqual(original);
      expect(r.deck.map((c) => c.uid).sort()).toEqual(original);
    });
  }
  it('does not recycle the card currently resolving, an empty discard, or a full hand', () => {
    const { r, b, rng } = battle(['dynamo', 'reserve_cell']);
    b.hand = [card('mx_snap')];
    b.energy = 1;
    direct(r, 'mx_snap', rng);
    expect(b.hand).toHaveLength(0);
    expect(b.circuit!.shuffles).toBe(0);
    expect(b.energy).toBe(1);
    b.hand = Array.from({ length: 10 }, () => card('mx_roll'));
    drawCards(b, 4, rng);
    expect(b.circuit!.shuffles).toBe(0);
    direct(r, 'mx_roll', rng);
    expect(b.energy).toBe(1);
    expect(b.circuit!.shuffles).toBe(1);
    expect(b.circuit!.energyGained).toBe(2);
  });
  it('purges across piles with simultaneous exhaust, draw and shuffle triggers without losing the last attack', () => {
    const { b, rng } = battle(['burn_draw', 'burn_energy', 'counterweight', 'cryostat', 'polarizer']);
    const starter = () => card('card_vector_strike');
    b.hand = [card('mx_roll'), starter(), card('mx_trim')];
    b.discardPile = [starter(), starter()];
    b.drawPile = [starter(), starter()];
    const uids = pool(b);
    const before = b.energy;
    purge(b, 9, cat, rng);
    expect(pool(b)).toEqual(uids);
    expect(b.exhaustPile.length).toBe(4);
    expect(b.hand.filter((c) => c.defId === 'card_vector_strike')).toHaveLength(1);
    expect(b.energy).toBe(before + 4);
    expect(b.playerBuffer).toBe(48);
    expect(b.playerStatuses.voltage).toBe(4);
    expect(b.playerStatuses.momentum).toBe(4);
    expect(b.circuit!.shuffles).toBe(1);
  });
  it('stacks a temporary rebound with the flywheel on every real shuffle, not on the next round', () => {
    const { r, b, rng } = battle(['dynamo', 'shuffle_guard', 'coil_bank', 'spectrum', 'spring_clutch']);
    b.hand = [card('mx_brake')];
    b.discardPile = [card('mx_roll')];
    direct(r, 'mx_brake', rng);
    expect(b.energy).toBe(4);
    expect(b.exhaustPile).toHaveLength(1);
    expect(b.playerBuffer).toBe(4);
    expect(b.playerStatuses.voltage).toBe(2);
    expect(b.playerStatuses.elasticStore).toBe(5);
    expect(b.enemies[0]!.statuses.decay).toBe(3);
    resetCircuit(r, b);
    expect(b.circuit!.rebound).toBe(0);
    expect(b.circuit!.energyGained).toBe(0);
  });
  it('triggers the first guard, second strike, first shift and first discharge exactly once', () => {
    const { r, b, rng } = battle([
      'field_gate',
      'friction_pad',
      'impulse_meter',
      'half_life',
      'pendulum',
      'resonator',
    ]);
    b.energy = 12;
    const order = ['mx_roll', 'mx_roll', 'em_switch', 'em_switch', 'st_wave', 'st_wave'];
    b.hand = order.map((id) => card(id));
    b.drawPile = Array.from({ length: 9 }, () => card('mx_trim'));
    direct(r, 'mx_roll', rng);
    direct(r, 'mx_roll', rng);
    expect(b.playerBuffer).toBe(16);
    expect(b.playerStatuses.voltage).toBe(2);
    direct(r, 'em_switch', rng);
    b.playerStatuses.voltage = 1;
    direct(r, 'em_switch', rng);
    expect(b.playerStatuses.momentum).toBe(2);
    expect(b.circuit!.energyGained).toBe(1);
    direct(r, 'st_wave', rng);
    direct(r, 'st_wave', rng);
    expect(b.circuit!.energyGained).toBe(2);
    expect(b.enemies[0]!.statuses.decay).toBe(5);
    expect(b.circuit!.shifts).toBe(2);
  });
  it('carries a valid sequence over the relay boundary without granting the other player personal relic procs', () => {
    const lead = battle(['cadence']),
      other = battle();
    lead.b.hand = [card('mx_snap')];
    direct(lead.r, 'mx_snap', lead.rng);
    linkCounters(lead.b, other.b);
    other.b.hand = [card('mx_roll')];
    direct(other.r, 'mx_roll', other.rng);
    const e = other.b.enemies[0]!;
    for (const counter of ['alternating', 'reverse', 'balance', 'pair', 'bank'] as const) {
      e.nextMove = { ...e.nextMove, damage: 10, counter };
      expect(bossTactic(e, other.b)?.met, counter).toBe(true);
    }
    expect(other.b.circuit!.energyGained).toBe(0);
  });
});
