import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { maxBytes } from '../src/platform/release-feed.js';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pages, stageRelease, validatedTag } from './release-archive.js';

const root = process.cwd();
const source = 'https://github.com/xyxjxyxj11-stack/alevel-physics-tower.git';
const publicRepo = 'https://github.com/xyxjxyxj11-stack/wph11-physics-tower.git';
const args = process.argv.slice(2);
const check = args.length === 1 && args[0] === '--check';
if (args.length && !check) throw Error('仅支持 --check 参数');
const version = validatedTag('v' + JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version);

function git(cwd: string, ...args: string[]) {
  return execFileSync(
    'git',
    ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential', ...args],
    {
      cwd,
      maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' },
    },
  );
}
function output(cwd: string, ...args: string[]) {
  return git(cwd, ...args)
    .toString()
    .trim();
}
function verifySource() {
  if (
    output(root, 'remote', 'get-url', 'origin') !== source ||
    output(root, 'branch', '--show-current') !== 'main' ||
    output(root, 'status', '--porcelain')
  ) {
    throw Error('请在干净的私有源码库 main 分支发布');
  }
  const commit = output(root, 'rev-parse', 'HEAD');
  const remote = output(root, 'ls-remote', source, 'refs/heads/main', 'refs/tags/' + version + '^{}');
  for (const ref of ['refs/heads/main', 'refs/tags/' + version + '^{}']) {
    if (!remote.split('\n').includes(commit + '\t' + ref)) throw Error('请先把源码和附注标签推到私有库');
  }
  for (const file of pages) {
    const built = readFileSync(join(root, 'dist/web', file));
    if (!built.equals(git(root, 'show', 'HEAD:dist/web/' + file))) throw Error('构建与源码标签不匹配');
  }
}

// Every installed launcher can only run the original HTML shell and one bounded script.
const normalized = readFileSync(join(root, 'dist/web/index.html'), 'utf8').replace(
  'app.js?v=' + version.slice(1),
  'app.js?v=__TOWER_VERSION__',
);
if (
  createHash('sha256').update(normalized).digest('hex') !==
    'b96d0ba691ac7bc7cfc1bbbd21fd177396963ebb163f48f9267d35ab57e3fa18' ||
  readFileSync(join(root, 'dist/web/app.js')).byteLength > maxBytes
) {
  throw Error('网页模板或文件大小与已部署的入口不兼容，已停止发布');
}
if (!check) verifySource();
const tmp = mkdtempSync(join(tmpdir(), 'physics-pages-'));
const site = join(tmp, 'site');
try {
  git(tmp, 'clone', '-q', '--branch', 'main', '--single-branch', publicRepo, site);
  git(site, 'fetch', '-q', '--tags', 'origin');
  if (output(site, 'tag', '--list', version)) throw Error('公开仓库已有同名标签，已停止');
  const records = stageRelease(site, join(root, 'dist/web'), version, (tag, file) =>
    git(site, 'show', 'refs/tags/' + tag + ':' + file),
  );
  git(
    site,
    'add',
    '--',
    ...pages,
    'versions/index.html',
    'versions/history.json',
    ...records.flatMap((row) => pages.map((file) => 'versions/' + row.version + '/' + file)),
  );
  git(site, 'diff', '--cached', '--check');
  console.log('已验证版本', records.map((row) => row.version).join(' → '));
  console.log(output(site, 'diff', '--cached', '--name-status'));
  if (check) {
    console.log('仅预演，远端未修改');
  } else {
    git(site, 'config', 'user.name', 'xyxjxyxj11-stack');
    git(site, 'config', 'user.email', 'xyxjxyxj11-stack@users.noreply.github.com');
    git(
      site,
      'commit',
      '-q',
      '-m',
      'Publish Physics Tower ' + version + ' with playable version archives',
    );
    git(site, 'tag', '-a', version, '-m', 'Physics Tower H5 ' + version);
    // A concurrent release fails the non-fast-forward push. Tags and branch move together.
    git(site, 'push', '--atomic', 'origin', 'main', 'refs/tags/' + version);
    console.log('已推送公开版', version, output(site, 'rev-parse', 'HEAD'));
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
