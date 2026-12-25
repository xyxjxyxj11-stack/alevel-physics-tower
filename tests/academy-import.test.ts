import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { furtherMaths } from '../src/core/further-maths.js';
import { generateDrills } from '../src/core/data-drills.js';
import shared from '../src/ial-extra.json';
import snapshot from '../src/data/academy.json';

// Exercise the real CLI, including --write, on a disposable copy only.
describe('teacher import', () => {
  const root = mkdtempSync(join(tmpdir(), 'ial-import-'));
  const target = join(root, 'src/ial-extra.json');
  const run = (file: string, write = true) =>
    execFileSync(
      process.execPath,
      ['--import', 'tsx', join(root, 'tools/import-ial.mjs'), file, ...(write ? ['--write'] : [])],
      { encoding: 'utf8', stdio: 'pipe' },
    );
  const original = readFileSync('src/ial-extra.json', 'utf8');
  beforeAll(() => {
    for (const file of [
      'tools/import-ial.mjs',
      'src/ial-extra.json',
      'src/data/academy.json',
      'src/core/data-drills.ts',
      'src/core/further-maths.ts',
      'package.json',
    ]) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      cpSync(file, join(root, file));
    }
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const item = {
    id: 'test-school-1',
    unit: 'math-P3',
    zh: '试题 A',
    en: 'Item A',
    options: ['1', '2', '3', '4'],
    why: '解释',
  };
  const sample = generateDrills()[0]!;
  it.each([
    ['existing question id', { id: shared[0]!.id }],
    ['equivalent answers', { options: ['1/2', '0.5', '1', '3'] }],
    ['duplicate English variant', { unit: sample.unit, en: sample.en }],
    ['duplicate Chinese variant', { unit: sample.unit, zh: sample.zh }],
    ['imported source', { unit: snapshot[0]!.unit, zh: snapshot[0]!.zh }],
    ['reserved FM ID', { id: 'further-own' }],
    ['built-in Further Maths stem', { unit: 'fm-FP1', zh: furtherMaths()[0]!.zh }],
    ['reserved lab ID', { id: 'lab-own' }],
    ['missing unit', { unit: 'invalid' }],
  ] as const)('rejects %s without touching the bank', (_, fields) => {
    const file = join(root, 'bad.json');
    writeFileSync(file, JSON.stringify([{ ...item, ...fields }]));
    expect(() => run(file)).toThrow();
    expect(readFileSync(target, 'utf8')).toBe(original);
  });
  it('retains a teacher CSV answer outside column A and never replaces an existing question', () => {
    const file = join(root, 'valid.csv');
    writeFileSync(
      file,
      '\ufeffid,unit,en,zh,A,B,C,D,answer,why\r\nqa-only-csv-1,fm-FP3,"Read, then choose.",请选择,Item 1,Item 2,Item 3,Item 4,c,"Check ""3""."\r\n',
    );
    expect(run(file, false)).toContain('只读检查通过');
    expect(readFileSync(target, 'utf8')).toBe(original);
    expect(run(file)).toContain('已写入');
    const written = readFileSync(target, 'utf8');
    const parsed = JSON.parse(written);
    expect(parsed).toHaveLength(shared.length + 1);
    expect(parsed.at(-1)).toMatchObject({
      unit: 'fm-FP3',
      options: ['Item 3', 'Item 1', 'Item 2', 'Item 4'],
      why: 'Check "3".',
    });
    expect(() => run(file)).toThrow();
    expect(readFileSync(target, 'utf8')).toBe(written);
  });
});
