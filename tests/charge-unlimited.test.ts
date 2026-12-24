import { afterEach, describe, expect, it, vi } from 'vitest';
import { playCard, resolveBattleQuiz } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { RANKS, type Rank } from '../src/core/difficulty.js';
import {
  addCardToDeck,
  createNewRun,
  enterMapNode,
  getAvailableNextNodes,
  withRunRng,
} from '../src/core/run-engine.js';
import { makeTeam, resumeTeam, teamActor, teamStep } from '../src/core/team.js';
import type { Question, QuizSubmission, RunState } from '../src/core/types.js';
import { TeamController } from '../src/ui/team-controller.js';
import type { PeerWire } from '../src/platform/peer.js';
import { loadActiveRun, saveActiveRun } from '../src/platform/adapter.js';

const cat = getCatalogForUnit('U1');

function answer(q: Question, correct = true): QuizSubmission {
  if (q.kind === 'mcq') {
    return { kind: q.kind, selectedIndex: correct ? q.correctIndex : (q.correctIndex + 1) % 4 };
  }
  return {
    kind: q.kind,
    numericInput: correct ? q.numericAnswer : q.numericAnswer + Math.abs(q.numericAnswer) + 1,
    selectedUnit: q.correctUnit,
  };
}

function start(rank: Rank) {
  // All five basic cards light up on this seed. Each one can start a quiz.
  const run = createNewRun({ rank, seedString: 'practice-4637' }, cat);
  addCardToDeck(run, 'card_zero_calibration');
  enterMapNode(run, getAvailableNextNodes(run)[0]!.id, cat);
  return run;
}

function charge(run: RunState, uid: string) {
  return withRunRng(run, (rng) => playCard(run, uid, true, undefined, cat, rng));
}

function resolve(run: RunState, correct: boolean) {
  const q = run.battle!.pendingQuiz!.question;
  return withRunRng(run, (rng) => resolveBattleQuiz(run, answer(q, correct), cat, rng));
}

