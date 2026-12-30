import { describe, expect, it, vi } from 'vitest';
import { newFusion } from '../src/core/fusion.js';
import { PhysicsTowerGameApp } from '../src/ui/game-app.js';
import { chooseOption, submitFusion, type ActiveQuizUiState } from '../src/ui/modals.js';

function panel(me = 1) {
  const f = newFusion();
  f.phase = 'trial';
  f.multiplier = 6;
  const pick = vi.fn(),
    submit = vi.fn();
  const q: ActiveQuizUiState = {
    title: '同步试炼',
    subtitle: '',
    totalSec: 30,
    remainingSec: 30,
    numericText: '',
    selectedUnit: null,
    mySeat: me,
    fusion: f,
    question: {
      kind: 'mcq',
      id: 'trial-example',
      topic: 'quantities_vectors',
      source: 'handcrafted',
      difficulty: 1,
      prompt: '标量是哪一个？',
      options: ['力', '位移', '速率', '加速度'],
      correctIndex: 2,
      explanation: '速率只有大小。',
    },
    onPick: pick,
    onSubmit: submit,
  };
  // Exercise the production keyboard handler without allocating a browser.
  const app = Object.assign(Object.create(PhysicsTowerGameApp.prototype), { activeQuiz: q });
  const key = (k: string) => app.handleKeyDown(k);
  return { q, f, key, pick, submit };
}

describe('同步试炼 · 预选和确认分开', () => {
  it('点选、改选和重复点按只更新预选，确认一次后即使房主还未应答也不可重复交卷', () => {
    const { q, f, key, pick, submit } = panel();
    submitFusion(q);
    chooseOption(q, 3);
    chooseOption(q, 3);
    key('C');
    expect(pick.mock.calls).toEqual([[3], [2]]);
    expect(q.choice).toBe(2);
    expect(submit).not.toHaveBeenCalled();
    expect(f.locked).toEqual([false, false, false, false]);
    submitFusion(q);
    chooseOption(q, 0);
    key('a');
    key('Enter');
    submitFusion(q);
    expect(pick).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls).toEqual([[{ kind: 'mcq', selectedIndex: 2 }]]);
  });
  it('键盘选项和触摸走同一条路径，别人的锁不会挡住我的修改', () => {
    for (let me = 0; me < 4; me++) {
      const { q, f, key, pick, submit } = panel(me);
      f.locked[(me + 1) % 4] = true;
      key('Enter');
      key(' ');
      key('1');
      key('2');
      key('d');
      key('4');
      expect(q.choice).toBe(3);
      expect(pick.mock.calls).toEqual([[0], [1], [3]]);
      expect(submit).not.toHaveBeenCalled();
      key('Enter');
      key('Enter');
      expect(submit.mock.calls).toEqual([[{ kind: 'mcq', selectedIndex: 3 }]]);
    }
  });
  it('超时、已交卷、旁观和结算后，遗留的热区也不能提交或改选', () => {
    for (const guard of ['late', 'locked', 'watched', 'over']) {
      const { q, f, key, pick, submit } = panel(3);
      q.choice = 0;
      if (guard === 'late') q.remainingSec = 0;
      if (guard === 'locked') f.locked[3] = true;
      if (guard === 'watched') q.watched = true;
      if (guard === 'over') f.phase = 'active';
      for (const i of [-1, 3.5, NaN, 4, 2]) chooseOption(q, i);
      key('B');
      key('Enter');
      submitFusion(q);
      expect(q.choice).toBe(0);
      expect(pick).not.toHaveBeenCalled();
      expect(submit).not.toHaveBeenCalled();
    }
  });
  it('普通题仍然一点提交，也不广播给队友', () => {
    const { q, key, pick, submit } = panel();
    delete q.fusion;
    key('2');
    expect(submit.mock.calls).toEqual([[{ kind: 'mcq', selectedIndex: 1 }]]);
    expect(pick).not.toHaveBeenCalled();
  });
});
