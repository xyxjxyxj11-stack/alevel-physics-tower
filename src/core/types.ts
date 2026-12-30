import type { Rank } from './difficulty.js';
export type PhysicsBaseUnitId = 'U1' | 'U4' | 'U5';

export type PhysicsUnitId = 'U1' | 'U4' | 'U5' | 'U1+U4' | 'U1+U5' | 'U4+U5' | 'U1+U4+U5';

export const BASE_UNIT_ORDER: readonly PhysicsBaseUnitId[] = ['U1', 'U4', 'U5'];

export interface PhysicsUnitMeta {
  id: PhysicsUnitId;
  baseUnits: PhysicsBaseUnitId[];
  code: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  chalkFormulas: string;
  bossName: string;
  bossSprite: 'boss_perpetual' | 'el_momentum' | 'map_boss';
  starterRelicId: string;
  starterDeckIds: string[];
  classPresets: string[];
  seedPresets: string[];
  stageBgTop: string;
  stageBgBottom: string;
  accentHex: string;
}

export const PHYSICS_UNITS: Record<PhysicsUnitId, PhysicsUnitMeta> = {
  U1: {
    id: 'U1',
    baseUnits: ['U1'],
    code: 'WPH11',
    shortLabel: 'U1 力学',
    title: '物理 U1：力学与材料',
    subtitle: 'WPH11 · 运动学 / 牛顿定律 / 动量 / 流体 / 杨氏模量',
    chalkFormulas: 'v = u + at    ΣF = ma    FΔt = Δp    E = σ/ε',
    bossName: '能量不守恒机',
    bossSprite: 'boss_perpetual',
    starterRelicId: 'relic_vernier_caliper',
    starterDeckIds: [
      'card_vector_strike',
      'card_vector_strike',
      'card_vector_strike',
      'card_vector_strike',
      'card_freebody_guard',
      'card_freebody_guard',
      'card_freebody_guard',
      'card_freebody_guard',
      'card_impulse_strike',
      'card_cushion_zone',
    ],
    classPresets: ['WPH11-A班', 'WPH11-B班', 'WPH11-竞赛班', '公开挑战组'],
    seedPresets: ['随机种子', 'IAL-NEWTON-01', 'IAL-STOKES-02', 'IAL-YOUNG-03'],
    stageBgTop: '#0F172A',
    stageBgBottom: '#1E293B',
    accentHex: '#1D4ED8',
  },
  U4: {
    id: 'U4',
    baseUnits: ['U4'],
    code: 'WPH14',
    shortLabel: 'U4 电磁',
    title: '物理 U4：场与粒子',
    subtitle: 'WPH14 · 圆周运动 / 电场电容 / 磁场感应 / 标准模型',
    chalkFormulas: 'F=mv²/r   V=V₀e^(-t/RC)   F=Bqv   ε=Δ(NΦ)/Δt',
    bossName: '洛伦兹过载回旋机',
    bossSprite: 'el_momentum',
    starterRelicId: 'u4_relic_hall_probe',
    starterDeckIds: [
      'u4_card_lorentz_arc',
      'u4_card_lorentz_arc',
      'u4_card_lorentz_arc',
      'u4_card_lorentz_arc',
      'u4_card_faraday_cage',
      'u4_card_faraday_cage',
      'u4_card_faraday_cage',
      'u4_card_faraday_cage',
      'u4_card_cap_discharge',
      'u4_card_lenz_damper',
    ],
    classPresets: ['WPH14-A班', 'WPH14-B班', 'WPH14-冲A*班', '公开挑战组'],
    seedPresets: ['随机种子', 'IAL-FARADAY-04', 'IAL-QUARK-04', 'IAL-CYCLOTRON-04'],
    stageBgTop: '#1E1B4B',
    stageBgBottom: '#312E81',
    accentHex: '#6D28D9',
  },
  U5: {
    id: 'U5',
    baseUnits: ['U5'],
    code: 'WPH15',
    shortLabel: 'U5 热核',
    title: '物理 U5：热核振与宇宙',
    subtitle: 'WPH15 · 热力学 / 核衰变 / 简谐共振 / 引力与宇宙学',
    chalkFormulas: 'pV=NkT   A=λN   a=-ω²x   L=4πr²σT⁴   v=H₀d',
    bossName: '热寂坍缩奇点',
    bossSprite: 'map_boss',
    starterRelicId: 'u5_relic_geiger_tube',
    starterDeckIds: [
      'u5_card_alpha_burst',
      'u5_card_alpha_burst',
      'u5_card_alpha_burst',
      'u5_card_alpha_burst',
      'u5_card_lead_shield',
      'u5_card_lead_shield',
      'u5_card_lead_shield',
      'u5_card_lead_shield',
      'u5_card_shm_restore',
      'u5_card_latent_barrier',
    ],
    classPresets: ['WPH15-A班', 'WPH15-B班', 'WPH15-冲A*班', '公开挑战组'],
    seedPresets: ['随机种子', 'IAL-HUBBLE-05', 'IAL-BOLTZMANN-05', 'IAL-RESONANCE-05'],
    stageBgTop: '#1C1917',
    stageBgBottom: '#3B1D14',
    accentHex: '#B45309',
  },
  'U4+U5': {
    id: 'U4+U5',
    baseUnits: ['U4', 'U5'],
    code: 'WPH14+15',
    shortLabel: 'A2联考 U4+U5',
    title: '物理 A2 联考：U4+U5',
    subtitle: 'WPH14+15 混编 · 电磁粒子 × 热核振动 × 宇宙学',
    chalkFormulas: 'F=Bqv   V=V₀e^(-t/RC)   A=λN   a=-ω²x   v=H₀d',
    bossName: 'A2 随机终幕Boss',
    bossSprite: 'el_momentum',
    starterRelicId: 'u4_relic_hall_probe',
    starterDeckIds: [
      'u4_card_lorentz_arc',
      'u4_card_lorentz_arc',
      'u5_card_alpha_burst',
      'u5_card_alpha_burst',
      'u4_card_faraday_cage',
      'u4_card_faraday_cage',
      'u5_card_lead_shield',
      'u5_card_lead_shield',
      'u4_card_cap_discharge',
      'u5_card_latent_barrier',
    ],
    classPresets: ['A2物理-联考A班', 'A2物理-冲A*班', 'WPH14+15班', '公开挑战组'],
    seedPresets: ['随机种子', 'A2-MIX-45', 'IAL-LHC-COSMOS', 'IAL-MOCK-A2'],
    stageBgTop: '#24143D',
    stageBgBottom: '#3B1D36',
    accentHex: '#7C3AED',
  },
  'U1+U4': {
    id: 'U1+U4',
    baseUnits: ['U1', 'U4'],
    code: 'WPH11+14',
    shortLabel: 'U1+U4 联考',
    title: '物理联考：U1+U4',
    subtitle: 'WPH11+14 混编 · 经典力学材料 × 电磁场与粒子',
    chalkFormulas: 'ΣF=ma   FΔt=Δp   F=mv²/r   V=V₀e^(-t/RC)   F=Bqv',
    bossName: '力电随机终幕Boss',
    bossSprite: 'boss_perpetual',
    starterRelicId: 'relic_vernier_caliper',
    starterDeckIds: [
      'card_vector_strike',
      'card_vector_strike',
      'u4_card_lorentz_arc',
      'u4_card_lorentz_arc',
      'card_freebody_guard',
      'card_freebody_guard',
      'u4_card_faraday_cage',
      'u4_card_faraday_cage',
      'card_impulse_strike',
      'u4_card_lenz_damper',
    ],
    classPresets: ['IAL-力电A班', 'WPH11+14班', '物理竞赛班', '公开挑战组'],
    seedPresets: ['随机种子', 'IAL-MECH-EM14', 'IAL-FORCE-FIELD', 'IAL-MIX-14'],
    stageBgTop: '#111C3A',
    stageBgBottom: '#252157',
    accentHex: '#4338CA',
  },
  'U1+U5': {
    id: 'U1+U5',
    baseUnits: ['U1', 'U5'],
    code: 'WPH11+15',
    shortLabel: 'U1+U5 联考',
    title: '物理联考：U1+U5',
    subtitle: 'WPH11+15 混编 · 力学材料 × 热核振动与宇宙学',
    chalkFormulas: 'ΣF=ma   E=σ/ε   pV=NkT   A=λN   a=-ω²x',
    bossName: '力热随机终幕Boss',
    bossSprite: 'map_boss',
    starterRelicId: 'relic_vernier_caliper',
    starterDeckIds: [
      'card_vector_strike',
      'card_vector_strike',
      'u5_card_alpha_burst',
      'u5_card_alpha_burst',
      'card_freebody_guard',
      'card_freebody_guard',
      'u5_card_lead_shield',
      'u5_card_lead_shield',
      'card_impulse_strike',
      'u5_card_latent_barrier',
    ],
    classPresets: ['IAL-力热A班', 'WPH11+15班', '物理竞赛班', '公开挑战组'],
    seedPresets: ['随机种子', 'IAL-MECH-THERM', 'IAL-YOUNG-SHM', 'IAL-MIX-15'],
    stageBgTop: '#161D2B',
    stageBgBottom: '#33201A',
    accentHex: '#0F766E',
  },
  'U1+U4+U5': {
    id: 'U1+U4+U5',
    baseUnits: ['U1', 'U4', 'U5'],
    code: 'IAL-ALL',
    shortLabel: '全科 U1+U4+U5',
    title: 'IAL 物理全科：U1+U4+U5',
    subtitle: '3 章 9 层 · 132 张牌 · 48 件遗物 · 246 题 + 39 个计算模板',
    chalkFormulas: 'ΣF=ma   F=Bqv   V=V₀e^(-t/RC)   a=-ω²x   L=4πr²σT⁴',
    bossName: '全科随机终幕Boss',
    bossSprite: 'boss_perpetual',
    starterRelicId: 'relic_vernier_caliper',
    starterDeckIds: [
      'card_vector_strike',
      'card_vector_strike',
      'u4_card_lorentz_arc',
      'u5_card_alpha_burst',
      'card_freebody_guard',
      'card_freebody_guard',
      'u4_card_faraday_cage',
      'u5_card_lead_shield',
      'u4_card_cap_discharge',
      'u5_card_shm_restore',
    ],
    classPresets: ['IAL物理-全科A班', 'IAL物理-冲A*班', '物理竞赛总榜', '公开挑战组'],
    seedPresets: ['随机种子', 'IAL-GRAND-145', 'IAL-PHYSICS-ALL', 'IAL-ASTAR-2026'],
    stageBgTop: '#17153B',
    stageBgBottom: '#2E1A47',
    accentHex: '#9333EA',
  },
};

