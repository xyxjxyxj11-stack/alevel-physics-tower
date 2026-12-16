import { describe, expect, it } from 'vitest';
import {
  C_LIGHT_KM_S,
  G_IAL,
  GENERATOR_METAS,
  K_COULOMB,
  MEV_PER_U,
  runGeneratorById,
  validateQuizSubmission,
} from '../src/core/generators.js';
import { SeededRng } from '../src/core/prng.js';

function independentPhysicsExpected(genId: string, p: Record<string, number>): number {
  switch (genId) {
    // Unit 1 (WPH11)
    case 'gen_suvat_velocity':
      return p.u! + p.a! * p.t!;
    case 'gen_suvat_displacement':
      return p.u! * p.t! + 0.5 * p.a! * p.t! ** 2;
    case 'gen_freefall_speed':
      return Math.sqrt(2 * 9.81 * p.h!);
    case 'gen_newton_second':
      return (p.fDrive! - p.fDrag!) / p.m!;
    case 'gen_incline_component':
      return p.m! * 9.81 * p.sinVal!;
    case 'gen_momentum_collision':
      return (p.m1! * p.u1! + p.m2! * p.u2!) / (p.m1! + p.m2!);
    case 'gen_impulse_force':
      return (p.m! * (p.v! - p.u!)) / p.dt!;
    case 'gen_kinetic_energy':
      return 0.5 * p.m! * p.v! ** 2;
    case 'gen_power_traction':
      return p.f! * p.v!;
    case 'gen_efficiency_pct':
      return (p.eUseful! / p.eTotal!) * 100;
    case 'gen_hooke_elastic_energy':
      return 0.5 * p.f! * (p.dxMm! / 1000);
    case 'gen_young_modulus':
      return (p.fN! * p.lM!) / (p.aMm2! * 1e-6 * (p.dxMm! * 1e-3)) / 1e9;
    case 'gen_density_upthrust':
      return p.rho! * 9.81 * p.vM3!;

    // Unit 4 (WPH14)
    case 'gen_u4_circular_speed':
      return p.omega! * p.r!;
    case 'gen_u4_centripetal_force':
      return (p.m! * p.v! * p.v!) / p.r!;
    case 'gen_u4_uniform_efield':
      return p.v! / (p.dMm! / 1000);
    case 'gen_u4_coulomb_force':
      return (K_COULOMB * (p.q1uC! * 1e-6) * (p.q2uC! * 1e-6)) / (p.r! * p.r!);
    case 'gen_u4_capacitor_energy':
      return 0.5 * (p.cMf! * 1e-3) * p.v! * p.v!;
    case 'gen_u4_rc_tau':
      return p.rKOhm! * 1e3 * (p.cUf! * 1e-6);
    case 'gen_u4_cap_discharge_v': {
      const tau = p.rKOhm! * 1e3 * (p.cUf! * 1e-6);
      return p.v0! * Math.exp(-p.t! / tau);
    }
    case 'gen_u4_magnetic_wire':
      return p.b! * p.i! * p.l! * p.sinVal!;
    case 'gen_u4_faraday_emf':
      return (p.n! * p.dB! * (p.aCm2! * 1e-4)) / p.dt!;
    case 'gen_u4_particle_ke_ev':
      return p.z! * p.vKv!;

    // Unit 5 (WPH15)
    case 'gen_u5_specific_heat':
      return (p.m! * p.c! * p.dT!) / 1000;
    case 'gen_u5_latent_heat':
      return p.m! * p.lKj!;
    case 'gen_u5_boyle_law':
      return (p.p1! * p.v1!) / p.v2!;
    case 'gen_u5_pressure_law_kelvin':
      return (p.p1! * (p.t2C! + 273)) / (p.t1C! + 273);
    case 'gen_u5_halflife_activity':
      return p.a0! / Math.pow(2, p.n!);
    case 'gen_u5_decay_constant':
      return Math.LN2 / p.tHalf!;
    case 'gen_u5_binding_energy_mev':
      return p.dmU! * MEV_PER_U;
    case 'gen_u5_shm_amax':
      return p.omega! * p.omega! * (p.aCm! / 100);
    case 'gen_u5_spring_period':
      return 2 * Math.PI * Math.sqrt(p.m! / p.k!);
    case 'gen_vector_resultant': return Math.sqrt(p.x!**2+p.y!**2);
    case 'gen_lift_work': return p.m!*9.81*p.h! + p.drag!*p.h!;
    case 'gen_u4_cap_ratio': return (2*p.e1!/(p.v1!**2)) * p.v2!**2/2;
    case 'gen_u4_induction_current': return p.turns!*p.flux!*1e-3/(p.dt!*p.ohms!);
    case 'gen_u5_gravity_field': return p.g0! / (p.r! * p.r!);
    case 'gen_u5_orbit_speed': return Math.sqrt(p.gm!*1e12 / ((p.radius!+p.height!)*1e6))/1000;
    case 'gen_u5_doppler_velocity':
      return C_LIGHT_KM_S * (p.dLambdaNm! / p.lambdaNm!);

    default:
      throw new Error(`Missing independent verifier for ${genId}`);
  }
}

