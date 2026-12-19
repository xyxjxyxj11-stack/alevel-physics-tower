import type { CardDef, CardStats } from '../core/types.js';
import { effectText } from '../core/effect-text.js';
export { effectText } from '../core/effect-text.js';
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
