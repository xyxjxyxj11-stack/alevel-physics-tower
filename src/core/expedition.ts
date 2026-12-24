import { ACT_SIZE, ACTS, actAt, inAct, studyAt } from './courses.js';
import { SeededRng } from './prng.js';
import {
  parseUnitMode,
  type Counter,
  type EnemyDef,
  type EnemyMove,
  type PhysicsBaseUnitId,
  type PhysicsTopic,
  type PhysicsUnitId,
  type RunState,
} from './types.js';

export const STOPS = 5;
export const LAYERS = 3;
export const ZONES = {
  U1: ['落体船坞', '应力熔炉', '永动机城'],
  U4: ['带电港口', '磁暴回廊', '粒子星环'],
  U5: ['余热星海', '衰变灯塔', '引力深井'],
} as const;
export const CORE = [
  'loop_dynamo',
  'loop_burn_energy',
  'loop_burn_draw',
  'loop_cadence',
  'loop_reserve_cell',
  'loop_shuffle_guard',
] as const;
export const totalLayers = (id: PhysicsUnitId) => parseUnitMode(id).length * LAYERS;
export const layerAt = (floor: number) => Math.max(0, Math.floor((floor - 1) / STOPS));
export const layerUnit = (id: PhysicsUnitId, layer: number) => {
  const units = parseUnitMode(id);
  return units[Math.min(units.length - 1, Math.floor(layer / LAYERS))]!;
};
export const localStation = (floor: number) =>
  floor > 0 ? ((floor - 1) % (LAYERS * STOPS)) + 1 : 0;
// v2 and v3 saves must replay with their original 15/5 floor arithmetic.
export const routeIndex = (r: RunState, floor = r.floor) =>
  r.study ? actAt(floor) : layerAt(floor);
export const combatDepth = (r: RunState) =>
  r.study
    ? actAt(r.floor) * 3 + Math.floor(((inAct(r.floor) - 1) * 3) / ACT_SIZE)
    : layerAt(r.floor);
export const tourUnit = (id: PhysicsUnitId, act: number) => {
  const units = parseUnitMode(id);
  return units[Math.min(act, units.length - 1)]!;
};
export const routeUnit = (r: RunState, i = routeIndex(r)) =>
  r.study ? tourUnit(r.unitId, i) : layerUnit(r.unitId, i);
export const routeStudy = (r: RunState) => (r.study ? studyAt(r.study, r.floor) : undefined);
export const questionFloor = (run: RunState) =>
  run.study
    ? Math.ceil((inAct(run.floor) * 15) / ACT_SIZE)
    : run.itinerary
      ? localStation(run.floor)
      : run.floor;
export function tourItinerary(seed: string, id: PhysicsUnitId) {
  return Array.from({ length: ACTS }, (_, i) => {
    const theme = tourUnit(id, i);
    return new SeededRng(seed + ':tour:' + theme + ':' + i).pick(guards(theme, i)).id;
  });
}
export const currentUnit = (run: RunState): PhysicsUnitId =>
  run.itinerary ? routeUnit(run) : run.unitId;
export const shownLayer = (r: RunState) => routeIndex(r, r.floor + (r.phase === 'map' ? 1 : 0));
export function progressText(r: RunState) {
  if (!r.itinerary) return '旧局 ' + Math.max(1, r.floor) + '/15';
  const i = shownLayer(r);
  if (r.study)
    return '第 ' + (i + 1) + ' 关 · ' + inAct(r.floor + (r.phase === 'map' ? 1 : 0)) + '/20 层';
  return layerUnit(r.unitId, i) + ' · 第 ' + ((i % 3) + 1) + ' 层';
}
export function itinerary(seed: string, id: PhysicsUnitId): string[] {
  return Array.from({ length: totalLayers(id) }, (_, i) => {
    const u = layerUnit(id, i);
    return new SeededRng(seed + ':boss:' + u + ':' + (i % 3)).pick(guards(u, i % 3)).id;
  });
}

export type Silhouette =
  | 'drill'
  | 'beetle'
  | 'mantis'
  | 'forge'
  | 'wings'
  | 'crown'
  | 'eye'
  | 'ray'
  | 'classic';
export interface Warden {
  id: string;
  name: string;
  topic: PhysicsTopic;
  shape: Silhouette;
  counter: Counter;
  tell: string; // Map scouting hint, shortened in combat by bossTactic().
  signature: string;
  pattern: number;
  hue: string;
}
function w(
  id: string,
  name: string,
  topic: PhysicsTopic,
  shape: Silhouette,
  counter: Counter,
  tell: string,
  signature: string,
  pattern: number,
  hue: string,
): Warden {
  return { id, name, topic, shape, counter, tell, signature, pattern, hue };
}

