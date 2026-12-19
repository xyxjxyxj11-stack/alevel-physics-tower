import { forecast, RANKS, type Rank } from '../src/core/difficulty.js';
import {
  canChargeCard,
  endPlayerTurn,
  getCardDef,
  getCardStats,
  playCard,
  resolveBattleQuiz,
  startTopicShieldQuiz,
} from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { SeededRng } from '../src/core/prng.js';
import {
  applyEventOutcome,
  buyShopCard,
  buyShopRelic,
  claimRewardGold,
  claimRewardRelic,
  computeRunScore,
  createNewRun,
  enterMapNode,
  finishRewardPhase,
  getAvailableNextNodes,
  leaveEventPhase,
  leaveRestPhase,
  leaveShopPhase,
  pickRewardCard,
  proceedAfterBattleVictory,
  restHeal,
  withRunRng,
} from '../src/core/run-engine.js';
import {
  type PhysicsUnitId,
  type Question,
  type QuizSubmission,
  type RunState,
} from '../src/core/types.js';

const rank: Rank = RANKS.find((r) => process.argv[3] === r) ?? 'standard';
const preferLit = process.argv.includes('--prefer-lit');
let kind = 'none';

let numerics = 0,
  mcqs = 0;
function reply(q: Question, p: number, rng: SeededRng): QuizSubmission {
  let z = rng.next();
  if (q.kind === 'numeric') numerics++;
  else mcqs++;
  if (kind === 'longest' || kind === 'shield-longest') {
    if (q.kind === 'mcq') {
      let n = q.options.map((text) => Array.from(text).length);
      return { kind: 'mcq', selectedIndex: n.indexOf(Math.max(...n)) };
    }
    return { kind: 'numeric', timedOut: true };
  }
  if (kind === 'guess') {
    if (q.kind === 'mcq') return { kind: 'mcq', selectedIndex: Math.floor(z * q.options.length) };
    return { kind: 'numeric', timedOut: true };
  }
  return makeSubmission(q, z < p);
}

function makeSubmission(q: Question, shouldPass: boolean): QuizSubmission {
  if (q.kind === 'mcq') {
    const idx = shouldPass ? q.correctIndex : (q.correctIndex + 1) % 4;
    return { kind: 'mcq', selectedIndex: idx };
  }
  return {
    kind: 'numeric',
    numericInput: shouldPass ? q.numericAnswer : q.numericAnswer * 1.35 + 10,
    selectedUnit: shouldPass ? q.correctUnit : q.correctUnit,
  };
}

