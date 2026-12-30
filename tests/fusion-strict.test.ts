import { describe, expect, it } from 'vitest';
import { questionsFor } from '../src/core/academy.js';
import { canChargeCard, getCardDef, getCardStats } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { SeededRng } from '../src/core/prng.js';
import {
  makeTeam,
  resumeTeam,
  teamStep,
  type Seat,
  type TeamAction,
  type TeamConfig,
  type TeamSession,
} from '../src/core/team.js';
import type { Question, QuizSubmission } from '../src/core/types.js';
import { duoBot } from '../scripts/duo-balance.js';

const config: TeamConfig = {
  unitId: 'U1',
  rank: 'study',
  seed: 'FUSION-201',
  size: 4,
  simultaneous: true,
  fusion: true,
};
const seats = [0, 1, 2, 3] as const;

function go(t: TeamSession, seat: Seat, action: TeamAction) {
  if (!teamStep(t, seat, action))
    throw Error(`move ${t.save.moves.length} by ${seat} rejected: ${JSON.stringify(action)}`);
}
function reject(t: TeamSession, seat: Seat, action: TeamAction) {
  const before = JSON.stringify(t);
  expect(teamStep(t, seat, action)).toBe(false);
  expect(JSON.stringify(t)).toBe(before);
}
function replay(t: TeamSession) {
  const restored = resumeTeam(JSON.parse(JSON.stringify(t.save)));
  expect(restored).toEqual(t);
  return restored;
}
function start(overrides: Partial<TeamConfig> = {}) {
  const t = makeTeam({ ...config, ...overrides });
  go(t, 0, { type: 'route', index: 0 });
  return t;
}
function nextTurn(t: TeamSession) {
  for (const seat of seats) go(t, seat, { type: 'pass' });
}
function right(q: Question): QuizSubmission {
  return q.kind === 'mcq'
    ? { kind: q.kind, selectedIndex: q.correctIndex }
    : { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit };
}
function wrong(q: Question): QuizSubmission {
  return q.kind === 'mcq'
    ? { kind: q.kind, selectedIndex: (q.correctIndex + 1) % 4 }
    : { ...right(q), selectedUnit: q.unitChoices.find((u) => u !== q.correctUnit)! };
}

// Choose a cheap bolt from the real hand. A defensive card keeps the enemy alive
// long enough to test all four seats in one encounter. No board or RNG edits.
function charge(t: TeamSession, seat: Seat, attack = false) {
  const run = t.players[seat]!,
    board = run.battle!,
    catalog = getCatalogForUnit(run.unitId);
  const choices = board.hand.flatMap((card) => {
    const def = getCardDef(catalog, card.defId);
    const stats = getCardStats(def, card.upgraded);
    if (!canChargeCard(board, card, def) || stats.cost > board.energy) return [];
    return [
      {
        uid: card.uid,
        cost: stats.cost,
        damage: stats.baseEffects.some((e) => e.type === 'damage'),
      },
    ];
  });
  const selected = choices.sort(
    (a, b) => Number(a.damage !== attack) - Number(b.damage !== attack) || a.cost - b.cost,
  )[0]!;
  go(t, seat, { type: 'play', uid: selected.uid, charge: true });
  return t.live!.pending[seat]!.question;
}
function solve(t: TeamSession, seat: Seat, attack = false) {
  const q = charge(t, seat, attack);
  go(t, seat, { type: 'answer', answer: right(q) });
  go(t, seat, { type: 'continue' });
  return q;
}
function fourEach(t = start()) {
  for (let turn = 0; turn < 2; turn++) {
    for (let i = 0; i < 2; i++) for (const seat of seats) solve(t, seat);
    nextTurn(t);
  }
  return t;
}
function oneShort() {
  const t = fourEach();
  for (const seat of [0, 1, 2] as const) solve(t, seat);
  expect(t.fusion).toMatchObject({ phase: 'building', multiplier: 1, streaks: [5, 5, 5, 4] });
  return t;
}