describe('按手牌和能量决定能否蓄力', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  for (const rank of RANKS) {
    it(rank + ' · 同回合答五题，答错只结算基础效果，零费卡能恢复出牌机会', () => {
      const run = start(rank);
      const b = run.battle!;
      const guards = b.hand.filter((card) => card.defId === 'card_freebody_guard');
      const free = b.hand.find((card) => card.defId === 'card_zero_calibration')!;
      expect(guards).toHaveLength(4);
      const initial = b.playerBuffer;
      for (const [index, correct] of [true, false, true].entries()) {
        const uid = guards[index]!.uid;
        const before = b.playerBuffer;
        expect(charge(run, uid).startedQuiz).toBe(true);
        expect(charge(run, free.uid).startedQuiz).toBe(false);
        expect(b.pendingQuiz?.cardUid).toBe(uid);
        expect(resolve(run, correct).correct).toBe(correct);
        expect(b.playerBuffer - before).toBe(correct ? 9 : 5);
        expect(b.energy).toBe(2 - index);
        expect(b.hand.some((card) => card.uid === uid)).toBe(false);
        expect(charge(run, uid).startedQuiz).toBe(false);
      }
      expect(charge(run, guards[3]!.uid).error).toBe('能量不足');
      expect(b.pendingQuiz).toBeNull();
      expect(charge(run, free.uid).startedQuiz).toBe(true);
      expect(resolve(run, true).correct).toBe(true);
      expect(b.energy).toBe(1);
      expect(charge(run, guards[3]!.uid).startedQuiz).toBe(true);
      expect(resolve(run, true).correct).toBe(true);
      expect(b.turn).toBe(1);
      expect(b.energy).toBe(0);
      expect(b.playerBuffer - initial).toBe(9 + 5 + 9 + 4 + 9);
      expect(run.stats).toMatchObject({ chargeAttempts: 5, chargeCorrect: 4 });
    });

    it(rank + ' · 双方各连续蓄力三次，仍限每轮一次接力，重放结果一致', () => {
      const team = makeTeam({ unitId: 'U4+U5', rank, seed: 'practice-630' });
      expect(teamStep(team, 0, { type: 'route', index: 0 })).toBe(true);
      for (const seat of [0, 1] as const) {
        const b = team.players[seat].battle!;
        const defId = seat === 0 ? 'u4_card_faraday_cage' : 'u5_card_lead_shield';
        const guards = b.hand.filter(
          (card) => card.defId === defId && b.litCardUids!.includes(card.uid),
        );
        expect(guards).toHaveLength(3);
        for (const [index, { uid }] of guards.entries()) {
          const before = b.playerBuffer;
          expect(teamStep(team, seat, { type: 'play', charge: true, uid })).toBe(true);
          const relay = seat === 0 && index === 0;
          expect(teamStep(team, seat, { type: 'relay' })).toBe(relay);
          const actor = relay ? 1 : seat;
          expect(teamActor(team)).toBe(actor);
          const action = { type: 'answer', answer: answer(b.pendingQuiz!.question) } as const;
          expect(teamStep(team, actor, action)).toBe(true);
          expect(teamStep(team, actor, action)).toBe(false);
          expect(teamStep(team, actor, { type: 'continue' })).toBe(true);
          expect(b.playerBuffer - before).toBe(seat === 0 ? 9 : 7);
        }
        expect(b.turn).toBe(1);
        expect(b.energy).toBe(0);
        if (seat === 0) {
          expect(teamStep(team, 0, { type: 'pass' })).toBe(true);
          expect(teamStep(team, 0, { type: 'aid', resource: 'energy' })).toBe(true);
        }
      }
      expect(team.stats.map((stats) => stats.correct)).toEqual([2, 4]);
      expect(resumeTeam(JSON.parse(JSON.stringify(team.save)))).toEqual(team);
    });
  }

  for (const [unitId, defId] of [
    ['U1', 'card_zero_calibration'],
    ['U4', 'u4_card_ground_sync'],
    ['U5', 'u5_card_bg_subtract'],
  ] as const) {
    it(unitId + ' · 零费牌在结算后入弃牌堆，不会直接抽回自己', () => {
      const catalog = getCatalogForUnit(unitId);
      const run = createNewRun({ unitId, rank: 'standard', seedString: 'practice-26' }, catalog);
      run.relicIds = [];
      run.deck = run.deck.slice(0, 4);
      addCardToDeck(run, defId);
      enterMapNode(run, getAvailableNextNodes(run)[0]!.id, catalog);
      const b = run.battle!;
      const free = b.hand.find((c) => c.defId === defId)!;
      expect(b.hand).toHaveLength(5);
      withRunRng(run, (rng) => playCard(run, free.uid, true, undefined, catalog, rng));
      const sub = answer(b.pendingQuiz!.question);
      withRunRng(run, (rng) => resolveBattleQuiz(run, sub, catalog, rng));
      expect(b.energy).toBe(4);
      expect(b.discardPile.map((c) => c.uid)).toEqual([free.uid]);
      expect(b.hand).toHaveLength(4);
      expect(
        withRunRng(run, (rng) => playCard(run, free.uid, true, undefined, catalog, rng))
          .startedQuiz,
      ).toBe(false);
      expect(
        withRunRng(run, (rng) => playCard(run, b.hand[0]!.uid, true, undefined, catalog, rng))
          .startedQuiz,
      ).toBe(true);
    });
  }

  it('旧版双人记录只按旧顺序回放已有行动，续局可继续蓄力且不改原记录', () => {
    const t = makeTeam({ unitId: 'U4+U5', seed: 'practice-16', rank: 'standard' }, 2);
    teamStep(t, 0, { type: 'route', index: 0 });
    const b = t.players[0].battle!;
    const [first, next] = b.hand.filter((c) => c.defId === 'u4_card_faraday_cage');
    // v2.0.0 allowed this copy even though the v2.1.0 roll leaves it dark.
    expect(b.litCardUids).not.toContain(first!.uid);
    b.litCardUids!.push(first!.uid);
    teamStep(t, 0, { type: 'play', uid: first!.uid, charge: true });
    teamStep(t, 0, { type: 'answer', answer: answer(b.pendingQuiz!.question) });
    teamStep(t, 0, { type: 'continue' });
    const old = JSON.parse(JSON.stringify(t.save));
    delete old.legacyMoves;
    delete old.preLightningMoves;
    const resumed = resumeTeam(old);
    expect(resumed.save.legacyMoves).toBe(4);
    expect(teamStep(resumed, 0, { type: 'play', uid: next!.uid, charge: true })).toBe(true);
    const q = resumed.players[0].battle!.pendingQuiz!.question;
    expect(teamStep(resumed, 0, { type: 'answer', answer: answer(q) })).toBe(true);
    expect(resumed.stats[0].correct).toBe(2);
    expect(resumeTeam(JSON.parse(JSON.stringify(resumed.save)))).toEqual(resumed);
    expect(old.moves).toHaveLength(4);
  });

  it.each([true, false])('联机遇到旧版时在开始不同步的出牌前提示更新，房主 %s', (host) => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    const controller = new TeamController();
    const config = { unitId: 'U4+U5', seed: 'compat', rank: 'standard' } as const;
    const wire: PeerWire = {
      host,
      send: vi.fn(),
      close: vi.fn(),
      receive: () => {},
      lost: () => {},
    };
    controller.openRoom = (_, ready) => ready(wire);
    controller.report = vi.fn();
    controller.connect(host, config);
    wire.receive(host ? { type: 'hello' } : { type: 'init', version: 2, config });
    expect(controller.disconnected).toBe(true);
    expect(controller.report).toHaveBeenLastCalledWith(expect.stringContaining('版本不同'));
    expect(wire.close).toHaveBeenCalledTimes(1);
  });

  it('旧版标准存档已耗尽原蓄力次数，继续后同回合仍可答题', () => {
    const run = start('standard');
    const [first, next] = run.battle!.hand;
    expect(charge(run, first!.uid).startedQuiz).toBe(true);
    resolve(run, true);
    Object.assign(run.battle!, { chargesUsed: 1 });
    delete run.battle!.litCardUids;
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key),
      setItem: (key: string, data: string) => store.set(key, data),
    });
    saveActiveRun(run);
    const restored = loadActiveRun('U1')!;
    expect(charge(restored, next!.uid).startedQuiz).toBe(true);
    expect(resolve(restored, true).correct).toBe(true);
    expect(restored.battle!.turn).toBe(1);
    expect(restored.stats.chargeCorrect).toBe(2);
  });
});
