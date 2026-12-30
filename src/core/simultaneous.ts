import type { TeamAction, TeamSession, Seat } from './team.js';
import type { CardCategory, PendingQuiz, Question, QuizSubmission, BattleState } from './types.js';
import { validateQuizSubmission } from './generators.js';
import {
  answerFusion,
  beginFusionRound,
  relayFusionQuestion,
  countFusionAnswer,
  resolveFusionCard,
} from './fusion.js';
import {
  finishHand,
  getCardDef,
  playCard,
  resolveBattleQuiz,
  resolveEnemyTurn,
  startPlayerTurn,
  startTopicShieldQuiz,
} from './battle-engine.js';
import { getCatalogForUnit } from './catalog.js';
import { withRunRng } from './run-engine.js';

// Only decisions go in the replay. A room can have four different quizzes,
// four hands, and four independent feedback panels open at the same time.
export interface LiveRound {
  ready: boolean[];
  attempted: boolean[];
  relayed: boolean[];
  responders: (Seat | null)[];
  pending: (PendingQuiz | null)[];
  feedback: TeamSession['feedback'][];
  first?: CardCategory;
  lastAttack?: boolean;
  alternated?: boolean;
}
export function newRound(t: TeamSession): LiveRound {
  const copy = <T>(v: T) => t.players.map(() => v);
  return {
    ready: copy(false),
    attempted: copy(false),
    relayed: copy(false),
    responders: copy(null),
    pending: copy(null),
    feedback: copy(null),
  };
}
export function ownerOf(t: TeamSession, seat: Seat): Seat {
  if (!t.live) return t.active;
  const owner = t.live.responders.indexOf(seat);
  return owner < 0 ? seat : (owner as Seat);
}
export function canReceive(t: TeamSession, seat: Seat) {
  const live = t.live;
  if (t.phase === 'battle' && (t.fusion?.phase === 'trial' || t.fusion?.phase === 'armed'))
    return false;
  return !live || (!live.pending[seat] && !live.feedback[seat] && !live.responders.includes(seat));
}
// When the boss falls, let all outstanding questions count towards the
// team result. Once graded, reading feedback requires no further input.
export function settled(t: TeamSession) {
  return t.phase === 'defeat' || (t.phase === 'victory' && !t.live?.pending.some(Boolean));
}
export function energyTarget(t: TeamSession, seat: Seat) {
  const live = t.live;
  if (!live) return t.active;
  // Prefer the teammate with least energy. The request carries the target
  // shown on the button, so racing a pass cannot redirect it to a stranger.
  const choices = t.players
    .map((_, i) => i as Seat)
    .filter((s) => s !== seat && !live.ready[s] && t.players[s]?.battle);
  return choices.sort((a, b) => t.players[a]!.battle!.energy - t.players[b]!.battle!.energy)[0];
}
export function viewOf(t: TeamSession, seat: Seat | null): TeamSession {
  const l = t.live;
  if (!l || t.phase === 'route') return t;
  const active = ownerOf(t, seat ?? t.active);
  return {
    ...t,
    active,
    feedback: l.feedback[active] ?? null,
    answering: l.responders[active] ?? null,
    relayed: !!l.relayed[active],
  };
}
export const teamPending = (view: TeamSession) =>
  view.live ? view.live.pending[view.active] : view.players[view.active]!.battle?.pendingQuiz;

export function validSubmission(q: Question, answer: QuizSubmission) {
  if (
    !answer ||
    q.kind !== answer.kind ||
    (answer.timedOut !== undefined && typeof answer.timedOut !== 'boolean')
  )
    return false;
  if (answer.timedOut) return true;
  return answer.kind === 'mcq'
    ? [0, 1, 2, 3].includes(answer.selectedIndex ?? -1)
    : ['string', 'number'].includes(typeof answer.numericInput) &&
        String(answer.numericInput).length <= 32 &&
        q.kind === 'numeric' &&
        q.unitChoices.includes(answer.selectedUnit ?? '');
}

// Reject fabricated identity/score fields and non-serializable numeric
// values before an answer can enter a new four-seat room's replay.
function plainAnswer(a: Extract<TeamAction, { type: 'answer' }>) {
  const sub = a.answer;
  if (!sub || typeof sub !== 'object' || Object.keys(a).length !== 2) return false;
  if (typeof sub.numericInput === 'number' && !Number.isFinite(sub.numericInput)) return false;
  const fields = sub.timedOut
    ? ['kind', 'timedOut']
    : sub.kind === 'mcq'
      ? ['kind', 'selectedIndex', 'timedOut']
      : ['kind', 'numericInput', 'selectedUnit', 'timedOut'];
  return Object.keys(sub).every((key) => fields.includes(key));
}

