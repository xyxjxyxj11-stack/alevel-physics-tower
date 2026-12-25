import { describe, expect, it, afterEach, vi } from 'vitest';
import {
  COURSE_IDS,
  SUBJECTS,
  actAt,
  studyAt,
  studyFor,
  canonicalStudy,
  themeFor,
  selectionFromUrl,
  physicsOnly,
} from '../src/core/courses.js';
import { academy, questionsFor, academicItem } from '../src/core/academy.js';
import { generateDrills, drillCount, variantsPerDrill } from '../src/core/data-drills.js';
import { SeededRng } from '../src/core/prng.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import {
  makeReviewQuestion,
  questionCourse,
  drawQuestion,
  shuffleMcqOptionsDeterministically,
} from '../src/core/question-engine.js';
import { validateQuizSubmission } from '../src/core/generators.js';
import { createNewRun, drawRestReviewQuestion } from '../src/core/run-engine.js';
import { routeStudy } from '../src/core/expedition.js';
import {
  loadActiveRun,
  saveActiveRun,
  loadWrongBook,
  recordWrongQuestionToStorage,
  recordReviewSuccess,
  loadLeaderboard,
  submitScoreToLeaderboard,
  loadProfile,
  buildShareUrl,
  readUrlChallengeParams,
} from '../src/platform/adapter.js';
import type { McqQuestion } from '../src/core/types.js';
import shared from '../src/ial-extra.json';

const cat = getCatalogForUnit('U1+U4+U5');
const byId = new Map(academy.map((q) => [q.id, q]));
const next = (study: string[], used: string[], rng: SeededRng, i: number) =>
  drawQuestion({
    study,
    floor: 1 + (i % 15),
    purpose: (['charge_card', 'topic_shield', 'event_quiz', 'rest_upgrade'] as const)[i % 4]!,
    usedQuestionIds: used,
    handcraftedBank: cat.questions,
    rng,
  });
