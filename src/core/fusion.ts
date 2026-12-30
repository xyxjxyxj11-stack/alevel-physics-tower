import { academicItem, nativePhysics, nextCourse, questionsFor } from './academy.js';
import { withFusionStrike } from './battle-engine.js';
import { getCatalogForUnit } from './catalog.js';
import { routeStudy } from './expedition.js';
import { validateQuizSubmission } from './generators.js';
import { SeededRng } from './prng.js';
import { shuffleMcqOptionsDeterministically } from './question-engine.js';
import type { Seat, TeamSession } from './team.js';
import type {
  Difficulty,
  McqQuestion,
  PhysicsBaseUnitId,
  Question,
  QuizSubmission,
} from './types.js';

export const FUSION_STREAK = 5;
export const FUSION_ENCOUNTERS = 3;
export const FUSION_TRIAL_SECONDS = 30;
export const FUSION_WINDOW_MS = 5000;

export interface FusionState {
  phase: 'building' | 'armed' | 'trial' | 'active' | 'spent';
  streaks: number[];
  encounter: number;
  history: number[][];
  roundCorrect: boolean[];
  multiplier: 1 | 6 | 12;
  answers: (boolean | null)[];
  picks: (number | null)[];
  locked: boolean[];
  used: boolean[];
  // A generator can give the same numbers a different sequence ID. Keep
  // both keys per seat, independent of answer order and shuffle position.
  seen: { id: string; prompt: string }[][];
}

export function newFusion(): FusionState {
  return {
    phase: 'building',
    streaks: [0, 0, 0, 0],
    encounter: 0,
    history: [[], [], [], []],
    roundCorrect: [false, false, false, false],
    multiplier: 1,
    answers: [null, null, null, null],
    picks: [null, null, null, null],
    locked: [false, false, false, false],
    used: [false, false, false, false],
    seen: [[], [], [], []],
  };
}

export function beginFusionRound(t: TeamSession, newBattle = false) {
  const f = t.fusion;
  if (f?.phase !== 'building') return; // armed carries across a lethal answer
  f.roundCorrect.fill(false);
  if (!newBattle) return;
  f.encounter++;
  // Rest stops, chests and stores do not consume this three-fight window.
  for (const [i, history] of f.history.entries()) {
    while (history.length && history[0]! <= f.encounter - FUSION_ENCOUNTERS) history.shift();
    f.streaks[i] = history.length;
  }
}

function resetSeat(f: FusionState, seat: Seat) {
  f.history[seat] = [];
  f.streaks[seat] = 0;
  f.roundCorrect[seat] = false;
}

export function replaceFusionSeat(t: TeamSession, seat: Seat) {
  const f = t.fusion;
  if (!f || (f.phase !== 'building' && f.phase !== 'armed')) return false;
  resetSeat(f, seat);
  f.phase = 'building';
  return true;
}

function alreadySeen(f: FusionState, seat: Seat, { id, prompt }: Question) {
  const seen = f.seen[seat]!;
  const repeated = seen.some((item) => item.id === id || item.prompt === prompt);
  if (!repeated) seen.push({ id, prompt });
  return repeated;
}

export function relayFusionQuestion(t: TeamSession, owner: Seat, question: Question) {
  const f = t.fusion;
  if (f?.phase !== 'building') return;
  // Both devices saw this question. A later self-answer is a repeat.
  alreadySeen(f, owner, question);
  resetSeat(f, owner);
}

// Called only for a real charge/shield question with a living target
// immediately before resolution. The lethal answer itself still counts.
export function countFusionAnswer(
  t: TeamSession,
  owner: Seat,
  seat: Seat,
  question: Question,
  correct: boolean,
) {
  const f = t.fusion;
  if (!f || f.phase !== 'building') return;
  const repeated = alreadySeen(f, seat, question);
  if (!correct) resetSeat(f, seat);
  else if (owner === seat && !repeated) {
    const history = f.history[seat]!;
    history.push(f.encounter);
    if (history.length > FUSION_STREAK) history.shift();
    f.streaks[seat] = history.length;
    f.roundCorrect[seat] = true;
  }
}

// Use an isolated stream for the shared question and its single option order.
// Prefer unseen items in the current syllabus, then the hardest level available.
// Native physics units also have a separate handcrafted bank. When all
// sources are exhausted, recycle the least recently seen challenging item.
function trialQuestion(t: TeamSession, used: string[]) {
  const rng = new SeededRng(t.save.config.seed + ':fusion:' + t.stage);
  const study = routeStudy(t.players[0])!;
  const seen = new Set(used);
  const fresh = study.filter((c) => questionsFor(c).some((q) => !seen.has(q.id)));
  if (!fresh.length) {
    const reserve = study.filter(nativePhysics).flatMap((course) =>
      getCatalogForUnit(course.slice(-2) as PhysicsBaseUnitId)
        .questions.filter((q) => !seen.has(q.id))
        .map((q) => ({ ...q, course })),
    );
    if (reserve.length) {
      const level = Math.max(...reserve.map((q) => q.difficulty));
      const item = rng.pick(reserve.filter((q) => q.difficulty === level));
      return shuffleMcqOptionsDeterministically(item, rng);
    }
  }
  const course = nextCourse(fresh.length ? fresh : study, used, rng);
  const bank = questionsFor(course);
  const candidates = fresh.length ? bank.filter((q) => !seen.has(q.id)) : bank;
  const level = Math.max(...candidates.map((q) => q.level)) as Difficulty;
  const hardest = candidates.filter((q) => q.level === level);
  const lastSeen = new Map(used.map((id, i) => [id, i]));
  const oldest = Math.min(...hardest.map((q) => lastSeen.get(q.id) ?? -1));
  const skip = bank
    .filter((q) => q.level !== level || (lastSeen.get(q.id) ?? -1) !== oldest)
    .map((q) => q.id);
  return shuffleMcqOptionsDeterministically(academicItem(course, skip, rng, level), rng);
}

