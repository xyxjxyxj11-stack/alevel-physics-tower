import {
  formatUnitMode,
  parseUnitMode,
  type PhysicsBaseUnitId,
  type PhysicsUnitId,
} from './types.js';

// These IDs match both 北港纪元 and 鹅鸭学院. A card's combat theme is
// independent from the student's selection and never determines a quiz unit.
function subject(id: string, name: string, color: string, as: string[], a2: string[]) {
  const units = [as, a2].flatMap((arr, i) =>
    arr.map((label) => {
      const [code, ...rest] = label.split(' ');
      return {
        id: id + '-' + code,
        subject: id,
        code: code!,
        name: rest.join(' '),
        stage: i === 0 ? 'AS' : 'A2',
        label: name + code,
      };
    }),
  );
  return { id, name, color, units };
}
export const SUBJECTS = [
  subject(
    'math',
    '数学',
    '#77d5ff',
    ['P1 纯数一', 'P2 纯数二', 'M1 力学一', 'S1 统计一', 'D1 决策数学'],
    ['P3 纯数三', 'P4 纯数四', 'M2 力学二', 'S2 统计二'],
  ),
  subject(
    'physics',
    '物理',
    '#afabff',
    ['U1 力学与材料', 'U2 波与电', 'U3 实验技能 I'],
    ['U4 进阶力学与场', 'U5 热学与宇宙', 'U6 实验技能 II'],
  ),
  subject(
    'chem',
    '化学',
    '#76f1d3',
    ['U1 结构与成键', 'U2 能量与族化学', 'U3 实验技能 I'],
    ['U4 速率与平衡', 'U5 过渡元素与有机氮', 'U6 实验技能 II'],
  ),
  subject(
    'bio',
    '生物',
    '#b9e88b',
    ['U1 分子、运输与健康', 'U2 细胞、发育与多样性', 'U3 实验技能 I'],
    ['U4 能量与环境', 'U5 呼吸、内环境与协调', 'U6 实验技能 II'],
  ),
  subject(
    'econ',
    '经济',
    '#ffcc70',
    ['U1 市场运作', 'U2 宏观经济与政策'],
    ['U3 企业行为', 'U4 全球经济发展'],
  ),
  subject('acc', '会计', '#ff9eac', ['U1 会计系统与成本核算'], ['U2 公司与管理会计']),
  // Append new IDs to preserve the original 33-bit course positions.
  subject(
    'fm',
    '进阶数学',
    '#f2adff',
    ['FP1 进阶纯数一'],
    ['FP2 进阶纯数二', 'FP3 进阶纯数三', 'M3 力学三', 'S3 统计三'],
  ),
];
export const COURSES = SUBJECTS.flatMap((s) => s.units);
export const COURSE_IDS = COURSES.map((u) => u.id);
export const courseInfo = new Map(COURSES.map((u) => [u.id, u]));
export function studyFor(unit: PhysicsUnitId) {
  return parseUnitMode(unit).map((u) => 'physics-' + u);
}
export function canonicalStudy(items: unknown): string[] {
  if (!Array.isArray(items) || !items.length || items.length > COURSE_IDS.length)
    throw Error('请至少选择一个有效单元');
  const sorted = COURSE_IDS.filter((id) => items.includes(id));
  if (sorted.length !== items.length) throw Error('单元无效或重复');
  return sorted;
}
export const sameStudy = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i]);
export function selectionFromUrl(input?: string | null): string[] | undefined {
  if (!input) return;
  const keys = input
    .trim()
    .toLowerCase()
    .split(/[+,\s|]+/)
    .map((k) => k.replace(/^(further-maths|further|fmath)(?=-|$)/, 'fm'));
  const ids = COURSES.filter(
    (u) =>
      keys.includes(u.id.toLowerCase()) ||
      keys.includes(u.subject) ||
      keys.includes(u.stage.toLowerCase()) ||
      keys.includes('all'),
  ).map((u) => u.id);
  if (
    ids.length &&
    keys.every(
      (k) =>
        ['all', 'as', 'a2'].includes(k) ||
        COURSES.some((u) => u.subject === k || u.id.toLowerCase() === k),
    )
  )
    return ids;
}
export function physicsOnly(ids: readonly string[]) {
  return ids.length > 0 && ids.every((x) => /^physics-U[145]$/.test(x));
}
export function themeFor(ids: readonly string[]): PhysicsUnitId {
  return physicsOnly(ids)
    ? formatUnitMode(ids.map((id) => id.slice(-2) as PhysicsBaseUnitId))
    : 'U1+U4+U5';
}
export function studyLabel(ids: readonly string[], compact = false) {
  const groups = SUBJECTS.filter((s) => s.units.some((u) => ids.includes(u.id)));
  if (ids.length === COURSES.length) return '全科 · ' + ids.length + ' 单元';
  if (groups.length === 1) {
    const s = groups[0]!,
      units = s.units.filter((u) => ids.includes(u.id));
    if (units.length === s.units.length) return s.name + '全选';
    if (units.length > 3 && compact) return s.name + ' · ' + ids.length + ' 单元';
    return s.name + ' ' + units.map((u) => u.code).join('+');
  }
  if (groups.length <= 3 && ids.length <= 3 && !compact)
    return ids.map((id) => courseInfo.get(id)?.label).join(' / ');
  return groups.length + ' 科 · ' + ids.length + ' 单元';
}
export const ACT_SIZE = 20;
export const ACTS = 3;
export const TOTAL_FLOORS = ACTS * ACT_SIZE;
export const actAt = (floor: number) =>
  Math.max(0, Math.min(ACTS - 1, Math.floor((floor - 1) / ACT_SIZE)));
export const inAct = (floor: number) => 1 + (Math.max(0, floor - 1) % ACT_SIZE);
export function studyAt(ids: string[], floor: number) {
  const act = actAt(floor);
  return ids.length <= ACTS && ids[act] ? [ids[act]!] : ids;
}
