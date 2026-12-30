import { describe, expect, it } from 'vitest';
import { academicItem, nativePhysics, questionsFor } from '../src/core/academy.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { COURSE_IDS } from '../src/core/courses.js';
import { SeededRng } from '../src/core/prng.js';
import { settled, teamPending, viewOf } from '../src/core/simultaneous.js';
import {
  makeTeam,
  MAX_MOVES,
  resumeTeam,
  seats,
  teamStep,
  type Seat,
  type TeamAction,
  type TeamConfig,
  type TeamSession,
} from '../src/core/team.js';
import type { Question, QuizSubmission } from '../src/core/types.js';

const config: TeamConfig = {
  seed: 'SYNC',
  unitId: 'U1',
  rank: 'study',
  size: 4,
  simultaneous: true,
  fusion: true,
};
const route = { type: 'route', index: 0 } as const;
const dismiss = { type: 'continue' } as const;
const play = (uid: string, charge = false): TeamAction => ({ type: 'play', uid, charge });
function go(t: TeamSession, seat: Seat, a: TeamAction) {
  expect(teamStep(t, seat, a), seat + ' ' + JSON.stringify(a)).toBe(true);
}
function answer(q: Question, result: 'yes' | 'no' | 'timeout' = 'yes'): QuizSubmission {
  if (result === 'timeout') return { kind: q.kind, timedOut: true };
  if (q.kind === 'numeric')
    return {
      kind: 'numeric',
      numericInput: result === 'yes' ? q.numericAnswer : -12345,
      selectedUnit: q.correctUnit,
    };
  let key: number = q.correctIndex;
  if (!Number.isInteger(key)) {
    const printed = getCatalogForUnit('U1+U4+U5').questions.find((item) => item.id === q.id);
    const expected = printed
      ? printed.options[printed.correctIndex]
      : questionsFor(q.course!).find((item) => item.id === q.id)!.options[0]!;
    key = q.options.indexOf(expected);
    expect(key).toBeGreaterThanOrEqual(0);
  }
  return { kind: 'mcq', selectedIndex: (key + Number(result === 'no')) % 4 };
}
function submit(t: TeamSession, seat: Seat, result: 'yes' | 'no' | 'timeout' = 'yes') {
  const q = teamPending(viewOf(t, seat))!.question;
  go(t, seat, { type: 'answer', answer: answer(q, result) });
}

// Isolate overlapping quizzes and card effects at the trigger boundary.
// The real 20-answer route is tested separately.
function prime(t: TeamSession, streaks: number[] = [5, 5, 5, 5]) {
  const f = t.fusion!;
  f.streaks = streaks;
  f.history = streaks.map((n) => Array(n).fill(f.encounter));
  f.roundCorrect.fill(true);
  if (t.phase === 'route') f.phase = 'armed';
}
function encounter(trial = false) {
  const t = makeTeam(config);
  if (trial) prime(t);
  go(t, 0, route);
  const e = t.players[0].battle!.enemies[0]!;
  e.hp = e.maxHp = 2000;
  return t;
}
function active(factor: 6 | 12) {
  const t = encounter(true);
  for (const s of seats(t)) submit(t, s, factor === 6 && s === 2 ? 'no' : 'yes');
  for (const s of seats(t)) go(t, s, dismiss);
  expect(t.fusion).toMatchObject({ phase: 'active', multiplier: factor });
  return t;
}
function nextEncounter(t: TeamSession) {
  expect(t.phase).toBe('rewards');
  for (const s of seats(t)) go(t, s, { type: 'reward', index: 3 });
  go(t, t.leader, route);
}

