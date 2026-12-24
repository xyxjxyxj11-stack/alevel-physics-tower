import { describe, expect, it } from 'vitest';
import {
  canChargeCard,
  createBattleState,
  drawCards,
  endPlayerTurn,
  getCardDef,
  getCardStats,
  hasFixedCharge,
  playCard,
  resolveBattleQuiz,
  rollTurnCharges,
} from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { RANKS } from '../src/core/difficulty.js';
import { SeededRng } from '../src/core/prng.js';
import { createNewRun } from '../src/core/run-engine.js';
import { makeTeam, resumeTeam, teamStep, type TeamSave } from '../src/core/team.js';
import type { CardInstance, PhysicsUnitId, QuizSubmission, RunState } from '../src/core/types.js';
import { shortBonusText, shortCardText } from '../src/ui/card-text.js';
const units: PhysicsUnitId[] = ['U1', 'U4', 'U5', 'U1+U4', 'U1+U5', 'U4+U5', 'U1+U4+U5'];
const cat = getCatalogForUnit('U1+U4+U5');
function start(
  seed = 'flash',
  unitId: PhysicsUnitId = 'U1+U4+U5',
  rank: (typeof RANKS)[number] = 'standard',
) {
  const run = createNewRun({ seedString: seed, unitId, rank, startedAtMs: 0 }, cat);
  run.floor = 1;
  run.phase = 'battle';
  run.relicIds = [];
  run.hp = 45;
  const rng = new SeededRng(run.rngState);
  const b = (run.battle = createBattleState(run, [cat.enemies[0]!], cat, rng));
  b.enemies[0]!.hp = b.enemies[0]!.maxHp = 999;
  return { run, b, rng };
}
const lit = (run: RunState, c: CardInstance) =>
  canChargeCard(run.battle!, c, getCardDef(cat, c.defId));

