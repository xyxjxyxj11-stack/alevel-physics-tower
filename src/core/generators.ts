import generatorsMeta from '../data/generators.json';
import { SeededRng } from './prng.js';
import type {
  Difficulty,
  NumericQuestion,
  PhysicsBaseUnitId,
  PhysicsTopic,
  Question,
  QuizSubmission,
  QuizValidationResult,
} from './types.js';

export const G_IAL = 9.81;
export const K_COULOMB = 8.99e9;
export const MEV_PER_U = 931.5;
export const C_LIGHT_KM_S = 3.0e5;

export interface GeneratorMeta {
  id: string;
  unitId: PhysicsBaseUnitId;
  name: string;
  topic: PhysicsTopic;
  difficulty: Difficulty;
  formula: string;
  correctUnit: string;
  unitChoices: [string, string, string, string];
}

export interface GeneratedQuestionBundle {
  question: NumericQuestion;
  params: Record<string, number>;
}

export const GENERATOR_METAS: GeneratorMeta[] = generatorsMeta as GeneratorMeta[];

function shuffleUnits(
  choices: [string, string, string, string],
  rng: SeededRng,
): [string, string, string, string] {
  const s = rng.shuffle(choices);
  return [s[0]!, s[1]!, s[2]!, s[3]!];
}

function roundSig(val: number, decimals = 4): number {
  return Number(val.toFixed(decimals));
}

