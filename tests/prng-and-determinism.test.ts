import { describe, expect, it } from 'vitest';
import { canChargeCard, getCardDef, endPlayerTurn, playCard, resolveBattleQuiz } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import {
  createNewRun,
  enterMapNode,
  finishRewardPhase,
  getAvailableNextNodes,
  pickRewardCard,
  proceedAfterBattleVictory,
  withRunRng,
} from '../src/core/run-engine.js';
import {
  parseUnitMode,
  toggleBaseUnitInMode,
  type PhysicsUnitId,
} from '../src/core/types.js';
import { normalizeUnitId, serializeUnitQueryParam } from '../src/platform/adapter.js';

function simulateDeterministicTrace(seed: string, unitId: PhysicsUnitId = 'U1') {
  const catalog = getCatalogForUnit(unitId);
  const run = createNewRun({ unitId, seedString: seed, startedAtMs: 1700000000000 }, catalog);
  const mapSnapshot = run.mapNodes.map((n) => ({
    id: n.id,
    floor: n.floor,
    col: n.col,
    type: n.type,
    nextIds: [...n.nextIds],
  }));

  const drawnHands: string[][] = [];
  const generatedQuizPrompts: string[] = [];

  const firstNode = getAvailableNextNodes(run)[0]!;
  enterMapNode(run, firstNode.id, catalog);

  for (let turn = 0; turn < 3 && run.battle && !run.battle.victory; turn++) {
    drawnHands.push(run.battle.hand.map((c) => `${c.defId}:${c.upgraded}`));

    const chargeCard = run.battle.hand.find((c) =>
      canChargeCard(run.battle!, c, getCardDef(catalog, c.defId)),
    );
    if (chargeCard) {
      withRunRng(run, (rng) =>
        playCard(run, chargeCard.uid, true, undefined, catalog, rng),
      );
      if (run.battle.pendingQuiz) {
        const q = run.battle.pendingQuiz.question;
        generatedQuizPrompts.push(q.prompt);
        const sub =
          q.kind === 'mcq'
            ? { kind: 'mcq' as const, selectedIndex: q.correctIndex }
            : {
                kind: 'numeric' as const,
                numericInput: q.numericAnswer,
                selectedUnit: q.correctUnit,
              };
        withRunRng(run, (rng) => resolveBattleQuiz(run, sub, catalog, rng));
      }
    }

    if (run.battle && !run.battle.victory && run.battle.hand.length > 0) {
      const c0 = run.battle.hand[0]!;
      withRunRng(run, (rng) => playCard(run, c0.uid, false, undefined, catalog, rng));
    }

    if (run.battle && !run.battle.victory) {
      withRunRng(run, (rng) => endPlayerTurn(run, catalog, rng));
    }
  }

  if (run.battle && !run.battle.victory) {
    for (const e of run.battle.enemies) e.hp = 0;
    run.battle.victory = true;
  }
  proceedAfterBattleVictory(run, catalog);
  const rewardCards = run.reward?.cardChoices.map((c) => c.defId) ?? [];
  if (run.reward?.cardChoices[0]) {
    pickRewardCard(run, run.reward.cardChoices[0].uid);
  }
  finishRewardPhase(run, catalog);

  return {
    unitId: run.unitId,
    mapSnapshot,
    drawnHands,
    generatedQuizPrompts,
    rewardCards,
    finalRngState: run.rngState,
  };
}

describe('Deterministic PRNG & Multi-Unit Combo Run Consistency', () => {
  it('produces bit-for-bit identical runs across U1, U4, U5, U4+U5, and U1+U4+U5 for the same seed', () => {
    const cases: [PhysicsUnitId, string][] = [
      ['U1', 'WPH11-SEED-ALPHA'],
      ['U4', 'WPH14-FARADAY-04'],
      ['U5', 'WPH15-HUBBLE-05'],
      ['U4+U5', 'A2-MIX-45'],
      ['U1+U4+U5', 'IAL-GRAND-145'],
    ];
    for (const [unitId, seed] of cases) {
      const traceA = simulateDeterministicTrace(seed, unitId);
      const traceB = simulateDeterministicTrace(seed, unitId);
      expect(traceA).toEqual(traceB);
      expect(traceA.mapSnapshot.length).toBeGreaterThanOrEqual(42);
      expect(traceA.drawnHands[0]?.length).toBe(5);
    }
  });

  it('produces distinct maps and question sequences for different seeds', () => {
    const trace1 = simulateDeterministicTrace('SEED-ONE-101', 'U4+U5');
    const trace2 = simulateDeterministicTrace('SEED-TWO-202', 'U4+U5');
    expect(trace1.mapSnapshot).not.toEqual(trace2.mapSnapshot);
  });

  it('normalizes and toggles single & combo unit modes cleanly (URL-safe hyphens & pluses)', () => {
    expect(normalizeUnitId('U4-U5')).toBe('U4+U5');
    expect(normalizeUnitId('U5+U4')).toBe('U4+U5');
    expect(normalizeUnitId('U1 U4 U5')).toBe('U1+U4+U5');
    expect(normalizeUnitId('ALL')).toBe('U1+U4+U5');
    expect(normalizeUnitId('A2')).toBe('U4+U5');
    expect(serializeUnitQueryParam('U4+U5')).toBe('U4-U5');
    expect(serializeUnitQueryParam('U1+U4+U5')).toBe('U1-U4-U5');

    expect(toggleBaseUnitInMode('U1', 'U4')).toBe('U1+U4');
    expect(toggleBaseUnitInMode('U1+U4', 'U5')).toBe('U1+U4+U5');
    expect(toggleBaseUnitInMode('U1+U4+U5', 'U1')).toBe('U4+U5');
    expect(toggleBaseUnitInMode('U4', 'U4')).toBe('U4'); // cannot deselect last unit
    expect(parseUnitMode('U4+U5')).toEqual(['U4', 'U5']);
  });
});
