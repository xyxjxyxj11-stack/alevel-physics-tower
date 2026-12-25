import { furtherMaths } from './further-maths.js';
import { generateDrills } from './data-drills.js';
import snapshot from '../data/academy.json';
import additions from '../ial-extra.json';
import advanced from '../data/advanced-ial.json';
import { importShared } from './ial-bank.js';
import { courseInfo, physicsOnly } from './courses.js';
import type { SeededRng } from './prng.js';
import type { Difficulty, McqQuestion, PhysicsTopic } from './types.js';

export type AcademyItem = {
  id: string;
  family: string;
  unit: string;
  en: string;
  zh: string;
  options: string[];
  why: string;
  topic?: string;
  level: number;
};
const hard = new Set(advanced);
const teacher = additions.map((q) => importShared(q, hard));
export const academy: AcademyItem[] = [
  ...snapshot,
  ...teacher,
  ...generateDrills(),
  ...furtherMaths(),
];
const byId = new Map(academy.map((q) => [q.id, q]));
const byCourse = new Map<string, AcademyItem[]>();
for (const q of academy) {
  const pool = byCourse.get(q.unit) ?? [];
  pool.push(q);
  byCourse.set(q.unit, pool);
}
export const questionsFor = (unit: string): readonly AcademyItem[] => byCourse.get(unit) ?? [];

function unitOf(id: string): string | undefined {
  if (id.startsWith('WPH11_') || (id.startsWith('gen_') && !/^gen_u[45]_/.test(id)))
    return 'physics-U1';
  if (id.startsWith('u4_') || id.startsWith('gen_u4_')) return 'physics-U4';
  if (id.startsWith('u5_') || id.startsWith('gen_u5_')) return 'physics-U5';
  return byId.get(id)?.unit;
}
// Pick the least recently practised unit. A seeded shuffle breaks ties
// between units that have not yet appeared in the run.
export function nextCourse(ids: string[], used: string[], rng: SeededRng) {
  if (ids.length === 1) return ids[0]!;
  const recent = new Set<string>();
  for (let i = used.length - 1; i >= 0; i--) {
    const id = unitOf(used[i]!);
    if (id && ids.includes(id)) recent.add(id);
    if (recent.size >= ids.length - 1) break;
  }
  return rng.pick(ids.filter((id) => !recent.has(id)));
}

export function academicItem(
  course: string,
  used: string[],
  rng: SeededRng,
  difficulty: Difficulty,
  trigger?: PhysicsTopic,
): McqQuestion {
  const pool = questionsFor(course);
  if (!pool.length) throw Error('未找到该单元的题目 ' + course);
  // Exhaust unseen stems first. Once a bank wraps, rotate through the
  // oldest quarter and space variants by their last appearance.
  const recent = new Map<string, number>(),
    family = new Map<string, number>();
  for (let i = used.length - 1; i >= 0; i--) {
    const item = byId.get(used[i]!);
    if (item?.unit !== course) continue;
    if (!recent.has(item.id)) recent.set(item.id, i);
    if (!family.has(item.family)) family.set(item.family, i);
    if (recent.size === pool.length) break;
  }
  const fresh = pool.filter((q) => !recent.has(q.id));
  const candidates = fresh.length
    ? fresh
    : [...pool]
        .sort((a, b) => recent.get(a.id)! - recent.get(b.id)!)
        .slice(0, Math.max(1, Math.floor(pool.length / 4)));
  const ordered = candidates
    .slice()
    .sort((a, b) => (family.get(a.family) ?? -1) - (family.get(b.family) ?? -1));
  const oldest = family.get(ordered[0]!.family);
  const spaced =
    oldest === undefined
      ? ordered.filter((q) => !family.has(q.family))
      : ordered.filter((q) => family.get(q.family) === oldest);
  const exact = spaced.filter((q) => q.level === difficulty);
  const q = rng.pick(exact.length && rng.next() < 0.8 ? exact : spaced);
  const meta = courseInfo.get(course)!;
  // Retain the card/shield trigger for combat. The caption and notebook
  // always use course + concept, including for physics imports.
  const fallback: PhysicsTopic =
    course === 'physics-U4'
      ? 'u4_further_mech'
      : course === 'physics-U5'
        ? 'u5_thermodynamics'
        : 'quantities_vectors';
  return {
    kind: 'mcq',
    source: 'academy',
    course,
    id: q.id,
    family: q.family,
    topic: trigger ?? fallback,
    concept: q.topic ?? meta.name,
    difficulty: q.level as Difficulty,
    prompt: q.zh,
    english: q.en,
    options: [q.options[0]!, q.options[1]!, q.options[2]!, q.options[3]!],
    correctIndex: 0,
    explanation: q.why,
  };
}

export const nativePhysics = (id: string) => physicsOnly([id]);
