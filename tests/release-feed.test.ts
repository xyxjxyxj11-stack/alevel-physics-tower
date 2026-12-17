import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  compatibleShell,
  compare,
  validateHistory,
  verifiedBundle,
  type Release,
} from '../src/platform/release-feed.js';
import { validatedTag } from '../scripts/release-archive.js';

const release = (version: string): Release => ({
  version,
  sha256: { 'index.html': 'a'.repeat(64), 'app.js': 'b'.repeat(64) },
});
const base = release('v2.0.0');
const current = release('v2.1.2');
const next = release('v2.1.10');
const rows = [base, current, next];

it('takes the newest numeric release when the installed and running builds are in the channel', () => {
  expect(validateHistory(rows, base, current.version)).toEqual(next);
  expect(compare('v2.10.0', 'v2.9.10')).toBeGreaterThan(0);
  expect(compare('v3.0.0', 'v2.99.99')).toBeGreaterThan(0);
});
it('rejects gaps at the running build, altered project pins and missing hashes', () => {
  const altered = { ...base, sha256: { ...base.sha256, 'app.js': 'c'.repeat(64) } };
  const incomplete = { ...next, sha256: { 'app.js': next.sha256['app.js'] } };
  for (const list of [[base, next], [altered, current, next], [base, current, incomplete], [], null])
    expect(() => validateHistory(list, base, current.version)).toThrow();
});
it('rejects aliases, script paths, duplicates and backwards channel order', async () => {
  for (const tag of [
    'v2.1.003',
    'v2.2.0/../../x',
    '/script.js',
    'v3.0.0?x=a',
    'v2.3.0-rc',
    'v3.0.1000000000',
  ]) {
    expect(() => validatedTag(tag)).toThrow();
    expect(() => validateHistory([...rows, release(tag)], base, current.version)).toThrow();
    await expect(verifiedBundle(release(tag))).rejects.toThrow('invalid version');
  }
  for (const list of [
    [base, next, current],
    [...rows, next],
  ])
    expect(() => validateHistory(list, base, current.version)).toThrow();
});
it('checks the exact shell with the incoming version before accepting a program', async () => {
  const html = '<script src="./app.js?v=__TOWER_VERSION__"></script>';
  const tag = {
    ...next,
    sha256: {
      ...next.sha256,
      'index.html': createHash('sha256')
        .update(html.replace('__TOWER_VERSION__', '2.1.10'))
        .digest('hex'),
    },
  };
  expect(await compatibleShell(tag, html)).toBe(true);
  expect(await compatibleShell(tag, html + '\n')).toBe(false);
  expect(await compatibleShell({ ...tag, version: 'v2.1.9' }, html)).toBe(false);
});
