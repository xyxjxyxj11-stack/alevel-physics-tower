import { describe, it, expect } from 'vitest';
import { getCatalogForUnit } from '../src/core/catalog.js';
import {
  createNewRun,
  enterMapNode,
  getAvailableNextNodes,
  finishRewardPhase,
  proceedAfterBattleVictory,
  leaveRestPhase,
  leaveShopPhase,
  leaveEventPhase,
  restHeal,
  applyEventOutcome,
} from '../src/core/run-engine.js';
import {
  studyFor,
  studyAt,
  themeFor,
  physicsOnly,
  COURSE_IDS,
  TOTAL_FLOORS,
} from '../src/core/courses.js';
import {
  expectedBoss,
  guards,
  routeUnit,
  routeStudy,
  tourItinerary,
  tourUnit,
  wardens,
} from '../src/core/expedition.js';
import {
  makeTeam,
  teamActor,
  teamStep,
  teamStop,
  resumeTeam,
  teamBoss,
  teamLength,
  teamFloor,
} from '../src/core/team.js';
import { SeededRng } from '../src/core/prng.js';
import { enemyHealth, RANKS } from '../src/core/difficulty.js';
import { duoBot } from '../scripts/duo-balance.js';
import type { PhysicsUnitId, RunState } from '../src/core/types.js';
const scopes = [
  ...['U1', 'U4', 'U5', 'U1+U4', 'U1+U5', 'U4+U5', 'U1+U4+U5'].map((id) =>
    studyFor(id as PhysicsUnitId),
  ),
  ['chem-U3'],
  ['physics-U5', 'bio-U2'],
  ['math-D1', 'bio-U6'],
  ['math-M2', 'physics-U4', 'acc-U2'],
  COURSE_IDS,
];