afterEach(() => vi.unstubAllGlobals());
function memory() {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (id: string) => data.get(id) ?? null,
    setItem: (id: string, value: string) => data.set(id, value),
    removeItem: (id: string) => data.delete(id),
  });
  return data;
}
describe('IAL shared catalogue', () => {
  it('uses the common unit identifiers and exact unshuffled answer keys', () => {
    expect(SUBJECTS.map((s) => s.units.length)).toEqual([9, 6, 6, 6, 4, 2, 5]);
    expect(new Set(COURSE_IDS).size).toBe(38);
    expect(byId.size).toBe(academy.length);
    expect(shared.length).toBeGreaterThanOrEqual(400);
    for (const item of shared)
      expect(byId.get('ial-' + item.id)).toMatchObject({
        unit: item.unit,
        en: item.en,
        zh: item.zh,
        options: item.options,
        why: item.why,
      });
    expect(academy.filter((r) => r.id.startsWith('np-'))).toHaveLength(1000);
    expect(new Set(academy.filter((r) => r.id.startsWith('gk-')).map((v) => v.family)).size).toBe(
      252,
    );
    expect(generateDrills()).toHaveLength(drillCount * variantsPerDrill);
  });
  it('keeps all variants unique with finite answers and reorders the key correctly', () => {
    const rng = new SeededRng('reorder');
    const zh = new Set(),
      en = new Set(),
      errors: string[] = [];
    const normalize = (s: string) => {
      const num = s.replaceAll('−', '-').replace(/\s+/g, ' ');
      const f = /^(-?\d+)\/(\d+)$/.exec(num);
      return f ? String(+f[1]! / +f[2]!) : Number.isFinite(Number(num)) ? String(Number(num)) : num;
    };
    for (const q of academy) {
      if (
        zh.has(q.unit + q.zh) ||
        en.has(q.unit + q.en) ||
        !q.why ||
        !q.zh ||
        !q.en ||
        !COURSE_IDS.includes(q.unit) ||
        q.options.length !== 4 ||
        new Set(q.options.map(normalize)).size !== 4 ||
        /\b(?:NaN|Infinity|undefined)\b|<\/script/.test(JSON.stringify(q))
      )
        errors.push(q.id);
      zh.add(q.unit + q.zh);
      en.add(q.unit + q.en);
      const base: McqQuestion = {
        id: q.id,
        course: q.unit,
        kind: 'mcq',
        source: 'academy',
        options: q.options as McqQuestion['options'],
        correctIndex: 0,
        prompt: q.zh,
        english: q.en,
        topic: 'quantities_vectors',
        difficulty: 1,
        explanation: q.why,
      };
      const test = shuffleMcqOptionsDeterministically(base, rng);
      for (let index = 0; index < 4; index++) {
        const v = validateQuizSubmission(test, { kind: 'mcq', selectedIndex: index });
        if (v.correct !== (test.options[index] === q.options[0])) errors.push(q.id);
      }
      const review = makeReviewQuestion(test, rng);
      if (
        review.kind !== 'mcq' ||
        review.options[review.correctIndex] !== q.options[0] ||
        review.correctIndex === test.correctIndex
      )
        errors.push(q.id);
    }
    expect(errors).toEqual([]);
  });
  for (const id of COURSE_IDS)
    it('scopes charge, shield, event and camp to ' + id, () => {
      const rng = new SeededRng(id),
        used: string[] = [],
        first = new Set();
      const all = questionsFor(id);
      expect(all.length).toBeGreaterThanOrEqual(20);
      for (let i = 0; i < Math.max(128, all.length + 10); i++) {
        const q = next([id], used, rng, i);
        expect(questionCourse(q)).toBe(id);
        if (!physicsOnly([id]) && i < all.length) {
          expect(first.has(q.id)).toBe(false);
          first.add(q.id);
          expect(q.source).toBe('academy');
        }
        if (q.source === 'academy' && q.kind === 'mcq')
          expect(q.options[q.correctIndex]).toBe(byId.get(q.id)!.options[0]);
      }
    });
  it('matches named physics shields and labs even in the two-unit review act', () => {
    const rng = new SeededRng('matched-lab');
    const used: string[] = [];
    for (const purpose of ['topic_shield', 'event_quiz'] as const) {
      for (const topic of ['u4_electric_fields', 'u5_thermodynamics'] as const) {
        for (let i = 0; i < 24; i++) {
          const question = drawQuestion({
            study: ['physics-U4', 'physics-U5'],
            floor: 1 + (i % 15),
            purpose,
            topic,
            usedQuestionIds: used,
            handcraftedBank: cat.questions,
            rng,
          });
          expect(question.topic).toBe(topic);
          expect(questionCourse(question)).toBe(
            topic.startsWith('u4_') ? 'physics-U4' : 'physics-U5',
          );
          expect(question.source).not.toBe('academy');
        }
      }
    }
  });
  it('rotates all 38, respects ordered 1/2/3-course selections, and never falls back to an unchosen unit', () => {
    const used: string[] = [],
      rng = new SeededRng('shared');
    for (let round = 0; round < 3; round++) {
      const drawn = Array.from({ length: 38 }, (_, i) =>
        questionCourse(next(COURSE_IDS, used, rng, i)),
      );
      expect(canonicalStudy(drawn)).toEqual(COURSE_IDS);
    }
    const ids = ['math-P2', 'chem-U3', 'bio-U2'];
    for (const n of [1, 2, 3])
      for (let f = 1; f <= 60; f++) {
        const subset = ids.slice(0, n);
        expect(studyAt(subset, f)).toEqual(actAt(f) < n ? [subset[actAt(f)]] : subset);
      }
    expect(selectionFromUrl('math,chem-U3')?.length).toBe(10);
    expect(selectionFromUrl('ALL')).toEqual(COURSE_IDS);
    expect(selectionFromUrl('chem-U9')).toBeUndefined();
    for (const value of [null, [], ['xxx'], ['math-P1', 'math-P1']])
      expect(() => canonicalStudy(value)).toThrow();
  });
});