export function parseUnitMode(raw?: string | null): PhysicsBaseUnitId[] {
  if (!raw) return ['U1'];
  const upper = raw.trim().toUpperCase();
  if (upper === 'ALL' || upper === 'IAL-ALL' || upper === 'FULL') {
    return ['U1', 'U4', 'U5'];
  }
  if (upper === 'A2') {
    return ['U4', 'U5'];
  }
  const found = new Set<PhysicsBaseUnitId>();
  const parts = upper.split(/[+,\-\s_|/]+/).filter(Boolean);
  for (const p of parts) {
    if (p === 'U1' || p === 'WPH11' || p === '1' || p === '11') found.add('U1');
    else if (p === 'U4' || p === 'WPH14' || p === '4' || p === '14') found.add('U4');
    else if (p === 'U5' || p === 'WPH15' || p === '5' || p === '15') found.add('U5');
  }
  const ordered = BASE_UNIT_ORDER.filter((u) => found.has(u));
  return ordered.length > 0 ? ordered : ['U1'];
}

export function formatUnitMode(units: readonly PhysicsBaseUnitId[]): PhysicsUnitId {
  const unique = BASE_UNIT_ORDER.filter((u) => units.includes(u));
  if (unique.length === 0) return 'U1';
  return unique.join('+') as PhysicsUnitId;
}

