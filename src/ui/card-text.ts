import type { CardDef, CardEffect, CardStats, EffectType } from '../core/types.js';

// Derive the compact combat text from the actual effects, in resolution order.
// The longer physics note and full sentences are reserved for card details.
const labels: Record<EffectType, (n: number) => string> = {
  damage: (n) => '伤害 ' + n,
  damage_all: (n) => '全体伤害 ' + n,
  damage_from_buffer: (n) => (n === 1 ? '伤害等于护盾' : '伤害为护盾 ×' + n),
  buffer: (n) => '护盾 +' + n,
  draw: (n) => '抽 ' + n,
  energy: (n) => '能量 +' + n,
  gain_momentum: (n) => '动量 +' + n,
  gain_cushion_turns: (n) => '减伤25% ×' + n + '回合',
  gain_terminal_velocity: (n) => '每回合抽 ' + n + '、护盾 +' + 3 * n,
  gain_elastic_store: (n) => '储能 +' + n,
  apply_damping: (n) => '虚弱 ' + n + '回合',
  apply_stress: (n) => '易伤 ' + n + '回合',
  apply_turbulence: (n) => '湍流 +' + n,
  heal: (n) => '生命 +' + n,
  multiply_momentum: (n) => '动量 ×' + n,
  spend_momentum: (n) => '耗尽动量，每层伤害 +' + n,
  voltage: (n) => '电压 +' + n,
  discharge: (n) => '放电 ' + n + ' + 电压²',
  flux_guard: (n) => '护盾 +' + n + ' + 电压',
  phase_strike: (n) => '伤害 ' + n + '（平衡位 +3）',
  phase_guard: (n) => '护盾 +' + n + '（端点 +3）',
  shift_phase: () => '切换相位',
  decay: (n) => '衰变 +' + n,
};
export const effectText = (effect: CardEffect, phaseBonus = 3) => {
  const text = labels[effect.type](effect.value);
  if (effect.type === 'phase_guard' || effect.type === 'phase_strike')
    return text.replace('+3）', '+' + phaseBonus + '）');
  return text;
};
export function shortCardText(def: CardDef, stats: CardStats, phaseBonus = 3, voltage?: number) {
  const parts = stats.baseEffects.map((e) =>
    e.type === 'discharge' && voltage !== undefined
      ? '放电 ' + (e.value + voltage ** 2) + '（含电压）'
      : effectText(e, phaseBonus),
  );
  if (def.grantsInertia) parts.push('惯性 +1');
  if (def.exhaustOnPlay || def.category === 'power') parts.push('消耗');
  return parts.join(' · ');
}
export function shortBonusText(stats: CardStats, phaseBonus = 3) {
  return (stats.chargeBonusEffects ?? []).map((e) => effectText(e, phaseBonus)).join(' · ');
}
