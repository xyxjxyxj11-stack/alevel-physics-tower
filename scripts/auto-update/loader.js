// Classic script. The packager replaces the two constants with the verified
// local release record and the exact HTML contract for a single-canvas build.
(() => {
  'use strict';
  const base = '__LOCAL_RELEASE__';
  const shell = '__SHELL_TEMPLATE__';
  const feed = 'https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/';
  const root = new URL('./', location.href);
  const cacheName = 'physics-tower-h5-v1:' + root.pathname;
  const panel = document.getElementById('tower-launch');
  const status = document.getElementById('tower-status');
  const skip = document.getElementById('tower-skip');
  const diagnostic = new URLSearchParams(location.search).get('update') === 'check';
  const controller = new AbortController();
  const validTag = /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
  const validHash = /^[a-f0-9]{64}$/;
  const maxBytes = 24 * 1024 * 1024;
  const local = { version: base.version, source: 'local' };
  const compare = (a, b) => {
    const x = a.slice(1).split('.').map(Number),
      y = b.slice(1).split('.').map(Number);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  };
  const sha = async (bytes) =>
    Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('');

  async function deadline(operation, ms, stop) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(Error('timeout'));
        stop?.();
      }, ms);
    });
    try {
      return await Promise.race([operation, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function readBounded(response, limit) {
    if (!response.ok || Number(response.headers.get('Content-Length')) > limit || !response.body)
      throw Error('bad response');
    const reader = response.body.getReader();
    const blocks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        reader.cancel().catch(() => {});
        throw Error('too large');
      }
      blocks.push(value);
    }
    if (!size) throw Error('empty');
    return new Blob(blocks).arrayBuffer();
  }

  function get(path, limit, ms) {
    return deadline(
      fetch(feed + path, {
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: controller.signal,
      }).then((r) => readBounded(r, limit)),
      ms,
      () => controller.abort(),
    );
  }

  // No URLs or executable text from the manifest. Only a strictly increasing
  // list of release numbers and SHA-256 values can select a bundle.
  async function latestRelease() {
    const bytes = await get('history.json?check=' + Math.floor(Date.now() / 60000), 1024 * 1024, 3000);
    const rows = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(rows) || !rows.length) throw Error('invalid history');
    let previous = '',
      pinned = false;
    for (const row of rows) {
      if (
        typeof row?.version !== 'string' ||
        !validTag.test(row.version) ||
        (previous && compare(row.version, previous) <= 0) ||
        ['app.js', 'index.html'].some(
          (file) => typeof row.sha256?.[file] !== 'string' || !validHash.test(row.sha256[file]),
        )
      ) {
        throw Error('invalid release');
      }
      previous = row.version;
      if (row.version === base.version) {
        pinned = ['app.js', 'index.html'].every((file) => row.sha256[file] === base.sha256[file]);
      }
    }
    if (!pinned) throw Error('wrong project');
    return rows[rows.length - 1];
  }

  // Dedicated per-path database. Update the two newest verified versions in a
  // single transaction, including when multiple tabs finish in reverse order.
  function snapshots(incoming) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(cacheName, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('builds', { keyPath: 'version' });
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction('builds', incoming ? 'readwrite' : 'readonly');
          const store = tx.objectStore('builds');
          const request = incoming ? store.getAllKeys() : store.getAll();
          if (incoming)
            request.onsuccess = () => {
              const keys = request.result.filter((v) => typeof v === 'string' && validTag.test(v));
              if (!keys.includes(incoming.version)) keys.push(incoming.version);
              keys.sort((a, b) => compare(b, a));
              if (keys.slice(0, 2).includes(incoming.version)) {
                store.put({ version: incoming.version, bytes: incoming.bytes, hash: incoming.hash });
              }
              for (const version of keys.slice(2)) store.delete(version);
            };
          tx.oncomplete = () => resolve(request.result);
          tx.onabort = () => reject(tx.error);
        } catch (e) {
          reject(e);
        } finally {
          db.close();
        }
      };
    });
  }
  async function cachedGame() {
    const rows = (await snapshots())
      .filter(
        (r) =>
          typeof r?.version === 'string' &&
          validTag.test(r.version) &&
          compare(r.version, base.version) > 0 &&
          typeof r.hash === 'string' &&
          validHash.test(r.hash) &&
          r.bytes instanceof ArrayBuffer &&
          r.bytes.byteLength > 0 &&
          r.bytes.byteLength <= maxBytes,
      )
      .sort((a, b) => compare(b.version, a.version));
    for (const row of rows) {
      if ((await sha(row.bytes)) === row.hash) return { ...row, source: 'cache' };
    }
    return local;
  }
  async function pick() {
    if (!window.isSecureContext || !window.crypto?.subtle || location.protocol === 'file:') {
      return { game: local, note: '本地版 · 请使用 HTTPS 开启更新' };
    }
    const feedResult = latestRelease().catch(() => null);
    const known = await deadline(cachedGame(), 1100).catch(() => local);
    const next = await feedResult;
    if (!next || controller.signal.aborted) return { game: known, note: '未连接更新源' };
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
      const expected = shell.replace('__TOWER_VERSION__', next.version.slice(1));
      if ((await sha(new TextEncoder().encode(expected))) !== next.sha256['index.html']) {
        return { game: known, note: '新版本需要更新网页入口' };
      }
      status.textContent = '正在下载 ' + next.version;
      const bytes = await get(next.version + '/app.js', maxBytes, 12000);
      const hash = await sha(bytes);
      if (hash !== next.sha256['app.js']) throw Error('bad hash');
      return {
        game: { version: next.version, source: 'update', hash, bytes },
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
    const bypass = new Promise((resolve) => {
      skip.onclick = () => {
        controller.abort();
        resolve({ game: local, note: '本次跳过检查' });
      };
    });
    const chosen = await Promise.race([
      bypass,
      pick().catch(() => ({ game: local, note: '更新检查不可用' })),
    ]);
    skip.hidden = true;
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