export function toggleBaseUnitInMode(
  current: PhysicsUnitId,
  target: PhysicsBaseUnitId,
): PhysicsUnitId {
  const list = parseUnitMode(current);
  if (list.includes(target)) {
    if (list.length <= 1) return current; // Keep at least 1 unit selected
    return formatUnitMode(list.filter((u) => u !== target));
  }
  return formatUnitMode([...list, target]);
}

export function inferBaseUnitFromTopic(topic: PhysicsTopic): PhysicsBaseUnitId {
  if (topic.startsWith('u4_')) return 'U4';
  if (topic.startsWith('u5_')) return 'U5';
  return 'U1';
}

export function getUnitModeMeta(mode?: PhysicsUnitId | string): PhysicsUnitMeta {
  const canonical = formatUnitMode(parseUnitMode(mode));
  return PHYSICS_UNITS[canonical];
}

export type PhysicsTopic =
  // Unit 1 (WPH11)
  | 'kinematics'
  | 'forces_newton'
  | 'momentum'
  | 'work_energy_power'
  | 'fluids'
  | 'materials'
  | 'quantities_vectors'
  // Unit 4 (WPH14)
  | 'u4_further_mech'
  | 'u4_electric_fields'
  | 'u4_capacitance'
  | 'u4_magnetic_induction'
  | 'u4_particle_physics'
  // Unit 5 (WPH15)
  | 'u5_thermodynamics'
  | 'u5_nuclear'
  | 'u5_gravity'
  | 'u5_oscillations'
  | 'u5_cosmology';