function clearStreaks(f: FusionState) {
  f.streaks.fill(0);
  f.roundCorrect.fill(false);
  for (const history of f.history) history.length = 0;
  for (const seen of f.seen) seen.length = 0;
}

export function tryStartFusion(t: TeamSession, remainingMoves: number) {
  const f = t.fusion,
    l = t.live;
  if (!f || !l || (f.phase !== 'building' && f.phase !== 'armed')) return;
  if (t.phase === 'victory' || t.phase === 'defeat') return;
  // Another seat at five may still be solving an ordinary question.
  // Settle it first, even when a teammate has just ended the encounter.
  if (
    l.pending.some(Boolean) ||
    !f.roundCorrect.every(Boolean) ||
    f.streaks.some((n) => n < FUSION_STREAK)
  )
    return;
  const run = t.players[0],
    target = run.battle?.enemies[0];
  if (target?.practiceTarget || run.practice) return;
  f.phase = 'armed';
  if (t.phase !== 'battle' || l.feedback.some(Boolean) || !target || target.hp <= 0) return;
  // Never open a trial whose four answers and four dismissals cannot all
  // fit in the bounded replay log. The earned base bonus still applies.
  if (remainingMoves < t.players.length * 2) {
    grantBaseFusion(f);
    return;
  }

  const used = run.usedQuestionIds;
  const { correctIndex: _key, ...prompt } = trialQuestion(t, used);
  used.push(prompt.id);
  // The existing quiz surface accepts Question. This display-only copy
  // carries neither a grading key nor an explanation. Never grade it.
  const question = { ...prompt, explanation: '' } as McqQuestion;
  for (let i = 0; i < t.players.length; i++) {
    l.pending[i] = {
      purpose: 'fusion',
      question,
      timeLimitSec: FUSION_TRIAL_SECONDS,
    };
    l.responders[i] = i as Seat;
  }
  f.phase = 'trial';
  f.multiplier = 6;
  clearStreaks(f);
  t.message = '四人合体 · 已获得 6 倍，四人同步答对升至 12 倍';
}

// Timed-out submissions are ordinary replay actions. Clocks live on the
// host only, never in the deterministic simulation.
export function answerFusion(t: TeamSession, seat: Seat, answer: QuizSubmission) {
  const f = t.fusion,
    l = t.live,
    pending = l?.pending[seat];
  if (
    !l ||
    f?.phase !== 'trial' ||
    pending?.purpose !== 'fusion' ||
    l.responders[seat] !== seat ||
    f.locked[seat] ||
    answer.kind !== 'mcq'
  )
    return false;
  f.locked[seat] = true;
  f.picks[seat] = answer.timedOut ? null : answer.selectedIndex!;
  if (!f.locked.every(Boolean)) return true;

  // No card, new question or turn can intervene. Recreate the key from
  // the original history once everyone has locked in or timed out.
  const question = trialQuestion(t, t.players[0].usedQuestionIds.slice(0, -1));
  for (const [i, pick] of f.picks.entries()) {
    const answer: QuizSubmission =
      pick === null ? { kind: 'mcq', timedOut: true } : { kind: 'mcq', selectedIndex: pick };
    const result = validateQuizSubmission(question, answer);
    const stats = t.stats[i]!;
    stats.attempts++;
    if (result.correct) stats.correct++;
    f.answers[i] = result.correct;
    l.pending[i] = null;
    l.feedback[i] = { seat: i as Seat, question, result, charged: false, fusion: true, answer };
  }
  f.phase = 'active';
  if (f.answers.every(Boolean)) f.multiplier = 12;
  t.message = '四人合体 · 每人下一张攻击牌伤害 ×' + f.multiplier;
  return true;
}

function grantBaseFusion(f: FusionState) {
  f.phase = 'active';
  f.multiplier = 6;
  f.answers.fill(false);
  f.locked.fill(true);
  clearStreaks(f);
}

export function closeOnlineFusion(t: TeamSession) {
  const f = t.fusion;
  if (f?.phase === 'building') delete t.fusion;
  else if (f?.phase === 'armed') {
    // The normal bonus has already been earned. The synchronized upgrade
    // cannot be earned once the four devices switch to a shared screen.
    grantBaseFusion(f);
  } else return false;
  return true;
}

// The caster owns the strike even if a teammate answered the charge quiz.
// Base and bonus effects execute inside the same synchronous callback.
export function resolveFusionCard<T>(t: TeamSession, owner: Seat, play: () => T): T {
  const f = t.fusion;
  if (f?.phase !== 'active' || f.used[owner]) return play();
  const { result, spent } = withFusionStrike(t.players[owner]!.battle!, f.multiplier, play);
  if (spent) {
    f.used[owner] = true;
    if (f.used.every(Boolean)) {
      f.phase = 'spent';
      t.message = '合体攻击已全部释放';
    }
  }
  return result;
}
