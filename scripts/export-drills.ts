import { writeFileSync } from 'node:fs';
import { generateDrills } from '../src/core/data-drills.js';

// Export only the Tower additions. The other two games already include
// their original libraries and the shared IAL file.
const file = process.argv[2];
if (!file?.endsWith('.json')) throw Error('请提供新的目标文件名，扩展名为 .json');
const items = generateDrills().map(({ id, unit, zh, en, options, why }) => ({
  id,
  unit,
  en,
  zh,
  options,
  why,
}));
writeFileSync(file, JSON.stringify(items, null, 1) + '\n', { flag: 'wx' });
console.log('已导出', items.length, '道双语变式题。');
