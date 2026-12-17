import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initial, pages, stageRelease } from '../scripts/release-archive.js';

type FileName = (typeof pages)[number];

describe('可玩的历史版本', () => {
  let temp: string, site: string, dist: string;
  const bytes = (tag: string, file: FileName) =>
    Buffer.from(
      file === 'app.js' ? 'game-' + tag : '<script src="./app.js?v=' + tag.slice(1) + '"></script>',
    );
  const prepare = (tag: string, folder: string) => {
    for (const file of pages) writeFileSync(join(folder, file), bytes(tag, file));
  };
  const publish = (tag: string) => {
    prepare(tag, dist);
    return stageRelease(site, dist, tag, bytes);
  };
  beforeEach(() => {
    temp = mkdtempSync(join(tmpdir(), 'test-physics-versions-'));
    site = join(temp, 'public');
    dist = join(temp, 'dist');
    mkdirSync(site);
    mkdirSync(dist);
    prepare(initial, site);
  });
  afterEach(() => rmSync(temp, { recursive: true, force: true }));

  it('preserves every earlier pair byte for byte across three successive releases', () => {
    for (const tag of ['v2.0.0', 'v2.0.1', 'v2.0.10']) publish(tag);
    const directory = join(site, 'versions');
    const listing = readFileSync(join(directory, 'index.html'), 'utf8');
    for (const tag of [initial, 'v2.0.0', 'v2.0.1', 'v2.0.10']) {
      expect(listing).toContain('href="./' + tag + '/"');
      for (const file of pages)
        expect(readFileSync(join(directory, tag, file))).toEqual(bytes(tag, file));
    }
    for (const file of pages) expect(readFileSync(join(site, file))).toEqual(bytes('v2.0.10', file));
  });
  it('refuses duplicates, downgrades, invalid tags and mismatched builds', () => {
    publish('v2.0.0');
    for (const tag of ['v2.0.0', 'v1.0.0', 'v2.0.0/..', 'v3.1', 'v01.9.0', 'v1000000000.0.0'])
      expect(() => publish(tag)).toThrow();
    expect(() => stageRelease(site, dist, 'v3.0.0', bytes)).toThrow(/构建/);
    expect(existsSync(join(site, 'versions/v3.0.0'))).toBe(false);
  });
  it('does not ship an out-of-order channel that student browsers would reject', () => {
    for (const tag of ['v2.0.0', 'v2.0.1', 'v2.0.2']) publish(tag);
    const path = join(site, 'versions/history.json');
    const records = JSON.parse(readFileSync(path, 'utf8'));
    [records[1], records[2]] = [records[2], records[1]];
    writeFileSync(path, JSON.stringify(records));
    expect(() => publish('v2.1.0')).toThrow(/递增/);
    expect(existsSync(join(site, 'versions/v2.1.0'))).toBe(false);
  });
  it('does not roll over unarchived live content', () => {
    writeFileSync(join(site, 'app.js'), 'changed outside a release');
    expect(() => publish('v2.0.0')).toThrow(/线上根目录/);
    expect(readFileSync(join(site, 'app.js'), 'utf8')).toEqual('changed outside a release');
    expect(existsSync(join(site, 'versions'))).toBe(false);
  });
  it('rejects an edited archive even when the current root is unchanged', () => {
    publish('v2.0.0');
    writeFileSync(join(site, 'versions', initial, 'app.js'), 'corrupt');
    expect(() => publish('v2.0.1')).toThrow(/校验失败/);
    expect(readFileSync(join(site, 'app.js'))).toEqual(bytes('v2.0.0', 'app.js'));
  });
});
