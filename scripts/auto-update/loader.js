import { cachedGame, snapshots } from '../../src/platform/release-cache.ts';
import {
  compare,
  deadline,
  latestRelease,
  compatibleShell,
  verifiedBundle,
} from '../../src/platform/release-feed.ts';

// Bundled once for each standalone installation. Existing v1 installations
// keep their own loader and receive the new menu checks inside app.js.
(() => {
  const base = __LOCAL_RELEASE__;
  const shell = __SHELL_TEMPLATE__;
  const root = new URL('./', location.href);
  const panel = document.getElementById('tower-launch');
  const status = document.getElementById('tower-status');
  const skip = document.getElementById('tower-skip');
  const diagnostic = new URLSearchParams(location.search).get('update') === 'check';
  const local = { version: base.version, source: 'local' };

  async function pick() {
    if (!window.isSecureContext || !window.crypto?.subtle || location.protocol === 'file:') {
      return { game: local, note: '本地版 · 请使用 HTTPS 开启更新' };
    }
    const feedResult = latestRelease(base).catch(() => null);
    const known = await deadline(cachedGame(base.version), 1100).catch(() => local);
    const next = await feedResult;
    if (!next) return { game: known, note: '未连接更新源' };
    if (compare(next.version, known.version) < 0) return { game: known, note: '保留较新的已验证版本' };
    if (next.version === known.version) {
      if (known.hash && known.hash !== next.sha256['app.js'])
        return { game: known, note: '同名版本有变化，保留已验证版本' };
      // Diagnostics exercise the real CDN, checksum and script policy, even on a fresh install.
      if (!diagnostic) return { game: known, note: '与正式版一致' };
    }
    try {
      // The release script guarantees one self-contained JS file. Refuse an
      // incompatible future HTML shell rather than partially applying it.
      if (!(await compatibleShell(next, shell))) {
        return { game: known, note: '新版本需要更新网页入口' };
      }
      status.textContent = '正在下载 ' + next.version;
      return {
        game: await verifiedBundle(next),
        fallback: known,
        note: diagnostic ? '自动更新验证通过' : '新版本校验通过',
      };
    } catch {
      return { game: known, note: '下载或校验失败，已回退' };
    }
  }

  function run(game) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const object = game.bytes
        ? URL.createObjectURL(new Blob([game.bytes], { type: 'application/javascript' }))
        : null;
      const src = object || new URL('app.js?v=' + base.version.slice(1), root).href;
      let failed = false;
      const failure = (e) => {
        if (e.filename === src) failed = true;
      };
      const done = (ok) => {
        window.removeEventListener('error', failure);
        if (object) URL.revokeObjectURL(object);
        script.remove();
        if (ok && !failed) resolve();
        else reject(Error('start failed'));
      };
      window.addEventListener('error', failure);
      script.onload = () => done(true);
      script.onerror = () => done(false);
      script.src = src;
      document.head.append(script);
    });
  }

  async function boot() {
    const chosen = await pick().catch(() => ({ game: local, note: '更新检查不可用' }));
    let note = chosen.note;
    const options = [chosen.game, chosen.fallback, local].filter(Boolean);
    const tried = new Set();
    for (const game of options) {
      if (tried.has(game.source)) continue;
      tried.add(game.source);
      status.textContent = '正在启动 ' + game.version;
      try {
        await run(game);
      } catch {
        note = '新版启动受限，已回退';
        continue;
      }
      document.documentElement.dataset.gameVersion = game.version;
      document.documentElement.dataset.gameSource = game.source;
      if (game.source === 'update' && game.version !== base.version)
        await deadline(snapshots(game), 1300).catch(() => {
          note += ' · 本机未能缓存';
        });
      document.documentElement.dataset.updateStatus = note;
      if (diagnostic) {
        status.textContent = game.version + ' · ' + note;
        skip.textContent = '进入游戏';
        skip.onclick = () => panel.remove();
        skip.hidden = false;
      } else panel.remove();
      return;
    }
    status.textContent = '启动失败，请重新加载或打开随包版本';
  }
  boot().catch(() => {
    status.textContent = '请从随包版本进入游戏';
  });
})();
