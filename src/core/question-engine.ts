import { physicsOnly } from './courses.js';
import { academicItem, nextCourse, nativePhysics } from './academy.js';
import { GENERATOR_METAS, runGeneratorById } from './generators.js';
import { SeededRng } from './prng.js';
import {
  inferBaseUnitFromTopic,
  parseUnitMode,
  type Difficulty,
  type McqQuestion,
  type PhysicsBaseUnitId,
  type PhysicsTopic,
  type PhysicsUnitId,
  type Question,
} from './types.js';

const FAST_CHARGE_GENERATORS = new Set<string>([
  // U1
  'gen_vector_resultant',
  'gen_suvat_velocity',
  'gen_suvat_displacement',
  'gen_newton_second',
  'gen_kinetic_energy',
  'gen_power_traction',
  'gen_efficiency_pct',
  // U4
  'gen_u4_circular_speed',
  'gen_u4_centripetal_force',
  'gen_u4_uniform_efield',
  'gen_u4_capacitor_energy',
  'gen_u4_rc_tau',
  'gen_u4_magnetic_wire',
  'gen_u4_particle_ke_ev',
  // U5
  'gen_u5_gravity_field',
  'gen_u5_specific_heat',
  'gen_u5_latent_heat',
  'gen_u5_boyle_law',
  'gen_u5_halflife_activity',
  'gen_u5_shm_amax',
  'gen_u5_doppler_velocity',
]);

export function floorToTargetDifficulty(floor: number): Difficulty {
  if (floor <= 5) return 1;
  if (floor <= 10) return 2;
  return 3;
}

export const questionCourse = (q: Question) =>
  q.course ?? 'physics-' + inferBaseUnitFromTopic(q.topic);
export interface DrawQuestionOptions {
  study?: string[];
  unitId?: PhysicsUnitId;
  floor: number;
  topic?: PhysicsTopic;
  purpose: 'charge_card' | 'topic_shield' | 'rest_upgrade' | 'event_quiz';
  usedQuestionIds: string[];
  handcraftedBank: readonly McqQuestion[];
  rng: SeededRng;
}

/**
 * Deterministic question selector:
 * - Parameterized generators as primary source (~55% weight), strictly scoped by enabled base units.
 * - Handcrafted questions as secondary source (~45% weight, never repeating within a run until exhausted).
 * - Difficulty scales with floor; Topic Shields strictly match the enemy's physics topic.
 */
