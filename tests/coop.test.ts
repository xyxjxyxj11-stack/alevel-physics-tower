import { describe, expect, it } from 'vitest';
import { getCatalogForUnit } from '../src/core/catalog.js';
import {
  canChargeCard,
  createBattleState,
  endPlayerTurn,
  getCardDef,
  playCard,
  resolveBattleQuiz,
} from '../src/core/battle-engine.js';
import { bossTactic, forecast, RANKS } from '../src/core/difficulty.js';
import { createNewRun } from '../src/core/run-engine.js';
import { SeededRng } from '../src/core/prng.js';
import { makeTeam, partner, resumeTeam, teamStep, teamActor } from '../src/core/team.js';
import { duoBot, runDuo } from '../scripts/duo-balance.js';
import type { PhysicsUnitId } from '../src/core/types.js';

function fight(unitId: PhysicsUnitId) {
  const cat = getCatalogForUnit(unitId),
    rng = new SeededRng('battle');
  const run = createNewRun({ unitId, seedString: 'battle' }, cat);
  run.phase = 'battle';
  run.floor = 15;
  run.relicIds = [];
  const enemy = cat.enemies.find((e) => e.tier === 'boss')!;
  const b = (run.battle = createBattleState(run, [enemy], cat, rng));
  const target = b.enemies[0]!;
  target.topicShield = undefined;
  return { run, cat, rng, b, target, enemy };
}

describe('战斗核心', () => {
  it('each card has a real upgrade and a resolvable effect, all 48 relics are unique', () => {
    const cat = getCatalogForUnit('U1+U4+U5');
    expect(new Set(cat.relics.map((r) => r.effectTag)).size).toBe(48);
    const profiles = new Set(
      cat.cards.map((c) => JSON.stringify([c.base.cost, c.base.baseEffects, c.base.chargeBonusEffects])),
    );
    expect(profiles.size).toBeGreaterThanOrEqual(85);
    for (const c of cat.cards) {
      expect([c.base.cost, c.base.baseEffects, c.base.chargeBonusEffects], c.id).not.toEqual([
        c.upgraded.cost,
        c.upgraded.baseEffects,
        c.upgraded.chargeBonusEffects,
      ]);
      const { run, b, target, rng } = fight('U1+U4+U5');
      run.floor = c.topic.startsWith('u5_') ? 45 : c.topic.startsWith('u4_') ? 30 : 15;
      b.hand = [{ uid: 'cast', defId: c.id, upgraded: false }];
      b.litCardUids = ['cast'];
      const action = playCard(run, 'cast', c.canCharge, target.uid, cat, rng);
      expect(action.error, c.id).toBeUndefined();
      if (c.canCharge) {
        const q = b.pendingQuiz!.question;
        expect(q.topic, c.id).toBe(c.topic);
        resolveBattleQuiz(
          run,
          q.kind === 'mcq'
            ? { kind: 'mcq', selectedIndex: q.correctIndex }
            : { kind: 'numeric', numericInput: q.numericAnswer, selectedUnit: q.correctUnit },
          cat,
          rng,
        );
        expect(run.stats.chargeCorrect).toBe(1);
      }
    }
  });

  it('capacitor stores up to four steps and discharges quadratically', () => {
    for (const voltage of [0, 1, 2, 3, 4]) {
      const { run, b, rng, target, cat } = fight('U4');
      b.playerStatuses.voltage = voltage;
      b.hand = [{ uid: 'release', defId: 'u4_card_cap_discharge', upgraded: false }];
      playCard(run, 'release', false, target.uid, cat, rng);
      expect(target.maxHp - target.hp).toBe(6 + voltage ** 2);
      expect(b.playerStatuses.voltage).toBe(0);
    }
  });

  it('the oscillator alternates between centre attack and end-point defence', () => {
    const { run, b, cat, rng, target } = fight('U5');
    b.hand = [
      { uid: 's', defId: 'u5_card_shm_restore', upgraded: false },
      { uid: 'b', defId: 'u5_card_lead_shield', upgraded: false },
    ];
    playCard(run, 's', false, target.uid, cat, rng);
    expect(target.maxHp - target.hp).toBe(11);
    expect(b.playerStatuses.phase).toBe('edge');
    playCard(run, 'b', false, target.uid, cat, rng);
    expect(b.playerBuffer).toBe(6);
    endPlayerTurn(run, cat, rng);
    expect(b.playerStatuses.phase).toBe('centre');
  });

  it('matches the preview after a boss counter in all three units', () => {
    for (const unit of ['U1', 'U4', 'U5'] as const) {
      const { run, b, cat, rng, enemy, target } = fight(unit);
      target.nextMove = enemy.moves.find((m) => m.counter)!;
      const raw = forecast(run, b, target).total;
      b.damageThisTurn = 18;
      b.discharged = true;
      b.playerBuffer = 10;
      const reduced = forecast(run, b, target).total;
      expect(bossTactic(target, b)?.met).toBe(true);
      expect(reduced).toBeLessThan(raw);
      const hp = run.hp;
      endPlayerTurn(run, cat, rng);
      expect(hp - run.hp).toBe(Math.max(0, reduced - 10));
    }
  });

  it('allows another charge after a missed quiz and never consumes one card twice', () => {
    const { run, b, cat, target, rng } = fight('U4');
    const card = b.hand.find((c) => canChargeCard(b, c, getCardDef(cat, c.defId)))!;
    playCard(run, card.uid, true, target.uid, cat, rng);
    const q = b.pendingQuiz!.question;
    resolveBattleQuiz(run, { kind: q.kind, timedOut: true }, cat, rng);
    expect(playCard(run, card.uid, true, target.uid, cat, rng).error).toBeTruthy();
    const next = b.hand.find((c) => canChargeCard(b, c, getCardDef(cat, c.defId)))!;
    expect(playCard(run, next.uid, true, target.uid, cat, rng).startedQuiz).toBe(true);
    expect(playCard(run, next.uid, false, target.uid, cat, rng).error).toBeTruthy();
    resolveBattleQuiz(run, { kind: b.pendingQuiz!.question.kind, timedOut: true }, cat, rng);
    expect(run.stats.chargeAttempts).toBe(2);
    expect(b.playsThisTurn).toBe(2);
    const last = b.hand[0]!;
    expect(playCard(run, last.uid, false, target.uid, cat, rng).error).toBeUndefined();
  });
});

