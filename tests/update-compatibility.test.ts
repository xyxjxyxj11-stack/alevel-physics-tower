import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { expect, it } from 'vitest';

// These constraints are already part of the loader installed on third-party sites.
// Changing only this test cannot update that installed code.
it('keeps the H5 build compatible with the deployed v1 automatic updater', () => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const html = readFileSync('dist/web/index.html', 'utf8');
  const app = 'app.js?v=' + version;
  expect(html).toContain(app);
  const template = html.replace(app, 'app.js?v=__TOWER_VERSION__');
  expect(
    createHash('sha256').update(template).digest('hex'),
    '已部署的更新入口依赖 v2.0.0 网页模板。请保持模板兼容，或先安排升级更新入口。',
  ).toBe('b96d0ba691ac7bc7cfc1bbbd21fd177396963ebb163f48f9267d35ab57e3fa18');
  expect(
    readdirSync('dist/web')
      .filter((name) => !name.startsWith('.'))
      .sort(),
  ).toEqual(['app.js', 'index.html']);
  expect(statSync('dist/web/app.js').size).toBeLessThanOrEqual(24 * 1024 * 1024);
});