// Same route preferences, rest and event choices for all strategies.
function simulateFullRunBot(
  seed: string,
  useQuizzes: boolean,
  quizAccuracy: number,
  unitId: PhysicsUnitId = 'U1',
): RunState {
  const catalog = getCatalogForUnit(unitId);
  const botDecisionRng = new SeededRng(`BOT-DECISION-${unitId}-${seed}-true`);
  const run = createNewRun({ unitId, rank, seedString: seed, startedAtMs: 1700000000000 }, catalog);

  let safetySteps = 0;
  while (run.phase !== 'victory' && run.phase !== 'defeat' && safetySteps++ < 400) {
    if (run.phase === 'map') {
      const nexts = getAvailableNextNodes(run);
      const weights: Record<string, number> = { shop: 9, rest: 8, elite: 7, event: 6, battle: 5 };
      const sorted = [...nexts].sort((a, b) => (weights[b.type] ?? 5) - (weights[a.type] ?? 5));
      enterMapNode(run, sorted[0]!.id, catalog);
    } else if (run.phase === 'battle' && run.battle) {
      let guardTurns = 0;
      let lastHealth = Infinity,
        stalledTurns = 0;
      while (run.battle && !run.battle.victory && !run.battle.defeat && guardTurns++ < 60) {
        const b = run.battle;
        // Do not spend every turn on two expensive guards against a pair of enemies.
        const health = b.enemies.reduce((sum, e) => sum + e.hp, 0);
        stalledTurns = health >= lastHealth ? stalledTurns + 1 : 0;
        lastHealth = health;

        // 1. If quizzing enabled, try shattering any intact Topic Shield first (0 energy!)
        if (useQuizzes) {
          const shielded = b.enemies.find(
            (e) =>
              e.hp > 0 && e.topicShield && !e.topicShield.shattered && !e.topicShield.cooldownThisTurn,
          );
          if (shielded) {
            const st = withRunRng(run, (rng) => startTopicShieldQuiz(run, shielded.uid, catalog, rng));
            if (st.startedQuiz && b.pendingQuiz) {
              const sub = reply(b.pendingQuiz.question, quizAccuracy, botDecisionRng);
              withRunRng(run, (rng) => resolveBattleQuiz(run, sub, catalog, rng));
            }
          }
        }

        if (b.victory || b.defeat) break;

        // 2. Estimate incoming enemy attack this turn to balance defense vs attack
        let incomingDmg = 0;
        for (const e of b.enemies) {
          if (e.hp <= 0) continue;
          incomingDmg += forecast(run, b, e).total;
        }

        // Play cards greedily while energy allows
        let playedAny = true;
        // An intentional shuffle loop can be energy-neutral. Only the bot yields the turn.
        while (playedAny && !b.victory && !b.defeat && b.playsThisTurn < 24) {
          playedAny = false;
          const affordable = b.hand.filter((inst) => {
            const def = getCardDef(catalog, inst.defId);
            return getCardStats(def, inst.upgraded).cost <= b.energy;
          });
          if (affordable.length === 0) break;

          // Prioritize Power -> needed Defense -> high-value Attack/Skill
          const needBlock = incomingDmg > b.playerBuffer + 3;
          affordable.sort((ca, cb) => {
            const da = getCardDef(catalog, ca.defId);
            const db = getCardDef(catalog, cb.defId);
            const prio = (d: typeof da) => {
              if (stalledTurns >= 2 && !b.playsThisTurn && d.category === 'attack') return 11;
              if (d.category === 'power') return 10;
              if (needBlock && d.category === 'defense') return 8;
              if (d.category === 'skill') return 6;
              if (d.category === 'attack') return 7;
              return 4;
            };
            const diff = prio(db) - prio(da);
            if (diff || !preferLit || !useQuizzes || kind === 'shield-longest') return diff;
            return Number(canChargeCard(b, cb, db)) - Number(canChargeCard(b, ca, da));
          });

          const chosen = affordable[0]!;
          const def = getCardDef(catalog, chosen.defId);
          const target = b.enemies.filter((e) => e.hp > 0).sort((e1, e2) => e1.hp - e2.hp)[0];

          const wantCharge = useQuizzes && kind !== 'shield-longest' && canChargeCard(b, chosen, def);
          const res = withRunRng(run, (rng) =>
            playCard(run, chosen.uid, wantCharge, target?.uid, catalog, rng),
          );
          if (res.startedQuiz && b.pendingQuiz) {
            const sub = reply(b.pendingQuiz.question, quizAccuracy, botDecisionRng);
            withRunRng(run, (rng) => resolveBattleQuiz(run, sub, catalog, rng));
          }
          playedAny = !res.error;
        }

        if (!b.victory && !b.defeat) {
          withRunRng(run, (rng) => endPlayerTurn(run, catalog, rng));
        }
      }

      if (run.battle?.victory) {
        proceedAfterBattleVictory(run, catalog);
      }
    } else if (run.phase === 'reward' && run.reward) {
      claimRewardGold(run);
      claimRewardRelic(run, catalog);
      // Keep deck lean (<= 18 cards), preferring rare/uncommon cards
      if (run.deck.length < 18 && run.reward.cardChoices.length > 0) {
        const best = [...run.reward.cardChoices].sort((a, b) => {
          const ra = getCardDef(catalog, a.defId).rarity;
          const rb = getCardDef(catalog, b.defId).rarity;
          const rank = (r: string) => (r === 'rare' ? 3 : r === 'uncommon' ? 2 : 1);
          return rank(rb) - rank(ra);
        })[0]!;
        pickRewardCard(run, best.uid);
      }
      finishRewardPhase(run, catalog);
    } else if (run.phase === 'rest') {
      restHeal(run, catalog);
      leaveRestPhase(run);
    } else if (run.phase === 'shop' && run.shop) {
      for (const r of run.shop.relics) {
        if (!r.sold && run.gold >= r.price) buyShopRelic(run, r.relicId, catalog);
      }
      for (const c of run.shop.cards) {
        const def = getCardDef(catalog, c.card.defId);
        if (!c.sold && def.rarity !== 'common' && run.gold >= c.price && run.deck.length < 18) {
          buyShopCard(run, c.uid);
        }
      }
      leaveShopPhase(run);
    } else if (run.phase === 'event' && run.activeEvent) {
      const ev = run.activeEvent.def;
      const opt = ev.options.find((o) => !o.requiresQuiz);
      if (!opt) throw new Error('Event has no non-quiz option');
      applyEventOutcome(run, opt.onPass, catalog);
      leaveEventPhase(run);
    }
  }

  run.score = computeRunScore(run);
  return run;
}

// npm run balance -- 500 standard U4+U5 [--prefer-lit]. Break ties using visible lightning bolts.
const N = Number(process.argv[2] || 500);
console.log('rank,mode,policy,runs,wins,win_percent,attempts,correct,mcqs,numerics,score_mean');
for (const mode of ['U4+U5', 'U1+U4+U5', 'U1', 'U4', 'U5', 'U1+U4', 'U1+U5'] as const) {
  if (process.argv[4] && mode !== process.argv[4]) continue;
  for (const [policy, accuracy] of [
    ['none', 0],
    ['guess', 0],
    ['shield-longest', 0],
    ['longest', 0],
    ['both', 0.5],
    ['both', 0.8],
  ] as const) {
    kind = policy;
    let wins = 0,
      score = 0,
      attempts = 0,
      correct = 0;
    numerics = mcqs = 0;
    for (let i = 1; i <= N; i++) {
      const a = simulateFullRunBot('MONTE-CARLO-' + mode + '-' + i, kind !== 'none', accuracy, mode);
      if (!['victory', 'defeat'].includes(a.phase))
        throw new Error(
          'Incomplete run ' +
            a.seedString +
            ' ' +
            kind +
            ' ' +
            a.phase +
            ' ' +
            a.floor +
            ' turn ' +
            a.battle?.turn,
        );
      if (a.phase === 'victory') wins++;
      score += a.score;
      attempts += a.stats.questionsAttempted;
      correct += a.stats.questionsCorrect;
    }
    if (mcqs + numerics !== attempts) throw new Error('question count mismatch');
    const label =
      (policy === 'both' ? 'accuracy-' + accuracy * 100 : policy) + (preferLit ? '-prefer-lit' : '');
    console.log(
      [
        rank,
        mode,
        label,
        N,
        wins,
        ((100 * wins) / N).toFixed(1),
        attempts,
        correct,
        mcqs,
        numerics,
        (score / N).toFixed(2),
      ].join(','),
    );
  }
}