describe('双人接力', () => {
  const config = { unitId: 'U4+U5', seed: 'team-game-1', rank: 'standard' } as const;
  it('switches control, preserves two hands, spends support exactly once and prevents extra attacks', () => {
    const t = makeTeam(config);
    expect(teamStep(t, 1, { type: 'route', index: 1 })).toBe(false);
    expect(teamStep(t, 0, { type: 'route', index: 0 })).toBe(true);
    const left = t.players[0],
      right = t.players[1];
    expect(left.battle!.enemies).toBe(right.battle!.enemies);
    const before = left.battle!.playerBuffer;
    expect(teamStep(t, 1, { type: 'aid', resource: 'guard' })).toBe(true);
    expect(teamStep(t, 1, { type: 'aid', resource: 'guard' })).toBe(false);
    expect(teamStep(t, 0, { type: 'pass' })).toBe(true);
    expect(t.active).toBe(1);
    expect(right.battle!.playerBuffer).toBe(before + 5);
    expect(right.hp).toBe(right.maxHp);
    expect(right.battle!.hand).toHaveLength(5);
    expect(teamStep(t, 0, { type: 'pass' })).toBe(false);
    const loss = Math.max(
      0,
      forecast(right, right.battle!, right.battle!.enemies[0]!).total - right.battle!.playerBuffer,
    );
    teamStep(t, 1, { type: 'pass' });
    expect(t.active).toBe(0);
    expect(left.hp).toBe(left.maxHp - loss);
    expect(right.hp).toBe(left.hp);
    expect(right.battle!.turn).toBe(2);
    expect(left.battle!.turn).toBe(2);
  });
  it('hands off one quiz, credits the answering teammate and saves during feedback', () => {
    const t = makeTeam(config);
    teamStep(t, 0, { type: 'route', index: 0 });
    const b = t.players[0].battle!;
    const uid = b.hand.find((c) => b.litCardUids!.includes(c.uid))!.uid;
    teamStep(t, 0, { type: 'play', uid, charge: true });
    expect(teamStep(t, 0, { type: 'relay' })).toBe(true);
    expect(teamActor(t)).toBe(1);
    expect(teamStep(t, 1, { type: 'relay' })).toBe(false);
    const q = b.pendingQuiz!.question;
    const act = {
      type: 'answer' as const,
      answer:
        q.kind === 'numeric'
          ? { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit }
          : { kind: q.kind, selectedIndex: q.correctIndex },
    };
    expect(teamStep(t, 0, act)).toBe(false);
    expect(teamStep(t, 1, act)).toBe(true);
    expect(teamStep(t, 1, act)).toBe(false);
    expect(t.stats[1].correct).toBe(1);
    expect(t.stats[0].correct).toBe(0);
    expect(resumeTeam(JSON.parse(JSON.stringify(t.save)))).toEqual(t);
    teamStep(t, 1, { type: 'continue' });
    expect(teamActor(t)).toBe(0);
  });
  it('replays complete runs in all ranks and prevents postgame actions', () => {
    for (const rank of RANKS) {
      const t = runDuo('duo-save-7', 'U1+U4+U5', rank, rank === 'study' ? 1 : 0.75, true);
      expect(['victory', 'defeat']).toContain(t.phase);
      if (rank === 'study') expect(t.phase).toBe('victory');
      const resumed = resumeTeam(JSON.parse(JSON.stringify(t.save)));
      expect(resumed).toEqual(t);
      expect(teamStep(t, partner(t.active), { type: 'pass' })).toBe(false);
    }
  });
  it('replays midway through each round with no dependence on a player profile', () => {
    const t = makeTeam(config),
      rng = new SeededRng(7);
    for (let i = 0; i < 80; i++) {
      if (t.phase === 'victory' || t.phase === 'defeat') break;
      duoBot(t, 0.8, rng);
      if (i % 13 === 0) expect(resumeTeam(JSON.parse(JSON.stringify(t.save)))).toEqual(t);
    }
  });
});