export const TOPIC_LABELS: Record<PhysicsTopic, string> = {
  // Unit 1
  kinematics: '运动学与图像 (SUVAT)',
  forces_newton: '受力与牛顿定律',
  momentum: '动量与冲量守恒',
  work_energy_power: '功、能量与功率',
  fluids: '流体与斯托克斯阻力',
  materials: '材料力学与杨氏模量',
  quantities_vectors: 'SI单位、矢量与误差',
  // Unit 4
  u4_further_mech: '进阶动量与圆周运动',
  u4_electric_fields: '静电场与库仑定律',
  u4_capacitance: '电容器与 RC 充放电',
  u4_magnetic_induction: '磁场、洛伦兹力与感应',
  u4_particle_physics: '核结构、加速器与粒子',
  // Unit 5
  u5_thermodynamics: '热力学、潜热与理想气体',
  u5_nuclear: '核结合能与放射性衰变',
  u5_gravity: '万有引力场与开普勒轨道',
  u5_oscillations: '简谐振动 SHM 与共振',
  u5_cosmology: '黑体辐射、HR图与宇宙学',
};

export type Difficulty = 1 | 2 | 3;

export interface BaseQuestion {
  id: string;
  source: 'handcrafted' | 'generator' | 'academy';
  /** In academy questions topic identifies the battle trigger only.
   * course is the independent academic key used by review and presentation. */
  course?: string;
  english?: string;
  concept?: string;
  family?: string;
  generatorId?: string;
  topic: PhysicsTopic;
  difficulty: Difficulty;
  prompt: string;
  explanation: string;
}

export interface McqQuestion extends BaseQuestion {
  kind: 'mcq';
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
}

export interface NumericQuestion extends BaseQuestion {
  kind: 'numeric';
  numericAnswer: number;
  tolerancePct: number;
  correctUnit: string;
  unitChoices: [string, string, string, string];
}

export type Question = McqQuestion | NumericQuestion;

export interface QuizSubmission {
  kind: 'mcq' | 'numeric';
  selectedIndex?: number;
  numericInput?: string | number;
  selectedUnit?: string;
  timedOut?: boolean;
}

export interface QuizValidationResult {
  correct: boolean;
  valueCorrect?: boolean;
  unitCorrect?: boolean;
  expectedSummary: string;
  explanation: string;
}

export type CardCategory = 'attack' | 'defense' | 'skill' | 'power';
export type CardRarity = 'starter' | 'common' | 'uncommon' | 'rare';