describe('Parameterized Physics Generators (U1×15 + U4×12 + U5×12 = 39,000 checks)', () => {
  it('has 39 generators across U1 (15), U4 (12), U5 (12) with Edexcel IAL constants', () => {
    expect(G_IAL).toBe(9.81);
    expect(GENERATOR_METAS.length).toBe(39);
    expect(GENERATOR_METAS.filter((g) => g.unitId === 'U1').length).toBe(15);
    expect(GENERATOR_METAS.filter((g) => g.unitId === 'U4').length).toBe(12);
    expect(GENERATOR_METAS.filter((g) => g.unitId === 'U5').length).toBe(12);
  });

  for (const meta of GENERATOR_METAS) {
    it(`runs ${meta.id} 1,000 times with physical parameters and exact independent formula agreement`, () => {
      const rng = new SeededRng(`VERIFY-1000-${meta.id}`);

      for (let i = 0; i < 1000; i++) {
        const { question, params } = runGeneratorById(meta.id, rng, i);

        // 1. All physical parameters must be finite and non-negative (strictly positive for mass/length/time/volume/area)
        for (const [key, val] of Object.entries(params)) {
          expect(Number.isFinite(val), `${meta.id} param ${key} finite`).toBe(true);
          if (key === 'u2') {
            expect(val).toBeGreaterThanOrEqual(0);
          } else {
            expect(val, `${meta.id} param ${key} > 0`).toBeGreaterThan(0);
          }
        }

        // Extra domain sanity checks
        if (meta.id === 'gen_efficiency_pct') {
          expect(question.numericAnswer).toBeGreaterThan(0);
          expect(question.numericAnswer).toBeLessThan(100);
        }
        if (meta.id === 'gen_young_modulus') {
          const strain = params.dxMm! * 1e-3 / params.lM!;
          expect(strain).toBeLessThan(0.01); // strictly within elastic proportional limit
          expect(question.numericAnswer).toBeGreaterThanOrEqual(50);
          expect(question.numericAnswer).toBeLessThanOrEqual(250);
        }

        // 2. Independent formula check
        const expected = independentPhysicsExpected(meta.id, params);
        expect(Number.isFinite(question.numericAnswer)).toBe(true);
        expect(question.numericAnswer).toBeGreaterThan(0);
        expect(Math.abs(question.numericAnswer - expected)).toBeLessThan(1e-3);

        // 3. Unit choices contain correctUnit and have 4 unique units
        expect(question.unitChoices).toHaveLength(4);
        expect(new Set(question.unitChoices).size).toBe(4);
        expect(question.unitChoices).toContain(question.correctUnit);
      }
    });
  }

  it('enforces ±2% numeric tolerance AND separate unit judgment (§3.3)', () => {
    const rng = new SeededRng('TOLERANCE-TEST');
    const { question } = runGeneratorById('gen_freefall_speed', rng, 1);
    const exact = question.numericAnswer;
    const rightUnit = question.correctUnit;
    const wrongUnit = question.unitChoices.find((u) => u !== rightUnit)!;

    // Within +1.8% and right unit -> PASS
    const passWithin = validateQuizSubmission(question, {
      kind: 'numeric',
      numericInput: (exact * 1.018).toFixed(4),
      selectedUnit: rightUnit,
    });
    expect(passWithin.correct).toBe(true);

    // Exact number but wrong unit -> FAIL with valueCorrect=true, unitCorrect=false
    const failUnit = validateQuizSubmission(question, {
      kind: 'numeric',
      numericInput: exact,
      selectedUnit: wrongUnit,
    });
    expect(failUnit.correct).toBe(false);
    expect(failUnit.valueCorrect).toBe(true);
    expect(failUnit.unitCorrect).toBe(false);

    // Right unit but +3.2% error -> FAIL with valueCorrect=false, unitCorrect=true
    const failTolerance = validateQuizSubmission(question, {
      kind: 'numeric',
      numericInput: (exact * 1.032).toFixed(4),
      selectedUnit: rightUnit,
    });
    expect(failTolerance.correct).toBe(false);
    expect(failTolerance.valueCorrect).toBe(false);
    expect(failTolerance.unitCorrect).toBe(true);
  });
});