describe('四人合体 · 从空白存档按实际手牌和题目游玩', () => {
  it('十九道不能启动，二十道必须全员达标，伪造状态、重复提交和查看解析不能代替答题', () => {
    const t = replay(oneShort());
    const fake = { ...t.save, fusion: { phase: 'active', multiplier: 12, streaks: [5, 5, 5, 5] } };
    expect(resumeTeam(fake)).toEqual(t);
    const fakeMove = { type: 'fusion', multiplier: 12 } as unknown as TeamAction;
    reject(t, 3, fakeMove);
    expect(() =>
      resumeTeam({ ...t.save, moves: [...t.save.moves, { seat: 3, action: fakeMove }] }),
    ).toThrow();
    reject(t, 3, { type: 'continue' });
    const q = charge(t, 3);
    const answer = { type: 'answer' as const, answer: right(q) };
    reject(t, 0, answer);
    reject(t, 3, { type: 'answer', answer: { kind: 'mcq', selectedIndex: 4 } });
    go(t, 3, answer);
    expect(t.fusion).toMatchObject({ phase: 'armed', streaks: [5, 5, 5, 5], multiplier: 1 });
    reject(t, 3, answer);
    reject(t, 0, { type: 'pass' });
    const armed = replay(t);
    go(armed, 3, { type: 'continue' });
    expect(armed.stats.map((s) => s.correct)).toEqual([5, 5, 5, 5]);
    expect(armed.fusion).toMatchObject({ phase: 'trial', multiplier: 6 });
    const pending = armed.live!.pending;
    expect(pending.every((p) => p?.purpose === 'fusion' && p.timeLimitSec === 30)).toBe(true);
    const ids = armed.players[0].usedQuestionIds;
    expect(ids).toHaveLength(21);
    expect(new Set(ids).size).toBe(21);
    const shared = pending[0]!.question;
    expect(shared.id).toBe(ids[20]);
    for (const p of pending) expect(p!.question).toEqual(shared);
    expect(shared).not.toHaveProperty('correctIndex');
    expect(shared.explanation).toBeFalsy();
    replay(armed);
  });

  it.each(['答错', '超时'])('先满五的人仍有题在途时不抢先合体，%s后仅本人归零', (reason) => {
    const t = oneShort();
    const extra = charge(t, 0);
    solve(t, 3);
    expect(t.fusion).toMatchObject({ phase: 'building', streaks: [5, 5, 5, 5], multiplier: 1 });
    go(t, 0, {
      type: 'answer',
      answer: reason === '答错' ? wrong(extra) : { kind: extra.kind, timedOut: true },
    });
    go(t, 0, { type: 'continue' });
    expect(t.fusion).toMatchObject({ phase: 'building', streaks: [0, 5, 5, 5] });
    solve(t, 0);
    expect(t.fusion!.streaks).toEqual([1, 5, 5, 5]);
    replay(t);
  });

  it.each([true, false])('转交立刻断连，代答不为任何人加分，代答正确为 %s', (correct) => {
    const t = fourEach();
    const q = charge(t, 0);
    reject(t, 0, { type: 'relay', to: 0 });
    go(t, 0, { type: 'relay', to: 1 });
    expect(t.fusion!.streaks).toEqual([0, 4, 4, 4]);
    reject(t, 0, { type: 'answer', answer: right(q) });
    reject(t, 1, { type: 'relay', to: 2 });
    go(t, 1, { type: 'answer', answer: correct ? right(q) : wrong(q) });
    go(t, 1, { type: 'continue' });
    expect(t.stats[1].correct).toBe(correct ? 5 : 4);
    expect(t.fusion!.streaks).toEqual([0, correct ? 4 : 0, 4, 4]);
    replay(t);
  });

  it('同一半衰期计算换了题号，五次答对仍只有四道不同题', () => {
    const t = start({ seed: 'REPEAT-392', unitId: 'U5' });
    solve(t, 0);
    solve(t, 0);
    nextTurn(t);
    const third = solve(t, 0);
    solve(t, 0);
    const fifth = solve(t, 0);
    expect(third.id).not.toBe(fifth.id);
    expect(third.prompt).toBe(fifth.prompt);
    expect(t.stats[0].correct).toBe(5);
    expect(t.fusion!.streaks).toEqual([4, 0, 0, 0]);
    replay(t);
  });

  it('旧局和转同屏后不能靠四手轮答补齐，断线前的记录可重放', () => {
    const local = fourEach(start({ fusion: false }));
    const switched = fourEach();
    reject(switched, 1, { type: 'offline' });
    go(switched, 0, { type: 'offline' });
    for (const t of [local, switched]) {
      for (const seat of seats) solve(t, seat);
      expect(t.stats.map((s) => s.correct)).toEqual([5, 5, 5, 5]);
      expect(t.fusion).toBeUndefined();
      replay(t);
    }
  });

  it('同一战斗换轮后必须四人重新有贡献，停答者不能靠他人最后一题激活', () => {
    let t = oneShort();
    expect(t.fusion!.roundCorrect).toEqual([true, true, true, false]);
    nextTurn(t);
    expect(t.fusion!.roundCorrect).toEqual([false, false, false, false]);
    for (const seat of [3, 0, 1] as const) solve(t, seat);
    expect(t.fusion).toMatchObject({
      phase: 'building',
      streaks: [5, 5, 5, 5],
      roundCorrect: [true, true, false, true],
    });
    t = replay(t);
    solve(t, 2);
    expect(t.fusion!.phase).toBe('trial');
    replay(t);
  });

  it('三场按战斗计算而非地图层数，第四场只剔除第一场的连对', () => {
    const t = fourEach(),
      rng = new SeededRng('travel');
    const enter = (floor: number) => {
      for (let i = 0; i < 200 && (t.stage + 1 !== floor || t.phase !== 'battle'); i++)
        duoBot(t, 0, rng);
      expect(t.stage + 1).toBe(floor);
      expect(t.phase).toBe('battle');
    };
    enter(2);
    solve(t, 0);
    expect(t.fusion).toMatchObject({ encounter: 2, streaks: [5, 4, 4, 4] });
    enter(5);
    expect(t.fusion).toMatchObject({ encounter: 3, streaks: [5, 4, 4, 4] });
    replay(t);
    enter(6);
    expect(t.fusion).toMatchObject({
      encounter: 4,
      streaks: [1, 0, 0, 0],
      roundCorrect: [false, false, false, false],
    });
    replay(t);
  });

  it('先前转交的匀强电场题换号重抽，自己再答对也不能点亮本轮贡献', () => {
    const t = start({ seed: 'REPEAT-3649', unitId: 'U4' });
    const q = charge(t, 0);
    go(t, 0, { type: 'relay', to: 1 });
    go(t, 1, { type: 'answer', answer: right(q) });
    go(t, 1, { type: 'continue' });
    const again = solve(t, 0);
    expect(again.id).not.toBe(q.id);
    expect(again.prompt).toBe(q.prompt);
    expect(t.fusion).toMatchObject({
      streaks: [0, 0, 0, 0],
      roundCorrect: [false, false, false, false],
    });
    replay(t);
  });

  it('差最后一题时换人，不能把原队员的连对和本轮贡献转给补位者', () => {
    const t = oneShort();
    reject(t, 2, { type: 'replace', seat: 1 });
    go(t, 0, { type: 'replace', seat: 1 });
    solve(t, 3);
    expect(t.fusion).toMatchObject({
      phase: 'building',
      streaks: [5, 0, 5, 5],
      roundCorrect: [true, false, true, true],
    });
    replay(t);
  });

  it.each([true, false])(
    '最后一题由本人完成击杀才计入，下场开战时核对待触发状态，击杀为 %s',
    (lethal) => {
      const t = oneShort();
      const held = lethal ? undefined : charge(t, 3);
      for (const seat of [0, 0, 1] as const) solve(t, seat, true);
      expect(t.fusion).toMatchObject({ phase: 'building', streaks: [5, 5, 5, 4] });
      solve(t, lethal ? 3 : 2, true);
      expect(t.phase).toBe('rewards');
      if (held) {
        go(t, 3, { type: 'answer', answer: right(held) });
        go(t, 3, { type: 'continue' });
      }
      expect(t.stats[3]!.correct).toBe(5);
      expect(t.fusion!.phase).toBe(lethal ? 'armed' : 'building');
      const next = replay(t);
      for (const seat of seats) go(next, seat, { type: 'reward', index: 3 });
      go(next, next.leader, { type: 'route', index: 0 });
      expect(next.fusion!.phase).toBe(lethal ? 'trial' : 'building');
      expect(next.live!.pending.filter(Boolean)).toHaveLength(lethal ? 4 : 0);
      replay(next);
    },
  );

  it.each(['全对', '错一题', '一人超时'])(
    '加试%s，重放中途存档，跨战斗每人只消耗一次，继续答题不会二次开启',
    (outcome) => {
      let t = oneShort();
      solve(t, 3);
      const factor = outcome === '全对' ? 12 : 6;
      const trial = t.live!.pending[0]!.question;
      if (trial.kind !== 'mcq') throw Error('expected shared trial MCQ');
      const item = questionsFor(trial.course!).find((row) => row.id === trial.id)!;
      const correct = trial.options.indexOf(item.options[0]!);
      expect(correct).toBeGreaterThanOrEqual(0);
      const initialStats = structuredClone(t.stats);
      const locked = [false, false, false, false];
      const picks: (number | null)[] = [null, null, null, null];
      for (const seat of [2, 1, 3, 0] as const) {
        const timeout = seat === 1 && outcome === '一人超时';
        const pick = seat === 1 && outcome === '错一题' ? (correct + 1) % 4 : correct;
        const answer: QuizSubmission = timeout
          ? { kind: 'mcq', timedOut: true }
          : { kind: 'mcq', selectedIndex: pick };
        go(t, seat, { type: 'answer', answer });
        locked[seat] = true;
        picks[seat] = timeout ? null : pick;
        if (seat !== 0) {
          expect(t.fusion).toMatchObject({
            phase: 'trial',
            multiplier: 6,
            locked,
            picks,
            answers: [null, null, null, null],
          });
          expect(t.live!.feedback.every((f) => f === null)).toBe(true);
          expect(t.live!.pending.every((p) => p?.question.id === trial.id)).toBe(true);
          expect(t.stats).toEqual(initialStats);
          reject(t, seat, {
            type: 'answer',
            answer: { kind: 'mcq', selectedIndex: (pick + 1) % 4 },
          });
          reject(t, seat, { type: 'continue' });
          reject(t, seat, { type: 'relay', to: 0 });
          if (seat === 1) t = replay(t);
        }
      }
      const outcomes = [true, factor === 12, true, true];
      expect(t.fusion).toMatchObject({ phase: 'active', picks, locked, answers: outcomes });
      expect(t.live!.feedback.map((f) => f?.result.correct)).toEqual(outcomes);
      expect(t.live!.pending.every((p) => p === null)).toBe(true);
      expect(t.stats.map((s) => s.correct)).toEqual(outcomes.map((v) => (v ? 6 : 5)));
      for (const seat of seats) go(t, seat, { type: 'continue' });
      expect(t.fusion).toMatchObject({
        phase: 'active',
        multiplier: factor,
        used: [false, false, false, false],
      });
      const rng = new SeededRng('once');
      const spentBy: Seat[] = [];
      for (let i = 0; i < 600 && t.stage < 15; i++) {
        const was = t.fusion!.used.slice();
        duoBot(t, 1, rng);
        const now = t.fusion!;
        for (const seat of seats) {
          if (was[seat] && !now.used[seat]) throw Error('spent strike restored');
          if (!was[seat] && now.used[seat]) {
            spentBy.push(seat);
            replay(t);
          }
        }
        if (now.phase === 'trial') throw Error('a second fusion started');
      }
      expect(spentBy.sort()).toEqual(seats);
      expect(t.stats.every((s) => s.correct >= 11)).toBe(true);
      expect(t.fusion).toMatchObject({
        phase: 'spent',
        multiplier: factor,
        used: [true, true, true, true],
      });
      replay(t);
    },
  );
});