describe('闪电蓄力', () => {
  it('132 张牌两种等级都有同考点题目、可结算的明确奖励和简短牌面', () => {
    expect(cat.cards).toHaveLength(132);
    let fixed = 0;
    for (const d of cat.cards)
      for (const upgraded of [false, true]) {
        const { b, run, rng } = start();
        run.floor = d.topic.startsWith('u5_') ? 45 : d.topic.startsWith('u4_') ? 30 : 15;
        const c = { uid: 'test', defId: d.id, upgraded };
        const s = getCardStats(d, upgraded);
        expect(d.canCharge, d.id).toBe(true);
        expect(s.chargeBonusEffects?.length, d.id).toBeGreaterThan(0);
        expect(s.chargeHint, d.id).toBeTruthy();
        expect(shortCardText(d, s), d.id).not.toMatch(/undefined|NaN/);
        expect(shortBonusText(s), d.id).not.toMatch(/undefined|NaN/);
        b.hand = [c];
        b.litCardUids = [];
        const always = upgraded || d.rarity === 'uncommon' || d.rarity === 'rare';
        if (always && !upgraded) fixed++;
        expect(hasFixedCharge(c, d), d.id).toBe(always);
        expect(lit(run, c), d.id).toBe(always);
        if (!always) rollTurnCharges(run, b, cat);
        expect(playCard(run, c.uid, true, undefined, cat, rng).startedQuiz, d.id).toBe(true);
        const q = b.pendingQuiz!.question;
        expect(q.topic, d.id).toBe(d.topic);
        const answer: QuizSubmission =
          q.kind === 'mcq'
            ? { kind: 'mcq', selectedIndex: q.correctIndex }
            : { kind: 'numeric', numericInput: q.numericAnswer, selectedUnit: q.correctUnit };
        const failed: RunState = JSON.parse(JSON.stringify(run));
        resolveBattleQuiz(failed, { kind: q.kind, timedOut: true }, cat, new SeededRng(rng.state));
        expect(resolveBattleQuiz(run, answer, cat, rng).correct, d.id).toBe(true);
        const result = (r: RunState) => {
          const v = r.battle!;
          return [
            r.hp,
            v.energy,
            v.hand.length,
            v.playerBuffer,
            v.playerStatuses,
            v.enemies[0]!.hp,
            v.enemies[0]!.statuses,
          ];
        };
        expect(result(run), d.id + ' / ' + upgraded).not.toEqual(result(failed));
        expect(b.playerStatuses.inertia, d.id).toBe(d.grantsInertia ? 1 : 0);
        expect(
          [...b.discardPile, ...b.exhaustPile].filter((card) => card.uid === c.uid),
          d.id,
        ).toHaveLength(1);
        expect([...b.hand, ...b.drawPile].some((card) => card.uid === c.uid)).toBe(false);
      }
    expect(fixed).toBe(74);
  });
  it('7 种单元组合 × 4 档难度均有可用闪电，同名牌能分别点亮，允许全亮', () => {
    const counts = new Set<number>();
    let varied = false,
      total = 0,
      offers = 0;
    for (const unit of units)
      for (const rank of RANKS)
        for (let i = 0; i < 80; i++) {
          const { b, run } = start('opening-' + unit + rank + i, unit, rank);
          const eligible = b.hand.filter((c) => lit(run, c));
          if (!eligible.length) throw Error('Opening without lightning ' + run.seedString);
          counts.add(eligible.length);
          varied ||= eligible.some((c) => b.hand.some((n) => n.defId === c.defId && !lit(run, n)));
          total += b.hand.length;
          offers += eligible.length;
        }
    expect(counts).toEqual(new Set([1, 2, 3, 4, 5]));
    expect(varied).toBe(true);
    expect(offers / total).toBeGreaterThan(0.47);
    expect(offers / total).toBeLessThan(0.54);
  });
  it('只剩一张可支付的基础牌时保底，不把保底给付不起的强牌', () => {
    for (let i = 0; i < 24; i++) {
      const { run, b } = start('low-energy-' + i);
      b.hand = [
        { uid: 'free', defId: 'card_watt_burst', upgraded: false },
        { uid: 'rare', defId: 'card_inertia_keep', upgraded: false },
      ];
      b.energy = 0;
      rollTurnCharges(run, b, cat);
      expect(lit(run, b.hand[0]!)).toBe(true);
      expect(lit(run, b.hand[1]!)).toBe(true);
    }
  });
  it('未点亮时不能发起答题，也不暗中打牌、扣能量、换题或改变随机数', () => {
    const { run, b, rng } = start('blocked');
    const c = b.hand.find((x) => !lit(run, x))!;
    const prior = JSON.stringify([run, rng.state]);
    expect(playCard(run, c.uid, true, undefined, cat, rng).error).toContain('闪电');
    expect(JSON.stringify([run, rng.state])).toBe(prior);
    expect(playCard(run, c.uid, false, undefined, cat, rng)).toEqual({ startedQuiz: false });
    expect(b.hand).not.toContain(c);
    expect(b.energy).toBe(2);
    expect(run.stats.chargeAttempts).toBe(0);
  });
  it('同局同回合稳定，额外抽牌和重抽不改变闪电，下回合重新抽取', () => {
    const { run, b, rng } = start('redraw');
    const original = b.litCardUids!.slice();
    const twin = start('redraw');
    expect(twin.b.litCardUids).toEqual(original);
    const state = rng.state;
    rollTurnCharges(run, b, cat);
    expect(rng.state).toBe(state);
    expect(b.litCardUids).toEqual(original);
    drawCards(b, 5, rng);
    for (const c of b.hand) expect(lit(run, c)).toBe(original.includes(c.uid));
    b.discardPile.push(...b.hand.splice(0));
    b.drawPile = [];
    drawCards(b, 10, rng);
    for (const c of b.hand) expect(lit(run, c)).toBe(original.includes(c.uid));
    endPlayerTurn(run, cat, rng);
    expect(b.turn).toBe(2);
    expect([...b.litCardUids!].sort()).not.toEqual([...original].sort());
    expect(b.hand.some((c) => lit(run, c))).toBe(true);
  });
  it('双人实时动作不能跳过判定，旧存档仅允许过去已发生的操作过关', () => {
    const t = makeTeam({ unitId: 'U4+U5', rank: 'standard', seed: 'practice-16' }, 3);
    teamStep(t, 0, { type: 'route', index: 0 });
    const p = t.players[0],
      c = p.battle!.hand.find((k) => !lit(p, k))!;
    const action = { type: 'play', uid: c.uid, charge: true } as const;
    const old: TeamSave = JSON.parse(JSON.stringify(t.save));
    expect(teamStep(t, 0, action)).toBe(false);
    expect(t.save).toEqual(old);
    delete old.preLightningMoves;
    const v201 = resumeTeam(old);
    expect(teamStep(v201, 0, action)).toBe(false);
    old.moves.push({ seat: 0, action });
    const past = resumeTeam(old);
    expect(past.players[0].battle!.pendingQuiz?.cardUid).toEqual(c.uid);
    expect(past.save.preLightningMoves).toBe(2);
    expect(resumeTeam(past.save)).toEqual(past);
    for (const invalid of [-1, 1.5, 3, NaN])
      expect(() => resumeTeam({ ...old, preLightningMoves: invalid })).toThrow();
  });
});