export type EffectType =
  | 'damage'
  | 'damage_all'
  | 'damage_from_buffer'
  | 'buffer'
  | 'draw'
  | 'energy'
  | 'gain_momentum'
  | 'gain_cushion_turns'
  | 'gain_terminal_velocity'
  | 'gain_elastic_store'
  | 'apply_damping'
  | 'apply_stress'
  | 'apply_turbulence'
  | 'heal'
  | 'multiply_momentum'
  | 'spend_momentum'
  | 'voltage'
  | 'discharge'
  | 'flux_guard'
  | 'phase_strike'
  | 'phase_guard'
  | 'shift_phase'
  | 'decay'
  | 'purge'
  | 'per_exhaust'
  | 'combo_hit'
  | 'rebound';

export interface CardEffect {
  type: EffectType;
  value: number;
}

export interface CardStats {
  cost: number;
  description: string;
  chargeHint?: string;
  baseEffects: CardEffect[];
  chargeBonusEffects?: CardEffect[];
}

export interface CardDef {
  id: string;
  name: string;
  category: CardCategory;
  rarity: CardRarity;
  topic: PhysicsTopic;
  physicsNote: string;
  canCharge: boolean;
  exhaustOnPlay?: boolean;
  grantsInertia?: boolean;
  base: CardStats;
  upgraded: CardStats;
}

export interface CardInstance {
  uid: string;
  defId: string;
  upgraded: boolean;
}

export type RelicEffectTag =
  | 'first_attack_plus3'
  | 'turn1_draw2_energy1'
  | 'quiz_time_plus5_block3'
  | 'momentum_no_decay_start2'
  | 'start_block6_store4'
  | 'stress_80_shatter_plus8'
  | 'start_enemy_damping2'
  | 'first_quiz_energy1_draw1'
  | 'maxhp12_rest36'
  | 'win_heal5_gold12'
  | 'hall_probe'
  | 'trace'
  | 'sync'
  | 'tracks'
  | 'starter_charge'
  | 'inductor'
  | 'scatter'
  | 'recapture'
  | 'flash'
  | 'species'
  | 'dynamo'
  | 'burn_energy'
  | 'burn_draw'
  | 'cadence'
  | 'reserve_cell'
  | 'shuffle_guard'
  | 'friction_pad'
  | 'impulse_meter'
  | 'spring_clutch'
  | 'counterweight'
  | 'resonator'
  | 'coil_bank'
  | 'field_gate'
  | 'polarizer'
  | 'spectrum'
  | 'cryostat'
  | 'pendulum'
  | 'half_life'
  | 'geiger'
  | 'cooling'
  | 'pressure'
  | 'tuning'
  | 'absorb'
  | 'split_light'
  | 'orbit'
  | 'cycles'
  | 'cryo'
  | 'survey';

export interface RelicDef {
  id: string;
  name: string;
  topic: PhysicsTopic;
  rarity: 'starter' | 'common' | 'elite' | 'shop';
  price: number;
  description: string;
  physicsNote: string;
  effectTag?: RelicEffectTag;
}

export type EnemyTier = 'normal' | 'elite' | 'boss';

export type IntentType =
  | 'attack'
  | 'multi_attack'
  | 'attack_defend'
  | 'defend_buff'
  | 'debuff_attack'
  | 'recharge_shield';

export type Counter =
  | 'brake'
  | 'ground'
  | 'anchor'
  | 'pair'
  | 'chain'
  | 'bank'
  | 'cross'
  | 'flux'
  | 'exhaust'
  | 'thermal'
  | 'shift'
  | 'burst'
  | 'rhythm'
  | 'spend'
  | 'precision'
  | 'pierce'
  | 'momentum'
  | 'conserve'
  | 'entropy'
  | 'deflect'
  | 'orbit'
  | 'balance'
  | 'alternating'
  | 'reverse'
  | 'optics'
  | 'tidal'
  | 'resist';
export interface EnemyMove {
  id: string;
  name: string;
  intent: IntentType;
  counter?: Counter;
  damage?: number;
  hits?: number;
  buffer?: number;
  applyPlayerDamping?: number;
  gainStrength?: number;
}

