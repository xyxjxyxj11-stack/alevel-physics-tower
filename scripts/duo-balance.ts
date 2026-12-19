import { forecast, RANKS, type Rank } from '../src/core/difficulty.js';
import { canChargeCard, getCardDef, getCardStats } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { SeededRng } from '../src/core/prng.js';
import {
  makeTeam,
  routeOptions,
  partner,
  teamActor,
  teamStep,
  type TeamAction,
  type TeamSession,
} from '../src/core/team.js';
import type { PhysicsUnitId, Question, QuizSubmission } from '../src/core/types.js';

function answer(q: Question, right: boolean): QuizSubmission {
  return q.kind === 'mcq'
    ? { kind: 'mcq', selectedIndex: right ? q.correctIndex : (q.correctIndex + 1) % 4 }
    : { kind: 'numeric', numericInput: right ? q.numericAnswer : -1234, selectedUnit: q.correctUnit };
}
export function duoBot(t: TeamSession, accuracy: number, rng: SeededRng, elite = false) {
  let moved = false;
  const go = (act: TeamAction) => {
    moved = teamStep(t, act.type === 'aid' ? partner(t.active) : teamActor(t), act);
  };
  if (t.feedback) go({ type: 'continue' });
  else if (t.phase === 'route')
    go({ type: 'route', index: elite && routeOptions(t)[1]?.tier === 'elite' ? 1 : 0 });
  else if (t.phase === 'rewards') go({ type: 'reward', index: t.players[0].hp < 55 ? 3 : 0 });
  else {
    const run = t.players[t.active],
      b = run.battle!,
      target = b.enemies[0]!;
    if (b.pendingQuiz) {
      if (!t.relayed && rng.next() < 0.3) go({ type: 'relay' });
      else go({ type: 'answer', answer: answer(b.pendingQuiz.question, rng.next() < accuracy) });
    } else if (
      accuracy &&
      target.topicShield &&
      !target.topicShield.shattered &&
      !target.topicShield.cooldownThisTurn
    )
      go({ type: 'shield' });
    else {
      const need = forecast(run, b, target).total - b.playerBuffer;
      const cat = getCatalogForUnit(run.unitId);
      const afford = b.hand
        .map((c) => {
          const def = getCardDef(cat, c.defId);
          const value =
            def.category === 'defense'
              ? need > 3
                ? 7
                : 0
              : def.category === 'attack'
                ? b.turn % 10 === 0 && !b.playsThisTurn
                  ? 8
                  : 6
                : 3;
          return { c, def, cost: getCardStats(def, c.upgraded).cost, value };
        })
        .filter((row) => row.cost <= b.energy)
        .sort((a, b) => b.value - a.value);
      const aid = !t.assisted[partner(t.active)];
      if (aid && t.synergy >= 2 && !b.energy && b.hand.length) go({ type: 'aid', resource: 'energy' });
      else if (aid && t.synergy >= 1 && need >= 6) go({ type: 'aid', resource: 'guard' });
      else if (afford.length && b.playsThisTurn < 24) {
        const { c, def } = afford[0]!;
        go({ type: 'play', uid: c.uid, charge: !!accuracy && canChargeCard(b, c, def) });
      } else go({ type: 'pass' });
    }
  }
  if (!moved) throw Error('Invalid simulation step: ' + t.save.moves.length);
}

export function runDuo(
  seed: string,
  unitId: PhysicsUnitId,
  rank: Rank,
  accuracy: number,
  elite = false,
) {
  const t = makeTeam({ unitId, seed, rank }),
    rng = new SeededRng(seed);
  while (t.phase !== 'defeat' && t.phase !== 'victory') duoBot(t, accuracy, rng, elite);
  return t;
}
if (process.argv[1]?.endsWith('duo-balance.ts')) {
  const n = Number(process.argv[2] || 100);
  console.log('rank,route,accuracy,win%,mean_hp,mean_questions,mean_actions');
  for (const rank of RANKS)
    for (const elite of [false, true])
      for (const acc of [0, 0.5, 0.8]) {
        let wins = 0,
          hp = 0,
          q = 0,
          actions = 0;
        for (let i = 0; i < n; i++) {
          const t = runDuo('DUO-' + i, 'U4+U5', rank, acc, elite);
          if (t.phase === 'victory') wins++;
          hp += t.players[0].hp;
          q += t.stats[0].attempts + t.stats[1].attempts;
          actions += t.save.moves.length;
        }
        console.log(
          [
            rank,
            elite ? 'elite' : 'normal',
            acc,
            ...[100 * wins, hp, q, actions].map((v) => (v / n).toFixed(1)),
          ].join(','),
        );
      }
}
