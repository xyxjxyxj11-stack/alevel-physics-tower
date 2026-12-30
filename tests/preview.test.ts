import { describe, expect, it } from 'vitest';
import { endPlayerTurn, playCard, resolveBattleQuiz } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { beginImpacts, endImpacts } from '../src/core/impacts.js';
import {
  createNewRun,
  enterMapNode,
  getAvailableNextNodes,
  withRunRng,
} from '../src/core/run-engine.js';
import type { RunState } from '../src/core/types.js';
import { handCardRect } from '../src/ui/arena.js';
import { previewCard } from '../src/ui/preview.js';

const cat = getCatalogForUnit('U1+U4+U5');
function opening() {
  const run = createNewRun(
    { study: ['fm-FP1'], seedString: 'IAL-ALL-402288', rank: 'study', startedAtMs: 0 },
    cat,
  );
  enterMapNode(run, getAvailableNextNodes(run)[0]!.id, cat);
  const b = run.battle!;
  return { run, b, guard: b.hand[0]!, enemy: b.enemies[0]! };
}

function actual(run: RunState, uid: string, target: string, mode: 'direct' | 'correct' | 'wrong') {
  const r = structuredClone(run);
  const b = r.battle!;
  withRunRng(r, (rng) => playCard(r, uid, mode !== 'direct', target, cat, rng));
  if (mode !== 'direct') {
    const q = b.pendingQuiz!.question;
    const answer =
      mode === 'wrong'
        ? { kind: q.kind, timedOut: true }
        : q.kind === 'mcq'
          ? { kind: q.kind, selectedIndex: q.correctIndex }
          : { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit };
    withRunRng(r, (rng) => resolveBattleQuiz(r, answer, cat, rng));
  }
  const hp = r.hp;
  const dealt =
    run.battle!.enemies.reduce((sum, e) => sum + e.hp, 0) -
    b.enemies.reduce((sum, e) => sum + e.hp, 0);
  withRunRng(r, (rng) => endPlayerTurn(r, cat, rng));
  return { loss: hp - r.hp, dealt, defeat: b.defeat, victory: b.victory };
}

