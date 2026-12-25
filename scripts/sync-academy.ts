/**
 * Rebuild from trusted local checkouts only. Never publish code, accounts,
 * conversations, usage data or player records from either of the two games.
 * Running without an argument validates the checked-in offline snapshot.
 */
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { courseInfo, COURSE_IDS, SUBJECTS } from '../src/core/courses.js';
import { furtherMaths } from '../src/core/further-maths.js';
import { generateDrills } from '../src/core/data-drills.js';
import { importShared } from '../src/core/ial-bank.js';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
type Item = {
  id: string;
  unit: string;
  en: string;
  zh: string;
  options: string[];
  why: string;
  family: string;
  level: number;
  topic?: string;
};
const sharedIds = COURSE_IDS.filter((id) => courseInfo.get(id)!.subject !== 'fm');
const output = resolve('src/data/academy.json');
const read = (file: string): Item[] => JSON.parse(readFileSync(file, 'utf8'));
const norm = (str: string) => str.normalize('NFC').trim().replace(/\s+/g, ' ');
const seen = new Map<string, Item>(),
  references = new Set<string>(),
  rows: Item[] = [];
let merged = 0;
function insert(v: Item, allowMerge = false) {
  assert(
    typeof v.id === 'string' && /^[a-zA-Z0-9_-]{1,72}$/.test(v.id) && !references.has(v.id),
    '无效或重复编号 ' + v.id,
  );
  references.add(v.id);
  assert(courseInfo.has(v.unit), '未知单元 ' + v.unit);
  assert(Array.isArray(v.options) && v.options.length === 4, '缺少选项 ' + v.id);
  assert(
    [v.en, v.zh, v.why, v.family, ...v.options, ...(v.topic ? [v.topic] : [])].every(
      (x) =>
        typeof x === 'string' &&
        x.trim() &&
        x.length <= 1024 &&
        !/[\x00-\x08\x0b-\x1f]|undefined|NaN/.test(x),
    ),
    '题目缺字段或内容无效 ' + v.id,
  );
  assert([1, 2, 3].includes(v.level), '无效难度 ' + v.id);
  const item: Item = {
    id: v.id,
    unit: v.unit,
    family: v.family,
    level: v.level,
    en: norm(v.en),
    zh: norm(v.zh),
    options: v.options.map(norm),
    why: norm(v.why),
    ...(v.topic ? { topic: norm(v.topic) } : {}),
  };
  assert.equal(new Set(item.options).size, 4, '选项重复 ' + v.id);
  const key = item.unit + ' ' + item.en;
  const existing = seen.get(key);
  if (existing) {
    assert(
      allowMerge && existing.options[0] === item.options[0],
      '题干重复或答案冲突 ' + existing.id + ' / ' + v.id,
    );
    merged++;
    return;
  }
  seen.set(key, item);
  rows.push(item);
}
function withKey(options: string[], index: number) {
  assert(Number.isInteger(index) && index >= 0 && index < 4);
  return [options[index]!, ...options.filter((_, k) => k !== index)];
}
const root = process.argv[2] || process.env.IAL_BANK_ROOT;
const sharedFile = resolve('src/ial-extra.json');
const hardFile = resolve('src/data/advanced-ial.json');
const local = read(sharedFile);
let common = local;
let hard: string[] = [];
if (root && !process.argv.includes('--check')) {
  const dir = resolve(root);
  const np = createRequire(import.meta.url)(join(dir, 'northport/src/bank.js'));
  const gk = await import(pathToFileURL(join(dir, 'goosekeep/src/core/questions.ts')).href);
  assert.deepEqual(
    gk.units.map((u: { id: string }) => u.id).sort(),
    [...sharedIds].sort(),
    '课程目录已变化，请核对单元',
  );
  // The published games may contain additional variants beyond the base
  // working file. Refuse a split release instead of silently losing questions.
  const a = read(join(dir, 'northport/src/ial-extra.json')),
    b = read(join(dir, 'goosekeep/src/ial-extra.json'));
  assert.deepEqual(a, b, '北港与鹅鸭学院的共享文件有差异，请核对后同步');
  const lab = new Map(
    generateDrills().map(({ id, unit, en, zh, options, why }) => [
      id,
      { id, unit, en, zh, options, why },
    ]),
  );
  // A teacher may have imported our exact drill pack into both siblings.
  // Compare by permanent ID and full content instead of duplicating it.
  const index = new Map<string, Item>();
  for (const q of a) {
    assert(!index.has(q.id), '重复题号 ' + q.id);
    if (lab.has(q.id)) {
      assert.deepEqual(q, lab.get(q.id), '回传变式发生内容冲突 ' + q.id);
      continue;
    }
    index.set(q.id, q);
  }
  for (const item of local) {
    const prior = index.get(item.id);
    if (prior) assert.deepEqual(prior, item, '同一编号内容冲突 ' + item.id);
    else index.set(item.id, item);
  }
  common = Array.from(index.values());
  for (const u of sharedIds) {
    const entries = gk.entries(u);
    for (let i = 0; i < entries.length; i++) {
      const family = 'gk-' + u + '-' + i;
      for (let j = 0; j < (typeof entries[i] === 'function' ? 8 : 1); j++) {
        const v = gk.generate(u, i, 1033 * i + 37 * j + 29);
        if (v.source.includes(':@')) {
          if (v.level === 2) hard.push(v.source.split(':@')[1].split(':')[0]);
          break;
        }
        insert(
          {
            id: family + '-' + j,
            family,
            unit: u,
            en: v.stem,
            zh: v.zh,
            why: v.why,
            options: withKey(v.options, v.key),
            level: v.level === 2 ? 3 : 1,
          },
          true,
        );
      }
    }
  }
  // Numeric IDs are original Northport questions. Its string IDs refer
  // to the shared file that is already merged above.
  type NorthportUnit = { tag: string; normal: (string | number)[]; advanced: (string | number)[] };
  const units: NorthportUnit[] = np.UNITS;
  assert.deepEqual(units.map((u) => u.tag).sort(), [...sharedIds].sort(), '北港单元目录已变化');
  const numbers = units
    .flatMap((u) => [...u.normal, ...u.advanced])
    .filter((i): i is number => typeof i === 'number' && Number.isInteger(i))
    .sort((a, b) => a - b);
  assert(numbers.length >= 1000 && numbers.length === new Set(numbers).size, '北港题目缺失或重复');
  for (const i of numbers) {
    assert(np.has(i), '北港题号无效 ' + i);
    const v = np.get(i),
      unit = np.UNITS[v.unit].tag;
    insert(
      {
        id: 'np-' + v.id,
        unit,
        family: 'np-' + unit + '-' + v.family,
        topic: v.topic,
        level: v.advanced ? 3 : 2,
        en: v.en,
        zh: v.zh,
        why: v.why,
        options: withKey(v.options, v.correct),
      },
      true,
    );
  }
} else {
  hard = JSON.parse(readFileSync(hardFile, 'utf8'));
  for (const row of read(output)) insert(row);
}
const count = rows.length;
const file = '[\n' + rows.map((v) => '  ' + JSON.stringify(v)).join(',\n') + '\n]\n';
const hardIds = new Set(hard);
for (const q of common) insert(importShared(q, hardIds));
for (const item of [...generateDrills(), ...furtherMaths()]) insert(item);
for (const s of SUBJECTS) {
  console.log(
    s.name,
    s.units
      .map((u) => {
        const bucket = rows.filter((q) => q.unit === u.id);
        assert(bucket.length >= 5, '题量不足 ' + u.id);
        return u.code + '=' + bucket.length;
      })
      .join(' '),
  );
}
if (root && !process.argv.includes('--check')) {
  if (common.length !== local.length) {
    writeFileSync(sharedFile + '.tmp', JSON.stringify(common, null, 1) + '\n');
    renameSync(sharedFile + '.tmp', sharedFile);
  }
  writeFileSync(hardFile + '.tmp', JSON.stringify(hard.sort(), null, 2) + '\n');
  renameSync(hardFile + '.tmp', hardFile);
  writeFileSync(output + '.tmp', file);
  renameSync(output + '.tmp', output);
}
console.log(
  'Snapshot',
  count,
  'shared',
  common.length,
  'lab',
  generateDrills().length,
  'further',
  furtherMaths().length,
  'total',
  rows.length,
  'families',
  new Set(rows.map((v) => v.family)).size,
  'merged',
  merged,
);
for (const p of ['np-', 'gk-', 'ial-'])
  console.log(p, rows.filter((q) => q.id.startsWith(p)).length);