// A single ordered history drives the boss's team-wide checks. Draw/energy
// triggers remain personal. Every board must forecast the same retaliation.
function poolTactics(boards: BattleState[], round: LiveRound) {
  const sum = (f: (b: BattleState) => number) => boards.reduce((n, b) => n + f(b), 0);
  const total = {
    attacks: sum((b) => b.circuit?.attacks ?? 0),
    guards: sum((b) => b.circuit?.guards ?? 0),
    shuffles: sum((b) => b.circuit?.shuffles ?? 0),
    exhausts: sum((b) => b.circuit?.exhausts ?? 0),
    plays: sum((b) => b.playsThisTurn),
    shifts: sum((b) => b.circuit?.shifts ?? 0),
    spent: sum((b) => b.circuit?.spent ?? 0),
    savedEnergy: boards.some((b) => b.playsThisTurn > 0 && b.energy > 0),
    momentum: Math.max(...boards.map((b) => b.circuit?.momentumAtEnd ?? b.playerStatuses.momentum)),
    voltage: Math.max(...boards.map((b) => b.playerStatuses.voltage)),
    edge: boards.some((b) => b.playerStatuses.phase === 'edge'),
    firstType: round.first,
    lastAttack: round.lastAttack,
    alternations: round.alternated ? 1 : 0,
  };
  for (const b of boards) b.partyTactic = total;
}
export function shareBoard(t: TeamSession, owner: Seat) {
  const p = t.players[owner]!,
    source = p.battle!;
  const boards = t.players.map((player) => player.battle!);
  const shield = source.enemies[0]?.topicShield;
  if (shield) shield.cooldownThisTurn = false;
  const cushion = Math.max(...boards.map((b) => b.playerStatuses.cushionTurns));
  for (const player of t.players) {
    const b = player.battle!;
    b.playerBuffer = source.playerBuffer;
    b.playerStatuses.cushionTurns = cushion;
    b.damageThisTurn = source.damageThisTurn;
    b.quizAnsweredThisTurn = source.quizAnsweredThisTurn;
    player.hp = p.hp;
  }
  poolTactics(boards, t.live!);
}
function retaliate(t: TeamSession) {
  const pivot = t.players[t.leader]!,
    board = pivot.battle!,
    cat = getCatalogForUnit(pivot.unitId);
  for (const p of t.players) finishHand(p, p.battle!, cat);
  shareBoard(t, t.leader);
  withRunRng(pivot, (rng) =>
    resolveEnemyTurn(
      pivot,
      board,
      cat,
      rng,
      t.players.map((p) => p.battle!),
    ),
  );
  for (const p of t.players) p.hp = pivot.hp;
  if (board.defeat) pivot.stats.finishedAtMs = 0;
  if (board.victory || board.defeat) return;
  for (const p of t.players) {
    if (p === pivot) continue;
    const b = p.battle!;
    b.playerBuffer = 0;
    b.playerStatuses.cushionTurns = board.playerStatuses.cushionTurns;
    b.playerStatuses.weakenedTurns = board.playerStatuses.weakenedTurns;
    withRunRng(p, (rng) => startPlayerTurn(p, b, cat, rng));
    board.playerBuffer += b.playerBuffer;
  }
  t.live = newRound(t);
  beginFusionRound(t);
  t.assisted.fill(false);
  t.message = '第 ' + board.turn + ' 轮 · 同时行动';
  shareBoard(t, t.leader);
}
function noteCard(round: LiveRound, category: CardCategory) {
  round.first ??= category;
  const attack = category === 'attack';
  if (round.lastAttack !== undefined && attack !== round.lastAttack) round.alternated = true;
  round.lastAttack = attack;
}

