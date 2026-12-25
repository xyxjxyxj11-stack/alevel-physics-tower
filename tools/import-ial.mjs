// Dependency-free importer shared with 北港纪元 and 鹅鸭学院. Teacher CSVs can put the answer in any column.
import { existsSync, realpathSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const sharedIds = ['math', 'physics', 'chem', 'bio', 'econ', 'acc'].flatMap((subject, i) =>
  (i === 0
    ? 'P1 P2 P3 P4 M1 M2 S1 S2 D1'.split(' ')
    : Array.from({ length: [0, 6, 6, 6, 4, 2][i] }, (_, n) => 'U' + (n + 1))
  ).map((u) => subject + '-' + u),
);
export const unitIds = [...sharedIds, 'fm-FP1', 'fm-FP2', 'fm-FP3', 'fm-M3', 'fm-S3'];
const header = ['id', 'unit', 'en', 'zh', 'A', 'B', 'C', 'D', 'answer', 'why'];
const clean = (x) => x.replace(/^\uFEFF/, '').trim();
export function parseCSV(text) {
  const lines = [];
  for (const [line, s] of clean(text).split(/\r?\n/).entries()) {
    if (!s.trim()) continue;
    const cells = [];
    for (let i = 0; i <= s.length; ) {
      let field = '';
      if (s[i] === '"') {
        ++i;
        for (;;) {
          if (i >= s.length) throw Error('CSV 第 ' + (line + 1) + ' 行缺右引号');
          if (s[i] === '"') {
            ++i;
            if (s[i] !== '"') break;
          }
          field += s[i++];
        }
        if (i < s.length && s[i] !== ',') throw Error('CSV 第 ' + (line + 1) + ' 行引号后须为逗号');
      } else {
        while (i < s.length && s[i] !== ',') field += s[i++];
        if (field.includes('"')) throw Error('CSV 第 ' + (line + 1) + ' 行引号未转义');
      }
      cells.push(field.trim());
      ++i;
    }
    if (cells.length !== header.length) throw Error('CSV 第 ' + (line + 1) + ' 行应有 10 列');
    lines.push(cells);
  }
  if (lines.shift()?.join(',') !== header.join(','))
    throw Error('请使用模板表头 ' + header.join(','));
  return lines.map(([id, unit, en, zh, a, b, c, d, answer, why]) => {
    const options = [a, b, c, d],
      key = 'ABCD'.indexOf(answer.toUpperCase());
    if (answer.length !== 1 || key < 0) throw Error(id + ' 请填写 A、B、C、D 中的一个答案');
    options.unshift(...options.splice(key, 1));
    return { id, unit, en, zh, options, why };
  });
}
function normalize(x) {
  return x.normalize('NFC').trim().replace(/\s+/g, ' ');
}
function optionKey(x) {
  const text = normalize(x).replaceAll('−', '-');
  const fraction = /^(-?\d+)\/(\d+)$/.exec(text);
  if (fraction && Number(fraction[2])) return String(Number(fraction[1]) / Number(fraction[2]));
  return Number.isFinite(Number(text)) ? String(Number(text)) : text;
}
const stemKeys = (q) => [q.unit + ' en ' + normalize(q.en), q.unit + ' zh ' + normalize(q.zh)];
export function validate(rows, requireAll = false) {
  if (!Array.isArray(rows) || !rows.length) throw Error('没有可用题目');
  const seen = new Set(),
    stems = new Set(),
    counts = new Map();
  for (const [index, item] of rows.entries()) {
    function fail(reason) {
      throw Error('第 ' + (index + 1) + ' 题 ' + (item?.id || '') + ' ' + reason);
    }
    if (!item || Object.keys(item).sort().join(',') !== 'en,id,options,unit,why,zh')
      fail('字段应为 id unit en zh options why');
    const { id, unit, en, zh, options, why } = item;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(id) || seen.has(id))
      fail('ID 重复或无效');
    seen.add(id);
    if (!unitIds.includes(unit)) fail('单元无效');
    if (!Array.isArray(options) || options.length !== 4) fail('应有四个选项');
    for (const val of [en, zh, ...options, why]) {
      if (
        typeof val !== 'string' ||
        !val.trim() ||
        val !== val.trim() ||
        /[|\u0000-\u001f]/.test(val) ||
        /<\/script/i.test(val)
      )
        fail('请检查空格、换行、竖线或空字段');
    }
    if (
      en.startsWith('!') ||
      en.length > 200 ||
      zh.length > 120 ||
      options.some((s) => s.length > 80) ||
      why.length > 160
    )
      fail('题干、选项或解析过长，或题干以 ! 开头');
    if (new Set(options.map(optionKey)).size !== 4) fail('选项重复或数值等价');
    for (const stem of stemKeys(item)) {
      if (stems.has(stem)) fail('相同单元的题干重复');
      stems.add(stem);
    }
    counts.set(unit, (counts.get(unit) || 0) + 1);
  }
  if (requireAll) for (const u of sharedIds) if (!counts.has(u)) throw Error('缺少单元 ' + u);
  return counts;
}
if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  const [file, flag, ...rest] = process.argv.slice(2);
  const dest = fileURLToPath(new URL('../src/ial-extra.json', import.meta.url));
  try {
    if (rest.length || (!file && flag) || file?.startsWith('-') || (flag && flag !== '--write'))
      throw Error('用法 node tools/import-ial.mjs [文件.csv 或 文件.json] [--write]');
    const original = JSON.parse(readFileSync(dest, 'utf8'));
    let rows = original;
    if (file) {
      const body = clean(readFileSync(file, 'utf8'));
      const add = /\.csv$/i.test(file) ? parseCSV(body) : JSON.parse(body);
      validate(add);
      if (add.some((q) => q.id.startsWith('further-')))
        throw Error('further- 编号由进阶数学题库提供');
      if (add.some((q) => q.id.startsWith('lab-')))
        throw Error('lab- 编号由爬塔的变式模板提供，请勿重复回传');
      const snapshot = JSON.parse(
        readFileSync(fileURLToPath(new URL('../src/data/academy.json', import.meta.url)), 'utf8'),
      );
      const { generateDrills } = await import('../src/core/data-drills.ts');
      const { furtherMaths } = await import('../src/core/further-maths.ts');
      const keys = new Set([...snapshot, ...generateDrills(), ...furtherMaths()].flatMap(stemKeys));
      const conflict = add.find((q) => stemKeys(q).some((key) => keys.has(key)));
      if (conflict) throw Error('与原生题库重复 ' + conflict.id);
      rows = original.concat(add);
    }
    const counts = validate(rows, true);
    if (flag === '--write') {
      const temp = dest + '.' + process.pid + '.tmp';
      writeFileSync(temp, JSON.stringify(rows, null, 1) + '\n', { flag: 'wx' });
      renameSync(temp, dest);
    }
    console.log(
      flag ? '已写入' : '只读检查通过',
      counts.size +
        ' 单元，共 ' +
        rows.length +
        ' 题，新增 ' +
        (rows.length - original.length) +
        ' 题',
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
