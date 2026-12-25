// The package is generated outside both repositories and never modifies an
// existing release. Input must be a local checkout of the public Pages repo.
import esbuild from 'esbuild';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  copyFileSync,
  constants,
} from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';

const [, , pagesDir, output] = process.argv;
if (!pagesDir || !output || !output.endsWith('.zip'))
  throw Error('用法: npm run package:update -- <公开库目录> <目标.zip>');
const source = resolve(pagesDir);
const file = resolve(output);
if (existsSync(file)) throw Error('已有同名包，请另选文件名');
const input = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const git = (...args) => execFileSync('git', args, { cwd: source, maxBuffer: 32 * 1024 * 1024 });
const read = (name) => git('show', 'HEAD:' + name);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const dir = mkdtempSync(join(tmpdir(), 'physics-h5-'));
const site = join(dir, 'site');
const write = (name, body) => {
  const target = join(site, name);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, body, { flag: 'wx' });
};

try {
  const raw = read('versions/history.json');
  const history = JSON.parse(raw.toString());
  if (!Array.isArray(history) || history[0]?.version !== 'v0.1.0') throw Error('清单缺失');
  const base = history.at(-1);
  let previous;
  for (const row of history) {
    const tag = row.version;
    if (
      !/^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(tag) ||
      (previous && previous.localeCompare(tag, 'en', { numeric: true }) >= 0)
    )
      throw Error('版本顺序错误');
    previous = tag;
    for (const name of ['app.js', 'index.html']) {
      const path = 'versions/' + tag + '/' + name;
      const bytes = read(path);
      if (
        sha(bytes) !== row.sha256[name] ||
        !git('show', 'refs/tags/' + tag + ':' + name).equals(bytes)
      )
        throw Error('校验失败 ' + path);
      if (row === base && !read(name).equals(bytes)) throw Error('根目录与最新归档不符');
      write(path, bytes);
    }
  }
  const html = read('index.html').toString('utf8');
  const app = '<script src="./app.js?v=' + base.version.slice(1) + '"></script>';
  if (!html.includes('id="game-canvas"') || html.split(app).length !== 2)
    throw Error('不兼容的网页结构');
  const template = html.replace(app, '<script src="./app.js?v=__TOWER_VERSION__"></script>');
  const script = join(dir, 'loader.js');
  await esbuild.build({
    entryPoints: [fileURLToPath(new URL('loader.js', import.meta.url))],
    outfile: script,
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    define: {
      __LOCAL_RELEASE__: JSON.stringify(base),
      __SHELL_TEMPLATE__: JSON.stringify(template),
    },
  });
  const loader = readFileSync(script, 'utf8');
  if (loader.includes('__SHELL_TEMPLATE__') || loader.includes('__LOCAL_RELEASE__'))
    throw Error('版本参数未替换');
  const name = 'tower-' + sha(loader).slice(0, 12) + '.js';
  const panel = input('launch.html').replace('__LOADER__', name);
  write(name, loader);
  write(
    'index.html',
    // Give the independent launcher its own title before the JS loads.
    // The verified game shell and the immutable versioned copies above
    // must retain their original bytes for existing installations.
    html
      .replace(/<title>[^<]*<\/title>/, '<title>星轨全科塔 · A-Level 七科远征</title>')
      .replace(
        'aria-label="A-Level 物理刷题爬塔双人挑战游戏画布"',
        'aria-label="A-Level 七科卡牌爬塔游戏"',
      )
      .replace('</style>', () => input('launch.css') + '\n</style>')
      .replace(app, () => panel),
  );
  write('app.js', read('app.js'));
  write('.nojekyll', '');
  write('versions/index.html', read('versions/index.html'));
  write('versions/history.json', raw);
  const tmp = join(dir, 'release.zip');
  execFileSync(
    'zip',
    ['-q', '-X', '-9', '-r', tmp, 'index.html', name, 'app.js', '.nojekyll', 'versions'],
    {
      cwd: site,
    },
  );
  mkdirSync(dirname(file), { recursive: true });
  copyFileSync(tmp, file, constants.COPYFILE_EXCL);
  console.log(
    base.version,
    '随包归档',
    history.length,
    '项',
    name,
    'SHA-256',
    sha(readFileSync(file)),
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
