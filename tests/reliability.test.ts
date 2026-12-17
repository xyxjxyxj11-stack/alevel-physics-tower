import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { applyEventOutcome, createNewRun } from '../src/core/run-engine.js';
import { loadLeaderboard, loadProfile, submitScoreToLeaderboard } from '../src/platform/adapter.js';
import { TeamController } from '../src/ui/team-controller.js';
import { wrapTextLines } from '../src/ui/theme.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const unitId = 'U4+U5',
  catalog = getCatalogForUnit(unitId);

describe('跨版本回归', () => {
  it('uses the actual net HP change and accounts for the resource limits at an event', () => {
    const run = createNewRun({ unitId }, catalog);
    run.hp = 40;
    const event = catalog.events.find((e) => e.id === 'u4_event_bubble_tracks')!;
    const summary = applyEventOutcome(run, event.options[0]!.onPass, catalog);
    expect([run.hp, run.maxHp]).toEqual([48, 86]);
    expect(summary).toContain('生命+8');
    run.hp = 3;
    run.gold = 5;
    const loss = applyEventOutcome(
      run,
      { hpDelta: -8, goldDelta: -25, resultText: '实验结束。' },
      catalog,
    );
    expect(loss).toContain('生命-2 · 经费-5');
    expect(run.hp).toBe(1);
    expect(run.gold).toBe(0);
  });
  it('keeps Chinese closing punctuation off the start of a line', () => {
    const context = {
      measureText: (s: string) => ({ width: Array.from(s).length }),
    } as CanvasRenderingContext2D;
    expect(wrapTextLines(context, '电场方向？', 4)).toEqual(['电场方', '向？']);
  });
  it('settles at the deadline even before the next animation frame', () => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    const ctrl = new TeamController();
    ctrl.start({ rank: 'study', unitId, seed: 'team-game-1' });
    ctrl.act({ type: 'route', index: 0 });
    const b = ctrl.session!.players[0].battle!;
    ctrl.act({
      type: 'play',
      uid: b.hand.find((c) => b.litCardUids!.includes(c.uid))!.uid,
      charge: true,
    });
    const deadline = ctrl.deadline;
    expect(deadline).toBeGreaterThan(Date.now());
    vi.setSystemTime(deadline + 1);
    ctrl.act({ type: 'relay' });
    expect(ctrl.session!.feedback?.answer.timedOut).toBe(true);
    expect(ctrl.session!.stats.map((r) => r.attempts)).toEqual([1, 0]);
    ctrl.tick();
    expect(ctrl.session!.stats[0].attempts).toBe(1);
  });
  it('does not evict new scores in favor of last week’s best scores', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k),
      setItem: (k: string, v: string) => store.set(k, v),
    });
    store.set(
      'ial_tower_scores_v2',
      JSON.stringify(
        Array.from({ length: 500 }, (_, i) => ({
          id: 'test' + i,
          score: 1000,
          dateKey: '2020-01-01',
          unitId,
        })),
      ),
    );
    const run = createNewRun({ unitId, isDailyChallenge: true }, catalog);
    run.score = 10;
    submitScoreToLeaderboard(run, loadProfile());
    const scores = loadLeaderboard(unitId);
    expect(scores).toHaveLength(500);
    expect(scores.some((e) => e.daily && e.score === 10)).toBe(true);
  });
  it('keeps WeChat best scores separate and does not copy the class code or player name', () => {
    const store = new Map<string, string>(),
      send = vi.fn();
    vi.stubGlobal('wx', {
      createCanvas() {},
      getStorageSync: (k: string) => store.get(k),
      setStorageSync: (k: string, v: string) => store.set(k, v),
      setUserCloudStorage: send,
    });
    const profile = { ...loadProfile(), classCode: 'LOCAL-ONLY', playerName: 'QA-user' };
    const run = createNewRun({ unitId }, catalog);
    run.score = 110;
    submitScoreToLeaderboard(run, profile);
    run.score = 20;
    submitScoreToLeaderboard(run, profile);
    expect(send).toHaveBeenCalledTimes(1);
    const payload = JSON.stringify(send.mock.calls);
    expect(payload).toContain('v2_u4u5_best_score');
    expect(payload).not.toContain('LOCAL-ONLY');
    expect(payload).not.toContain('QA-user');
  });
});
