import { actAt } from './courses.js';
import { combatDepth } from './expedition.js';
import type { Counter, BattleState, EnemyDef, EnemyInstance, Question, RunState } from './types.js';

export const RANKS = ['study', 'standard', 'advanced', 'star'] as const;
export type Rank = (typeof RANKS)[number];

// Difficulty comes primarily from enemy pressure, not from typing speed.
// Numeric answers require both a calculation and a unit selection.
export const RULES = {
  study: {
    name: '研习',
    hp: 0.93,
    attack: 0.93,
    timer: 32,
    score: 0.75,
    hint: '选择题 32 秒 · 计算题加时',
  },
  standard: {
    name: '标准',
    hp: 1.17,
    attack: 1.23,
    timer: 17,
    score: 1,
    hint: '选择题 17 秒 · 计算题加时',
  },
  advanced: {
    name: '进阶',
    hp: 1.23,
    attack: 1.3,
    timer: 15,
    score: 1.3,
    hint: '精英加压 · 首领进入强化阶段',
  },
  star: {
    name: 'A★',
    hp: 1.29,
    attack: 1.37,
    timer: 14,
    score: 1.65,
    hint: '首领多一层护盾 · 敌人后期强化',
  },
} as const;
export function questionTime(run: RunState, q: Question, shield = false): number {
  return (
    RULES[run.rank].timer +
    (q.source === 'academy'
      ? Math.min(
          20,
          Math.ceil((q.prompt.length + (q.english?.length ?? 0)) / 24) + q.difficulty * 2,
        )
      : 0) +
    // Further Maths includes multi-step algebra even in short MCQs.
    (q.course?.startsWith('fm-') ? (q.difficulty === 3 ? 18 : q.difficulty === 2 ? 10 : 4) : 0) +
    (shield ? 5 : 0) +
    (q.kind === 'numeric' ? 10 + q.difficulty * 3 : 0)
  );
}
export function enemyHealth(run: RunState, def: EnemyDef, cooperative = false): number {
  const i = combatDepth(run);
  const rise = run.rank === 'star' ? Math.min(run.floor, 15) / 160 : 0;
  let raw = def.maxHp;
  if (run.itinerary) {
    // Floor count never resets when a new unit starts. Normalize legacy boss bodies
    // so a lucky seed cannot replace the final challenge with an easier first one.
    raw =
      def.tier === 'boss'
        ? summitHealth(i)
        : def.maxHp *
          (def.tier === 'elite'
            ? 0.64 + 0.16 * Math.min(3, i) + 0.065 * Math.max(0, i - 3)
            : 1 + 0.073 * i);
  }
  const boss = !!run.itinerary && def.tier === 'boss';
  // A short run sees fewer fights between camps. Keep the capstone a challenge
  // even with a fully assembled deck and the last camp's health recovery.
  const soloBonus =
    boss && !run.study && !cooperative && run.rank !== 'study' && run.itinerary!.length === 3
      ? 1.12 + 0.05 * Math.min(i, 2)
      : 1;
  const hp = Math.round(raw * (RULES[run.rank].hp + rise) * soloBonus);
  return cooperative && boss ? Math.round(hp * 1.48) : hp;
}
export const summitHealth = (i: number) => [95, 148, 203, 227, 251, 275, 299, 323, 347][i]!;
export const summitAttack = (i: number) => [16, 21, 26, 29, 32, 35, 38, 41, 44][i]!;
export function bossTactic(
  enemy: EnemyInstance,
  battle: BattleState,
): { met: boolean; hint: string } | null {
  if (!enemy.nextMove.damage) return null;
  const hits = enemy.nextMove.hits ?? 1;
  const team = battle.partyTactic;
  const c = team ? undefined : battle.circuit;
  const mate = team ?? c?.partner;
  const atk = (c?.attacks ?? 0) + (mate?.attacks ?? 0),
    guards = (c?.guards ?? 0) + (mate?.guards ?? 0);
  const count = (team ? 0 : battle.playsThisTurn) + (mate?.plays ?? 0),
    spent = (c?.spent ?? 0) + (mate?.spent ?? 0);
  const answers = battle.quizAnsweredThisTurn,
    hp = battle.damageThisTurn,
    block = battle.playerBuffer;
  const first = mate?.firstType ?? c?.firstType;
  const lastAttack = c?.hasLast ? c.lastAttack : mate?.lastAttack;
  const swapped =
    mate?.lastAttack !== undefined &&
    c?.firstType !== undefined &&
    (c.firstType === 'attack') !== mate.lastAttack;
  const test = (met: boolean, txt: string) => ({ met, hint: txt + ' · 伤害减半' });
  switch (enemy.nextMove.counter) {
    case 'pair':
      return test(atk > 0 && guards > 0, '攻击和防御各 1 张');
    case 'chain':
      return test(count >= 3, '连出 3 张 ' + Math.min(3, count) + '/3');
    case 'bank':
      return test(
        (battle.playsThisTurn > 0 && battle.energy >= 1) || !!mate?.savedEnergy,
        '出牌后留 1 能量',
      );
    case 'momentum':
      return test(
        Math.max(c?.momentumAtEnd ?? battle.playerStatuses.momentum, mate?.momentum ?? 0) >= 2 ||
          atk >= 2,
        '2 动量或 2 张攻击',
      );
    case 'cross':
      return test(first === 'defense', '先打防御牌');
    case 'conserve':
      return test(count > 0 && count <= 2, '只出 1 至 2 张');
    case 'deflect':
      return test(guards >= 2 || block >= 16, '2 张防御或 16 盾');
    case 'rhythm':
      return test(count >= 4 || (answers > 0 && atk >= 2), '出 4 张或答对并攻 2 次');
    case 'flux':
      return test(
        Math.max(battle.playerStatuses.voltage, mate?.voltage ?? 0) >= 2 || hp >= 12,
        '2 电压或打掉 12 生命',
      );
    case 'alternating':
      return test(
        swapped || (c?.alternations ?? 0) + (mate?.alternations ?? 0) > 0,
        '攻击与非攻击交替',
      );
    case 'spend':
      return test(spent >= 3, '花费 3 能量 ' + Math.min(3, spent) + '/3');
    case 'pierce':
      return test(!!enemy.topicShield?.shattered || answers > 0, '破盾或答对一题');
    case 'reverse':
      return test(first === 'attack' && lastAttack === false, '攻击开头，非攻击结尾');
    case 'orbit':
      return test(atk >= 2, '打 2 张攻击牌');
    case 'exhaust':
      return test(
        (c?.exhausts ?? 0) + (c?.shuffles ?? 0) + (mate?.exhausts ?? 0) + (mate?.shuffles ?? 0) >
          0 || answers > 0,
        '消耗、洗牌或答对',
      );
    case 'precision':
      return test(answers >= 2 || (answers > 0 && hp >= 12), '答对两题或答对并破 12 血');
    case 'shift':
      return test(
        (c?.shifts ?? 0) + (mate?.shifts ?? 0) > 0 ||
          !!mate?.edge ||
          battle.playerStatuses.phase === 'edge',
        '换相或到达端点',
      );
    case 'thermal':
      return test(block >= 6 && hp > 0, '有 6 盾且打掉生命');
    case 'burst':
      return test(hp >= 12, '打掉 12 生命');
    case 'optics':
      return test((first === 'attack' && answers > 0) || block >= 12, '攻击开头并答对或 12 盾');
    case 'balance':
      return test(atk === guards && atk > 0, '攻击、防御等量且非零');
    case 'entropy':
      return test(enemy.statuses.decay >= 4 || answers > 0, '4 衰变或答对一题');
    case 'tidal':
      return battle.turn % 2
        ? test(atk >= 2, '奇数轮打 2 张攻击')
        : test(block >= 10, '偶数轮叠 10 盾');
    case 'resist':
      return test(
        enemy.statuses.dampingTurns > 0 || (answers > 0 && block >= 8),
        '虚弱或答对并叠 8 盾',
      );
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

// Three responses in each pool. Fulfilling the tell also cancels this effect.
// The preview, field guide and enemy turn all share this calculation.
export function unopposed(rank: Rank, counter: Counter, layer: number) {
  if (rank === 'study') return;
  switch (counter) {
    case 'pair':
    case 'momentum':
    case 'brake':
    case 'spend':
    case 'orbit':
    case 'ground':
    case 'burst':
    case 'entropy':
    case 'tidal':
      return { strength: 2, guard: 0, weaken: 0, label: '力量 +2' };
    case 'chain':
    case 'conserve':
    case 'deflect':
    case 'flux':
    case 'pierce':
    case 'precision':
    case 'thermal':
    case 'balance':
    case 'anchor': {
      const guard = 8 + 2 * layer;
      return { strength: 0, guard, weaken: 0, label: '护盾 +' + guard };
    }
    case 'bank':
    case 'cross':
    case 'rhythm':
    case 'alternating':
    case 'reverse':
    case 'exhaust':
    case 'shift':
    case 'optics':
    case 'resist':
      return { strength: 0, guard: 0, weaken: 1, label: '施加虚弱' };
    default:
      counter satisfies never;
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
  if (run.itinerary && power) {
    const i = combatDepth(run);
    if (enemy.tier === 'boss') {
      const nominal = [16, 21, 26][run.study ? actAt(run.floor) : i % 3]!;
      // Normalize a heavy move before per-hit rounding. Keep combo hits distinct.
      if (move.counter)
        power = (summitAttack(i) / hits + enemy.statuses.strength) * RULES[run.rank].attack;
      else power *= summitAttack(i) / nominal;
      if (!battle.cooperative && run.rank !== 'study')
        power *=
          1.16 +
          Math.min(0.24, i * 0.075) +
          (run.rank === 'advanced' ? 0.04 : run.rank === 'star' ? 0.08 : 0);
      // A slow clock eventually forces a decision, with damage always shown in advance.
      power += Math.max(0, battle.turn - 6) * 0.65;
      // A warden whose shield is left up attacks harder from the third
      // turn on. The exact number is always included in the intent preview.
      if (run.study && battle.turn >= 3 && enemy.topicShield && !enemy.topicShield.shattered)
        power += (8 + actAt(run.floor) * 5 + Math.min(6, battle.turn - 3)) / hits;
    } else
      power *=
        enemy.tier === 'elite'
          ? 0.74 + 0.1 * Math.min(3, i) + 0.045 * Math.max(0, i - 3)
          : 1 + 0.04 * i;
  }
  if (enraged) power *= 1.15;
  if (battle.cooperative && power) {
    // One counterattack per party round. Late rounds discourage endless blocking.
    power =
      power *
        (run.rank === 'study'
          ? 1.36
          : run.rank === 'standard'
            ? run.itinerary
              ? 1.93
              : 2.02
            : 1.98) +
      Math.max(0, battle.turn - 4);
    if (battle.partySize) {
      const perAlly = run.rank === 'study' ? 0.35 : run.rank === 'standard' ? 0.45 : 0.5;
      power *= 1 + perAlly * (battle.partySize - 2);
    }
  }
  if (countered && move.counter === 'ground') hits--;
  else if (countered) power *= 0.5;
  if (enemy.statuses.dampingTurns > 0) power *= 0.75;
  if (battle.playerStatuses.cushionTurns > 0) power *= 0.75;
  const damage = Math.max(0, Math.round(power));
  const backlash =
    run.itinerary && !countered && move.counter
      ? unopposed(run.rank, move.counter, combatDepth(run))
      : undefined;
  return { damage, hits, total: damage * hits, enraged, countered, backlash };
}
