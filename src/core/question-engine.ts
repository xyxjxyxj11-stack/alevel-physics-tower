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

export interface DrawQuestionOptions {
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

  const unitGenerators = GENERATOR_METAS.filter((g) => enabledUnits.includes(g.unitId));

  // Candidate generators matching topic (if specified) and suitability for fast 10s charge
  let candidateGens = unitGenerators.filter((g) => {
    if (topic && g.topic !== topic) return false;
    if (purpose === 'charge_card' && !FAST_CHARGE_GENERATORS.has(g.id)) return false;
    return g.difficulty <= Math.min(3, targetDiff + 1);
  });

  if (candidateGens.length === 0 && topic) {
    candidateGens = unitGenerators.filter((g) => g.topic === topic);
  }
  if (candidateGens.length === 0 && purpose !== 'topic_shield') {
    candidateGens =
      purpose === 'charge_card'
        ? unitGenerators.filter((g) => FAST_CHARGE_GENERATORS.has(g.id))
        : [...unitGenerators];
  }

  // Candidate handcrafted MCQs
  const usedSet = new Set(opts.usedQuestionIds);
  let candidateMcqs = opts.handcraftedBank.filter((q) => {
    if (usedSet.has(q.id)) return false;
    if (topic && q.topic !== topic) return false;
    return Math.abs(q.difficulty - targetDiff) <= 1;
  });

  if (candidateMcqs.length === 0 && topic) {
    candidateMcqs = opts.handcraftedBank.filter((q) => !usedSet.has(q.id) && q.topic === topic);
  }
  if (candidateMcqs.length === 0) {
    candidateMcqs = opts.handcraftedBank.filter((q) =>
      topic ? q.topic === topic : !usedSet.has(q.id),
    );
  }
  if (candidateMcqs.length === 0) {
    candidateMcqs = [...opts.handcraftedBank];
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

function shuffleMcqOptionsDeterministically(q: McqQuestion, rng: SeededRng): McqQuestion {
  const indexed = q.options.map((text, idx) => ({ text, isCorrect: idx === q.correctIndex }));
  const shuffled = rng.shuffle(indexed);
  const newCorrect = shuffled.findIndex((item) => item.isCorrect) as 0 | 1 | 2 | 3;
  return {
    ...q,
    options: [shuffled[0]!.text, shuffled[1]!.text, shuffled[2]!.text, shuffled[3]!.text],
    correctIndex: newCorrect,
  };
}
