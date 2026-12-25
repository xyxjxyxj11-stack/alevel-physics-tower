import { describe, it, expect } from 'vitest';
import { createBattleState, endPlayerTurn, playCard } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { bossTactic, unopposed, enemyHealth, forecast, RANKS } from '../src/core/difficulty.js';
import {
  currentUnit,
  expectedBoss,
  guards,
  itinerary,
  layerUnit,
  questionFloor,
  shownLayer,
  totalLayers,
  wardens,
} from '../src/core/expedition.js';
import { engineIds } from '../src/core/expansion.js';
import { SeededRng } from '../src/core/prng.js';
import {
  createNewRun,
  enterMapNode,
  getAvailableNextNodes,
  proceedAfterBattleVictory,
  finishRewardPhase,
  withRunRng,
  buyShopCard,
  pickRewardCard,
  leaveShopPhase,
  leaveRestPhase,
} from '../src/core/run-engine.js';
import {
  makeTeam,
  teamStep,
  teamLength,
  teamFloor,
  teamBoss,
  teamLayer,
  routeOptions,
  resumeTeam,
} from '../src/core/team.js';
import {
  inferBaseUnitFromTopic,
  parseUnitMode,
  type Counter,
  type PhysicsUnitId,
  type BattleState,
  type RunState,
} from '../src/core/types.js';
import { duoBot } from '../scripts/duo-balance.js';
const all = 'U1+U4+U5';
const modes: PhysicsUnitId[] = ['U1', 'U4', 'U5', 'U1+U4', 'U1+U5', 'U4+U5', all];
const cat = getCatalogForUnit(all);
const fixture = (unitId: PhysicsUnitId = all, seedString = 'NOVA') =>
  createNewRun({ legacy3: true, unitId, seedString, startedAtMs: 0 }, getCatalogForUnit(unitId));
