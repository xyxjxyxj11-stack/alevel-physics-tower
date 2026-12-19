import { forecast, RANKS, type Rank } from '../src/core/difficulty.js';
import { describe, expect, it } from 'vitest';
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
import { drawQuestion } from '../src/core/question-engine.js';
import {
  applyEventOutcome,
  buyShopCard,
  buyShopRelic,
  claimRewardGold,
  claimRewardRelic,
  computeRunScore,
  createNewRun,
  drawRestReviewQuestion,
  enterMapNode,
  finishRewardPhase,
  getAvailableNextNodes,
  leaveEventPhase,
  leaveRestPhase,
  leaveShopPhase,
  pickRewardCard,
  proceedAfterBattleVictory,
  restHeal,
  submitRestReviewAndUpgrade,
  withRunRng,
} from '../src/core/run-engine.js';
import {
  inferBaseUnitFromTopic,
  type PhysicsUnitId,
  type Question,
  type QuizSubmission,
  type RunState,
} from '../src/core/types.js';

const DEFAULT_CATALOG = getCatalogForUnit('U1');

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

/**
 * Automated tactical player bot to simulate complete 15-floor runs:
 * - `quizAccuracy = 0` represents a player who NEVER answers any quiz (never uses Charge, never shatters Topic Shield, always heals at Rest).
 * - `quizAccuracy = 0.8` represents an A-Level student answering with 80% accuracy.
 */