// Each trio has one fixed slot per seed. Inspecting the map or answering questions
// never consumes this random stream. The three returning gatekeepers keep their old ids.
const book: Record<PhysicsBaseUnitId, Warden[][]> = {
  U1: [
    [
      w(
        'mx_ram',
        '反冲钻机',
        'momentum',
        'drill',
        'pair',
        '同回合打攻击牌和防御牌',
        '双向冲锤',
        0,
        '#ffad56',
      ),
      w(
        'mx_hoist',
        '失速吊舱',
        'kinematics',
        'beetle',
        'chain',
        '打出 3 张牌打断俯冲',
        '自由落体',
        1,
        '#6ff5d9',
      ),
      w(
        'mx_balancer',
        '配重螳螂',
        'forces_newton',
        'mantis',
        'bank',
        '出牌后留下 1 点能量',
        '断索剪切',
        2,
        '#fe717e',
      ),
    ],
    [
      w(
        'mx_impulse',
        '冲量铁砧',
        'momentum',
        'forge',
        'momentum',
        '积累 2 动量或打两次攻击',
        '冲量过载',
        3,
        '#ff7857',
      ),
      w(
        'mx_airfoil',
        '风洞巨翼',
        'fluids',
        'wings',
        'cross',
        '先打防御牌挡住乱流',
        '湍流撕裂',
        4,
        '#69c6ff',
      ),
      w(
        'mx_modulus',
        '屈服王冠',
        'materials',
        'crown',
        'conserve',
        '重击回合只打 1 至 2 张牌',
        '塑性崩塌',
        5,
        '#ffdf76',
      ),
    ],
    [
      w(
        'mx_fulcrum',
        '偏轴监视者',
        'forces_newton',
        'eye',
        'deflect',
        '打 2 张防御牌或叠 16 盾',
        '偏心摆锤',
        6,
        '#fc8bff',
      ),
      w(
        'mx_jet',
        '逆流鲸',
        'fluids',
        'ray',
        'rhythm',
        '连出 4 张，或答对后打两次攻击',
        '高速射流',
        7,
        '#4cffe9',
      ),
      w(
        'boss_perpetual_machine',
        '能量不守恒机',
        'work_energy_power',
        'classic',
        'brake',
        '当回合打掉 18 点生命',
        '超额做功',
        8,
        '#ffb952',
      ),
    ],
  ],
  U4: [
    [
      w(
        'em_field',
        '极化棱镜',
        'u4_electric_fields',
        'eye',
        'flux',
        '存 2 电压或打掉 12 点生命',
        '电势陷阱',
        2,
        '#68f3ff',
      ),
      w(
        'em_flip',
        '换向飞翼',
        'u4_magnetic_induction',
        'wings',
        'alternating',
        '攻击与非攻击牌交替一次',
        '磁通翻转',
        0,
        '#ab94ff',
      ),
      w(
        'em_cap',
        '脉冲电甲',
        'u4_capacitance',
        'beetle',
        'spend',
        '本轮累计花掉 3 点能量',
        '电容齐射',
        4,
        '#ffe677',
      ),
    ],
    [
      w(
        'em_linear',
        '离子穿梭机',
        'u4_particle_physics',
        'drill',
        'pierce',
        '击破考点盾，或本轮答对一题',
        '高能粒子束',
        6,
        '#7c99ff',
      ),
      w(
        'em_coil',
        '反向感应炉',
        'u4_magnetic_induction',
        'forge',
        'reverse',
        '先攻击再以非攻击牌收尾',
        '反向涡流',
        1,
        '#e689fc',
      ),
      w(
        'em_sat',
        '双极巡航鳐',
        'u4_further_mech',
        'ray',
        'orbit',
        '重击前打出 2 张攻击牌',
        '失轨飞弹',
        7,
        '#ff8196',
      ),
    ],
    [
      w(
        'em_quark',
        '夸克切割者',
        'u4_particle_physics',
        'mantis',
        'exhaust',
        '消耗牌、洗牌或答对一题',
        '色荷裂刃',
        5,
        '#8cf387',
      ),
      w(
        'em_lens',
        '静电透镜阵',
        'u4_electric_fields',
        'crown',
        'precision',
        '答对两题，或答对后打掉 12 生命',
        '聚焦轰击',
        3,
        '#fcbd5b',
      ),
      w(
        'u4_boss_cyclotron',
        '洛伦兹过载回旋机',
        'u4_magnetic_induction',
        'classic',
        'ground',
        '放电或答对一题，减少一次连击',
        '过载连击',
        8,
        '#69edff',
      ),
    ],
  ],
  U5: [
    [
      w(
        'st_fork',
        '共振双镰',
        'u5_oscillations',
        'mantis',
        'shift',
        '切换相位或保持在端点',
        '谐振切割',
        5,
        '#ff97de',
      ),
      w(
        'st_oven',
        '等温熔心',
        'u5_thermodynamics',
        'forge',
        'thermal',
        '叠 6 盾并造成生命伤害',
        '绝热压缩',
        2,
        '#ffa552',
      ),
      w(
        'st_flare',
        '脉冲新星',
        'u5_cosmology',
        'crown',
        'burst',
        '本轮打掉 12 点生命',
        '耀斑爆发',
        6,
        '#ffcd64',
      ),
    ],
    [
      w(
        'st_lens',
        '红移巡天眼',
        'u5_cosmology',
        'eye',
        'optics',
        '先攻击并答对，或叠 12 盾',
        '光谱裂隙',
        3,
        '#ff8491',
      ),
      w(
        'st_orbit',
        '双星引擎',
        'u5_gravity',
        'beetle',
        'balance',
        '攻击和防御牌数量相同且非零',
        '引力弹弓',
        7,
        '#9689ff',
      ),
      w(
        'st_isotope',
        '半衰浮游鲸',
        'u5_nuclear',
        'ray',
        'entropy',
        '施加 4 衰变或答对一题',
        '衰变风暴',
        4,
        '#70efb7',
      ),
    ],
    [
      w(
        'st_tide',
        '潮汐深潜者',
        'u5_gravity',
        'drill',
        'tidal',
        '奇数回合攻两次，偶数回合叠 10 盾',
        '潮汐撕裂',
        6,
        '#5ecbff',
      ),
      w(
        'st_osc',
        '失谐天翼',
        'u5_oscillations',
        'wings',
        'resist',
        '使敌人虚弱，或答对并叠 8 盾',
        '强迫振荡',
        1,
        '#bc83ff',
      ),
      w(
        'u5_boss_heat_death',
        '热寂坍缩奇点',
        'u5_cosmology',
        'classic',
        'anchor',
        '积累 10 点护盾抵消半数重击',
        '引力坍缩',
        8,
        '#ffd173',
      ),
    ],
  ],
};
export function guards(unit: PhysicsBaseUnitId, layer: number) {
  return book[unit][layer]!;
}
export const wardens = new Map(
  Object.values(book)
    .flat(2)
    .map((b) => [b.id, b]),
);
export function expectedBoss(r: RunState, i = shownLayer(r)) {
  return wardens.get(r.itinerary?.[i] ?? '');
}