const complete = (r: RunState) => {
  for (const e of r.battle!.enemies) e.hp = 0;
  r.battle!.victory = true;
  proceedAfterBattleVictory(r, getCatalogForUnit(r.unitId));
};
describe('v3 chapter routes', () => {
  it('has exactly one fixed encounter from each of nine nonoverlapping pools, stable across runs', () => {
    expect(wardens.size).toBe(27);
    expect(new Set([...wardens.values()].map((w) => w.counter)).size).toBe(27);
    const seen = new Set<string>();
    for (let n = 0; n < 500; n++) {
      const seed = 'DEST-' + n;
      const ids = itinerary(seed, all);
      for (const id of ids) seen.add(id);
      expect(itinerary(seed, 'U4+U5')).toEqual(ids.slice(3));
      expect(itinerary(seed, 'U1')).toEqual(ids.slice(0, 3));
      expect(new Set(ids).size).toBe(9);
    }
    expect(seen).toEqual(new Set(wardens.keys()));
  });
  for (const unit of modes)
    it(unit + ' connects every route, keeps rewards, then ends exactly at the final boss', () => {
      const r = fixture(unit);
      const catalog = getCatalogForUnit(unit);
      const layers = 3 * parseUnitMode(unit).length;
      expect(totalLayers(unit)).toBe(layers);
      expect(r.mapNodes.filter((n) => n.type === 'boss')).toHaveLength(layers);
      const reachable = new Set(getAvailableNextNodes(r).map((n) => n.id));
      for (const node of r.mapNodes) {
        expect(reachable.has(node.id)).toBe(true);
        expect(node.nextIds.length > 0).toBe(node.floor !== 5 * layers);
        for (const id of node.nextIds) {
          expect(r.mapNodes.find((n) => n.id === id)?.floor).toBe(node.floor + 1);
          reachable.add(id);
        }
        if (node.floor % 5 === 2)
          expect(
            node.nextIds.some((id) => r.mapNodes.find((n) => n.id === id)?.type === 'shop'),
          ).toBe(true);
      }
      let bought = false;
      for (let i = 0; i < layers; i++) {
        const u = layerUnit(unit, i);
        const entry = getAvailableNextNodes(r);
        expect(entry.map((n) => n.lane)).toEqual([0, 1, 2]);
        expect(shownLayer(r)).toBe(i);
        const preview = expectedBoss(r)!;
        expect(guards(u, i % 3)).toContain(preview);
        expect(
          new Set(guards(u, i % 3).map((w) => unopposed('standard', w.counter, i)!.label)).size,
        ).toBe(3);
        const energy = entry.find((n) => n.lane === 1)!;
        enterMapNode(r, energy.id, catalog);
        expect(currentUnit(r)).toBe(u);
        expect(questionFloor(r)).toBe((i % 3) * 5 + 1);
        expect(r.battle!.energy).toBeGreaterThanOrEqual(4);
        expect(r.battle!.enemies.every((e) => inferBaseUnitFromTopic(e.topic) === u)).toBe(true);
        complete(r);
        if (i % 3 === 0) {
          expect(r.reward!.cardChoices.map((c) => c.defId)).toEqual(engineIds(u));
          pickRewardCard(r, r.reward!.cardChoices[2]!.uid);
        }
        finishRewardPhase(r, catalog);
        const elite = getAvailableNextNodes(r).find((n) => n.type === 'elite')!;
        enterMapNode(r, elite.id, catalog);
        const count = r.relicIds.length;
        complete(r);
        expect(r.relicIds.length).toBe(count + 1);
        finishRewardPhase(r, catalog);
        const shop = getAvailableNextNodes(r).find((n) => n.type === 'shop')!;
        enterMapNode(r, shop.id, catalog);
        if (!bought) {
          for (const id of engineIds(u).slice(0, 2)) {
            const product = r.shop!.cards.find((s) => s.card.defId === id)!;
            expect(product.price).toBe(39);
            expect(buyShopCard(r, product.uid)).toBe(true);
          }
          bought = true;
        }
        leaveShopPhase(r);
        enterMapNode(r, getAvailableNextNodes(r)[0]!.id, catalog);
        leaveRestPhase(r);
        const next = getAvailableNextNodes(r);
        expect(next).toHaveLength(1);
        expect(next[0]!.bossId).toBe(preview.id);
        enterMapNode(r, next[0]!.id, catalog);
        expect(r.battle!.enemies[0]!.defId).toBe(preview.id);
        expect(r.battle!.enemies[0]!.maxHp).toBe(
          enemyHealth(r, catalog.enemies.find((d) => d.id === preview.id)!),
        );
        expect(r.battle!.energy).toBeGreaterThanOrEqual(4);
        complete(r);
        expect(r.stats.bossesDefeated).toBe(i + 1);
        if (i === layers - 1) break;
        expect(r.phase).toBe('reward');
        const before = r.gold;
        const choices = r.reward!.bossRelics!;
        if (!i && !r.relicIds.includes('loop_dynamo')) expect(choices).toContain('loop_dynamo');
        expect(new Set(choices).size).toBe(3);
        const persisted = JSON.stringify(r);
        finishRewardPhase(r, catalog, 'does_not_exist');
        expect(JSON.stringify(r)).toBe(persisted);
        r.hp = 20;
        finishRewardPhase(r, catalog, choices[0]);
        finishRewardPhase(r, catalog, choices[0]);
        expect(r.hp).toBeGreaterThan(20);
        expect(r.relicIds.filter((d) => d === choices[0])).toHaveLength(1);
        expect(r.gold).toBe(before + 50);
        expect(
          engineIds(parseUnitMode(unit)[0]!).every((id) => r.deck.some((c) => c.defId === id)),
        ).toBe(true);
      }
      expect(r.phase).toBe('victory');
      expect(r.floor).toBe(5 * layers);
    });
  it('draws current chapter questions even when using an earlier fixed charge card', () => {
    for (const i of [3, 4, 5, 6, 7, 8]) {
      const r = fixture();
      r.floor = i * 5 + 1;
      const u = layerUnit(all, i);
      r.battle = createBattleState(
        r,
        [cat.enemies.find((e) => inferBaseUnitFromTopic(e.topic) === u)!],
        cat,
        new SeededRng(56),
      );
      r.battle.hand = [{ defId: 'mx_trim', upgraded: true, uid: 'carry' }];
      const result = withRunRng(r, (rng) => playCard(r, 'carry', true, undefined, cat, rng));
      expect(result.startedQuiz).toBe(true);
      expect(inferBaseUnitFromTopic(r.battle.pendingQuiz!.question.topic)).toBe(u);
    }
  });
});

