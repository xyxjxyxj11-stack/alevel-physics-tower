import { expect, it, describe } from 'vitest';
import { furtherMaths } from '../src/core/further-maths.js';
import { canonicalStudy, selectionFromUrl, COURSE_IDS, studyAt } from '../src/core/courses.js';
import { questionsFor, academicItem } from '../src/core/academy.js';
import { SeededRng } from '../src/core/prng.js';
import { makeTeam, resumeTeam, teamStep } from '../src/core/team.js';
import { questionTime } from '../src/core/difficulty.js';

const bank = furtherMaths();
const ids = ['fm-FP1', 'fm-FP2', 'fm-FP3', 'fm-M3', 'fm-S3'];
// Compare equivalent answers, including radicals, fractions and multiples
// of pi. Deliberately parse only the supported notations, never evaluate text.
function value(s: string): number | string {
  const raw = s.replaceAll('−', '-');
  if (!isNaN(Number(raw))) return Number(raw);
  const pi = /^(\d*)π(?:\/(\d+))?$/.exec(raw);
  if (pi) return (+(pi[1] || 1) * Math.PI) / +(pi[2] || 1);
  const frac = /^(-?\d+)\/(√?)(\d+)$/.exec(raw);
  if (frac) return +frac[1]! / (frac[2] ? Math.sqrt(+frac[3]!) : +frac[3]!);
  const root = /^(\d*)√(\d+)$/.exec(raw);
  if (root) return +(root[1] || 1) * Math.sqrt(+root[2]!);
  return s;
}
const point = (a: number, b: number) => '(' + a + ', ' + b + ')';
const sum = (n: number, f: (k: number) => number) =>
  Array.from({ length: n }, (_, i) => f(i + 1)).reduce((a, b) => a + b, 0);