function simulateFullRunBot(
  seed: string,
  useQuizzes: boolean,
  quizAccuracy: number,
  unitId: PhysicsUnitId = 'U1',
): RunState {
  const catalog = getCatalogForUnit(unitId);
  const botDecisionRng = new SeededRng(`BOT-DECISION-${unitId}-${seed}-${useQuizzes}`);
  const run = createNewRun(
    { unitId, rank: 'study', seedString: seed, startedAtMs: 1700000000000 },
    catalog,
  );

  let safetySteps = 0;
  while (run.phase !== 'victory' && run.phase !== 'defeat' && safetySteps++ < 400) {
    if (run.phase === 'map') {
      const nexts = getAvailableNextNodes(run);
      // Tactical pathing: NoQuizBot avoids Elites when low HP; QuizBot hunts Elites for relics
      const sorted = [...nexts].sort((a, b) => {
        const scoreNode = (t: string) => {
          if (!useQuizzes) {
            if (run.hp < 42 && (t === 'rest' || t === 'event' || t === 'shop')) return 10;
            if (t === 'elite') return run.hp > 58 ? 4 : 1;
            return 5;
          }
          if (t === 'elite' && run.hp > 38) return 9;
          if (t === 'shop' && run.gold >= 130) return 8;
          if (t === 'rest') return 7;
          return 5;
        };
        return scoreNode(b.type) - scoreNode(a.type);
      });
      enterMapNode(run, sorted[0]!.id, catalog);
    } else if (run.phase === 'battle' && run.battle) {
      let guardTurns = 0;
      while (run.battle && !run.battle.victory && !run.battle.defeat && guardTurns++ < 60) {
        const b = run.battle;

        // 1. If quizzing enabled, try shattering any intact Topic Shield first (0 energy!)
        if (useQuizzes) {
          const shielded = b.enemies.find(
            (e) =>
              e.hp > 0 && e.topicShield && !e.topicShield.shattered && !e.topicShield.cooldownThisTurn,
          );
          if (shielded) {
            const st = withRunRng(run, (rng) => startTopicShieldQuiz(run, shielded.uid, catalog, rng));
            if (st.startedQuiz && b.pendingQuiz) {
              const pass = botDecisionRng.next() < quizAccuracy;
              const sub = makeSubmission(b.pendingQuiz.question, pass);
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
              if (d.category === 'power') return 10;
              if (needBlock && d.category === 'defense') return 8;
              if (d.category === 'skill') return 6;
              if (d.category === 'attack') return 7;
              return 4;
            };
            return prio(db) - prio(da);
          });

          const chosen = affordable[0]!;
          const def = getCardDef(catalog, chosen.defId);
          const target = b.enemies.filter((e) => e.hp > 0).sort((e1, e2) => e1.hp - e2.hp)[0];

          const wantCharge = useQuizzes && canChargeCard(b, chosen, def);
          const res = withRunRng(run, (rng) =>
            playCard(run, chosen.uid, wantCharge, target?.uid, catalog, rng),
          );
          if (res.startedQuiz && b.pendingQuiz) {
            const pass = botDecisionRng.next() < quizAccuracy;
            const sub = makeSubmission(b.pendingQuiz.question, pass);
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
      if (!useQuizzes || run.hp < run.maxHp * 0.62) {
        restHeal(run, catalog);
      } else {
        const { question } = drawRestReviewQuestion(run, [], catalog);
        const pass = botDecisionRng.next() < quizAccuracy;
        submitRestReviewAndUpgrade(run, question, makeSubmission(question, pass));
      }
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
      const opt = useQuizzes
        ? ev.options[0]!
        : (ev.options.find((o) => !o.requiresQuiz) ?? ev.options[0]!);
      if (opt.requiresQuiz) {
        const pass = botDecisionRng.next() < quizAccuracy;
        run.stats.questionsAttempted += 1;
        if (pass) run.stats.questionsCorrect += 1;
        applyEventOutcome(run, pass ? opt.onPass : (opt.onFail ?? opt.onPass), catalog);
      } else {
        applyEventOutcome(run, opt.onPass, catalog);
      }
      leaveEventPhase(run);
    }
  }

  run.score = computeRunScore(run);
  return run;
}

describe('Core Combat Mechanics & Monte Carlo Balance (§3.2 & §5 不答题也能玩且答题明显更强)', () => {
  it('resolves Charge Card wrong answers with base effects only and zero extra penalty (§3.2)', () => {
    const run = createNewRun({ seedString: 'CHARGE-PENALTY-CHECK' }, DEFAULT_CATALOG);
    const n1 = getAvailableNextNodes(run)[2]!; // Shield route, no extra opening momentum.
    enterMapNode(run, n1.id, DEFAULT_CATALOG);
    const b = run.battle!;
    // Force a lit copy of Impulse Strike for the wrong-answer test.
    b.litCardUids!.push('TEST_CHARGE_C');
    b.hand.push({ uid: 'TEST_CHARGE_C', defId: 'card_impulse_strike', upgraded: false });
    const enemy = b.enemies[0]!;
    const hpBefore = enemy.hp;
    const playerHpBefore = run.hp;

    withRunRng(run, (rng) => playCard(run, 'TEST_CHARGE_C', true, enemy.uid, DEFAULT_CATALOG, rng));
    expect(b.pendingQuiz).not.toBeNull();

    let wrongRecorded = 0;
    const q = b.pendingQuiz!.question;
    withRunRng(run, (rng) =>
      resolveBattleQuiz(run, makeSubmission(q, false), DEFAULT_CATALOG, rng, () => {
        wrongRecorded += 1;
      }),
    );

    // Base Impulse Strike deals 7 (+3 from starter Vernier Caliper on first attack = 10)
    expect(enemy.hp).toBe(hpBefore - 10);
    expect(run.hp).toBe(playerHpBefore); // ZERO extra HP penalty!
    expect(wrongRecorded).toBe(1);
  });

  it('requires quiz to shatter Elite/Boss Topic Shield while still allowing reduced physical damage penetration', () => {
    const run = createNewRun({ seedString: 'SHIELD-CHECK' }, DEFAULT_CATALOG);
    // Force spawn Momentum Elite
    const eliteDef = DEFAULT_CATALOG.enemies.find((e) => e.id === 'elite_momentum_warden')!;
    withRunRng(run, (rng) => {
      run.battle = {
        turn: 1,
        energy: 3,
        maxEnergy: 3,
        playerBuffer: 0,
        playerStatuses: {
          momentum: 0,
          cushionTurns: 0,
          terminalVelocity: 0,
          elasticStore: 0,
          inertia: 0,
          weakenedTurns: 0,
          voltage: 0,
          phase: 'centre',
        },
        drawPile: [],
        hand: [
          { uid: 'A1', defId: 'card_vector_strike', upgraded: false },
          { uid: 'A2', defId: 'card_vector_strike', upgraded: false },
        ],
        discardPile: [],
        exhaustPile: [],
        enemies: [
          {
            uid: 'ELITE_1',
            defId: eliteDef.id,
            name: eliteDef.name,
            tier: 'elite',
            topic: eliteDef.topic,
            hp: eliteDef.maxHp,
            maxHp: eliteDef.maxHp,
            buffer: 0,
            statuses: { strength: 0, dampingTurns: 0, stressTurns: 0, turbulence: 0, decay: 0 },
            moveIndex: 0,
            nextMove: eliteDef.moves[0]!,
            topicShield: {
              topic: 'momentum',
              chargesRemaining: 1,
              maxCharges: 1,
              damageReductionRatio: 0.45,
              shatterDamageBonus: 16,
              shattered: false,
              cooldownThisTurn: false,
            },
          },
        ],
        pendingQuiz: null,
        firstAttackUsedThisTurn: true,
        quizAnsweredThisTurn: 0,
        chargesUsed: 0,
        damageThisTurn: 0,
        discharged: false,
        playsThisTurn: 0,
        quizStreak: 0,
        quizWins: 0,
        battleLog: [],
        victory: false,
        defeat: false,
      };
    });

    const elite = run.battle!.enemies[0]!;
    // Direct attack cannot shatter shield, deals 55% of 6 = 3 rounded
    withRunRng(run, (rng) => playCard(run, 'A1', false, elite.uid, DEFAULT_CATALOG, rng));
    expect(elite.topicShield!.shattered).toBe(false);
    expect(elite.hp).toBe(eliteDef.maxHp - 3);

    // Answering Topic Shield quiz shatters shield and applies resonance + stress!
    withRunRng(run, (rng) => startTopicShieldQuiz(run, elite.uid, DEFAULT_CATALOG, rng));
    const q = run.battle!.pendingQuiz!.question;
    expect(q.topic).toBe('momentum');
    withRunRng(run, (rng) => resolveBattleQuiz(run, makeSubmission(q, true), DEFAULT_CATALOG, rng));
    expect(elite.topicShield!.shattered).toBe(true);
    expect(elite.statuses.stressTurns).toBe(2);
  });

  const MODES_TO_SIMULATE: PhysicsUnitId[] = ['U1', 'U4', 'U5', 'U4+U5', 'U1+U4+U5'];

  for (const unitMode of MODES_TO_SIMULATE) {
    it(`proves in guided Study mode across 60 seeded runs for [${unitMode}] that No-Quiz can clear the final boss, while 80%-Accuracy Quizzing is markedly stronger`, () => {
      const N = 60;
      let noQuizWins = 0;
      let quizWins = 0;
      let noQuizTotalScore = 0;
      let quizTotalScore = 0;

      for (let i = 1; i <= N; i++) {
        const seed = `MONTE-CARLO-${unitMode}-${i}`;
        const rNoQuiz = simulateFullRunBot(seed, false, 0, unitMode);
        const rQuiz = simulateFullRunBot(seed, true, 0.8, unitMode);

        if (rNoQuiz.phase === 'victory') noQuizWins += 1;
        if (rQuiz.phase === 'victory') quizWins += 1;
        noQuizTotalScore += rNoQuiz.score;
        quizTotalScore += rQuiz.score;
      }

      const noQuizWinRate = noQuizWins / N;
      const quizWinRate = quizWins / N;
      const avgNoQuizScore = Math.round(noQuizTotalScore / N);
      const avgQuizScore = Math.round(quizTotalScore / N);

      console.log(
        `[Balance ${unitMode} ${N} seeds] NoQuiz WinRate=${(noQuizWinRate * 100).toFixed(1)}% (avgScore=${avgNoQuizScore}) vs Quiz(80%) WinRate=${(quizWinRate * 100).toFixed(1)}% (avgScore=${avgQuizScore})`,
      );

      expect(noQuizWins).toBeGreaterThan(0);
      expect(noQuizWinRate).toBeLessThan(0.78);
      expect(quizWinRate).toBeGreaterThan(noQuizWinRate + 0.2);
      expect(avgQuizScore).toBeGreaterThan(avgNoQuizScore * 1.4);
    });
  }

  it('strictly scopes questions per single unit and properly mixes enabled units in combo modes', () => {
    // U4 solo must ONLY draw U4 questions/generators
    const rngU4 = new SeededRng('SCOPE-U4');
    const u4Cat = getCatalogForUnit('U4');
    const usedU4: string[] = [];
    for (let i = 0; i < 40; i++) {
      const q = drawQuestion({
        unitId: 'U4',
        floor: (i % 15) + 1,
        purpose: i % 2 === 0 ? 'charge_card' : 'rest_upgrade',
        usedQuestionIds: usedU4,
        handcraftedBank: u4Cat.questions,
        rng: rngU4,
      });
      expect(inferBaseUnitFromTopic(q.topic)).toBe('U4');
    }

    // U4+U5 combo must draw BOTH U4 and U5 questions, and ZERO U1 questions
    const rngMix = new SeededRng('SCOPE-U4-U5');
    const mixCat = getCatalogForUnit('U4+U5');
    const usedMix: string[] = [];
    const seenUnits = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const q = drawQuestion({
        unitId: 'U4+U5',
        floor: (i % 15) + 1,
        purpose: 'rest_upgrade',
        usedQuestionIds: usedMix,
        handcraftedBank: mixCat.questions,
        rng: rngMix,
      });
      const base = inferBaseUnitFromTopic(q.topic);
      expect(base).not.toBe('U1');
      seenUnits.add(base);
    }
    expect(seenUnits.has('U4')).toBe(true);
    expect(seenUnits.has('U5')).toBe(true);
  });
});
