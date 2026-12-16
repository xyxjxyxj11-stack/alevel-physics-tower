import type { BattleState, EnemyDef, EnemyInstance, Question, RunState } from './types.js';

export const RANKS = ['study', 'standard', 'advanced', 'star'] as const;
export type Rank = (typeof RANKS)[number];

// Difficulty comes primarily from enemy pressure, not from typing speed.
// Numeric answers require both a calculation and a unit selection.
export const RULES = {
  study: {
    name: '研习',
    hp: 0.93,
    attack: 0.93,
    charge: 2,
    timer: 32,
    score: 0.75,
    hint: '慢速答题 · 每回合可蓄力 2 次',
  },
  standard: {
    name: '标准',
    hp: 1.17,
    attack: 1.23,
    charge: 1,
    timer: 17,
    score: 1,
    hint: '敌人加强 · 每回合可蓄力 1 次',
  },
  advanced: {
    name: '进阶',
    hp: 1.23,
    attack: 1.3,
    charge: 1,
    timer: 15,
    score: 1.3,
    hint: '精英加压 · 首领进入强化阶段',
  },
  star: {
    name: 'A★',
    hp: 1.29,
    attack: 1.37,
    charge: 1,
    timer: 14,
    score: 1.65,
    hint: '首领多一层护盾 · 敌人后期强化',
  },
} as const;
export function questionTime(run: RunState, q: Question, shield = false): number {
  return RULES[run.rank].timer + (shield ? 5 : 0) + (q.kind === 'numeric' ? 10 + q.difficulty * 3 : 0);
}
export function chargeLeft(run: RunState, battle: BattleState): number {
  return Math.max(0, RULES[run.rank].charge - battle.chargesUsed);
}
export function enemyHealth(run: RunState, def: EnemyDef): number {
  const rise = run.rank === 'star' ? run.floor / 160 : 0;
  return Math.round(def.maxHp * (RULES[run.rank].hp + rise));
}
export function bossTactic(
  enemy: EnemyInstance,
  battle: BattleState,
): { met: boolean; hint: string } | null {
  if (!enemy.nextMove.damage) return null;
  const hits = enemy.nextMove.hits ?? 1;
  switch (enemy.nextMove.counter) {
    case 'brake':
      return {
        met: battle.damageThisTurn >= 18,
        hint: `打掉 18 生命减半重击 · ${Math.min(18, battle.damageThisTurn)}/18`,
      };
    case 'ground':
      return {
        met: battle.discharged || battle.quizAnsweredThisTurn > 0,
        hint: `放电或答对一题 · 连击 ${hits} → ${hits - 1}`,
      };
    case 'anchor':
      return { met: battle.playerBuffer >= 10, hint: '积累 10 点护盾 · 本次重击减半' };
    default:
      return null;
  }
}

// Used by both the intention label and the resolver, including debuffs.
export function forecast(run: RunState, battle: BattleState, enemy: EnemyInstance) {
  const move = enemy.nextMove;
  const enraged =
    enemy.tier === 'boss' &&
    enemy.hp * 2 <= enemy.maxHp &&
    (run.rank === 'advanced' || run.rank === 'star');
  const countered = bossTactic(enemy, battle)?.met ?? false;
  let hits = move.hits ?? (move.damage ? 1 : 0);
  let power = move.damage ? (move.damage + enemy.statuses.strength) * RULES[run.rank].attack : 0;
  if (enraged) power *= 1.15;
  if (battle.cooperative && power) {
    // One counterattack per party round. Late rounds discourage endless blocking.
    power =
      power * (run.rank === 'study' ? 1.36 : run.rank === 'standard' ? 2.02 : 1.98) +
      Math.max(0, battle.turn - 4);
  }
  if (countered && move.counter === 'ground') hits--;
  else if (countered) power *= 0.5;
  if (enemy.statuses.dampingTurns > 0) power *= 0.75;
  if (battle.playerStatuses.cushionTurns > 0) power *= 0.75;
  const damage = Math.max(0, Math.round(power));
  return { damage, hits, total: damage * hits, enraged, countered };
}
