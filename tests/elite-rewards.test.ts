import { describe, expect, it } from 'vitest';
import { duoBot } from '../scripts/duo-balance.js';
import { createBattleState } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { SeededRng } from '../src/core/prng.js';
import {
  availableRelics,
  claimRewardRelic,
  createNewRun,
  finishRewardPhase,
  pickRewardCard,
  proceedAfterBattleVictory,
  rewardRelic,
} from '../src/core/run-engine.js';
import { makeTeam, resumeTeam, teamActor, teamStep } from '../src/core/team.js';
import type { PhysicsUnitId } from '../src/core/types.js';

function victory(tier: 'normal' | 'elite' | 'boss', allOwned = false) {
  const cat = getCatalogForUnit('U4+U5');
  const r = createNewRun({ unitId: 'U4+U5', seedString: 'relic-test' }, cat);
  r.phase = 'battle';
  r.floor = tier === 'boss' ? 30 : 5;
  if (allOwned) r.relicIds = cat.relics.map((v) => v.id);
  r.battle = createBattleState(
    r,
    [cat.enemies.find((e) => e.tier === tier)!],
    cat,
    new SeededRng('battle'),
  );
  r.battle.victory = true;
  const owned = r.relicIds.slice(),
    max = r.maxHp;
  proceedAfterBattleVictory(r, cat);
  return { cat, r, owned, max };
}
describe('精英遗物', () => {
  it.each([true, false])('单人胜利时入账，选牌或跳过不再发第二次 %s', (pick) => {
    const { r, cat, owned } = victory('elite');
    const w = r.reward!;
    expect(w.relicClaimed).toBe(true);
    expect(w.goldEarned).toBeGreaterThanOrEqual(50);
    expect(w.cardChoices).toHaveLength(3);
    expect(r.relicIds).toEqual([...owned, w.relicDroppedId]);
    const copy = structuredClone(r);
    if (pick) pickRewardCard(copy, w.cardChoices[0]!.uid);
    claimRewardRelic(copy, cat);
    finishRewardPhase(copy, cat);
    expect(copy.relicIds).toEqual(r.relicIds);
    expect(copy.maxHp).toBe(r.maxHp);
    expect(copy.gold).toBe(r.gold + w.goldEarned);
    expect(copy.phase).toBe('map');
  });
  it('普通敌人与最终首领不触发精英奖励', () => {
    for (const tier of ['normal', 'boss'] as const) {
      const { r, owned } = victory(tier);
      expect(r.relicIds).toEqual(owned);
      expect(r.reward?.relicDroppedId).toBeFalsy();
      expect(r.phase).toBe(tier === 'boss' ? 'victory' : 'reward');
    }
  });
  it('收集完毕仍获得有实际效果的勋章', () => {
    const { r, cat, owned, max } = victory('elite', true);
    expect(availableRelics(r, cat)).toHaveLength(0);
    expect(rewardRelic(cat, r.reward!.relicDroppedId)?.name).toBe('精英勋章');
    expect(r.relicIds.length).toBe(owned.length + 1);
    expect(r.maxHp).toBe(max + 4);
    finishRewardPhase(r, cat);
    expect(r.maxHp).toBe(max + 4);
  });
  it.each<PhysicsUnitId>(['U1', 'U4', 'U5', 'U4+U5', 'U1+U4+U5'])(
    '双人 %s 每章连胜三场精英，双方各生效一次且回放一致',
    (unitId) => {
      const cat = getCatalogForUnit(unitId);
      const t = makeTeam({ unitId, seed: 'DUO-8', rank: 'study' });
      const rng = new SeededRng('route');
      const seen = new Set<string>();
      while (t.phase !== 'defeat' && t.phase !== 'victory') {
        if (t.phase !== 'rewards') {
          duoBot(t, 1, rng, true);
          continue;
        }
        if (t.elite) {
          const id = t.eliteRelicId!;
          expect(id).toBeTruthy();
          expect(seen.has(id)).toBe(false);
          seen.add(id);
          for (const seat of [0, 1] as const) {
            expect(t.players[seat].relicIds.filter((v) => v === id)).toHaveLength(1);
            expect(
              t.rewards[seat].some((key) => cat.cards.find((v) => v.id === key)?.rarity === 'rare'),
            ).toBe(true);
          }
          const restored = resumeTeam(structuredClone(t.save));
          expect(restored.eliteRelicId).toBe(id);
          for (const team of [t, restored]) {
            expect(team.players[0].hp).toBe(team.players[1].hp);
            expect(team.players[0].maxHp).toBe(team.players[1].maxHp);
            expect(team.players.map((p) => p.relicIds)).toEqual(t.players.map((p) => p.relicIds));
          }
        } else expect(t.eliteRelicId).toBeNull();
        const relics = t.players.map((p) => p.relicIds.slice());
        for (const index of [3, 0]) {
          expect(teamStep(t, teamActor(t), { type: 'reward', index })).toBe(true);
          expect(t.players.map((p) => p.relicIds)).toEqual(relics);
        }
      }
      expect(t.phase).toBe('victory');
      expect(seen.size).toBe(3 * unitId.split('+').length);
    },
  );
  it('旧记录按原规则重放，下一次击败精英才新增遗物', () => {
    const t = makeTeam({ unitId: 'U4+U5', seed: 'LEGACY-A', rank: 'study' }, 2);
    const rng = new SeededRng('legacy');
    t.save.preRelicMoves = 1600;
    while (t.stage < 2) duoBot(t, 1, rng, true);
    const old = structuredClone(t.save);
    delete old.preRelicMoves;
    const next = resumeTeam(old);
    expect(next.players.map((p) => p.relicIds)).toEqual(t.players.map((p) => p.relicIds));
    while (next.phase !== 'rewards') duoBot(next, 1, rng, true);
    expect(next.eliteRelicId).toBeTruthy();
    expect(resumeTeam(next.save).players[0].relicIds).toEqual(next.players[0].relicIds);
    expect(() => resumeTeam({ ...old, preRelicMoves: old.moves.length + 1 })).toThrow();
  });
});
