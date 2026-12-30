import { describe, expect, it } from 'vitest';
import {
  createBattleState,
  endPlayerTurn,
  playCard,
  resolveBattleQuiz,
  startTopicShieldQuiz,
  withFusionStrike,
} from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { forecast } from '../src/core/difficulty.js';
import { beginImpacts } from '../src/core/impacts.js';
import { SeededRng } from '../src/core/prng.js';
import { createNewRun } from '../src/core/run-engine.js';

const unitId = 'U1+U4+U5';
const catalog = getCatalogForUnit(unitId);
const basic = 'card_vector_strike';
function fight(defId = basic, targets = 1) {
  const seedString = 'fusion damage';
  const run = createNewRun({ unitId, seedString, startedAtMs: 42 }, catalog);
  const rng = new SeededRng(seedString);
  run.floor = 1;
  run.phase = 'battle';
  run.relicIds = [];
  const def = catalog.enemies.find((e) => e.id === 'enemy_friction_imp')!;
  const board = (run.battle = createBattleState(run, Array(targets).fill(def), catalog, rng));
  for (const enemy of board.enemies) enemy.hp = enemy.maxHp = 1000;
  const enemy = board.enemies[0]!;
  board.hand = [defId, basic].map((id, i) => ({ uid: String(i), defId: id, upgraded: false }));
  board.litCardUids = ['0', '1'];
  const play = (charge = false, uid = '0') => playCard(run, uid, charge, enemy.uid, catalog, rng);
  const answer = (correct = true) => {
    const q = board.pendingQuiz!.question;
    const submission = !correct
      ? { kind: q.kind, timedOut: true }
      : q.kind === 'mcq'
        ? { kind: q.kind, selectedIndex: q.correctIndex }
        : { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit };
    return resolveBattleQuiz(run, submission, catalog, rng);
  };
  return { run, board, enemy, rng, play, answer };
}

function shield(charges = 1) {
  return {
    topic: 'forces_newton' as const,
    chargesRemaining: charges,
    maxCharges: charges,
    damageReductionRatio: 0.45,
    shatterDamageBonus: 13,
    shattered: false,
    cooldownThisTurn: false,
  };
}