describe('选牌后的回合结算预览', () => {
  it('FP1 首战选盾先看到直出失血 2、答对不失血，预览不消耗原局题目或随机数', () => {
    const { run, b, guard, enemy } = opening();
    expect([enemy.name, guard.defId, enemy.nextMove.damage]).toEqual([
      '摩擦怪',
      'card_freebody_guard',
      7,
    ]);
    const snapshot = structuredClone(run);
    const hits = beginImpacts(b);
    const view = previewCard(run, guard.uid, enemy.uid)!;
    expect(view.direct.loss).toBe(2);
    expect(view.charged!.loss).toBe(0);
    expect(previewCard(run, guard.uid, enemy.uid)).toBe(view);
    expect(hits).toHaveLength(0);
    endImpacts(b);
    expect(run).toStrictEqual(snapshot);
    expect(view.direct).toEqual(actual(run, guard.uid, enemy.uid, 'direct'));
    expect(view.direct).toEqual(actual(run, guard.uid, enemy.uid, 'wrong'));
    expect(view.charged).toEqual(actual(run, guard.uid, enemy.uid, 'correct'));
  });

  it('物理计算题走同一随机序列，预览后仍抽到原题', () => {
    const unit = getCatalogForUnit('U1');
    const run = createNewRun(
      { unitId: 'U1', rank: 'advanced', seedString: 'physics-preview-6' },
      unit,
    );
    enterMapNode(run, getAvailableNextNodes(run)[0]!.id, unit);
    const b = run.battle!;
    const uid = b.hand.find(
      (c) => c.defId === 'card_freebody_guard' && b.litCardUids!.includes(c.uid),
    )!.uid;
    const target = b.enemies[0]!.uid;
    const pristine = structuredClone(run);
    const view = previewCard(run, uid, target)!;
    expect(view.charged).toEqual(actual(run, uid, target, 'correct'));
    for (const r of [run, pristine])
      withRunRng(r, (rng) => playCard(r, uid, true, target, unit, rng));
    expect(b.pendingQuiz!.question.kind).toBe('numeric');
    expect(run).toStrictEqual(pristine);
  });

  it('未点亮只显示直出，无法出牌、联机、待答题或无可用目标时不作推演', () => {
    const { run, b, guard, enemy } = opening();
    const unlit = previewCard(run, b.hand[1]!.uid, enemy.uid)!;
    expect(unlit.direct.loss).toBe(2);
    expect(unlit.charged).toBeUndefined();
    expect(previewCard(run, guard.uid, 'missing')).toBeUndefined();
    b.cooperative = true;
    expect(previewCard(run, guard.uid, enemy.uid)).toBeUndefined();
    b.cooperative = false;
    b.energy = 0;
    expect(previewCard(run, guard.uid, enemy.uid)).toBeUndefined();
    b.energy = 3;
    withRunRng(run, (rng) => playCard(run, guard.uid, true, enemy.uid, cat, rng));
    expect(previewCard(run, guard.uid, enemy.uid)).toBeUndefined();
  });

  it('换目标、击杀以及下一次出牌都更新本轮反击，按实际剩余生命计失血', () => {
    const { run, b, enemy, guard } = opening();
    const strike = b.hand[2]!;
    const second = structuredClone(enemy);
    second.uid = 'second';
    second.hp = 1;
    second.nextMove.damage = 11;
    b.enemies.push(second);
    expect(previewCard(run, strike.uid, enemy.uid)!.direct.loss).toBe(17);
    expect(previewCard(run, strike.uid, second.uid)!.direct.loss).toBe(7);
    withRunRng(run, (rng) => playCard(run, guard.uid, false, enemy.uid, cat, rng));
    expect(previewCard(run, strike.uid, second.uid)!.direct.loss).toBe(2);
    run.hp = 1;
    expect(previewCard(run, strike.uid, second.uid)!.direct).toEqual({
      loss: 1,
      dealt: 1,
      defeat: true,
      victory: false,
    });
  });

  it('计入蓄力答对触发的首领反制、多段攻击和遗物', () => {
    const { run, b, guard, enemy } = opening();
    enemy.nextMove = { ...enemy.nextMove, counter: 'pierce', damage: 9, hits: 3 };
    run.relicIds = ['relic_ticker_timer'];
    b.playerBuffer = 1;
    const view = previewCard(run, guard.uid, enemy.uid)!;
    expect(view.direct).toEqual(actual(run, guard.uid, enemy.uid, 'direct'));
    expect(view.charged).toEqual(actual(run, guard.uid, enemy.uid, 'correct'));
    expect(view.charged!.loss).toBeLessThan(view.direct.loss);
  });

  it('所有卡牌及升级版在洗牌、抽牌和消耗触发后与实际出牌结算一致', () => {
    for (const def of cat.cards) {
      for (const upgraded of [false, true]) {
        const { run, b, guard, enemy } = opening();
        guard.defId = def.id;
        guard.upgraded = upgraded;
        b.energy = 6;
        b.playerStatuses.voltage = 3;
        b.enemies[0]!.nextMove = { ...enemy.nextMove, damage: 13, hits: 2 };
        b.discardPile.push(...b.drawPile.splice(0));
        b.circuit!.devices.push('loop_shuffle_guard', 'loop_burn_draw', 'loop_counterweight');
        run.hp = 44;
        const snapshot = JSON.stringify(run);
        const view = previewCard(run, guard.uid, enemy.uid)!;
        expect(view.direct, def.id).toEqual(actual(run, guard.uid, enemy.uid, 'direct'));
        expect(view.charged, def.id).toEqual(actual(run, guard.uid, enemy.uid, 'correct'));
        expect(JSON.stringify(run), def.id).toBe(snapshot);
      }
    }
  });
});

it('不同屏幕下每页五张手牌均可点选，选中牌与离场特效共用矩形', () => {
  for (const h of [722, 763, 840, 934]) {
    for (const top of [4, 48, 94]) {
      for (let i = 0; i < 5; i++) {
        const card = handCardRect({ h, top }, i);
        const chosen = handCardRect({ h, top }, i, true);
        expect(chosen).toEqual({ ...card, y: card.y - 5 });
        expect(card.x + card.w).toBeLessThan(430);
        expect(card.y + card.h).toBe(h - 76);
        if (i) expect(card.x - handCardRect({ h, top }, i - 1).x).toBeGreaterThan(card.w);
      }
    }
  }
});