// Return the board whose lethal hit (or defeat) is to be settled, or -1
// for another accepted move. A rejected move does not enter the history.
export function liveBattleStep(t: TeamSession, seat: Seat, a: TeamAction): Seat | -1 | false {
  const l = t.live!,
    owner = ownerOf(t, seat),
    p = t.players[owner]!,
    b = p.battle;
  const pending = l.pending[owner],
    stats = t.stats[seat]!;
  const cat = getCatalogForUnit(p.unitId);
  if (t.fusion && a.type === 'answer' && !plainAnswer(a)) return false;
  if (l.feedback[owner]) {
    if (a.type !== 'continue' || l.responders[owner] !== seat) return false;
    l.feedback[owner] = null;
    l.responders[owner] = null;
    return -1;
  }
  if (t.fusion?.phase === 'trial') {
    if (
      a.type !== 'answer' ||
      owner !== seat ||
      !pending ||
      !validSubmission(pending.question, a.answer)
    )
      return false;
    return answerFusion(t, seat, a.answer) ? -1 : false;
  }
  // Stop a fast seat opening another question while the rest of the
  // party is finishing the explanations that earned the trial.
  if (t.fusion?.phase === 'armed' && t.phase === 'battle') return false;
  if (pending) {
    if (l.responders[owner] !== seat) return false;
    if (a.type === 'relay' && t.phase === 'battle' && seat === owner && !l.relayed[owner]) {
      const to = a.to;
      if (
        to === undefined ||
        !Number.isInteger(to) ||
        to < 0 ||
        to >= t.players.length ||
        to === seat ||
        !canReceive(t, to) ||
        !b
      )
        return false;
      l.relayed[owner] = true;
      l.responders[owner] = to;
      if (!p.practice && !b.enemies[0]?.practiceTarget)
        relayFusionQuestion(t, owner, pending.question);
      stats.assists++;
      return -1;
    }
    if (a.type !== 'answer' || !validSubmission(pending.question, a.answer)) return false;
    const charged = pending.purpose === 'charge_card';
    const answer = a.answer,
      question = pending.question;
    const before = b?.enemies[0]?.hp ?? 0;
    // If another player landed the final hit, keep the exercise and score.
    // Never hit a dead enemy or award a second copy of the victory loot.
    const liveTarget = t.phase === 'battle' && b && before > 0;
    let attack = false;
    if (liveTarget && charged) {
      const c = b.hand.find((x) => x.uid === pending.cardUid);
      if (c) {
        const category = getCardDef(cat, c.defId).category;
        attack = category === 'attack';
        noteCard(l, category);
      }
    }
    const resolve = () => withRunRng(p, (rng) => resolveBattleQuiz(p, answer, cat, rng));
    const result = liveTarget
      ? attack
        ? resolveFusionCard(t, owner, resolve)
        : resolve()
      : validateQuizSubmission(question, answer);
    if (!liveTarget && b) b.pendingQuiz = null;
    stats.attempts++;
    if (result.correct) {
      stats.correct++;
      t.synergy = Math.min(3, t.synergy + 1);
    }
    l.pending[owner] = null;
    l.feedback[owner] = { seat, question, result, charged, answer };
    if (!liveTarget) return -1;
    if (
      !p.practice &&
      !b.enemies[0]!.practiceTarget &&
      (charged || pending.purpose === 'topic_shield')
    )
      countFusionAnswer(t, owner, seat, question, result.correct);
    stats.hits += Math.max(0, before - b.enemies[0]!.hp);
  } else {
    if (t.phase !== 'battle' || !b || owner !== seat) return false;
    if (a.type === 'pass') {
      l.ready[seat] = !l.ready[seat];
      if (l.ready.every(Boolean)) {
        retaliate(t);
        const board = t.players[t.leader]!.battle!;
        if (board.defeat || board.victory) return t.leader;
      }
      return -1;
    }
    if (a.type === 'aid') {
      if (t.assisted[seat] || !['energy', 'guard'].includes(a.resource)) return false;
      const cost = a.resource === 'energy' ? 2 : 1;
      if (t.synergy < cost) return false;
      if (a.resource === 'energy') {
        const target = a.to ?? energyTarget(t, seat);
        if (
          target === undefined ||
          !Number.isInteger(target) ||
          target < 0 ||
          target >= t.players.length ||
          target === seat ||
          l.ready[target]
        )
          return false;
        t.players[target]!.battle!.energy++;
      } else b.playerBuffer += 5;
      t.synergy -= cost;
      t.assisted[seat] = true;
      stats.assists++;
    } else {
      if (l.ready[seat] || (a.type !== 'play' && a.type !== 'shield')) return false;
      if (a.type === 'shield' && l.attempted[seat]) return false;
      if (a.type === 'play' && (typeof a.uid !== 'string' || typeof a.charge !== 'boolean'))
        return false;
      const enemy = b.enemies[0]!,
        before = enemy.hp;
      const card = a.type === 'play' ? b.hand.find((x) => x.uid === a.uid) : null;
      const play = () =>
        withRunRng(p, (rng) =>
          a.type === 'play'
            ? playCard(p, a.uid, a.charge, enemy.uid, cat, rng)
            : startTopicShieldQuiz(p, enemy.uid, cat, rng),
        );
      const result =
        card && a.type === 'play' && !a.charge && getCardDef(cat, card.defId).category === 'attack'
          ? resolveFusionCard(t, owner, play)
          : play();
      if (result.error) return false;
      if (card) {
        stats.cards++;
        if (!result.startedQuiz) noteCard(l, getCardDef(cat, card.defId).category);
      } else l.attempted[seat] = true;
      if (result.startedQuiz) {
        l.pending[owner] = b.pendingQuiz;
        l.responders[owner] = seat;
      }
      stats.hits += Math.max(0, before - enemy.hp);
    }
  }
  shareBoard(t, owner);
  return b!.victory || b!.defeat ? owner : -1;
}

// Continue a saved live room on one device if the network drops. Prioritize
// open questions, then visit unfinished hands in the rotating leader order.
export function localTurn(t: TeamSession) {
  const l = t.live!;
  const waiting = l.pending.findIndex(Boolean);
  const quiz = waiting >= 0 ? waiting : l.feedback.findIndex(Boolean);
  if (quiz >= 0) return l.responders[quiz]!;
  for (let i = 0; i < t.players.length; i++) {
    const seat = ((t.leader + i) % t.players.length) as Seat;
    if (!l.ready[seat]) return seat;
  }
  return t.leader;
}
