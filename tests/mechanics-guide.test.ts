import { describe, it, expect } from 'vitest';
import {
  createBattleState,
  endPlayerTurn,
  getCardDef,
  ongoingDamage,
  playCard,
  remainingDecay,
} from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { SeededRng } from '../src/core/prng.js';
import { createNewRun } from '../src/core/run-engine.js';
import { guideState, decaySequence, explainRule, topics } from '../src/ui/mechanics.js';
import { shortCardText } from '../src/ui/card-text.js';
const cat = getCatalogForUnit('U1+U4+U5');
function fixture() {
  const run = createNewRun({ unitId: 'U1+U4+U5', seedString: 'read-only', rank: 'standard' }, cat);
  const rng = new SeededRng('guide');
  run.floor = 8;
  run.phase = 'battle';
  run.relicIds = [];
  const b = (run.battle = createBattleState(
    run,
    [cat.enemies.find((d) => d.tier === 'elite' && d.topicShield)!],
    cat,
    rng,
  ));
  const enemy = b.enemies[0]!;
  enemy.hp = enemy.maxHp = 300;
  return { run, rng, b, enemy };
}
describe('按需查看机制', () => {
  it('优先打开所选卡的效果，包含奖励和定律的关键词', () => {
    for (const [id, topic] of [
      ['card_impulse_strike', '动量'],
      ['u5_card_beta_penetrate', '衰变'],
      ['card_inertia_keep', '惯性'],
      ['u4_card_cap_discharge', '电压'],
      ['u5_card_shm_restore', '相位'],
      ['card_terminal_velocity', '终端速度'],
      ['card_freefall_drop', '易伤'],
      ['u4_card_bubble_spiral', '湍流'],
    ] as const) {
      const def = getCardDef(cat, id);
      const card = { defId: id, uid: '1', upgraded: false };
      expect(guideState({ def, card }).selected, id).toBe(topic);
      expect(guideState({ def, card, topic: '动量' }).selected).toBe('动量');
    }
  });
  it('全部词条可离线查看，切换和演示均不影响真实牌局', () => {
    const { run, enemy } = fixture();
    const before = JSON.stringify(run);
    for (const topic of topics) {
      for (const ctx of [{ topic }, { run, enemy, topic }]) {
        const g = guideState(ctx);
        g.example = 12;
        const t = explainRule(g);
        expect(t.rule).toBeTruthy();
        expect(t.example).toBeTruthy();
        expect(JSON.stringify(t)).not.toMatch(/undefined|NaN|不限次/);
      }
    }
    expect(JSON.stringify(run)).toEqual(before);
  });
  it.each([true, false])('动量逐段加成，显示层数与气垫导轨结算一致，持有 %s', (keep) => {
    const { run, rng, b, enemy } = fixture();
    enemy.topicShield = undefined;
    if (keep) run.relicIds.push('relic_air_track');
    b.playerStatuses.momentum = 3;
    const text = explainRule(guideState({ run, enemy, topic: '动量' }));
    expect(text.live).toContain(keep ? '剩 3 层' : '剩 2 层');
    expect(text.rule.includes('气垫导轨')).toBe(keep);
    b.hand = ['a', 'b'].map((uid) => ({ uid, defId: 'card_vector_strike', upgraded: false }));
    for (const c of [...b.hand]) {
      const hp = enemy.hp;
      playCard(run, c.uid, false, enemy.uid, cat, rng);
      expect(hp - enemy.hp).toBe(9);
    }
    endPlayerTurn(run, cat, rng);
    expect(b.playerStatuses.momentum).toBe(keep ? 3 : 2);
  });
  it('衰变先扣后减，奇数层向下取整，普通护盾不抵挡', () => {
    const { run, rng, b, enemy } = fixture();
    enemy.topicShield = undefined;
    enemy.statuses.decay = 9;
    const ticks = decaySequence(9);
    expect(ticks).toEqual([9, 4, 2, 1]);
    for (const tick of ticks) {
      const hp = enemy.hp;
      b.playerBuffer = 200;
      enemy.nextMove = { id: 'shield', name: '护盾', intent: 'defend_buff', buffer: 20 };
      expect(ongoingDamage(enemy, true)).toBe(tick);
      endPlayerTurn(run, cat, rng);
      expect(hp - enemy.hp).toBe(tick);
      expect(enemy.statuses.decay).toBe(remainingDecay(tick));
      expect(enemy.buffer).toBe(20);
    }
    expect(decaySequence(0)).toEqual([]);
  });
  it.each([true, false])('衰变和湍流合并减伤并取整，计入敌人本轮重新生成的考点护盾 %s', (recharge) => {
    const { run, rng, b, enemy } = fixture();
    enemy.topicShield!.shattered = recharge;
    enemy.topicShield!.damageReductionRatio = 0.5;
    enemy.nextMove = {
      id: 'test',
      name: '测试',
      intent: recharge ? 'recharge_shield' : 'attack',
      damage: 6,
    };
    Object.assign(enemy.statuses, { decay: 9, turbulence: 3 });
    expect(ongoingDamage(enemy, true)).toBe(6);
    expect(explainRule(guideState({ run, enemy, topic: '衰变' })).live).toContain('预计扣 6 血');
    endPlayerTurn(run, cat, rng);
    expect(run.hp).toBeLessThan(80);
    expect(enemy.hp).toBe(294);
    expect(enemy.statuses).toMatchObject({ decay: 4, turbulence: 2 });
    expect(b.turn).toBe(2);
  });
  it('音叉生效时用实际相位加成，放电牌的简写含电压平方', () => {
    const { run, enemy } = fixture();
    run.relicIds.push(cat.relics.find((r) => r.effectTag === 'tuning')!.id);
    expect(explainRule(guideState({ run, enemy, topic: '相位' })).example).toContain('+6');
    const card = getCardDef(cat, 'u5_card_alpha_burst');
    expect(shortCardText(card, card.base, 6)).toContain('平衡位 +6');
    const discharge = getCardDef(cat, 'u4_card_cap_discharge');
    expect(shortCardText(discharge, discharge.base, 3, 4)).toContain('放电 22');
  });
});