// Use the actual fight preview and then pass the turn. The values below cover
// the minimum counter conditions and include the end-of-turn momentum decay case.
function setCounter(c: Counter, b: BattleState) {
  const s = b.circuit!;
  switch (c) {
    case 'brake':
      b.damageThisTurn = 18;
      break;
    case 'ground':
      b.discharged = true;
      break;
    case 'anchor':
      b.playerBuffer = 10;
      break;
    case 'pair':
    case 'balance':
      s.attacks = s.guards = 1;
      break;
    case 'chain':
      b.playsThisTurn = 3;
      break;
    case 'bank':
      b.playsThisTurn = 1;
      b.energy = 1;
      break;
    case 'momentum':
      b.playerStatuses.momentum = 2;
      break;
    case 'cross':
      s.firstType = 'defense';
      break;
    case 'conserve':
      b.playsThisTurn = 2;
      break;
    case 'deflect':
      s.guards = 2;
      break;
    case 'rhythm':
      b.playsThisTurn = 4;
      break;
    case 'flux':
      b.playerStatuses.voltage = 2;
      break;
    case 'alternating':
      s.alternations = 1;
      break;
    case 'spend':
      s.spent = 3;
      break;
    case 'pierce':
      b.quizAnsweredThisTurn = 1;
      break;
    case 'reverse':
      s.firstType = 'attack';
      s.hasLast = true;
      s.lastAttack = false;
      break;
    case 'orbit':
    case 'tidal':
      s.attacks = 2;
      break;
    case 'exhaust':
      s.shuffles = 1;
      break;
    case 'precision':
      b.quizAnsweredThisTurn = 2;
      break;
    case 'shift':
      s.shifts = 1;
      break;
    case 'thermal':
      b.playerBuffer = 6;
      b.damageThisTurn = 1;
      break;
    case 'burst':
      b.damageThisTurn = 12;
      break;
    case 'optics':
      b.playerBuffer = 12;
      break;
    case 'entropy':
      b.enemies[0]!.statuses.decay = 4;
      break;
    case 'resist':
      b.playerBuffer = 8;
      b.quizAnsweredThisTurn = 1;
      break;
    default:
      c satisfies never;
  }
}
describe('boss telegraphs', () => {
  for (const rank of RANKS)
    it(
      rank + ' increases health and heavy damage at every gate and resolves each preview exactly',
      () => {
        for (const mode of modes) {
          const r = fixture(mode);
          r.rank = rank;
          r.relicIds = [];
          r.maxHp = 1000;
          const chapters = getCatalogForUnit(mode);
          let previousHealth = 0,
            previousHit = 0;
          for (let i = 0; i < totalLayers(mode); i++) {
            r.floor = 5 * (i + 1);
            let top = 0,
              hp = 0;
            for (const w of guards(layerUnit(mode, i), i % 3)) {
              const def = chapters.enemies.find((d) => d.id === w.id)!;
              expect(def.name.endsWith(w.name)).toBe(true);
              expect(def.moves.some((m) => m.name === w.signature && m.counter === w.counter)).toBe(
                true,
              );
              for (const move of def.moves.filter((m) => m.counter)) {
                r.hp = 1000;
                r.phase = 'battle';
                const rng = new SeededRng(3);
                const b = (r.battle = createBattleState(r, [def], chapters, rng));
                const e = b.enemies[0]!;
                e.nextMove = move;
                b.playerBuffer = b.playerStatuses.voltage = b.playerStatuses.momentum = 0;
                b.playerStatuses.phase = 'centre';
                const raw = forecast(r, b, e).total;
                const exposed = forecast(r, b, e).backlash;
                if (rank === 'study') expect(exposed).toBeUndefined();
                else {
                  expect(exposed).toBeDefined();
                  const parallel = structuredClone(r);
                  endPlayerTurn(parallel, chapters, new SeededRng(3));
                  const foe = parallel.battle!.enemies[0]!;
                  expect(foe.buffer).toBe(exposed!.guard + (move.buffer ?? 0));
                  expect(foe.statuses.strength).toBe(exposed!.strength + (move.gainStrength ?? 0));
                  expect(parallel.battle!.playerStatuses.weakenedTurns).toBe(
                    exposed!.weaken + (move.applyPlayerDamping ?? 0),
                  );
                }
                expect(bossTactic(e, b)?.met, w.name).toBe(false);
                expect(e.maxHp).toBeGreaterThan(previousHealth);
                expect(
                  raw,
                  mode + ' ' + w.name + ' #' + (i + 1) + ' vs ' + previousHit,
                ).toBeGreaterThan(previousHit);
                hp = Math.max(hp, e.maxHp);
                top = Math.max(top, raw);
                setCounter(w.counter, b);
                const f = forecast(r, b, e);
                expect(f.countered, w.name).toBe(true);
                expect(f.backlash).toBeUndefined();
                expect(f.total, w.name).toBeLessThan(raw);
                const expectedLoss = Math.max(0, f.total - b.playerBuffer);
                endPlayerTurn(r, chapters, rng);
                expect(1000 - r.hp, w.name).toBe(expectedLoss);
                expect(e.statuses.strength).toBe(move.gainStrength ?? 0);
                expect(e.buffer).toBe(move.buffer ?? 0);
                expect(b.playerStatuses.weakenedTurns).toBe(move.applyPlayerDamping ?? 0);
              }
            }
            previousHit = top;
            previousHealth = hp;
          }
        }
      },
    );
});
describe('relay expedition', () => {
  for (const mode of modes)
    it('keeps ' + mode + ' forecasts and chapter order, including both decks upon replay', () => {
      const t = makeTeam({ unitId: mode, seed: 'TWO-PILOTS', rank: 'study' }, 3);
      const rng = new SeededRng('together');
      expect(teamLength(t)).toBe(totalLayers(mode) * 3);
      const seen: string[] = [];
      for (let k = 0; k < 5999 && t.phase !== 'defeat' && t.phase !== 'victory'; k++) {
        if (t.phase === 'route' && teamBoss(t)) {
          const boss = routeOptions(t)[0]!;
          const i = teamLayer(t),
            r = t.players[t.active]!;
          expect(boss.id).toBe(expectedBoss(r, i)?.id);
          seen.push(boss.id);
          const preview = enemyHealth({ ...r, floor: teamFloor(t) }, boss, true);
          expect(teamStep(t, t.active, { type: 'route', index: 0 })).toBe(true);
          expect(r.battle!.enemies[0]!.hp).toBe(preview);
          expect(t.players[0].battle!.enemies).toBe(t.players[1].battle!.enemies);
        } else duoBot(t, 1, rng);
      }
      expect(t.phase).toBe('victory');
      expect(seen).toEqual(t.players[0].itinerary);
      const copy = resumeTeam(JSON.parse(JSON.stringify(t.save)));
      expect(copy.phase).toBe('victory');
      for (const seat of [0, 1] as const) {
        const r = t.players[seat],
          restored = copy.players[seat];
        expect(r.stats.bossesDefeated).toBe(totalLayers(mode));
        expect(r.relicIds).toContain('loop_dynamo');
        expect(restored.relicIds).toEqual(r.relicIds);
        expect(restored.deck).toEqual(r.deck);
        expect(restored.hp).toBe(r.hp);
        expect(restored.usedQuestionIds).toEqual(r.usedQuestionIds);
      }
    });
});