describe('v4 3 × 20', () => {
  for (const study of scopes)
    it(
      'keeps every branch connected and advances exactly one floor ' +
        (study.length === 38 ? 'all' : study.join(',')),
      () => {
        const cat = getCatalogForUnit(themeFor(study));
        let r = createNewRun({ study, seedString: 'SIXTY', startedAtMs: 0 }, cat);
        expect(r.itinerary).toHaveLength(3);
        expect(r.mapNodes.filter((n) => n.type === 'boss').map((n) => n.floor)).toEqual([
          20, 40, 60,
        ]);
        expect(r.mapNodes.filter((n) => n.treasure).map((n) => n.floor)).toEqual([10, 30, 50]);
        const reachable = new Set(getAvailableNextNodes(r).map((n) => n.id));
        for (const node of r.mapNodes) {
          expect(reachable.has(node.id)).toBe(true);
          expect(node.nextIds.length === 0).toBe(node.floor === TOTAL_FLOORS);
          for (const id of node.nextIds) {
            expect(r.mapNodes.find((n) => n.id === id)?.floor).toBe(node.floor + 1);
            reachable.add(id);
          }
        }
        expect(() => enterMapNode(r, 'F60-C1', cat)).toThrow();
        const gates: number[] = [];
        // This structural traversal isolates reward, route and transition logic.
        // The separate SPIN-83 proofs play every turn without editing an enemy.
        for (let f = 1; f <= 60; f++) {
          expect(r.phase).toBe('map');
          const nodes = getAvailableNextNodes(r);
          expect(nodes.every((n) => n.floor === f)).toBe(true);
          const n = nodes.find((n) => n.type === 'elite') ?? nodes[0]!;
          enterMapNode(r, n.id, cat);
          expect(routeStudy(r)).toEqual(studyAt(study, f));
          const prior = [...r.relicIds];
          if (r.battle) {
            if (n.type === 'boss') {
              expect(r.battle.enemies[0]!.defId).toBe(expectedBoss(r)!.id);
              gates.push(r.battle.enemies[0]!.maxHp);
            }
            if (n.ambush) expect(r.battle.enemies).toHaveLength(2);
            r.battle.victory = true;
            proceedAfterBattleVictory(r, cat);
            if (n.type === 'elite') {
              expect(r.reward?.relicDroppedId).toBeTruthy();
              expect(r.reward?.relicClaimed).toBe(true);
              expect(r.relicIds).toContain(r.reward!.relicDroppedId);
            }
          }
          if (r.phase === 'reward') {
            const deck = structuredClone(r.deck);
            if (n.treasure || n.type === 'boss')
              expect(r.reward?.bossRelics?.length).toBeGreaterThan(0);
            finishRewardPhase(r, cat);
            if (n.treasure || n.type === 'boss' || n.type === 'elite')
              expect(r.relicIds.length).toBe(prior.length + 1);
            expect(r.relicIds.slice(0, prior.length)).toEqual(prior);
            expect(r.deck).toEqual(deck);
          } else if (r.phase === 'shop') leaveShopPhase(r);
          else if (r.phase === 'rest') {
            restHeal(r, cat);
            leaveRestPhase(r);
          } else if (r.phase === 'event') {
            const mission = r.activeEvent!.def.course;
            if (physicsOnly(study)) expect(mission).toBeUndefined();
            else expect(studyAt(study, f)).toContain(mission);
            const choice = r.activeEvent!.def.options.find((o) => !o.requiresQuiz)!;
            applyEventOutcome(r, choice.onPass, cat);
            leaveEventPhase(r);
          }
          if (f === 20 || f === 40) r = JSON.parse(JSON.stringify(r)) as RunState;
        }
        expect(gates).toHaveLength(3);
        expect(gates[0]!).toBeLessThan(gates[1]!);
        expect(gates[1]!).toBeLessThan(gates[2]!);
        expect(r.floor).toBe(60);
        expect(r.phase).toBe('victory');
        expect(r.stats.bossesDefeated).toBe(3);
        expect(r.mapNodes.filter((n) => n.visited)).toHaveLength(60);
      },
    );
  it('selects one of three distinct counters at each of the nine gates with strictly increasing HP at every rank', () => {
    expect(wardens.size).toBe(27);
    for (const theme of ['U1', 'U4', 'U5'] as const) {
      const cat = getCatalogForUnit(theme);
      const r = createNewRun({ unitId: theme, seedString: 'GATES' }, cat);
      for (const rank of RANKS) {
        let hp = 0;
        for (const i of [0, 1, 2]) {
          const pool = guards(theme, i);
          expect(new Set(pool.map((g) => g.counter)).size).toBe(3);
          const seen = new Set(
            Array.from({ length: 120 }, (_, j) => tourItinerary('test-' + j, theme)[i]),
          );
          expect(seen).toEqual(new Set(pool.map((g) => g.id)));
          const floor = (i + 1) * 20;
          expect(routeUnit({ ...r, floor })).toBe(tourUnit(theme, i));
          const health = pool.map((g) =>
            enemyHealth({ ...r, rank, floor }, cat.enemies.find((e) => e.id === g.id)!),
          );
          expect(Math.min(...health)).toBeGreaterThan(hp);
          hp = Math.max(...health);
        }
      }
    }
  });
  for (const study of [['math-P3', 'chem-U5'], ['physics-U2', 'bio-U5', 'econ-U3'], COURSE_IDS])
    it(
      'round-trips co-op, scoped quizzes, shops, camps, chests and 3 bosses for ' +
        study.length +
        ' units',
      () => {
        const t = makeTeam({ study, unitId: themeFor(study), seed: 'COURSERUN', rank: 'study' });
        expect(teamLength(t)).toBe(60);
        const rng = new SeededRng(821),
          bosses: number[] = [],
          stops: number[] = [],
          seen = new Set<number>();
        let attempts = 0;
        for (let n = 0; n < 5999 && t.phase !== 'defeat' && t.phase !== 'victory'; n++) {
          const f = teamFloor(t);
          if (t.phase === 'route') {
            seen.add(f);
            if (teamBoss(t)) bosses.push(f);
            const stop = teamStop(t);
            if (stop) {
              stops.push(f);
              const before = JSON.stringify(t);
              expect(teamStep(t, teamActor(t), { type: 'route', index: 9 })).toBe(false);
              expect(JSON.stringify(t)).toBe(before);
              if ([10, 30, 50].includes(f)) {
                const item = stop.options[0]!;
                expect(teamStep(t, teamActor(t), { type: 'route', index: 0 })).toBe(true);
                for (const player of t.players) expect(player.relicIds).toContain(item.relic);
                expect(JSON.stringify(resumeTeam(t.save))).toBe(JSON.stringify(t));
                continue;
              }
            }
          }
          const q = t.players[t.active]!.battle?.pendingQuiz?.question;
          if (q) {
            expect(studyAt(study, f)).toContain(q.course);
            attempts++;
          }
          duoBot(t, 1, rng, true);
        }
        expect(t.phase).toBe('victory');
        expect(attempts).toBeGreaterThan(30);
        expect(seen.size).toBe(60);
        expect(bosses).toEqual([20, 40, 60]);
        expect(stops.length).toBe(24);
        expect(t.players[0].stats.bossesDefeated).toBe(3);
        expect(JSON.stringify(resumeTeam(t.save))).toEqual(JSON.stringify(t));
      },
    );
});
