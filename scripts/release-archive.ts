import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compare, validTag } from '../src/platform/release-feed.js';

export const pages = ['index.html', 'app.js'] as const;
type Page = (typeof pages)[number];
type Hashes = Record<Page, string>;
export type Release = { version: string; sha256: Hashes };
export const initial = 'v0.1.0';

export function validatedTag(version: string): string {
  if (!validTag.test(version)) {
    throw Error('请使用三段数字正式版本号');
  }
  return version;
}
function digest(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}
function indexPage(records: Release[]): string {
  const links = [...records]
    .reverse()
    .map(
      ({ version }, i) =>
        '<a href="./' +
        version +
        '/"><span>' +
        version +
        '</span><small>' +
        (i === 0 ? '当前版本' : version === initial ? '最初版本' : '历史版本') +
        '　↗</small></a>',
    )
    .join('\n');
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>星轨全科塔 · 版本档案</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#09162c;color:#f5f5ec;font:16px/1.7 system-ui,sans-serif}
main{width:min(100%,560px);margin:8vh auto;padding:24px}
h1{margin:10px 0;font-size:32px}p{color:#b9cce1;margin:0 0 32px}
a{display:flex;align-items:center;justify-content:space-between;background:#142844;border:1px solid #355374;
margin:14px 0;padding:19px 22px;border-radius:16px;text-decoration:none;font-weight:650;color:inherit}
a:first-of-type{border-color:#70e2ce}a:hover,a:focus-visible{background:#1d3756}
small{font-size:15px;color:#70e2ce}strong{color:#ffcb72;letter-spacing:.1em}
footer a{padding:14px;justify-content:center;color:#09162c;background:#70e2ce}
footer a:hover,footer a:focus-visible{background:#ffcb72}
</style></head><body><main><strong>A-LEVEL　/　星轨系列</strong>
<h1>星轨全科塔 · 版本档案</h1><p>选择任一版本继续游玩。请使用原来的浏览器和设备读取本地进度。同一代游戏的不同版本可能共用存档。</p>
<nav aria-label="已发布的版本">${links}</nav>
<footer><a href="../">回到当前试玩版</a></footer></main></body></html>\n`;
}

// Build the release in a fresh clone. Before changing the root, verify every
// older copy against both its immutable manifest entry and its original Git tag.
export function stageRelease(
  site: string,
  dist: string,
  version: string,
  taggedFile: (tag: string, file: Page) => Buffer,
): Release[] {
  validatedTag(version);
  const dir = join(site, 'versions');
  const manifest = join(dir, 'history.json');
  const records: Release[] = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) : [];
  if (!Array.isArray(records) || (existsSync(dir) && !records.length)) {
    throw Error('版本目录缺少有效清单，已停止');
  }
  const seen = new Set<string>();
  let previous = '';
  for (const { version: tag, sha256 } of records) {
    validatedTag(tag);
    if (previous && compare(previous, tag) >= 0) throw Error('清单版本号应严格递增');
    previous = tag;
    seen.add(tag);
    for (const file of pages) {
      const archived = readFileSync(join(dir, tag, file));
      if (sha256[file] !== digest(archived) || !archived.equals(taggedFile(tag, file))) {
        throw Error('历史版本校验失败 ' + tag + '/' + file);
      }
    }
  }
  if (version === initial || seen.has(version) || existsSync(join(dir, version))) {
    throw Error('该版本已存在，请递增版本号');
  }
  if (
    records.length &&
    (records[0]!.version !== initial ||
      readdirSync(dir).some(
        (name) => !seen.has(name) && !['index.html', 'history.json'].includes(name),
      ))
  ) {
    throw Error('清单与历史目录不符');
  }
  const latest = records.at(-1)?.version ?? initial;
  if (compare(latest, version) >= 0) throw Error('新版本号应高于当前版本');
  for (const file of pages) {
    if (!readFileSync(join(site, file)).equals(taggedFile(latest, file))) {
      throw Error('线上根目录与上次发布标签不符。请先为当前版本单独归档');
    }
  }
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  if (
    !html.includes('src="./app.js?v=' + version.slice(1) + '"') ||
    !readFileSync(join(dist, 'app.js')).length
  ) {
    throw Error('发布版本与构建文件不一致');
  }
  function append(tag: string, source: string) {
    mkdirSync(join(dir, tag), { recursive: true });
    const sha256 = {} as Hashes;
    for (const file of pages) {
      const bytes = readFileSync(join(source, file));
      writeFileSync(join(dir, tag, file), bytes, { flag: 'wx' });
      sha256[file] = digest(bytes);
    }
    records.push({ version: tag, sha256 });
  }
  if (!records.length) append(initial, site);
  append(version, dist);
  for (const file of pages) writeFileSync(join(site, file), readFileSync(join(dir, version, file)));
  writeFileSync(manifest, JSON.stringify(records, null, 2) + '\n');
  writeFileSync(join(dir, 'index.html'), indexPage(records));
  return records;
}
