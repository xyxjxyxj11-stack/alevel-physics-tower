import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE_UNIT_CATALOGS, getCatalogForUnit } from '../src/core/catalog.js';
import { drawQuestion, makeReviewQuestion } from '../src/core/question-engine.js';
import { runGeneratorById } from '../src/core/generators.js';
import { getDailyDateKey, SeededRng } from '../src/core/prng.js';
import { TOPIC_LABELS, inferBaseUnitFromTopic, type PhysicsTopic } from '../src/core/types.js';
import {
  addRelicToRun,
  availableRelics,
  buyShopRelic,
  createNewRun,
  drawRestReviewQuestion,
} from '../src/core/run-engine.js';
import {
  inCurrentWeek,
  loadActiveRun,
  loadLeaderboard,
  loadWrongBook,
  recordReviewSuccess,
  recordWrongQuestionToStorage,
  saveActiveRun,
} from '../src/platform/adapter.js';

const all = getCatalogForUnit('U1+U4+U5');
describe('考点、试题与构筑约束', () => {
  it('all 17 topics stay in scope for charge, shield, review and event even after exhaustion', () => {
    const errors: string[] = [];
    for (const topic of Object.keys(TOPIC_LABELS) as PhysicsTopic[]) {
      const rng = new SeededRng(topic);
      for (const purpose of ['charge_card', 'topic_shield', 'rest_upgrade', 'event_quiz'] as const) {
        const usedQuestionIds: string[] = [];
        for (let i = 0; i < 120; i++) {
          const q = drawQuestion({
            unitId: 'U1+U4+U5',
            floor: (i % 15) + 1,
            topic,
            purpose,
            usedQuestionIds,
            handcraftedBank: all.questions,
            rng,
          });
          if (q.topic !== topic) errors.push(q.id);
        }
      }
    }
    expect(errors).toEqual([]);
    expect(() =>
      drawQuestion({
        unitId: 'U4',
        floor: 1,
        topic: 'u5_gravity',
        purpose: 'charge_card',
        usedQuestionIds: [],
        handcraftedBank: all.questions,
        rng: new SeededRng(1),
      }),
    ).toThrow(/in-scope/);
  });

  it('no unit rewards blind longest or shortest guessing above one in three including ties', () => {
    for (const [id, { questions }] of Object.entries(BASE_UNIT_CATALOGS)) {
      const bias = [0, 0];
      for (const q of questions) {
        expect(inferBaseUnitFromTopic(q.topic)).toBe(id);
        expect(new Set(q.options.map((v) => v.trim())).size, q.id).toBe(4);
        const sizes = q.options.map((o) => Array.from(o.trim()).length);
        [Math.min(...sizes), Math.max(...sizes)].forEach((n, i) => {
          if (sizes[q.correctIndex] === n) bias[i]! += 1 / sizes.filter((v) => v === n).length;
        });
      }
      for (const score of bias) expect(score / questions.length, id).toBeLessThan(1 / 3);
    }
  });

  it('cannot pay twice for the same relic effect, even for an obsolete offer', () => {
    const run = createNewRun({ unitId: 'U1+U4+U5' }, all);
    const pool = availableRelics(run, all);
    expect(new Set(pool.map((r) => r.effectTag)).size).toBe(pool.length);
    const relic = pool.find((r) => r.effectTag === 'maxhp12_rest36')!;
    expect(addRelicToRun(run, relic.id, all)).toBe(true);
    const duplicate = { ...relic, id: 'other_unit_same_tag' };
    const before = run.maxHp;
    const cat = { ...all, relics: [...all.relics, duplicate] };
    run.phase = 'shop';
    run.shop = {
      cards: [],
      relics: [{ relicId: duplicate.id, price: 1, sold: false }],
      removeUsed: false,
      removeServicePrice: 0,
    };
    const gold = run.gold;
    expect(buyShopRelic(run, duplicate.id, cat)).toBe(false);
    expect(run.gold).toBe(gold);
    expect(run.maxHp).toBe(before);
  });
});

describe('错题回访与独立版本存档', () => {
  const saved = new Map<string, string>();
  beforeEach(() => {
    saved.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key),
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('requires two successes on distinct days and resets on error, numeric data is fresh', () => {
    const rng = new SeededRng(73);
    const q = runGeneratorById('gen_u5_gravity_field', rng).question;
    const other = makeReviewQuestion(q, rng);
    expect(other.prompt).not.toBe(q.prompt);
    expect(other.generatorId).toBe(q.generatorId);
    recordWrongQuestionToStorage(q, 'miss');
    expect(recordReviewSuccess(other, '2026-12-14')).toBe(false);
    expect(recordReviewSuccess(other, '2026-12-14')).toBe(false);
    expect(recordReviewSuccess(other, '2026-12-15')).toBe(true);
    recordWrongQuestionToStorage(other, 'miss');
    expect(loadWrongBook('U4+U5')).toHaveLength(1);
    expect(loadWrongBook('U5')[0]).toMatchObject({ mastered: false, wrongCount: 2 });
    expect(recordReviewSuccess(q, '2026-12-16')).toBe(false);
    const one = all.questions[0]!;
    const variant = makeReviewQuestion(one, rng);
    if (variant.kind !== 'mcq') throw new Error('Expected MCQ');
    expect(variant.correctIndex).not.toBe(one.correctIndex);
    expect(variant.options[variant.correctIndex]).toBe(one.options[one.correctIndex]);
  });

  it('fresh start has no fake students, weekly resets Monday even across a year boundary', () => {
    expect(loadLeaderboard()).toEqual([]);
    const now = new Date(2027, 0, 1);
    expect(inCurrentWeek('2026-12-28', now)).toBe(true);
    expect(inCurrentWeek('2026-12-27', now)).toBe(false);
    expect(inCurrentWeek('2027-01-02', now)).toBe(false);
    expect(inCurrentWeek(getDailyDateKey(now), now)).toBe(true);
  });

  it('does not write v1 slots, migrates the current text by ID and keeps daily challenges reproducible', () => {
    const q = BASE_UNIT_CATALOGS.U4.questions[0]!;
    const old = JSON.stringify([
      { question: { ...q, prompt: 'obsolete' }, wrongCount: 1, mastered: false },
    ]);
    saved.set('wph14_tower_wrong_book_v1', old);
    saved.set('wph14_tower_active_run_v1', '{"hp":17}');
    const wb = loadWrongBook('U4');
    expect(wb[0]!.question.prompt).toBe(q.prompt);
    expect(loadActiveRun('U4')).toBeNull();
    const run = createNewRun({ unitId: 'U4', isDailyChallenge: true }, BASE_UNIT_CATALOGS.U4);
    const other = JSON.parse(JSON.stringify(run));
    expect(drawRestReviewQuestion(run, wb, BASE_UNIT_CATALOGS.U4)).toEqual(
      drawRestReviewQuestion(other, [], BASE_UNIT_CATALOGS.U4),
    );
    saveActiveRun(run);
    expect(loadActiveRun('U4')?.hp).toBe(run.hp);
    expect(saved.get('wph14_tower_active_run_v1')).toBe('{"hp":17}');
    expect(saved.get('wph14_tower_wrong_book_v1')).toBe(old);
  });
});