describe('四人合体的单次攻击', () => {
  for (const factor of [6, 12] as const) {
    it(`直接出牌 ×${factor}，同一回调中的下一张牌恢复原伤害`, () => {
      const { board, play } = fight();
      const hits = beginImpacts(board);
      const { spent } = withFusionStrike(board, factor, () => {
        play();
        play(false, '1');
      });
      expect(spent).toBe(true);
      expect(hits.map((e) => e.lost)).toEqual([6 * factor, 6]);
    });

    it(`蓄力开题保留次数，答对后的群攻、连击和追加群攻逐段 ×${factor}`, () => {
      const { board, play, answer } = fight('em_ring', 2);
      const hits = beginImpacts(board);
      expect(withFusionStrike(board, factor, () => play(true))).toEqual({
        result: { startedQuiz: true },
        spent: false,
      });
      expect(hits).toHaveLength(0);
      expect(withFusionStrike(board, factor, answer)).toMatchObject({
        result: { correct: true },
        spent: true,
      });
      expect(hits.map((h) => h.lost)).toEqual([4, 4, 2, 5, 5].map((v) => v * factor));
      expect(board.enemies.map((e) => e.hp)).toEqual([1000 - 11 * factor, 1000 - 9 * factor]);
      expect(board.damageThisTurn).toBe(20 * factor);
    });
  }

  it('先结算攻击加成和合体，再过考点护盾、取整、抵扣普通格挡', () => {
    const { board, enemy, run, play } = fight();
    run.relicIds = ['relic_vernier_caliper'];
    Object.assign(board.playerStatuses, { momentum: 2, elasticStore: 4, weakenedTurns: 1 });
    enemy.statuses.stressTurns = 1;
    enemy.topicShield = shield();
    enemy.buffer = 9;
    const hits = beginImpacts(board);
    expect(withFusionStrike(board, 6, play).spent).toBe(true);
    // round((6 + 2 + 4 + 3) × 0.75 × 1.5 × 6 × 0.55) = 56.
    expect(hits).toMatchObject([{ lost: 47, blocked: 9 }]);
    expect(board.damageThisTurn).toBe(47);
    expect(enemy.hp).toBe(953);
    expect(board.playerStatuses.elasticStore).toBe(0);
  });

  it('连击中途击杀后切换目标，伤害统计只计实际扣血，清场后跳过蓄力追加段', () => {
    const { run, board, enemy, play, answer } = fight('mx_step', 2);
    enemy.hp = 7;
    board.enemies[1]!.hp = 11;
    const hits = beginImpacts(board);
    play(true);
    expect(withFusionStrike(board, 6, answer).spent).toBe(true);
    expect(hits.map((h) => [h.enemy, h.lost])).toEqual([
      [enemy.uid, 7],
      [board.enemies[1]!.uid, 11],
    ]);
    expect(board.damageThisTurn).toBe(18);
    expect(run.stats.enemiesDefeated).toBe(2);
    expect(board.victory).toBe(true);
  });

  it('普通格挡全吸收算击中，非法出牌和零伤害不消耗', () => {
    const { board, enemy, play } = fight();
    expect(withFusionStrike(board, 6, () => play(false, 'missing')).spent).toBe(false);
    enemy.topicShield = { ...shield(), damageReductionRatio: 1 };
    expect(withFusionStrike(board, 6, play).spent).toBe(false);
    enemy.topicShield = undefined;
    enemy.buffer = 100;
    expect(withFusionStrike(board, 12, () => play(false, '1')).spent).toBe(true);
    expect(enemy.buffer).toBe(28);
    expect(board.damageThisTurn).toBe(0);
  });

  it('蓄力超时仍打出基础攻击，动量和自身生命保持原规则', () => {
    const { board, run, play, answer } = fight('card_impulse_strike');
    play(true);
    expect(withFusionStrike(board, 12, () => answer(false))).toMatchObject({
      result: { correct: false },
      spent: true,
    });
    expect(board.damageThisTurn).toBe(84);
    expect(board.playerStatuses.momentum).toBe(1);
    expect(run.hp).toBe(run.maxHp);
  });

  it('蓄力防御和技能附伤保留原值，不消耗攻击次数', () => {
    const guard = fight('card_freebody_guard');
    guard.play(true);
    expect(withFusionStrike(guard.board, 12, guard.answer).spent).toBe(false);
    expect(guard.board.playerBuffer).toBe(9);
    const skill = fight('card_momentum_cascade');
    skill.play(true);
    expect(withFusionStrike(skill.board, 12, skill.answer).spent).toBe(false);
    expect(skill.board.damageThisTurn).toBe(10);
    expect(skill.board.playerStatuses.momentum).toBe(4);
  });

  it('缓冲转伤害只放大攻击，消耗动量的追加段也只乘一次', () => {
    const guard = fight('card_strain_release');
    guard.board.playerBuffer = 5;
    withFusionStrike(guard.board, 6, guard.play);
    expect(guard.board.playerBuffer).toBe(8);
    expect(guard.board.damageThisTurn).toBe(48);
    const lever = fight('card_torque_lever');
    lever.board.playerStatuses.momentum = 2;
    withFusionStrike(lever.board, 6, lever.play);
    expect(lever.board.damageThisTurn).toBe((12 + 2 + 2 * 3) * 6);
    expect(lever.board.playerStatuses.momentum).toBe(0);
  });

  it.each([1, 2])('不影响破盾或裂盾共振（%i 层）', (layers) => {
    const { board, run, enemy, rng, answer } = fight();
    enemy.topicShield = shield(layers);
    startTopicShieldQuiz(run, enemy.uid, catalog, rng);
    expect(withFusionStrike(board, 12, answer).spent).toBe(false);
    expect(board.damageThisTurn).toBe(layers === 1 ? 13 : 8);
  });

  it('不影响敌方反击、衰变或湍流', () => {
    const { run, board, enemy, rng } = fight();
    enemy.statuses.turbulence = 2;
    enemy.statuses.decay = 5;
    const { damage, hits } = forecast(run, board, enemy);
    expect(withFusionStrike(board, 12, () => endPlayerTurn(run, catalog, rng)).spent).toBe(false);
    expect(enemy.hp).toBe(993);
    expect(run.hp).toBe(run.maxHp - damage * hits);
  });

  it('同一击不叠乘，共享敌人不共享倍率，异常退出后不污染存档或后续攻击', () => {
    const a = fight();
    const b = fight();
    b.board.enemies = a.board.enemies;
    const snapshot = JSON.stringify(a.run);
    expect(() =>
      withFusionStrike(a.board, 12, () => {
        expect(JSON.stringify(a.run)).toBe(snapshot);
        throw new Error('abort');
      }),
    ).toThrow('abort');
    expect(withFusionStrike(a.board, 1, a.play).spent).toBe(false);
    expect(a.board.damageThisTurn).toBe(6);
    const outer = withFusionStrike(a.board, 6, () => {
      b.play();
      return withFusionStrike(a.board, 12, () => a.play(false, '1'));
    });
    expect(outer.spent).toBe(true);
    expect(outer.result.spent).toBe(false);
    expect(a.enemy.hp).toBe(1000 - 6 - 6 - 36);
  });
});