const integral = (b: number, f: (x: number) => number) => {
  const h = b / 1000;
  let answer = 0;
  for (let i = 0; i < 1000; i++)
    answer += (h * (f(h * i) + 4 * f(h * (i + 0.5)) + f(h * (i + 1)))) / 6;
  return answer;
};
const { PI, sin, cos, hypot, log, cosh, tanh, sinh, sqrt, atan, abs } = Math;
const derivative = (x: number, f: (x: number) => number) => (f(x + 1e-5) - f(x - 1e-5)) / 2e-5;
function checkKey(unit: string, i: number, answers: Record<string, number | string>) {
  const entries = bank.filter((q) => q.unit === 'fm-' + unit && q.id.endsWith('-' + i));
  expect(entries.length).toBe(24);
  for (const q of entries) {
    const key = answers[q.family.slice(('further-' + unit + '-').length)];
    if (key === undefined) throw Error('missing reference for ' + q.id);
    const options = q.options.map(value);
    expect(
      options.filter((v) =>
        typeof v === 'number' && typeof key === 'number' ? abs(v - key) < 1e-6 : v === key,
      ),
      q.id,
    ).toEqual([options[0]]);
  }
}
describe('Further Maths', () => {
  it('uses stable unit IDs, mixed study scopes and 140 original families', () => {
    expect(COURSE_IDS.slice(-5)).toEqual(ids);
    for (const key of ['fm', 'further', 'fmath', 'further-maths'])
      expect(selectionFromUrl(key)).toEqual(ids);
    const pure = selectionFromUrl('fm-FP1,fm-FP2,fm-FP3')!;
    expect([1, 21, 41].map((n) => studyAt(pure, n))).toEqual(pure.map((x) => [x]));
    expect(canonicalStudy(['fm-M3', 'math-M2'])).toEqual(['math-M2', 'fm-M3']);
    expect(bank).toHaveLength(1220);
    expect(new Set(bank.map((q) => q.family)).size).toBe(140);
    for (const id of ids) {
      const items = questionsFor(id);
      expect(items.length).toBeGreaterThanOrEqual(244);
      const used: string[] = [],
        rng = new SeededRng(id);
      for (let j = 0; j < 28; j++) {
        const q = academicItem(id, used, rng, 2);
        used.push(q.id);
        expect(q.course).toBe(id);
        expect(q.english?.length).toBeLessThan(165);
        expect(q.explanation.length).toBeLessThan(125);
      }
      expect(new Set(used.map((x) => items.find((y) => y.id === x)!.family)).size).toBe(28);
    }
  });
  it('increases time only for the selected Further Maths questions and replays all five units', () => {
    for (const id of ids) {
      const t = makeTeam({
        unitId: 'U1+U4+U5',
        rank: 'advanced',
        size: 4,
        simultaneous: true,
        study: [id],
        seed: 'FOUR-0',
      });
      teamStep(t, 0, { type: 'route', index: 0 });
      const p = t.players[0];
      const q = academicItem(id, [], new SeededRng(id), 3);
      expect(questionTime(p, q)).toBeGreaterThan(questionTime(p, { ...q, course: 'math-P3' }));
      expect(resumeTeam(t.save)).toEqual(t);
    }
  });
  it.each(Array.from({ length: 10 }, (_, i) => i + 1))(
    'verifies each answer independently for variant %i',
    (i) => {
      const n = i + 1,
        m = n + 1,
        r = n + 2;
      const d = (a: number, b: number, c: number, e: number) => a * e - b * c;
      const tri = 16 * n * n * (1 / 8);
      checkKey('FP1', i, {
        mod: hypot(3 * n, 4 * n),
        product: 3 * n - 2 * -1,
        quotient: (n * 2 + 2) / 2,
        root: hypot(n, 3) ** 2,
        rootsq: ((r + sqrt(r * r - 4 * n)) / 2) ** 2 + ((r - sqrt(r * r - 4 * n)) / 2) ** 2,
        reverseroot: m / 2 / (n / 2),
        newton: (n + (n * n + 2 * n) / n) / 2,
        bisect: '[' + n + ', ' + r + ']',
        linear: n + 2 / (6 / 3),
        focus: point((4 * n) / 4, 0),
        tangent: derivative(tri, (x) => sqrt(8 * x)),
        rectangular: -1 / derivative(n * n, (x) => (n * n) / x),
        det: d(n, 2, -1, 3),
        inverse: -n / d(2, n, 0, 3),
        rotation: point(m, n),
        composition: point(2 * m, n),
        area: abs(d(n, 1, 0, -2)) * m,
        powers: sum(n, () => 3),
        square: sum(r, (k) => k * k),
        cube: sum(r, (k) => k ** 3),
        mixed: sum(m, (k) => k * (k + 1)),
        induction: n ** 5 - 1 - n * (n ** 4 - 1),
        argand: '−' + m + ' − ' + n + 'i',
        singular: (2 * 3 * n * n) / n,
      });
      checkKey('FP2', i, {
        rational: '−' + m + ' < x < ' + n,
        absolute: Array.from({ length: 4 * n }, (_, k) => k).find((x) => abs(x - 3 * n) < n)!,
        quotient: n + ' < x ≤ ' + m,
        telescope: sum(r, (k) => 1 / (k * (k + 1))),
        tail:
          sum(4000, (k) => 1 / ((k + n - 1) * (k + n + 1))) + 0.5 / (4000 + n) + 0.5 / (4001 + n),
        circle: point(n, -m),
        bisector: (2 * n - 2) / 2,
        moivre: Array.from({ length: n }).reduce<number>((s) => s * 2, 1),
        angles: sum(2 * m, (k) => (sin((k * PI) / m) > 1e-8 ? 1 : 0)),
        rootarg: PI / n,
        factor: 'x' + ['²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹', '¹⁰', '¹¹'][i - 1],
        first: (n * r) / n,
        initial: 2 * n * (1 - Math.exp(-log(2))),
        repeated: 'x exp(' + n + 'x)',
        second: (n * m) / sqrt(n * n),
        resonance: 'Ax exp(' + n + 'x)',
        macexp: m ** 2 / 2,
        maclog: -(n ** 3) / 3,
        taylor: (2 * m) / 2,
        seriesode: (1 + n) / 2,
        polar: 2 * n * cos(PI / 3),
        sector: integral(PI / 2, () => 0.5 * (2 * n) ** 2),
        polarcurve: (2 * n) / 2,
        polarslope: derivative(0, (t) => (n + t) * sin(t)) / derivative(0, (t) => (n + t) * cos(t)),
      });
      checkKey('FP3', i, {
        sinh: sinh(log(n)),
        identity: cosh(Math.asinh(n)) ** 2,
        tanh: tanh(log(n)),
        inverse: n + '+√' + (n * n + 1),
        chain: derivative(0, (x) => sinh(n * x)),
        arctan: derivative(1, (x) => atan(n * x)),
        arsinh: derivative(4 * n, (x) => Math.asinh(x / (3 * n))),
        ellipse: sqrt(1 - (n * n) / (n * n + 1)),
        hyperbola: sqrt((m * m) / (n * n)),
        'ellipse-tangent': 3 * n + 4 / (3 / (4 * n)),
        directrix: (5 * n) / (3 / 5),
        'atan-int': integral(n, (x) => 1 / (n * n + x * x)),
        coshint: integral(log(2) / n, (x) => cosh(n * x)),
        reduction: integral(PI / 2, (x) => sin(x) ** r) / integral(PI / 2, (x) => sin(x) ** n),
        arc: integral(2, (t) => hypot(-3 * n * sin(t), 3 * n * cos(t))),
        cross: d(n, 1, 2, m),
        volume: n * d(3, 0, 1, 4),
        plane: (3 * n) / hypot(2, -1, 2),
        intersection: (4 * n + 3 - 3) / (2 + 1 + 1),
        skew: abs(n),
        det3: n * d(2, 1, 0, 3) - d(0, 1, 1, 3),
        eigenvector: m - 1,
        eigenpower: n * n * n - 1,
        detinverse: 2 ** 3 / n,
      });
      checkKey('M3', i, {
        vat: derivative(2, (t) => n * t * t + 3),
        ava: derivative(3, (x) => (n * x) ** 2 / 2),
        integrate: 1 + 2 * integral(2, (x) => n * x),
        resistance: (6 * n) / 3,
        string: (10 * n * (2.4 - 2)) / 2,
        compression: (5 * n * (0.5 - 0.4)) / 0.5,
        strain: integral(0.2, (x) => 50 * n * x),
        work: integral(0.5, (x) => 8 * n * (x + 0.5)),
        equilibrium: ((n * 9.8) / 98) * 100,
        omega: sqrt(n * n),
        period: 2 * PI * sqrt(n / (n * m * m)),
        'shm-speed': sqrt((5 * n) ** 2 - (3 * n) ** 2),
        'shm-time': Math.acos(0.5) / n,
        energy: 1 - (n / m) ** 2,
        radial: (3 * n) ** 2 / n,
        rate: (2 * PI * n) / 4,
        conical: (n * 9.8) / cos(PI / 3),
        bank: (7 * n) ** 2 / (9.8 * 10),
        top: n * 9.8,
        bottom: n * 9.8 + 2 * 9.8 * 2 * n,
        cone:
          integral(4 * n, (x) => x * (4 * n - x) ** 2) / integral(4 * n, (x) => (4 * n - x) ** 2),
        lamina: (3 * 4 * n) / (3 + 1),
        centroid: integral(4 * n, (x) => x ** 3) / integral(4 * n, (x) => x * x),
        tipping: 0.5 / (m / 2),
      });
      const k = i + 5;
      checkKey('S3', i, {
        'linear-mean': 3 * m - 2 + 4,
        'linear-var': 2 ** 2 * m + (-3) ** 2 * 2,
        copies: sum(m, () => 4),
        'normal-diff': hypot(3 * m, 4 * m),
        z: (0 - 5 * m) / sqrt(9 + 16),
        strata: (20 * m * 100) / 1000,
        systematic: (40 * m) / 40,
        unbiased: '(T−1)/' + m,
        'variance-est': (m * (m + 2)) / (m + 1 - 1),
        se: (5 * m) / sqrt(25),
        'sample-mean': sum(m, () => m * r) / m ** 2,
        clt: 2 / ((10 * m) / sqrt(100)),
        ci: 50 + 1.96 * m,
        width: (2 * m) / sqrt(4),
        size: Array.from({ length: 1000 }, (_, k) => k + 1).find((k) => (1.96 * m) / sqrt(k) <= 1)!,
        test: m / (10 / sqrt(25)),
        diffse: hypot(3 * m, 4 * m),
        twosample: m / hypot(3, 4),
        expected: (10 * m * 40) / 200,
        contingency: (3 - 1) * (r - 1),
        fit: k - 1 - 1,
        chisq: (25 + 5 * m - 25) ** 2 / 25,
        spearman: +(
          sum(k, (j) => (j - (k + 1) / 2) * ((j === 1 ? 2 : j === 2 ? 1 : j) - (k + 1) / 2)) /
          sum(k, (j) => (j - (k + 1) / 2) ** 2)
        ).toFixed(3),
        ranks: (m + r) / 2,
      });
    },
  );
});