describe('selection-aware saves and notebooks', () => {
  it('keeps the same unit number in different subjects, scores and saves separate', () => {
    memory();
    const sets = [['econ-U1'], ['bio-U1'], ['physics-U1'], ['chem-U1']];
    const runs = sets.map((study, i) => {
      const run = createNewRun({ study, seedString: 'A' + i }, cat);
      expect(run.unitId).toBe(themeFor(study));
      expect(saveActiveRun(run)).toBe(true);
      const q = academicItem(study[0]!, [], new SeededRng(i), 1);
      recordWrongQuestionToStorage(q, 'B');
      submitScoreToLeaderboard(run, loadProfile());
      return run;
    });
    for (const r of runs) {
      expect(loadActiveRun(r.unitId, r.study)?.seedString).toBe(r.seedString);
      expect(loadLeaderboard(r.unitId, r.study).map((s) => s.seedString)).toEqual([r.seedString]);
      const wrong = loadWrongBook(r.unitId, r.study);
      expect(wrong.length).toBe(1);
      const review = drawRestReviewQuestion(r, loadWrongBook('U1', COURSE_IDS), cat);
      expect(review.fromNotebook).toBe(true);
      expect(questionCourse(review.question)).toBe(r.study![0]);
      expect(recordReviewSuccess(review.question, '2026-12-01')).toBe(false);
      expect(recordReviewSuccess(review.question, '2026-12-02')).toBe(true);
      expect(loadWrongBook(r.unitId, r.study)[0]?.mastered).toBe(true);
    }
    expect(loadWrongBook('U1', COURSE_IDS)).toHaveLength(4);
    const bio = runs[1]!;
    saveActiveRun(null, bio.unitId, bio.study);
    expect(loadActiveRun(bio.unitId, bio.study)).toBeNull();
    expect(loadActiveRun(runs[0]!.unitId, runs[0]!.study)?.seedString).toBe('A0');
  });
  it('loads an old physics save only on the exact physics selection and keeps its original bytes', () => {
    const data = memory(),
      id = 'U1+U4+U5';
    const old = createNewRun({ legacy3: true, unitId: id, seedString: 'old' }, cat);
    const legacy = 'wph_combo_u1_u4_u5_active_run_v3',
      text = JSON.stringify(old);
    data.set(legacy, text);
    expect(loadActiveRun(id)?.seedString).toBe('old');
    expect(loadActiveRun(id, COURSE_IDS)).toBeNull();
    expect(loadActiveRun(id, ['physics-U4'])).toBeNull();
    expect(loadActiveRun('U4', ['physics-U1', 'physics-U4', 'physics-U5'])?.seedString).toBe('old');
    saveActiveRun(null, id);
    expect(loadActiveRun(id)).toBeNull();
    expect(data.get(legacy)).toBe(text);
  });
  it('round-trips sharing without a room or a previous query, including legacy A2', () => {
    const location = new URL('https://example.org/play/?name=test#desk=111111');
    vi.stubGlobal('window', { location });
    for (const study of [COURSE_IDS, ['math-M2', 'bio-U6'], studyFor('U4+U5')]) {
      const url = new URL(buildShareUrl('REPLAY', 'test', themeFor(study), 'star', study)!);
      expect(url.hash).toBe('');
      expect(url.searchParams.has('name')).toBe(false);
      location.href = url.href;
      const params = readUrlChallengeParams();
      expect(params.study ?? studyFor(params.unitId!)).toEqual(study);
      expect(params.rank).toBe('star');
      const r = createNewRun({ ...params, seedString: params.seed }, cat);
      expect(routeStudy(r)).toEqual(studyAt(study, 1));
    }
  });
});
