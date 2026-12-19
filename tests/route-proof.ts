import { getCatalogForUnit } from '../src/core/catalog.js';
import { engineIds } from '../src/core/expansion.js';
import {
  canChargeCard,
  getCardDef,
  getCardStats,
  endPlayerTurn,
  startTopicShieldQuiz,
  playCard,
  resolveBattleQuiz,
} from '../src/core/battle-engine.js';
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
  drawRestReviewQuestion,
  submitRestReviewAndUpgrade,
  restHeal,
} from '../src/core/run-engine.js';
import type { Question, QuizSubmission, PhysicsBaseUnitId } from '../src/core/types.js';
const correct = (q: Question): QuizSubmission =>
  q.kind === 'mcq'
    ? { kind: q.kind, selectedIndex: q.correctIndex }
    : { kind: q.kind, selectedUnit: q.correctUnit, numericInput: q.numericAnswer };
export function proveNormalLoop(unitId: PhysicsBaseUnitId, seedString: string) {
  const cat = getCatalogForUnit(unitId);
  const r = createNewRun({ unitId, seedString, rank: 'standard', startedAtMs: 0 }, cat);
  const [attack, guard, trim] = engineIds(unitId) as [string, string, string];
  let best = 0,
    bestFloor = 0,
    gained = 0,
    bestTurn = 0,
    bestPlays = 0;
  for (let n = 0; n < 120; n++) {
    if (r.phase === 'victory' || r.phase === 'defeat') break;
    if (r.phase === 'map') {
      const next = getAvailableNextNodes(r);
      const dest =
        next.find((c) => c.lane === 1) ??
        next.find((c) => c.type === 'shop') ??
        next.find((c) => c.type === 'battle') ??
        next[0]!;
      enterMapNode(r, dest.id, cat);
    } else if (r.phase === 'reward' && r.reward) {
      if (r.floor === 1) pickRewardCard(r, r.reward.cardChoices.find((c) => c.defId === trim)!.uid);
      const loot = r.reward.bossRelics;
      const pick = ['loop_dynamo', 'loop_cadence', 'loop_burn_energy', 'loop_shuffle_guard'].find((id) =>
        loot?.includes(id),
      );
      finishRewardPhase(r, cat, pick);
    } else if (r.phase === 'rest') {
      const target = r.deck.find((c) => c.defId === trim && !c.upgraded);
      if (target) {
        const q = drawRestReviewQuestion(r, [], cat).question;
        submitRestReviewAndUpgrade(r, q, correct(q), target.uid);
      } else restHeal(r, cat);
      leaveRestPhase(r);
    } else if (r.phase === 'shop' && r.shop) {
      if (r.floor === 3)
        for (const id of [attack, guard]) {
          const item = r.shop.cards.find((d) => d.card.defId === id)!;
          if (!buyShopCard(r, item.uid)) throw Error(id);
        }
      leaveShopPhase(r);
    } else if (r.phase === 'battle' && r.battle) {
      const b = r.battle;
      if (b.victory) {
        proceedAfterBattleVictory(r, cat);
        continue;
      }
      const respond = () => {
        const q = b.pendingQuiz!.question;
        withRunRng(r, (random) => resolveBattleQuiz(r, correct(q), cat, random));
      };
      const shielded = b.enemies.find(
        (e) => e.hp > 0 && e.topicShield && !e.topicShield.shattered && !e.topicShield.cooldownThisTurn,
      );
      if (shielded) {
        withRunRng(r, (random) => startTopicShieldQuiz(r, shielded.uid, cat, random));
        respond();
      }
      for (let i = 0; i < 60 && !b.victory; i++) {
        const legal = b.hand.filter(
          (c) => getCardStats(getCardDef(cat, c.defId), c.upgraded).cost <= b.energy,
        );
        if (!legal.length) break;
        const eligible = [...b.hand, ...b.drawPile, ...b.discardPile].some(
          (c) => getCardDef(cat, c.defId).rarity === 'starter',
        );
        const priority = (id: string) =>
          id === trim && eligible
            ? 10
            : id === attack
              ? 9
              : id === guard
                ? 8
                : getCardDef(cat, id).category === 'attack'
                  ? 6
                  : id === trim
                    ? 0
                    : 2;
        const chosen = legal.sort((x, y) => priority(y.defId) - priority(x.defId))[0]!;
        if (!priority(chosen.defId)) break;
        const charge = canChargeCard(b, chosen, getCardDef(cat, chosen.defId));
        const foe = b.enemies.find((e) => e.hp > 0)!;
        const result = withRunRng(r, (random) => playCard(r, chosen.uid, charge, foe.uid, cat, random));
        if (result.error) throw Error(result.error);
        if (result.startedQuiz) respond();
        if (r.relicIds.includes('loop_dynamo') && b.circuit!.shuffles > best) {
          best = b.circuit!.shuffles;
          bestFloor = r.floor;
          bestTurn = b.turn;
          gained = b.circuit!.energyGained;
          bestPlays = b.playsThisTurn;
        }
      }
      if (!b.victory) withRunRng(r, (random) => endPlayerTurn(r, cat, random));
    } else throw Error('Unexpected ' + r.phase);
  }
  return { r, best, bestFloor, bestTurn, gained, bestPlays };
}