export function runGeneratorById(
  generatorId: string,
  rng: SeededRng,
  seqIndex = 0,
): GeneratedQuestionBundle {
  const meta = GENERATOR_METAS.find((g) => g.id === generatorId);
  if (!meta) {
    throw new Error(`Unknown generatorId: ${generatorId}`);
  }
  const unitChoices = shuffleUnits(meta.unitChoices, rng);
  const qid = `${generatorId}_${seqIndex}_${rng.int(1000, 9999)}`;

  const numerical = (params: Record<string,number>, value: number, prompt: string, explanation: string): GeneratedQuestionBundle => ({
    params,
    question: {id: qid, kind:'numeric', source:'generator', generatorId, topic:meta.topic,
      difficulty:meta.difficulty, prompt, explanation, numericAnswer:roundSig(value,6),
      tolerancePct:0.02, correctUnit:meta.correctUnit, unitChoices},
  });

  switch (generatorId) {
    case 'gen_suvat_velocity': {
      const u = rng.int(2, 18);
      const a = rng.int(2, 8);
      const t = rng.int(2, 9);
      const v = u + a * t;
      return {
        params: { u, a, t },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `实验小车初速度 u = ${u} m s⁻¹，以恒定加速度 a = ${a} m s⁻² 沿直线加速 t = ${t} s，求末速度 v（含单位）。`,
          numericAnswer: v,
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由匀变速公式 v = u + at = ${u} + ${a} × ${t} = ${v} m s⁻¹。`,
        },
      };
    }

    case 'gen_suvat_displacement': {
      const u = rng.int(1, 10);
      const a = rng.pick([2, 4, 6, 8]); // even `a` keeps 0.5*a*t^2 clean
      const t = rng.int(2, 6);
      const s = u * t + 0.5 * a * t * t;
      return {
        params: { u, a, t },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `滑块初速度 u = ${u} m s⁻¹，沿气垫导轨以 a = ${a} m s⁻² 匀加速运动 t = ${t} s，求此段位移 s。`,
          numericAnswer: s,
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 s = ut + ½at² = ${u}×${t} + 0.5×${a}×${t}² = ${s} m。`,
        },
      };
    }

    case 'gen_freefall_speed': {
      // Pick clean heights where calculation or estimation is clear
      const h = rng.pick([1.25, 2.0, 3.2, 5.0, 7.2, 9.8, 12.8, 15.0, 20.0]);
      const v = Math.sqrt(2 * G_IAL * h);
      return {
        params: { h, g: G_IAL },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `钢球从静止自由下落高度 h = ${h} m（忽略空气阻力，取 g = 9.81 m s⁻²），求触地瞬间速率 v（允许 ±2% 误差）。`,
          numericAnswer: roundSig(v, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 v² = u² + 2gh（u = 0）得 v = √(2 × 9.81 × ${h}) ≈ ${v.toFixed(2)} m s⁻¹。`,
        },
      };
    }

    case 'gen_newton_second': {
      const m = rng.pick([2, 4, 5, 8, 10, 12, 20]);
      const aTarget = rng.pick([1.5, 2, 2.5, 3, 4, 5, 6]);
      const fDrag = rng.int(4, 30);
      const fDrive = Math.round(m * aTarget + fDrag);
      const a = (fDrive - fDrag) / m;
      return {
        params: { m, fDrive, fDrag },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `质量 m = ${m} kg 的实验车受水平牵引力 ${fDrive} N 与恒定阻力 ${fDrag} N，求加速度 a。`,
          numericAnswer: roundSig(a, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `合外力 ΣF = ${fDrive} − ${fDrag} = ${fDrive - fDrag} N，由 a = ΣF / m = ${(fDrive - fDrag)} / ${m} = ${a} m s⁻²。`,
        },
      };
    }

    case 'gen_incline_component': {
      const angleTable = [
        { deg: 30, sinVal: 0.5 },
        { deg: 37, sinVal: 0.6 },
        { deg: 53, sinVal: 0.8 },
      ] as const;
      const picked = rng.pick(angleTable);
      const m = rng.pick([2, 4, 5, 6, 8, 10]);
      const fParallel = m * G_IAL * picked.sinVal;
      return {
        params: { m, deg: picked.deg, sinVal: picked.sinVal, g: G_IAL },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `质量 m = ${m} kg 的物块置于倾角 θ = ${picked.deg}° 的光滑斜面上（取 g = 9.81 m s⁻²，sin ${picked.deg}° = ${picked.sinVal.toFixed(1)}），求重力沿斜面向下的分力。`,
          numericAnswer: roundSig(fParallel, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `重力沿斜面向下分力 F = mg sinθ = ${m} × 9.81 × ${picked.sinVal} = ${fParallel.toFixed(2)} N。`,
        },
      };
    }

    case 'gen_momentum_collision': {
      const m1 = rng.int(1, 6);
      const m2 = rng.int(1, 6);
      const totalM = m1 + m2;
      const vTarget = rng.int(2, 8);
      const u2 = rng.int(0, Math.min(2, vTarget - 1));
      // Choose u1 so (m1*u1 + m2*u2) is realistic and positive
      const u1 = Number(((vTarget * totalM - m2 * u2) / m1).toFixed(1));
      const vExact = (m1 * u1 + m2 * u2) / totalM;
      return {
        params: { m1, u1, m2, u2 },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `光滑水平面上，m₁ = ${m1} kg 的滑块以 u₁ = ${u1} m s⁻¹ 追撞同向 u₂ = ${u2} m s⁻¹、质量 m₂ = ${m2} kg 的滑块并粘合，求碰后共同速度 v。`,
          numericAnswer: roundSig(vExact, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `动量守恒：m₁u₁ + m₂u₂ = (m₁ + m₂)v，故 v = (${m1}×${u1} + ${m2}×${u2}) / ${totalM} = ${vExact.toFixed(2)} m s⁻¹。`,
        },
      };
    }

    case 'gen_impulse_force': {
      const m = rng.pick([0.5, 1.0, 1.5, 2.0, 2.5, 4.0]);
      const u = rng.int(2, 8);
      const v = u + rng.int(4, 14);
      const dt = rng.pick([0.1, 0.2, 0.25, 0.4, 0.5]);
      const fAvg = (m * (v - u)) / dt;
      return {
        params: { m, u, v, dt },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `质量 m = ${m} kg 的球在 Δt = ${dt} s 内沿同一直线由 u = ${u} m s⁻¹ 加速到 v = ${v} m s⁻¹，求所受平均合外力 F。`,
          numericAnswer: roundSig(fAvg, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 FΔt = m(v − u) 得 F = ${m} × (${v} − ${u}) / ${dt} = ${roundSig(fAvg, 2)} N。`,
        },
      };
    }

    case 'gen_kinetic_energy': {
      const m = rng.pick([2, 4, 6, 8, 10, 12]);
      const v = rng.int(2, 12);
      const ek = 0.5 * m * v * v;
      return {
        params: { m, v },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `质量 m = ${m} kg 的物体以速率 v = ${v} m s⁻¹ 运动，求其平动动能 Ek。`,
          numericAnswer: ek,
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 Ek = ½mv² = 0.5 × ${m} × ${v}² = ${ek} J。`,
        },
      };
    }

    case 'gen_power_traction': {
      const f = rng.pick([120, 150, 200, 250, 300, 400, 500, 600]);
      const v = rng.int(4, 20);
      const p = f * v;
      return {
        params: { f, v },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `电动机以恒定牵引力 F = ${f} N 拉动缆车以恒定速率 v = ${v} m s⁻¹ 运行，求牵引力输出功率 P。`,
          numericAnswer: p,
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 P = Fv = ${f} × ${v} = ${p} W。`,
        },
      };
    }

    case 'gen_efficiency_pct': {
      const eTotal = rng.pick([200, 250, 400, 500, 800, 1000]);
      const pctTarget = rng.pick([35, 40, 45, 60, 65, 72, 75, 80, 85]);
      const eUseful = (eTotal * pctTarget) / 100;
      const eta = (eUseful / eTotal) * 100;
      return {
        params: { eUseful, eTotal },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `吊机输入总电能 ${eTotal} J，将重物提升获得有用重力势能 ${eUseful} J，求效率 η（输入百分数数值并选 %）。`,
          numericAnswer: eta,
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `效率 η = (E_useful / E_total) × 100% = (${eUseful} / ${eTotal}) × 100% = ${eta}%。`,
        },
      };
    }

    case 'gen_hooke_elastic_energy': {
      const f = rng.pick([20, 30, 40, 50, 60, 80, 100]);
      const dxMm = rng.pick([10, 20, 25, 40, 50, 80]);
      const eel = 0.5 * f * (dxMm / 1000);
      return {
        params: { f, dxMm },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `弹簧在比例极限内受拉力 F = ${f} N 时伸长量 Δx = ${dxMm} mm（注意单位换算），求储存的弹性应变能 ΔE_el。`,
          numericAnswer: roundSig(eel, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `先换算 Δx = ${dxMm} mm = ${dxMm / 1000} m，ΔE_el = ½FΔx = 0.5 × ${f} × ${dxMm / 1000} = ${eel} J。`,
        },
      };
    }

    case 'gen_young_modulus': {
      // Ensure realistic metal Young modulus (60..220 GPa) and elastic strain < 0.005
      const eGpaTarget = rng.pick([70, 100, 120, 150, 200]);
      const lM = rng.pick([1.5, 2.0, 2.4, 3.0]);
      const aMm2 = rng.pick([0.5, 1.0, 1.2, 2.0]);
      const dxMm = rng.pick([1.0, 1.5, 2.0]);
      // F = E * A * dx / L; E(Pa)*A(m2)*dx(m) = (eGpa*1e9)*(aMm2*1e-6)*(dxMm*1e-3) = eGpa * aMm2 * dxMm
      const fN = Number(((eGpaTarget * aMm2 * dxMm) / lM).toFixed(2));
      const eExactGpa = (fN * lM) / (aMm2 * 1e-6 * (dxMm * 1e-3)) / 1e9;
      return {
        params: { fN, lM, aMm2, dxMm },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `原长 L = ${lM} m、横截面积 A = ${aMm2} mm² 的金属丝受拉力 F = ${fN} N 时伸长 Δx = ${dxMm} mm，求杨氏模量 E（以 GPa 为单位）。`,
          numericAnswer: roundSig(eExactGpa, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 E = FL / (AΔx) = (${fN} × ${lM}) / (${aMm2}×10⁻⁶ × ${dxMm}×10⁻³) ≈ ${eExactGpa.toFixed(1)} × 10⁹ Pa = ${eExactGpa.toFixed(1)} GPa。`,
        },
      };
    }

    case 'gen_density_upthrust': {
      const rho = rng.pick([800, 1000, 1200]);
      const vM3 = rng.pick([0.001, 0.002, 0.005, 0.01]);
      const upthrust = rho * G_IAL * vM3;
      return {
        params: { rho, vM3, g: G_IAL },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `体积 V = ${vM3} m³ 的实心物块完全浸没在密度 ρ = ${rho} kg m⁻³ 的液体中（取 g = 9.81 m s⁻²），求所受上推力（浮力）U。`,
          numericAnswer: roundSig(upthrust, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由阿基米德原理 U = ρgV = ${rho} × 9.81 × ${vM3} = ${upthrust.toFixed(3)} N。`,
        },
      };
    }

    // ================= Unit 4 (WPH14) Generators =================
    case 'gen_u4_circular_speed': {
      const omega = rng.pick([2, 3, 4, 5, 6, 8, 10]);
      const r = rng.pick([0.2, 0.25, 0.4, 0.5, 0.8, 1.2, 1.5]);
      const v = omega * r;
      return {
        params: { omega, r },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `圆盘边缘小钢珠做匀速圆周运动，半径 r = ${r} m，角速度 ω = ${omega} rad s⁻¹，求其切向线速度 v。`,
          numericAnswer: roundSig(v, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 v = ωr = ${omega} × ${r} = ${roundSig(v, 2)} m s⁻¹。`,
        },
      };
    }

    case 'gen_u4_centripetal_force': {
      const m = rng.pick([0.5, 1.0, 1.5, 2.0, 2.5, 4.0]);
      const v = rng.pick([2, 3, 4, 5, 6, 8]);
      const r = rng.pick([0.5, 1.0, 2.0, 2.5, 4.0]);
      const f = (m * v * v) / r;
      return {
        params: { m, v, r },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `质量 m = ${m} kg 的物体以速率 v = ${v} m s⁻¹ 沿半径 r = ${r} m 的水平圆轨道做匀速圆周运动，求所需向心力 F。`,
          numericAnswer: roundSig(f, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 F = mv² / r = ${m} × ${v}² / ${r} = ${roundSig(f, 2)} N。`,
        },
      };
    }

    case 'gen_u4_uniform_efield': {
      const v = rng.pick([120, 150, 200, 240, 300, 400, 500, 600]);
      const dMm = rng.pick([10, 20, 25, 40, 50]);
      const e = v / (dMm / 1000);
      return {
        params: { v, dMm },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `两块平行金属板间距 d = ${dMm} mm，板间电势差 V = ${v} V（注意 mm 换算为 m），求板间匀强电场强度 E。`,
          numericAnswer: roundSig(e, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `先换算 d = ${dMm} mm = ${dMm / 1000} m，由 E = V / d = ${v} / ${dMm / 1000} = ${roundSig(e, 1)} V m⁻¹。`,
        },
      };
    }

    case 'gen_u4_coulomb_force': {
      const q1uC = rng.pick([2, 3, 4, 5, 6, 8]);
      const q2uC = rng.pick([2, 3, 4, 5, 6, 8]);
      const r = rng.pick([0.1, 0.2, 0.3, 0.4, 0.5]);
      const f = (K_COULOMB * (q1uC * 1e-6) * (q2uC * 1e-6)) / (r * r);
      return {
        params: { q1uC, q2uC, r, k: K_COULOMB },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `真空中两静止点电荷 Q₁ = ${q1uC} μC、Q₂ = ${q2uC} μC 相距 r = ${r} m（取 1/(4πε₀) = 8.99 × 10⁹ N m² C⁻²），求库仑静电力大小 F。`,
          numericAnswer: roundSig(f, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 F = kQ₁Q₂ / r² = 8.99×10⁹ × (${q1uC}×10⁻⁶)(${q2uC}×10⁻⁶) / ${r}² ≈ ${f.toFixed(2)} N。`,
        },
      };
    }

    case 'gen_u4_capacitor_energy': {
      const cMf = rng.pick([2, 4, 5, 8, 10, 20]);
      const v = rng.pick([10, 20, 30, 40, 50, 60]);
      const e = 0.5 * (cMf * 1e-3) * v * v;
      return {
        params: { cMf, v },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `电容 C = ${cMf} mF 的电容器充电至两极电势差 V = ${v} V（注意 1 mF = 10⁻³ F），求储存的静电能 E。`,
          numericAnswer: roundSig(e, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 E = ½CV² = 0.5 × (${cMf}×10⁻³) × ${v}² = ${roundSig(e, 3)} J。`,
        },
      };
    }

    case 'gen_u4_rc_tau': {
      const rKOhm = rng.pick([10, 20, 25, 40, 50, 80, 100]);
      const cUf = rng.pick([50, 100, 200, 250, 400, 500]);
      const tau = rKOhm * 1e3 * (cUf * 1e-6);
      return {
        params: { rKOhm, cUf },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `RC 放电电路中串联电阻 R = ${rKOhm} kΩ、电容 C = ${cUf} μF，求时间常数 τ = RC。`,
          numericAnswer: roundSig(tau, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 τ = RC = (${rKOhm}×10³ Ω) × (${cUf}×10⁻⁶ F) = ${roundSig(tau, 2)} s。`,
        },
      };
    }

    case 'gen_u4_cap_discharge_v': {
      const v0 = rng.pick([10, 12, 15, 16, 20, 24]);
      const rKOhm = rng.pick([20, 40, 50, 100]);
      const cUf = rng.pick([100, 200, 250]);
      const tau = rKOhm * 1e3 * (cUf * 1e-6);
      const mult = rng.pick([1, 2]);
      const t = tau * mult;
      const v = v0 * Math.exp(-t / tau);
      return {
        params: { v0, rKOhm, cUf, t },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `初始电压 V₀ = ${v0} V 的电容 C = ${cUf} μF 通过 R = ${rKOhm} kΩ 电阻放电，求 t = ${roundSig(t, 2)} s 时的电压 V（提示：e⁻¹≈0.368, e⁻²≈0.135）。`,
          numericAnswer: roundSig(v, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `先算 τ = RC = ${roundSig(tau, 2)} s，t/τ = ${mult}，故 V = ${v0} × e⁻${mult} ≈ ${v.toFixed(2)} V。`,
        },
      };
    }

    case 'gen_u4_magnetic_wire': {
      const b = rng.pick([0.2, 0.4, 0.5, 0.8, 1.0, 1.2]);
      const i = rng.pick([2, 3, 4, 5, 6]);
      const l = rng.pick([0.2, 0.25, 0.4, 0.5, 0.8]);
      const angle = rng.pick([
        { deg: 90, sinVal: 1.0 },
        { deg: 30, sinVal: 0.5 },
      ]);
      const f = b * i * l * angle.sinVal;
      return {
        params: { b, i, l, deg: angle.deg, sinVal: angle.sinVal },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `长 l = ${l} m、通有电流 I = ${i} A 的直导线置于磁感应强度 B = ${b} T 的匀强磁场中，导线与磁场夹角 θ = ${angle.deg}°，求所受磁力 F。`,
          numericAnswer: roundSig(f, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 F = BIl sinθ = ${b} × ${i} × ${l} × sin ${angle.deg}° = ${roundSig(f, 3)} N。`,
        },
      };
    }

    case 'gen_u4_faraday_emf': {
      const n = rng.pick([50, 100, 150, 200, 250, 400]);
      const dB = rng.pick([0.1, 0.2, 0.25, 0.4, 0.5]);
      const aCm2 = rng.pick([20, 40, 50, 80, 100]);
      const dt = rng.pick([0.05, 0.1, 0.2, 0.25, 0.5]);
      const emf = (n * dB * (aCm2 * 1e-4)) / dt;
      return {
        params: { n, dB, aCm2, dt },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `匝数 N = ${n}、截面积 A = ${aCm2} cm² 的线圈平面垂直于匀强磁场，Δt = ${dt} s 内磁感应强度均匀变化 ΔB = ${dB} T（1 cm² = 10⁻⁴ m²），求感应电动势大小 ε。`,
          numericAnswer: roundSig(emf, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由法拉第定律 ε = NΔ(BA)/Δt = ${n} × ${dB} × (${aCm2}×10⁻⁴) / ${dt} = ${roundSig(emf, 3)} V。`,
        },
      };
    }

    case 'gen_u4_particle_ke_ev': {
      const particle = rng.pick([
        { label: '单电荷电子（电荷量大小 e）', z: 1 },
        { label: 'α 粒子（电荷量 +2e）', z: 2 },
      ]);
      const vKv = rng.pick([4, 5, 6, 8, 10, 12, 15, 20]);
      const keKev = particle.z * vKv;
      return {
        params: { z: particle.z, vKv },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `${particle.label}从静止经加速电压 V = ${vKv} kV 加速，求其获得的动能增量 Ek（以 keV 为单位）。`,
          numericAnswer: keKev,
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 Ek = qV = ${particle.z}e × ${vKv} kV = ${keKev} keV。`,
        },
      };
    }

    // ================= Unit 5 (WPH15) Generators =================
    case 'gen_u5_specific_heat': {
      const m = rng.pick([0.5, 1.0, 1.5, 2.0, 2.5]);
      const c = rng.pick([400, 500, 900, 4200]);
      const dT = rng.pick([10, 15, 20, 25, 30, 40]);
      const qKj = (m * c * dT) / 1000;
      return {
        params: { m, c, dT },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `质量 m = ${m} kg、比热容 c = ${c} J kg⁻¹ K⁻¹ 的物质温度升高 Δθ = ${dT} K（无相变），求吸收的热量 Q（以 kJ 为单位）。`,
          numericAnswer: roundSig(qKj, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 Q = mcΔθ = ${m} × ${c} × ${dT} = ${m * c * dT} J = ${roundSig(qKj, 2)} kJ。`,
        },
      };
    }

    case 'gen_u5_latent_heat': {
      const m = rng.pick([0.2, 0.4, 0.5, 0.8, 1.2, 1.5]);
      const lKj = rng.pick([330, 334, 400, 850, 2260]);
      const qKj = m * lKj;
      return {
        params: { m, lKj },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `质量 m = ${m} kg 的物质在熔点/沸点处完全发生相变，比潜热 L = ${lKj} kJ kg⁻¹，求所需潜热 Q（以 kJ 为单位）。`,
          numericAnswer: roundSig(qKj, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `相变过程温度不变，由 Q = mL = ${m} × ${lKj} = ${roundSig(qKj, 2)} kJ。`,
        },
      };
    }

    case 'gen_u5_boyle_law': {
      const p1 = rng.pick([100, 120, 150, 180, 200]);
      const v1 = rng.pick([2, 3, 4, 6]);
      const v2Choices = [1, 1.5, 2, 3, 4].filter((v) => v !== v1);
      const v2 = rng.pick(v2Choices);
      const p2 = (p1 * v1) / v2;
      return {
        params: { p1, v1, v2 },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `一定质量的理想气体在恒温条件下，压强 p₁ = ${p1} kPa、体积 V₁ = ${v1} dm³，缓慢改变体积至 V₂ = ${v2} dm³，求末压强 p₂。`,
          numericAnswer: roundSig(p2, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由玻意耳定律 p₁V₁ = p₂V₂ 得 p₂ = (${p1} × ${v1}) / ${v2} = ${roundSig(p2, 2)} kPa。`,
        },
      };
    }

    case 'gen_u5_pressure_law_kelvin': {
      const p1 = rng.pick([120, 150, 180, 240, 300]);
      const t1C = 27; // 300 K
      const t2C = rng.pick([77, 127, 177, 227, 327]); // 350, 400, 450, 500, 600 K
      const p2 = (p1 * (t2C + 273)) / (t1C + 273);
      return {
        params: { p1, t1C, t2C },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `刚性密闭容器内理想气体在 ${t1C} °C 时压强为 ${p1} kPa，加热至 ${t2C} °C（体积不变，取 0 °C = 273 K），求新压强 p₂。`,
          numericAnswer: roundSig(p2, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `必须先转为开尔文温标：T₁ = ${t1C + 273} K，T₂ = ${t2C + 273} K；p₂ = p₁(T₂/T₁) = ${p1} × ${t2C + 273}/${t1C + 273} = ${roundSig(p2, 2)} kPa。`,
        },
      };
    }

    case 'gen_u5_halflife_activity': {
      const n = rng.pick([2, 3, 4]);
      const tHalf = rng.pick([2, 3, 4, 5, 6, 8]);
      const tElapsed = n * tHalf;
      const a0 = rng.pick([160, 240, 320, 480, 640, 800, 960]);
      const a = a0 / Math.pow(2, n);
      return {
        params: { a0, tHalf, tElapsed, n },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `某放射源半衰期 t½ = ${tHalf} h，初始活度 A₀ = ${a0} Bq（已扣除本底），经过 t = ${tElapsed} h 后的活度 A 是多少？`,
          numericAnswer: roundSig(a, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `经过半衰期个数 n = ${tElapsed} / ${tHalf} = ${n}，故 A = ${a0} / 2^${n} = ${roundSig(a, 2)} Bq。`,
        },
      };
    }

    case 'gen_u5_decay_constant': {
      const tHalf = rng.pick([10, 20, 25, 40, 50, 100, 200]);
      const lambda = Math.LN2 / tHalf;
      return {
        params: { tHalf },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `某短寿命同位素半衰期 t½ = ${tHalf} s（取 ln 2 ≈ 0.693），求其衰变常数 λ。`,
          numericAnswer: roundSig(lambda, 5),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 λ = ln 2 / t½ ≈ 0.693 / ${tHalf} ≈ ${lambda.toFixed(4)} s⁻¹。`,
        },
      };
    }

    case 'gen_u5_binding_energy_mev': {
      const dmU = rng.pick([0.02, 0.04, 0.05, 0.08, 0.1, 0.15, 0.2]);
      const deMev = dmU * MEV_PER_U;
      return {
        params: { dmU, mevPerU: MEV_PER_U },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `某放能核反应的反应前后静止质量差 Δm = ${dmU} u（已知 1 u 相当于 931.5 MeV/c²），求释放的能量 ΔE（以 MeV 为单位）。`,
          numericAnswer: roundSig(deMev, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 ΔE = Δm × 931.5 = ${dmU} × 931.5 = ${deMev.toFixed(2)} MeV。`,
        },
      };
    }

    case 'gen_u5_shm_amax': {
      const omega = rng.pick([2, 4, 5, 6, 8, 10]);
      const aCm = rng.pick([2, 4, 5, 8, 10]);
      const aMax = omega * omega * (aCm / 100);
      return {
        params: { omega, aCm },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `物体做简谐振动，角频率 ω = ${omega} rad s⁻¹，振幅 A = ${aCm} cm（注意 cm 换算为 m），求最大加速度大小 a_max。`,
          numericAnswer: roundSig(aMax, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `先换算 A = ${aCm / 100} m，由 a_max = ω²A = ${omega}² × ${aCm / 100} = ${roundSig(aMax, 2)} m s⁻²。`,
        },
      };
    }

    case 'gen_u5_spring_period': {
      const m = rng.pick([0.1, 0.2, 0.4, 0.5, 0.8, 1.0, 2.0]);
      const k = rng.pick([10, 20, 25, 40, 50, 80, 100]);
      const period = 2 * Math.PI * Math.sqrt(m / k);
      return {
        params: { m, k },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `质量 m = ${m} kg 的物块连接在劲度系数 k = ${k} N m⁻¹ 的轻弹簧上做简谐振动，求振动周期 T（允许 ±2% 误差）。`,
          numericAnswer: roundSig(period, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由 T = 2π√(m/k) = 2π × √(${m}/${k}) ≈ ${period.toFixed(2)} s。`,
        },
      };
    }

    case 'gen_u5_doppler_velocity': {
      const lambdaNm = rng.pick([400, 500, 600]);
      const dLambdaNm = rng.pick([4, 6, 8, 10, 12, 15, 20]);
      const vKmS = C_LIGHT_KM_S * (dLambdaNm / lambdaNm);
      return {
        params: { lambdaNm, dLambdaNm, cKmS: C_LIGHT_KM_S },
        question: {
          id: qid,
          kind: 'numeric',
          source: 'generator',
          generatorId,
          topic: meta.topic,
          difficulty: meta.difficulty,
          prompt: `用低红移近似，某星系一条谱线的实验室波长 λ = ${lambdaNm} nm，观测红移量 Δλ = ${dLambdaNm} nm（取光速 c = 3.00 × 10⁵ km s⁻¹），求退行速率 v。`,
          numericAnswer: roundSig(vKmS, 4),
          tolerancePct: 0.02,
          correctUnit: meta.correctUnit,
          unitChoices,
          explanation: `由非相对论多普勒近似 Δλ/λ ≈ v/c 得 v = 3.00×10⁵ × (${dLambdaNm}/${lambdaNm}) = ${roundSig(vKmS, 1)} km s⁻¹。`,
        },
      };
    }

    case 'gen_vector_resultant': {
      const n = rng.int(1, 9);
      const x = 3 * n, y = 4 * n;
      return numerical({ x, y }, Math.hypot(x, y),
        `一个物体只受到两个互相垂直的力，大小为 ${x} N 和 ${y} N。求合力大小。`,
        `垂直分量用勾股定理合成，F=√(${x}²+${y}²)=${5*n} N。`);
    }
    case 'gen_lift_work': {
      const m = rng.int(2, 8), drag = rng.int(2, 6), h = rng.int(2, 6);
      const work = (m * G_IAL + drag) * h;
      return numerical({m, drag, h}, work,
        `电机竖直匀速提升 ${m} kg 货物 ${h} m，另有 ${drag} N 向下阻力。取 g=9.81 m s⁻²，求拉力做的功。`,
        `匀速时拉力为 mg+阻力。W=(${m}×9.81+${drag})×${h}=${roundSig(work,2)} J。`);
    }
    case 'gen_u4_cap_ratio': {
      const v1 = rng.pick([4,8,12,16]), v2 = v1 * rng.pick([0.25,0.5,1.5]);
      const e1 = 16 * rng.int(2, 8), e2 = e1 * (v2/v1)**2;
      return numerical({v1, v2, e1}, e2,
        `某理想电容器在 ${v1} V 时储能 ${e1} mJ。电容不变，电压调至 ${v2} V 后的储能是多少（用 mJ）？`,
        `由 E=½CV²，储能之比是电压比的平方，E₂=${e1}×(${v2}/${v1})²=${e2} mJ。`);
    }
    case 'gen_u4_induction_current': {
      const turns = 100*rng.int(1,5), flux = rng.int(1,5), dt = rng.pick([0.1,0.2,0.5]), ohms = rng.pick([2,4,5,10]);
      const emf = turns*flux/1000/dt;
      return numerical({turns,flux,dt,ohms}, emf/ohms,
        `一个 ${turns} 匝闭合线圈总电阻 ${ohms} Ω，每匝磁通在 ${dt} s 内均匀减少 ${flux} mWb。忽略自感，求感应电流大小。`,
        `电动势大小 NΔΦ/Δt=${roundSig(emf)} V，其中 1 mWb=10⁻³ Wb。再除以电阻得 ${roundSig(emf/ohms)} A。`);
    }
    case 'gen_u5_gravity_field': {
      const g0 = rng.pick([4,8,12,16,20,24]), r = rng.pick([2,3,4]);
      return numerical({g0,r}, g0/r**2,
        `球形行星表面的引力场强为 ${g0} N kg⁻¹。在距行星中心 ${r} 倍行星半径处，场强大小为多少？`,
        `由 g=GM/r²，距离为表面半径的 ${r} 倍，场强大小为 ${g0}/${r}²≈${roundSig(g0/r**2)} N kg⁻¹。`);
    }
    case 'gen_u5_orbit_speed': {
      const radius = rng.pick([4,5,6,8]), height = rng.int(1,4), r = radius+height;
      const gm = rng.pick([3,4,5,6,7])**2 * r;
      return numerical({gm,radius,height}, Math.sqrt(gm/r),
        `行星半径 ${radius}000 km，GM=${gm}000 km³ s⁻²。卫星在距表面 ${height}000 km 高处做圆周运动，求速率（用 km s⁻¹）。`,
        `轨道半径为 ${r}000 km。由 GMm/r²=mv²/r，有 v=√(${gm}/${r})=${Math.sqrt(gm/r)} km s⁻¹。`);
    }
    default:
      throw new Error(`Unhandled generatorId: ${generatorId}`);
  }
}

/**
 * Validates either an MCQ submission or a Numeric+Unit submission.
 * Numeric questions enforce ±2% relative tolerance AND separate unit match (§3.3).
 */
export function validateQuizSubmission(
  question: Question,
  submission: QuizSubmission,
): QuizValidationResult {
  if (submission.timedOut) {
    const expectedSummary =
      question.kind === 'mcq'
        ? `${String.fromCharCode(65 + question.correctIndex)}. ${question.options[question.correctIndex]}`
        : `${question.numericAnswer} ${question.correctUnit}`;
    return {
      correct: false,
      expectedSummary,
      explanation: `超时未作答。正确答案：${expectedSummary}。${question.explanation}`,
    };
  }

  if (question.kind === 'mcq') {
    const correct = submission.selectedIndex === question.correctIndex;
    const expectedSummary = `${String.fromCharCode(65 + question.correctIndex)}. ${question.options[question.correctIndex]}`;
    return {
      correct,
      expectedSummary,
      explanation: question.explanation,
    };
  }

  // Numeric + Unit validation
  const rawNum =
    typeof submission.numericInput === 'number'
      ? submission.numericInput
      : Number(String(submission.numericInput ?? '').trim());
  const tol = question.tolerancePct ?? 0.02;
  const maxErr = Math.abs(question.numericAnswer) * tol + 1e-9;
  const valueCorrect = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(String(submission.numericInput ?? '').trim()) &&
    Number.isFinite(rawNum) && Math.abs(rawNum - question.numericAnswer) <= maxErr;
  const unitCorrect = (submission.selectedUnit ?? '').trim() === question.correctUnit;
  const correct = valueCorrect && unitCorrect;
  const expectedSummary = `${question.numericAnswer} ${question.correctUnit}（允许 ±${Math.round(tol * 100)}% 数值误差）`;

  let feedbackPrefix = '';
  if (!correct) {
    if (valueCorrect && !unitCorrect) {
      feedbackPrefix = '【数值正确，但单位选错】';
    } else if (!valueCorrect && unitCorrect) {
      feedbackPrefix = '【单位正确，但数值超出 ±2% 误差范围】';
    } else {
      feedbackPrefix = '【数值与单位均需修正】';
    }
  }

  return {
    correct,
    valueCorrect,
    unitCorrect,
    expectedSummary,
    explanation: `${feedbackPrefix}${question.explanation}`,
  };
}