export interface TopicShieldConfig {
  topic: PhysicsTopic;
  chargesRequired: number;
  damageReductionRatio: number;
  shatterDamageBonus: number;
}

export interface EnemyDef {
  id: string;
  name: string;
  tier: EnemyTier;
  topic: PhysicsTopic;
  minFloor: number;
  maxFloor: number;
  maxHp: number;
  physicsNote: string;
  topicShield?: TopicShieldConfig;
  moves: EnemyMove[];
}

export interface PlayerStatuses {
  momentum: number;
  cushionTurns: number;
  terminalVelocity: number;
  elasticStore: number;
  inertia: number;
  weakenedTurns: number;
  voltage: number;
  phase: 'centre' | 'edge';
}

export interface EnemyStatuses {
  strength: number;
  dampingTurns: number;
  stressTurns: number;
  turbulence: number;
  decay: number;
}

export interface TopicShieldState {
  topic: PhysicsTopic;
  chargesRemaining: number;
  maxCharges: number;
  damageReductionRatio: number;
  shatterDamageBonus: number;
  shattered: boolean;
  cooldownThisTurn: boolean;
}

export interface EnemyInstance {
  practiceTarget?: boolean;
  uid: string;
  defId: string;
  name: string;
  tier: EnemyTier;
  topic: PhysicsTopic;
  hp: number;
  maxHp: number;
  buffer: number;
  statuses: EnemyStatuses;
  moveIndex: number;
  nextMove: EnemyMove;
  topicShield?: TopicShieldState;
}

export interface PendingQuiz {
  purpose: 'charge_card' | 'topic_shield' | 'rest_upgrade' | 'event_quiz' | 'fusion';
  question: Question;
  timeLimitSec: number;
  cardUid?: string;
  targetEnemyUid?: string;
}

export interface BattleState {
  cooperative?: boolean;
  partySize?: number;
  partyTactic?: NonNullable<BattleState['circuit']>['partner'];
  turn: number;
  energy: number;
  maxEnergy: number;
  playerBuffer: number;
  playerStatuses: PlayerStatuses;
  drawPile: CardInstance[];
  hand: CardInstance[];
  discardPile: CardInstance[];
  exhaustPile: CardInstance[];
  enemies: EnemyInstance[];
  pendingQuiz: PendingQuiz | null;
  firstAttackUsedThisTurn: boolean;
  quizAnsweredThisTurn: number;
  /** For statistics and v2.0.x save compatibility only. Never gates play. */
  chargesUsed: number;
  /** Basic card copies that rolled a lightning bolt this turn, including later draws. */
  litCardUids?: string[];
  damageThisTurn: number;
  discharged: boolean;
  playsThisTurn: number;
  // Personal draw triggers are kept separate from the party's boss counters.
  circuit?: {
    devices: string[];
    pulseAmount: number;
    lastPulse?: string;
    shuffles: number;
    exhausts: number;
    energyGained: number;
    draws: number;
    attacks: number;
    guards: number;
    shifts: number;
    spent: number;
    cellUsed: boolean;
    rebound: number;
    hasLast: boolean;
    lastAttack: boolean;
    alternations: number;
    firstType?: CardCategory;
    momentumAtEnd?: number;
    partner?: {
      attacks: number;
      guards: number;
      shuffles: number;
      exhausts: number;
      plays: number;
      shifts: number;
      spent: number;
      alternations: number;
      firstType?: CardCategory;
      lastAttack?: boolean;
      savedEnergy: boolean;
      momentum: number;
      voltage: number;
      edge: boolean;
    };
  };
  quizStreak: number;
  quizWins: number;
  battleLog: string[];
  victory: boolean;
  defeat: boolean;
}

export type MapNodeType = 'battle' | 'elite' | 'event' | 'rest' | 'shop' | 'boss';

export interface MapNode {
  id: string;
  floor: number;
  col: number;
  type: MapNodeType;
  nextIds: string[];
  visited: boolean;
  bossId?: string;
  lane?: number;
  ambush?: boolean;
  treasure?: boolean;
}

