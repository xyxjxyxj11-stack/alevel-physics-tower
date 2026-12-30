import {
  canChargeCard,
  endPlayerTurn,
  getCardDef,
  getCardStats,
  playCard,
  resolveBattleQuiz,
  type GameCatalog,
} from '../core/battle-engine.js';
import { getCatalogForUnit } from '../core/catalog.js';
import { beginImpacts, endImpacts } from '../core/impacts.js';
import { withRunRng } from '../core/run-engine.js';
import type { BattleState, RunState } from '../core/types.js';

export interface CardOutcome {
  loss: number;
  dealt: number;
  defeat: boolean;
  victory: boolean;
}

export interface CardPreview {
  direct: CardOutcome;
  charged?: CardOutcome;
}

// Replay exactly one action on a private copy. Keep the question draw in the
// seeded sequence: it can change which cards get shuffled during resolution.
// Only the resulting health loss is exposed. Nothing is recorded or saved.
function simulate(
  run: RunState,
  snapshot: string,
  cat: GameCatalog,
  uid: string,
  target: string,
  charge: boolean,
): CardOutcome | undefined {
  const battle: BattleState = JSON.parse(snapshot);
  const copy: RunState = {
    ...run,
    battle,
    stats: { ...run.stats },
    usedQuestionIds: run.usedQuestionIds.slice(),
  };
  const play = withRunRng(copy, (rng) => playCard(copy, uid, charge, target, cat, rng));
  if (play.error) return;
  if (charge) {
    const q = battle.pendingQuiz?.question;
    if (!q) return;
    const answer =
      q.kind === 'mcq'
        ? { kind: q.kind, selectedIndex: q.correctIndex }
        : { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit };
    if (!withRunRng(copy, (rng) => resolveBattleQuiz(copy, answer, cat, rng)).correct) return;
  }

  const dealt = battle.enemies.reduce(
    (total, foe, i) => total + run.battle!.enemies[i]!.hp - foe.hp,
    0,
  );
  // Count retaliation, independent of healing, victory rewards and next-turn effects.
  const hits = beginImpacts(battle);
  try {
    withRunRng(copy, (rng) => endPlayerTurn(copy, cat, rng));
    const loss = hits.reduce((n, hit) => n + (hit.kind === 'retaliation' ? hit.lost : 0), 0);
    return { loss, dealt, defeat: battle.defeat, victory: battle.victory };
  } finally {
    endImpacts(battle);
  }
}

const cache = new WeakMap<BattleState, { key: string; result?: CardPreview }>();

export function previewCard(run: RunState, uid: string, target: string): CardPreview | undefined {
  const b = run.battle;
  if (
    !b ||
    b.cooperative ||
    b.partySize ||
    b.partyTactic ||
    b.circuit?.partner ||
    b.pendingQuiz ||
    b.victory ||
    b.defeat ||
    !b.enemies.some((e) => e.uid === target && e.hp > 0)
  )
    return;
  const card = b.hand.find((c) => c.uid === uid);
  if (!card) return;
  const cat = getCatalogForUnit(run.unitId);
  const def = getCardDef(cat, card.defId);
  if (getCardStats(def, card.upgraded).cost > b.energy) return;
  const lit = canChargeCard(b, card, def);

  // Solo boards change on play, quiz resolution or turn advance. Never clone a
  // board, draw a question or run a second combat simulation on a repaint.
  const key = [
    uid,
    card.defId,
    card.upgraded,
    target,
    lit,
    b.turn,
    b.playsThisTurn,
    run.stats.questionsAttempted,
    run.rngState,
    b.energy,
    b.playerBuffer,
    run.hp,
  ].join('|');
  const previous = cache.get(b);
  if (previous?.key === key) return previous.result;
  let result: CardPreview | undefined;
  try {
    const snapshot = JSON.stringify(b);
    const direct = simulate(run, snapshot, cat, uid, target, false);
    if (direct) {
      const charged = lit ? simulate(run, snapshot, cat, uid, target, true) : undefined;
      result = { direct, charged };
    }
  } catch {
    // A missing legacy question or unsupported save should not block play.
  }
  cache.set(b, { key, result });
  return result;
}
