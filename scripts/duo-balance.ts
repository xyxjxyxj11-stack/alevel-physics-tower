import { canReceive, viewOf, teamPending, energyTarget } from '../src/core/simultaneous.js';
import { questionsFor } from '../src/core/academy.js';
import { forecast, RANKS, type Rank } from '../src/core/difficulty.js';
import { canChargeCard, getCardDef, getCardStats } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { SeededRng } from '../src/core/prng.js';
import {
  makeTeam,
  routeOptions,
  partner,
  seats,
  teamActor,
  teamStep,
  type TeamAction,
  type TeamSession,
} from '../src/core/team.js';
import type { PhysicsUnitId, Question, QuizSubmission } from '../src/core/types.js';

// Only the balance runner needs a key for a sealed trial. Production
// clients work from the displayed choices and never import this script.
export function simulationAnswer(q: Question, right: boolean): QuizSubmission {
  if (q.kind === 'mcq' && !Number.isInteger(q.correctIndex)) {
    const item = q.course && questionsFor(q.course).find((v) => v.id === q.id);
    const fallback = !item && getCatalogForUnit('U1+U4+U5').questions.find((v) => v.id === q.id);
    const expected = item
      ? item.options[0]
      : fallback
        ? fallback.options[fallback.correctIndex]
        : undefined;
    const position = expected === undefined ? -1 : q.options.indexOf(expected);
    if (position < 0) throw Error('Unknown trial question ' + q.id);
    return { kind: 'mcq', selectedIndex: right ? position : (position + 1) % 4 };
  }
  return q.kind === 'mcq'
    ? { kind: 'mcq', selectedIndex: right ? q.correctIndex : (q.correctIndex + 1) % 4 }
    : {
        kind: 'numeric',
        numericInput: right ? q.numericAnswer : -1234,
        selectedUnit: q.correctUnit,
      };
}
export function duoBot(game: TeamSession, accuracy: number, rng: SeededRng, elite = false) {
  const s = game.live;
  // While teammates finish their explanations or vote together, only
  // choose seats that still have an action, including already-ready seats.
  if (s && game.fusion?.phase === 'trial') {
    const seat = seats(game).find((i) => !game.fusion!.locked[i])!;
    const question = s.pending[seat]!.question;
    if (
      !teamStep(game, seat, {
        type: 'answer',
        answer: simulationAnswer(question, rng.next() < accuracy),
      })
    )
      throw Error('Invalid trial submission');
    return;
  }
  if (s && game.fusion?.phase === 'armed' && game.phase === 'battle') {
    const fb = s.feedback.find(Boolean);
    if (!fb || !teamStep(game, fb.seat, { type: 'continue' }))
      throw Error('No available trial opener');
    return;
  }
  const candidates = seats(game).filter(
    (i) =>
      !s ||
      (game.phase !== 'victory' &&
        !s.ready[i] &&
        (s.responders[i] === null || s.responders[i] === i)) ||
      s.responders.includes(i),
  );
  const t = viewOf(game, s && game.phase !== 'route' ? rng.pick(candidates) : null);
  let moved = false;
  const go = (act: TeamAction) => {
    moved = teamStep(
      game,
      act.type === 'aid' && !s ? partner(t.active, t.players.length) : teamActor(t),
      act,
    );
  };
  if (t.feedback) go({ type: 'continue' });
  else if (teamPending(t)) {
    const targets = seats(t).filter((i) => i !== t.active && canReceive(t, i));
    if (!t.relayed && targets.length && rng.next() < 0.3 && t.phase === 'battle')
      go(s ? { type: 'relay', to: rng.pick(targets) } : { type: 'relay' });
    else
      go({
        type: 'answer',
        answer: simulationAnswer(teamPending(t)!.question, rng.next() < accuracy),
      });
  } else if (t.phase === 'route')
    go({ type: 'route', index: elite && routeOptions(t)[1]?.tier === 'elite' ? 1 : 0 });
  else if (t.phase === 'rewards') go({ type: 'reward', index: t.players[0].hp < 55 ? 3 : 0 });
  else {
    const run = t.players[t.active]!,
      b = run.battle!,
      target = b.enemies[0]!;
    if (
      !s?.attempted[t.active] &&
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
      const aid = !t.assisted[s ? t.active : partner(t.active, t.players.length)];
      if (
        aid &&
        (!s || energyTarget(t, t.active) !== undefined) &&
        t.synergy >= 2 &&
        !b.energy &&
        b.hand.length
      )
        go({ type: 'aid', resource: 'energy' });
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