export function drawQuestion(opts: DrawQuestionOptions): Question {
  const targetDiff = floorToTargetDifficulty(opts.floor);
  const { rng, topic, purpose } = opts;
  if (opts.study) {
    // A named physics shield or lab promises a specific topic. Pin these
    // prompts even in the final mixed review of a two-unit physics tour.
    // Cross-subject tours use generic shields and course-specific missions.
    const required =
      topic && (purpose === 'topic_shield' || purpose === 'event_quiz') && physicsOnly(opts.study)
        ? 'physics-' + inferBaseUnitFromTopic(topic)
        : undefined;
    const locked = required && opts.study.includes(required) ? required : undefined;
    const course = locked ?? nextCourse(opts.study, opts.usedQuestionIds, rng);
    if (nativePhysics(course) && (locked || purpose === 'topic_shield' || rng.next() < 0.67)) {
      const unitId = course.slice(-2) as PhysicsBaseUnitId;
      const matching = topic && inferBaseUnitFromTopic(topic) === unitId ? topic : undefined;
      const picked = drawQuestion({ ...opts, study: undefined, unitId, topic: matching });
      return { ...picked, course };
    }
    const item = academicItem(course, opts.usedQuestionIds, rng, targetDiff, topic);
    opts.usedQuestionIds.push(item.id);
    return shuffleMcqOptionsDeterministically(item, rng);
  }

  let enabledUnits: PhysicsBaseUnitId[];
  if (opts.unitId) {
    enabledUnits = parseUnitMode(opts.unitId);
  } else if (topic) {
    enabledUnits = [inferBaseUnitFromTopic(topic)];
  } else {
    const inferred = new Set<PhysicsBaseUnitId>(
      opts.handcraftedBank.map((q) => inferBaseUnitFromTopic(q.topic)),
    );
    enabledUnits = inferred.size > 0 ? [...inferred] : ['U1'];
  }

  // Topic and unit are hard constraints. Relax difficulty and recency only
  // inside this pool, even after a full rotation through the questions.
  const pool = opts.handcraftedBank.filter(
    (q) => enabledUnits.includes(inferBaseUnitFromTopic(q.topic)) && (!topic || topic === q.topic),
  );
  const usedSet = new Set(opts.usedQuestionIds);
  const fresh = pool.filter((q) => !usedSet.has(q.id));
  // Bound repeat distance when a small topic runs out of fresh items.
  const recent = new Set(opts.usedQuestionIds.slice(-Math.min(8, Math.max(1, pool.length - 1))));
  const recycled = pool.filter((q) => !recent.has(q.id));
  const available = fresh.length ? fresh : recycled.length ? recycled : pool;
  const nearby = available.filter((q) => Math.abs(q.difficulty - targetDiff) <= 1);
  const candidateMcqs = nearby.length ? nearby : available;

  const genPool = GENERATOR_METAS.filter(
    (g) => enabledUnits.includes(g.unitId) && (!topic || g.topic === topic),
  );
  const eligible = genPool.filter(
    (g) => purpose !== 'charge_card' || FAST_CHARGE_GENERATORS.has(g.id),
  );
  const matched = eligible.filter((g) => Math.abs(g.difficulty - targetDiff) <= 1);
  const candidateGens = matched.length
    ? matched
    : eligible.length || pool.length
      ? eligible
      : genPool;
  if (!candidateGens.length && !candidateMcqs.length) {
    throw new Error(`No in-scope question for ${enabledUnits.join('+')} / ${topic ?? 'all'}`);
  }

  // Parameterized primary (~55%), handcrafted secondary (~45%)
  const preferGenerator =
    candidateGens.length > 0 && (candidateMcqs.length === 0 || rng.next() < 0.55);

  if (preferGenerator) {
    const gen = rng.pick(candidateGens);
    const seq = opts.usedQuestionIds.length + 1;
    const { question } = runGeneratorById(gen.id, rng, seq);
    opts.usedQuestionIds.push(question.id);
    return question;
  }

  // Exact difficulty match gets higher priority among candidateMcqs
  const exactDiff = candidateMcqs.filter((q) => q.difficulty === targetDiff);
  const picked = rng.pick(exactDiff.length > 0 ? exactDiff : candidateMcqs);
  opts.usedQuestionIds.push(picked.id);
  return shuffleMcqOptionsDeterministically(picked, rng);
}

export function shuffleMcqOptionsDeterministically(q: McqQuestion, rng: SeededRng): McqQuestion {
  const indexed = q.options.map((text, idx) => ({ text, isCorrect: idx === q.correctIndex }));
  const shuffled = rng.shuffle(indexed);
  const newCorrect = shuffled.findIndex((item) => item.isCorrect) as 0 | 1 | 2 | 3;
  return {
    ...q,
    options: [shuffled[0]!.text, shuffled[1]!.text, shuffled[2]!.text, shuffled[3]!.text],
    correctIndex: newCorrect,
  };
}
/** Re-test the same concept. Numeric items get fresh data, MCQs keep
 * their stem and get a new answer order. Never mutate the stored example. */
export function makeReviewQuestion(original: Question, rng: SeededRng): Question {
  if (
    original.kind === 'numeric' &&
    original.generatorId &&
    GENERATOR_METAS.some((g) => g.id === original.generatorId && g.topic === original.topic)
  ) {
    for (let i = 0; i < 12; i++) {
      const { question } = runGeneratorById(original.generatorId, rng, i + 1);
      if (question.prompt !== original.prompt)
        return original.course ? { ...question, course: original.course } : question;
    }
  }
  if (original.kind === 'mcq') {
    const shuffled = shuffleMcqOptionsDeterministically(original, rng);
    if (shuffled.correctIndex === original.correctIndex) {
      const i = shuffled.correctIndex;
      const j = ((i + 1 + rng.int(0, 2)) % 4) as McqQuestion['correctIndex'];
      [shuffled.options[i], shuffled.options[j]] = [shuffled.options[j]!, shuffled.options[i]!];
      shuffled.correctIndex = j;
    }
    return shuffled;
  }
  return { ...original };
}