describe('four-seat fusion boundaries', () => {
  it('leaves old and same-device sessions alone and replays the transition to local control', () => {
    for (const override of [
      { size: 2 },
      { size: 3 },
      { simultaneous: false },
      { fusion: undefined },
      { fusion: false },
    ] as const) {
      const t = makeTeam({ ...config, ...override });
      expect(t.fusion).toBeUndefined();
      expect(t.save.config).not.toHaveProperty('fusion');
      expect(resumeTeam(t.save)).toEqual(t);
    }
    const t = makeTeam(config);
    go(t, 0, route);
    go(t, 0, play('C4', true));
    expect(teamStep(t, 1, { type: 'offline' })).toBe(false);
    go(t, 0, { type: 'offline' });
    submit(t, 0);
    expect(t.fusion).toBeUndefined();
    expect(resumeTeam(JSON.parse(JSON.stringify(t.save)))).toEqual(t);
  });

  it('ignores repeated IDs and repeated prompts even after the generated ID changes', () => {
    const t = encounter();
    go(t, 0, play('C4', true));
    const original = t.live!.pending[0]!.question;
    submit(t, 0);
    go(t, 0, dismiss);
    for (const [uid, change] of [
      ['C2', { prompt: 'repeated ID' }],
      ['C3', { id: 'new sequence' }],
    ] as const) {
      go(t, 0, play(uid, true));
      t.live!.pending[0]!.question = { ...original, ...change };
      submit(t, 0);
      go(t, 0, dismiss);
    }
    expect(t.stats[0].correct).toBe(3);
    expect(t.fusion!.streaks).toEqual([1, 0, 0, 0]);
  });

  it('cannot recycle a relayed MCQ by shuffling its options for either participant', () => {
    const t = encounter();
    t.fusion!.streaks[0] = 3;
    const q = academicItem('physics-U1', [], new SeededRng('relay'), 1);
    go(t, 0, play('C4', true));
    t.live!.pending[0]!.question = q;
    go(t, 0, { type: 'relay', to: 1 });
    submit(t, 1);
    go(t, 1, dismiss);
    for (const [seat, uid] of [
      [0, 'C2'],
      [1, 'C6'],
    ] as const) {
      go(t, seat, play(uid, true));
      const [a, b, c, d] = q.options;
      t.live!.pending[seat]!.question = { ...q, options: [d, c, b, a], correctIndex: 3 };
      submit(t, seat);
      go(t, seat, dismiss);
    }
    expect(t.stats.map((s) => s.correct)).toEqual([1, 2, 0, 0]);
    expect(t.fusion!.streaks).toEqual([0, 0, 0, 0]);
  });

  it('does not earn streaks from practice targets or answers submitted after the kill', () => {
    const t = encounter();
    const e = t.players[0].battle!.enemies[0]!;
    e.practiceTarget = true;
    go(t, 0, play('C4', true));
    submit(t, 0);
    go(t, 0, dismiss);
    e.practiceTarget = false;
    e.hp = 1;
    go(t, 0, play('C2', true));
    go(t, 1, play('C4'));
    submit(t, 0);
    expect(t.stats[0].correct).toBe(2);
    expect(t.fusion!.streaks).toEqual([0, 0, 0, 0]);
  });

  it('waits for an outstanding regular quiz at five and cancels the trigger if it fails', () => {
    const t = encounter();
    prime(t, [4, 5, 5, 5]);
    go(t, 1, play('C6', true));
    go(t, 0, play('C4', true));
    submit(t, 0);
    expect(t.fusion!.phase).toBe('building');
    expect(t.live!.pending[1]!.purpose).toBe('charge_card');
    submit(t, 1, 'timeout');
    go(t, 1, dismiss);
    go(t, 0, dismiss);
    expect(t.fusion!.streaks).toEqual([5, 0, 5, 5]);
    expect(t.fusion!.phase).toBe('building');
  });

  it('preserves feedback, hand, support and ready flags until a safe trial opening', () => {
    const t = encounter();
    prime(t, [4, 4, 5, 5]);
    go(t, 2, { type: 'aid', resource: 'guard' });
    go(t, 3, { type: 'pass' });
    go(t, 1, play('C6', true));
    go(t, 0, play('C4', true));
    submit(t, 1);
    submit(t, 0);
    const boards = structuredClone(t.players.map((p) => p.battle));
    const synergy = t.synergy;
    expect(t.fusion!.phase).toBe('armed');
    expect(t.live!.feedback.filter(Boolean)).toHaveLength(2);
    go(t, 0, dismiss);
    expect(teamStep(t, 0, play('C2', true))).toBe(false);
    go(t, 1, dismiss);
    expect(t.fusion!.streaks).toEqual([0, 0, 0, 0]);
    expect(t.fusion!.phase).toBe('trial');
    expect(t.live!.responders).toEqual([0, 1, 2, 3]);
    expect(t.live!.ready[3]).toBe(true);
    expect(t.assisted[2]).toBe(true);
    const stats = structuredClone(t.stats);
    for (const s of seats(t)) {
      expect(t.live!.pending[s]).toMatchObject({ purpose: 'fusion', timeLimitSec: 30 });
      submit(t, s);
      if (s !== 3) {
        expect(t.fusion!.answers).toEqual([null, null, null, null]);
        expect(t.live!.pending.every(Boolean)).toBe(true);
        expect(t.live!.feedback.some(Boolean)).toBe(false);
        expect(t.stats).toEqual(stats);
        expect(teamStep(t, s, dismiss)).toBe(false);
      }
    }
    for (const s of seats(t)) {
      expect(t.live!.feedback[s]).toMatchObject({ fusion: true, charged: false });
      go(t, s, dismiss);
    }
    expect(t.players.map((p) => p.battle)).toEqual(boards);
    expect(t.synergy).toBe(synergy);
    expect(t.fusion!.multiplier).toBe(12);
  });

  it('opens on the next enemy after a lethal fifth answer and retains ×6 after a timeout', () => {
    const t = encounter();
    prime(t, [4, 5, 5, 5]);
    t.players[0].battle!.enemies[0]!.hp = 1;
    go(t, 0, play('C4', true));
    submit(t, 0);
    go(t, 0, dismiss);
    expect(t.fusion!.phase).toBe('armed');
    nextEncounter(t);
    expect(t.fusion!.phase).toBe('trial');
    expect(t.live!.pending.filter(Boolean)).toHaveLength(4);
    for (const seat of seats(t)) submit(t, seat, seat === 1 ? 'timeout' : 'yes');
    for (const seat of seats(t)) go(t, seat, dismiss);
    expect(t.fusion).toMatchObject({
      phase: 'active',
      multiplier: 6,
      answers: [true, false, true, true],
    });
  });

  it('ends the final boss cleanly when the qualifying answer lands the killing blow', () => {
    const t = encounter();
    t.stage = 59;
    prime(t, [4, 5, 5, 5]);
    t.players[0].battle!.enemies[0]!.hp = 1;
    go(t, 0, play('C4', true));
    submit(t, 0);
    expect(t.phase).toBe('victory');
    expect(settled(t)).toBe(true);
    go(t, 0, dismiss);
    expect(t.fusion!.phase).toBe('building');
    expect(t.live!.pending.some(Boolean)).toBe(false);
    expect(t.live!.feedback.some(Boolean)).toBe(false);
  });

  it('shares a single ungraded, high-level MCQ in every syllabus, including exhausted banks', () => {
    for (const course of COURSE_IDS) {
      const bank = questionsFor(course);
      for (const wrapped of [false, true]) {
        const t = makeTeam({ ...config, study: [course] });
        prime(t);
        const used = bank.slice(0, wrapped ? bank.length : 8).map((q) => q.id);
        t.players[0].usedQuestionIds.push(...used);
        go(t, 0, route);
        const questions = t.live!.pending.map((p) => p!.question);
        expect(questions.every((q) => q.course === course && q.kind === 'mcq')).toBe(true);
        const q = questions[0]!;
        expect(questions).toEqual([q, q, q, q]);
        expect(q).not.toHaveProperty('correctIndex');
        expect(q.explanation).toBe('');
        if (wrapped && nativePhysics(course)) {
          expect(q.source).toBe('handcrafted');
          expect(q.difficulty).toBe(3);
          expect(used).not.toContain(q.id);
        } else {
          const candidates = bank.filter((i) => wrapped || !used.includes(i.id));
          expect(q.difficulty).toBe(Math.max(...candidates.map((i) => i.level)));
          if (wrapped) expect(q.id).toBe(bank.find((item) => item.level === q.difficulty)!.id);
          else expect(used).not.toContain(q.id);
        }
        expect(t.players[0].usedQuestionIds).toEqual([...used, q.id]);
        for (const s of seats(t)) submit(t, s);
        expect(t.fusion!.multiplier).toBe(12);
        expect(t.live!.feedback.every((f) => f?.question.id === q.id && f.result.correct)).toBe(
          true,
        );
      }
    }
  });

  it('rejects invalid or repeated submissions and blocks all combat while a trial is open', () => {
    const t = encounter(true);
    const correct = answer(t.live!.pending[0]!.question);
    const forged = { ...correct, seat: 3, correct: true };
    const at = t.save.moves.length;
    expect(teamStep(t, 0, { type: 'answer', answer: forged })).toBe(false);
    expect(teamStep(t, 0, { type: 'relay', to: 1 })).toBe(false);
    expect(teamStep(t, 0, { type: 'offline' })).toBe(false);
    submit(t, 0);
    expect(teamStep(t, 0, { type: 'answer', answer: correct })).toBe(false);
    expect(teamStep(t, 0, dismiss)).toBe(false);
    expect(teamStep(t, 0, { type: 'answer', answer: correct })).toBe(false);
    expect(teamStep(t, 0, play('C4'))).toBe(false);
    expect(teamStep(t, 0, { type: 'pass' })).toBe(false);
    expect(teamStep(t, 0, { type: 'aid', resource: 'guard' })).toBe(false);
    expect(t.save.moves.length).toBe(at + 1);
    expect(t.fusion!.answers).toEqual([null, null, null, null]);
    expect(t.fusion!.locked).toEqual([true, false, false, false]);
    expect(t.fusion!.picks).toEqual([correct.selectedIndex, null, null, null]);
    expect(t.fusion!.multiplier).toBe(6);
  });

  it.each([6, 12] as const)(
    'applies ×%i once per owner across both halves of a relayed charge',
    (factor) => {
      const t = active(factor);
      const e = t.players[0].battle!.enemies[0]!;
      go(t, 0, play('C7'));
      go(t, 0, play('C4', true));
      expect(t.fusion!.used).toEqual([false, false, false, false]);
      go(t, 0, { type: 'relay', to: 2 });
      submit(t, 2);
      go(t, 2, dismiss);
      // The U1 starter relic adds 3 to each player's first attack.
      const firstHit = 6 + 3;
      expect(e.maxHp - e.hp).toBe((firstHit + 4) * factor);
      expect(t.fusion!.used).toEqual([true, false, false, false]);
      go(t, 0, play('C2'));
      expect(e.maxHp - e.hp).toBe((firstHit + 4) * factor + 6);
      for (const s of [1, 2, 3] as const) {
        const strike = t.players[s]!.battle!.hand.find(
          (card) => card.defId === 'card_vector_strike',
        )!;
        go(t, s, play(strike.uid));
      }
      expect(e.maxHp - e.hp).toBe((firstHit + 4 + 3 * firstHit) * factor + 6);
      expect(t.fusion!.used).toEqual([true, true, true, true]);
      expect(t.fusion!.phase).toBe('spent');
    },
  );

  it('carries only unused attacks through a kill and an outstanding post-battle answer', () => {
    const t = active(12);
    t.players[0].battle!.enemies[0]!.hp = 1;
    go(t, 3, play('C1', true));
    go(t, 0, play('C4'));
    submit(t, 3);
    go(t, 3, dismiss);
    nextEncounter(t);
    expect(t.fusion).toMatchObject({
      phase: 'active',
      multiplier: 12,
      used: [true, false, false, false],
    });
    expect(t.live!.pending.some(Boolean)).toBe(false);
  });

  it('never starts an unfinishable trial at the replay cap', () => {
    const t = makeTeam(config);
    t.save.moves.length = MAX_MOVES - 8;
    prime(t);
    go(t, 0, route);
    expect(t.fusion).toMatchObject({ phase: 'active', multiplier: 6 });
    expect(t.live!.pending.some(Boolean)).toBe(false);
  });
});
