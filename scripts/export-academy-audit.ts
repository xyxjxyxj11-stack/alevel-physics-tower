import { readFileSync, writeFileSync } from 'node:fs';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { GENERATOR_METAS, runGeneratorById } from '../src/core/generators.js';
import { TOPIC_LABELS } from '../src/core/types.js';
import { questionCourse } from '../src/core/question-engine.js';
import { academy } from '../src/core/academy.js';
import { SUBJECTS } from '../src/core/courses.js';
import { SeededRng } from '../src/core/prng.js';
import { version } from '../package.json';

const path = process.argv[2];
if (!path?.endsWith('.html')) throw Error('请提供一个新的 .html 输出路径');
const shared = academy.map((q) => ({
  ...q,
  source: q.id.startsWith('further-')
    ? '全科塔 · 进阶数学'
    : q.unit.startsWith('fm-')
      ? '进阶数学 · 教师补充'
      : q.id.startsWith('np-')
        ? '北港纪元'
        : q.id.startsWith('gk-')
          ? '鹅鸭学院'
          : q.id.startsWith('ial-')
            ? '三款共用'
            : '全科塔变式',
  answer: q.options[0],
}));
const native = getCatalogForUnit('U1+U4+U5').questions.map((q) => ({
  id: q.id,
  family: q.id,
  source: '原物理选择题',
  unit: questionCourse(q),
  level: q.difficulty,
  topic: TOPIC_LABELS[q.topic],
  zh: q.prompt,
  options: q.options,
  answer: q.options[q.correctIndex],
  why: q.explanation,
}));
const numeric = GENERATOR_METAS.map((g) => {
  const { question: q } = runGeneratorById(g.id, new SeededRng('review-' + g.id), 1);
  return {
    id: g.id,
    family: g.id,
    source: '计算模板示例',
    unit: 'physics-' + g.unitId,
    level: g.difficulty,
    topic: TOPIC_LABELS[g.topic],
    zh: q.prompt,
    answer: q.numericAnswer + ' ' + q.correctUnit,
    why: q.explanation,
    formula: g.formula,
  };
});
const rows = [...shared, ...native, ...numeric];
const info = JSON.stringify({
  version,
  subjects: SUBJECTS,
  rows,
  mcq: shared.length + native.length,
  templates: numeric.length,
})
  .replaceAll('<', '\\u003c')
  .replaceAll('>', '\\u003e')
  .replaceAll('&', '\\u0026');
const template = readFileSync(new URL('./academy-review.html', import.meta.url), 'utf8');
const marker = '<!--BANK-->';
if (template.split(marker).length !== 2) throw Error('导出模板标记缺失');
writeFileSync(
  path,
  template.replace(marker, () => info),
  { flag: 'wx' },
);
console.log('教师审校页已生成', rows.length, '条记录');