export interface EventChoiceOutcome {
  hpDelta?: number;
  maxHpDelta?: number;
  goldDelta?: number;
  gainRelic?: boolean;
  upgradeRandomCard?: boolean;
  gainRandomCard?: boolean;
  resultText: string;
}

export interface LabEventOption {
  label: string;
  detail: string;
  requiresQuiz?: boolean;
  quizTopic?: PhysicsTopic;
  onPass: EventChoiceOutcome;
  onFail?: EventChoiceOutcome;
}

export type EventDiagramType =
  | 'assignment'
  // Unit 1
  | 'vt_graph'
  | 'stress_strain'
  | 'projectile'
  | 'micrometer'
  | 'stokes_tube'
  | 'air_track'
  // Unit 4
  | 'rc_discharge'
  | 'bubble_chamber'
  | 'efield_plates'
  | 'lenz_coil'
  // Unit 5
  | 'heating_curve'
  | 'decay_curve'
  | 'resonance_curve'
  | 'hr_diagram';

export interface LabEventDef {
  course?: string;
  id: string;
  title: string;
  topic: PhysicsTopic;
  scenario: string;
  diagramType: EventDiagramType;
  options: LabEventOption[];
}

export interface ShopItemCard {
  uid: string;
  card: CardInstance;
  price: number;
  sold: boolean;
}

export interface ShopItemRelic {
  relicId: string;
  price: number;
  sold: boolean;
}

export interface ShopState {
  cards: ShopItemCard[];
  relics: ShopItemRelic[];
  removeServicePrice: number;
  removeUsed: boolean;
}

export interface WrongQuestionRecord {
  question: Question;
  wrongCount: number;
  /** Calendar date of the first successful retrieval after the last mistake. */
  correctedOn?: string;
  mastered: boolean;
  lastTimestamp: number;
  userAnswerSummary: string;
}

export interface RunStats {
  questionsAttempted: number;
  questionsCorrect: number;
  chargeAttempts: number;
  chargeCorrect: number;
  shieldsShattered: number;
  elitesDefeated: number;
  enemiesDefeated: number;
  bossesDefeated?: number;
  bestChain?: number;
  startedAtMs: number;
  finishedAtMs?: number;
}

export type RunPhase =
  | 'map'
  | 'battle'
  | 'reward'
  | 'rest'
  | 'shop'
  | 'event'
  | 'victory'
  | 'defeat';

export interface RewardState {
  goldEarned: number;
  goldClaimed: boolean;
  cardChoices: CardInstance[];
  cardPicked: boolean;
  relicDroppedId: string | null;
  relicClaimed: boolean;
  /** Boss spoils are a choice, not an automatic elite drop. */
  bossRelics?: string[];
  treasure?: boolean;
  recovery?: number;
}

export interface RunState {
  /** Present only on 60-floor runs. Older saves keep their own map and rules. */
  study?: string[];
  rank: Rank;
  unitId: PhysicsUnitId;
  seedString: string;
  rngState: number;
  isDailyChallenge: boolean;
  dailyDateKey?: string;
  classCode?: string;
  phase: RunPhase;
  floor: number;
  currentNodeId: string | null;
  mapNodes: MapNode[];
  /** Absent only on a pre-3.0 save. The itinerary is fixed before the first choice. */
  itinerary?: string[];
  practice?: boolean;
  hp: number;
  maxHp: number;
  gold: number;
  deck: CardInstance[];
  relicIds: string[];
  nextCardUid: number;
  usedQuestionIds: string[];
  battle: BattleState | null;
  reward: RewardState | null;
  shop: ShopState | null;
  activeEvent: {
    def: LabEventDef;
    outcomeText: string | null;
    pendingOptionIndex: number | null;
  } | null;
  restCompleted: boolean;
  upgradePending?: boolean;
  stats: RunStats;
  score: number;
}

export interface LeaderboardEntry {
  study?: string[];
  daily?: boolean;
  rank?: Rank;
  id: string;
  unitId?: PhysicsUnitId;
  playerName: string;
  score: number;
  floorReached: number;
  layerReached?: number;
  accuracyPct: number;
  seedString: string;
  dateKey: string;
  classCode: string;
  victory: boolean;
}