function pattern(b: Warden, depth: number): EnemyMove[] {
  const base = [8, 11, 14][depth]!,
    smash = [16, 21, 26][depth]!;
  const attack = (name: string, damage = base): EnemyMove => ({
    id: name,
    name,
    damage,
    intent: 'attack',
  });
  const heavy: EnemyMove = { ...attack(b.signature, smash), counter: b.counter };
  const flurry: EnemyMove = {
    id: 'barrage',
    name: '散射',
    intent: 'multi_attack',
    hits: 3,
    damage: Math.round((base + 3) / 3),
  };
  const fort: EnemyMove = {
    id: 'guard',
    name: '装甲展开',
    intent: 'attack_defend',
    damage: base - 3,
    buffer: 5 + 3 * depth,
  };
  const charge: EnemyMove = {
    id: 'amplify',
    name: '核心增幅',
    intent: 'defend_buff',
    gainStrength: 1 + depth,
    buffer: 5 + 2 * depth,
  };
  const jam: EnemyMove = {
    id: 'jam',
    name: '干扰脉冲',
    intent: 'debuff_attack',
    damage: base - 2,
    applyPlayerDamping: 1,
  };
  const surge: EnemyMove = {
    id: 'surge',
    name: '护盾重构',
    intent: 'recharge_shield',
    damage: base - 2,
  };
  const twin: EnemyMove = {
    ...heavy,
    intent: 'multi_attack',
    damage: Math.round(smash / 2),
    hits: 2,
  };
  const routes = [
    [attack('推进'), heavy, charge, flurry],
    [twin, fort, attack('侧袭'), charge, heavy],
    [fort, heavy, jam, flurry],
    [jam, heavy, charge, twin, attack('追击')],
    [flurry, twin, fort, charge, heavy],
    [heavy, attack('追击'), surge, flurry],
    [fort, heavy, flurry, surge, heavy],
    [twin, charge, attack('偏转'), twin, fort],
  ];
  return routes[b.pattern]!;
}
export function newBosses(unit: PhysicsBaseUnitId): EnemyDef[] {
  return book[unit].flatMap((row, i) =>
    row
      .filter((b) => b.shape !== 'classic')
      .map((b) => ({
        id: b.id,
        name: b.name,
        tier: 'boss' as const,
        topic: b.topic,
        minFloor: (i + 1) * 5,
        maxFloor: (i + 1) * 5,
        maxHp: [90, 142, 199][i]!,
        physicsNote: b.tell,
        topicShield: {
          topic: b.topic,
          chargesRequired: i === 2 ? 2 : 1,
          damageReductionRatio: [0.26, 0.36, 0.44][i]!,
          shatterDamageBonus: 14 + 4 * i,
        },
        moves: pattern(b, i),
      })),
  );
}
