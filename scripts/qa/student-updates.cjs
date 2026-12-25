// Play a sequence of simulated releases. All requests, including requests
// for the production URL, are intercepted. No student storage is opened.
const { assert, launch, refresh, shot, read, tap } = require('./common.cjs');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
if (!process.argv[2]) throw Error('请先解压本次打包的自动更新网页包');
const site = resolve(process.argv[2]);
const legacy = process.argv[3] && resolve(process.argv[3]);
const home = 'https://xyxjxyxj11-stack.github.io/wph11-physics-tower/';
const host = 'http://127.0.0.1:45291/physics/';
const original = JSON.parse(readFileSync(join(site, 'versions/history.json')));
const baseline = original.at(-1).version;
const bytes = readFileSync(join(site, 'app.js'), 'utf8');
const shell = readFileSync(join(site, 'versions', baseline, 'index.html'), 'utf8');
const sha = (body) => createHash('sha256').update(body).digest('hex');
assert.equal(sha(bytes), original.at(-1).sha256['app.js']);
const releases = Array.from({ length: 10 }, (_, i) => {
  const version = baseline.replace(/\d+$/, (n) => String(Number(n) + i));
  const app = bytes.replaceAll(baseline.slice(1), version.slice(1));
  const html = shell.replace('app.js?v=' + baseline.slice(1), 'app.js?v=' + version.slice(1));
  return {
    version,
    app,
    row: { version, sha256: { 'app.js': sha(app), 'index.html': sha(html) } },
  };
});
async function session(browser, root = site, official = false) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const calls = [],
    errors = [],
    feedRequests = [];
  let current = 0,
    mode = 'ok',
    visits = 0,
    unblock;
  const prefix = official ? home : host;
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', async (r) => {
    const request = r.request(),
      address = request.url(),
      url = new URL(address);
    const plain = url.origin + url.pathname;
    const send = (contentType, body) => r.fulfill({ status: 200, contentType, body, headers });
    const js = (body) => send('text/javascript', body);
    if (address.startsWith('blob:')) return r.continue();
    if (plain.startsWith(home + 'versions/') && !url.pathname.endsWith('/')) {
      const name = plain.slice((home + 'versions/').length);
      if (request.headers().referer || request.headers().cookie)
        errors.push('Unexpected credentials or referrer');
      calls.push(name);
      if (name === 'history.json') {
        assert.match(url.search, /^\?check=\d+$/);
        feedRequests.push(url.search);
        if (mode === 'previous')
          return send('application/json', readFileSync(join(root, 'versions/history.json')));
        if (mode === 'down') return r.abort('internetdisconnected');
        if (mode === 'wait')
          await new Promise((done) => {
            unblock = done;
          });
        const list = [...original, ...releases.slice(1, current + 1).map((x) => x.row)];
        if (mode === 'bad-project')
          list[1] = { ...list[1], sha256: { ...list[1].sha256, 'index.html': 'e'.repeat(64) } };
        if (mode === 'broken-shell')
          list[list.length - 1] = {
            ...list.at(-1),
            sha256: { ...list.at(-1).sha256, 'index.html': 'b'.repeat(64) },
          };
        if (mode === 'malformed') list.push(list.at(-1));
        return send('application/json', JSON.stringify(list));
      }
      const release = releases.find((x) => name === x.version + '/app.js');
      if (release)
        return js(mode === 'corrupt' ? 'window.corruptExecuted=true;' + release.app : release.app);
    }
    if (plain.startsWith(prefix)) {
      const path = plain.slice(prefix.length);
      if (request.resourceType() === 'document') visits++;
      if (official) {
        if (!path || path === 'index.html') return send('text/html; charset=UTF-8', shell);
        if (path === 'app.js') return js(bytes);
      } else if (
        !path ||
        /^(?:tower-[0-9a-f]+\.js|app\.js|versions\/v\d+\.\d+\.\d+\/(?:app\.js)?)$/.test(path)
      ) {
        const file = path + (path.endsWith('/') || !path ? 'index.html' : '');
        return send(
          file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=UTF-8',
          readFileSync(join(root, file)),
        );
      }
    }
    errors.push('Unexpected network request ' + plain.slice(0, 135));
    return r.abort();
  });
  const check = async (revision) => {
    await page.waitForFunction(
      (tag) =>
        document.documentElement.dataset.towerVersion === tag &&
        document.documentElement.dataset.towerCheck !== 'checking' &&
        !document.querySelector('#tower-launch'),
      releases[revision].version,
      { timeout: 9000 },
    );
    await refresh(page);
    assert.deepEqual(errors, []);
  };
  const open = async (path = '?unit=U4-U5&rank=standard&class=QA&seed=TOWER-OPEN') => {
    const response = await page.goto(prefix + path, { waitUntil: 'load' });
    assert.equal(response.status(), 200);
  };
  const foreground = () =>
    page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));
    });
  return {
    p: page,
    open,
    check,
    calls,
    foreground,
    feedRequests,
    mode(value) {
      mode = value;
    },
    publish(n) {
      current = n;
    },
    unblock: () => unblock(),
    async finish(total = 1) {
      assert.equal(visits, total, 'unexpected reload');
      assert.deepEqual(errors, []);
      await page.close();
    },
  };
}

async function verifyEntry(browser) {
  const s = await session(browser, site, true);
  s.publish(1);
  await s.open();
  await s.check(1);
  assert.deepEqual(s.calls, ['history.json', releases[1].version + '/app.js']);
  assert.equal(await s.p.evaluate(() => typeof window.__WPH11_APP__), 'undefined');
  await shot(s.p, 'student-official');
  s.publish(2);
  const start = s.calls.length;
  await s.foreground();
  await s.check(2);
  assert.deepEqual(s.calls.slice(start), ['history.json', releases[2].version + '/app.js']);
  assert.equal(new Set(s.feedRequests).size, 2);
  await s.finish();
  console.log(
    'PASS stale public HTML, fresh checks on return, no reload and no duplicate download',
  );
}

async function verifyChoices(browser) {
  const s = await session(browser);
  await s.open();
  await s.check(0);
  const p = s.p;
  const ready = async (screen) => {
    await p.waitForFunction(
      (v) => window.__WPH11_APP__?.screen === v && window.__WPH11_APP__.waitingSince === null,
      screen,
      { timeout: 8000 },
    );
    await refresh(p);
  };
  assert.equal(await p.locator('#tower-skip').count(), 0);
  await tap(p, '进阶');
  s.publish(1);
  await tap(p, /同题挑战/);
  await s.check(1);
  await ready('run');
  const runInfo = () =>
    p.evaluate(() => {
      const a = window.__WPH11_APP__,
        r = a.run;
      return [r.unitId, r.seedString, r.rank, r.classCode, r.stats.startedAtMs];
    });
  const saved = await runInfo();
  assert.deepEqual(saved.slice(0, 4), ['U4+U5', 'TOWER-OPEN', 'advanced', 'QA']);
  await tap(p, /前往 .* 遭遇/);
  await tap(p, /^手牌 .* · 可蓄力$/);
  await tap(p, '答题蓄力');
  const q = (await read(p)).quiz;
  const before = s.calls.length;
  s.publish(2);
  await s.foreground();
  await refresh(p);
  assert.deepEqual((await read(p)).quiz, q);
  assert.equal(s.calls.length, before);
  await s.check(1);
  await shot(p, 'student-quiz-in-progress');
  if (q.kind === 'mcq') await tap(p, '选项 A');
  else {
    await tap(p, '1');
    await tap(p, q.correctUnit);
    await tap(p, '确定');
  }
  await tap(p, '继续');
  await tap(p, '存档并返回主页');
  await s.check(2);
  await ready('home');
  assert.deepEqual(await runInfo(), saved);
  s.publish(3);
  await tap(p, /^继续 /);
  await s.check(3);
  await ready('run');
  assert.deepEqual(await runInfo(), saved);
  assert.equal((await read(p)).phase, 'battle');
  await tap(p, '存档并返回主页');
  await s.check(3);
  await tap(p, /组队挑战|双人组队/);
  await ready('lobby');
  s.publish(4);
  await tap(p, /同屏组队/);
  await s.check(4);
  await ready('team');
  await tap(p, /路线/);
  await tap(p, /^手牌 .* · 可蓄力$/);
  await tap(p, '答题蓄力');
  await tap(p, '交给队友');
  const team = await read(p);
  s.publish(5);
  await s.foreground();
  await s.check(4);
  const unchanged = await read(p);
  assert.equal(unchanged.answering, 1);
  assert.deepEqual(unchanged.quiz, team.quiz);
  assert.equal(unchanged.revision, team.revision);
  await shot(p, 'student-relay-in-progress');
  if (team.quiz.kind === 'mcq') await tap(p, '选项 A');
  else {
    await tap(p, '1');
    await tap(p, team.quiz.correctUnit);
    await tap(p, '确定');
  }
  await tap(p, '继续');
  await tap(p, '存档并返回主页');
  await s.check(5);
  await ready('home');
  await tap(p, /组队挑战|双人组队/);
  await ready('lobby');
  s.publish(6);
  await tap(p, /同屏续玩/);
  await s.check(6);
  await ready('team');
  assert.equal((await read(p)).phase, 'battle');
  await tap(p, '存档并返回主页');
  await s.check(6);
  await tap(p, '选科 物理');
  await tap(p, '单元 physics-U1');
  await tap(p, /确认选科/);
  s.publish(7);
  await tap(p, /错题本/);
  await s.check(7);
  await ready('wrong_book');
  assert.equal(await p.evaluate(() => window.__WPH11_APP__.selectedUnit), 'U1+U4+U5');
  await tap(p, /返回/);
  await s.check(7);
  s.publish(8);
  await tap(p, '每日挑战');
  await s.check(8);
  await ready('run');
  assert.equal(await p.evaluate(() => window.__WPH11_APP__.run.isDailyChallenge), true);
  await s.finish();
  console.log(
    'PASS solo, shared seed, unit, rank, quiz, lobby, relay, team resume, notebook and daily over eight releases',
  );
}

async function verifyFallback(browser) {
  const s = await session(browser);
  const p = s.p;
  await s.open('?unit=U4-U5');
  await s.check(0);
  s.publish(1);
  for (const mode of ['bad-project', 'broken-shell', 'malformed', 'corrupt', 'down']) {
    s.mode(mode);
    await s.foreground();
    await s.check(0);
    assert.equal(
      await p.evaluate(() => document.documentElement.dataset.towerCheck),
      'unavailable',
    );
    assert.equal(await p.evaluate(() => !!window.corruptExecuted), false);
  }
  s.mode('wait');
  const count = s.calls.length;
  await s.foreground();
  await tap(p, /单人爬塔/);
  await tap(p, /单人爬塔/);
  assert.equal(s.calls.length, count + 1);
  s.unblock();
  await s.check(1);
  await p.waitForFunction(() => window.__WPH11_APP__?.screen === 'run');
  assert.equal(await p.evaluate(() => window.__WPH11_APP__.profile.runsPlayed), 1);
  s.mode('ok');
  s.publish(0);
  await tap(p, '存档并返回主页');
  await s.check(1);
  assert.equal(await p.evaluate(() => document.documentElement.dataset.towerCheck), 'unavailable');
  s.mode('down');
  await s.open('?unit=U4-U5');
  await s.check(1);
  assert.equal(await p.evaluate(() => document.documentElement.dataset.gameSource), 'cache');
  assert.ok((await read(p)).zones.some((z) => z.startsWith('继续 ')));
  s.mode('ok');
  s.publish(2);
  await s.foreground();
  await s.check(2);
  await s.finish(2);
  console.log(
    'PASS malformed/blocked channel, corrupt file, rapid double-tap, recovery and downgrade protection',
  );
}

async function verifyGuard(browser) {
  const s = await session(browser);
  const p = s.p;
  await s.open('?unit=U4-U5');
  await s.check(0);
  s.publish(1);
  s.mode('wait');
  await s.foreground();
  await tap(p, '机制');
  s.unblock();
  await s.check(0);
  assert.equal((await read(p)).popup, '机制说明');
  assert.equal(await p.evaluate(() => document.documentElement.dataset.towerCheck), 'deferred');
  s.mode('ok');
  await tap(p, /返回/);
  await tap(p, /组队挑战|双人组队/);
  await s.check(1);
  await p.waitForFunction(() => window.__WPH11_APP__.screen === 'lobby');
  s.publish(2);
  await tap(p, '加入');
  await s.check(2);
  await p.locator('dialog[open]').waitFor({ timeout: 4500 });
  const count = s.calls.length;
  s.publish(3);
  await s.foreground();
  await s.check(2);
  assert.equal(s.calls.length, count);
  await p.locator('#room-cancel').tap();
  await tap(p, /返回/);
  await s.check(3);
  await s.finish();
  console.log(
    'PASS late response deferred under a rules dialog, lobby updated, active join not interrupted',
  );
}

// Start an actual v2 fight in the old installer. Promote the channel during
// the turn, then verify that only the next *new* run switches to a longer map.
async function verifyClassicMigration(browser) {
  if (!legacy) return;
  const previous = JSON.parse(readFileSync(join(legacy, 'versions/history.json'), 'utf8')).at(
    -1,
  )?.version;
  if (!['v2.3.1', 'v3.0.0', 'v4.0.0'].includes(previous)) return;
  const s = await session(browser, legacy);
  const p = s.p;
  s.mode('previous');
  await s.open('?unit=U4-U5');
  const version = () => p.evaluate(() => document.documentElement.dataset.towerVersion);
  await p.waitForFunction(
    (tag) =>
      document.documentElement.dataset.towerVersion === tag &&
      !document.querySelector('#tower-launch'),
    previous,
  );
  await tap(p, /单人爬塔/);
  await tap(p, /前往 .* 遭遇/);
  await tap(p, '结束回合');
  const snapshot = () => p.evaluate(() => JSON.stringify(window.__WPH11_APP__.run));
  const before = await snapshot();
  assert.equal(JSON.parse(before).battle.turn, 2);
  assert.equal(
    JSON.parse(before).itinerary?.length,
    previous === 'v2.3.1' ? undefined : previous === 'v4.0.0' ? 3 : 6,
  );
  const oldSave = () =>
    p.evaluate(
      (suffix) =>
        Object.entries(localStorage).find(([k]) =>
          suffix === 'v4' ? k.startsWith('ial_tower_run_v4_') : k.endsWith('_active_run_' + suffix),
        )?.[1],
      previous.slice(0, 2),
    );
  const old = await oldSave();
  assert.equal(old, before);
  await shot(p, 'classic-before');
  s.mode('ok');
  await s.foreground();
  await refresh(p);
  assert.equal(await version(), previous);
  assert.equal(await snapshot(), before);
  await tap(p, '存档并返回主页');
  await s.check(0);
  await tap(p, /^继续 /);
  assert.equal(await snapshot(), before);
  await shot(p, 'classic-resumed');
  await tap(p, '结束回合');
  assert.equal((await read(p)).turn, 3);
  await tap(p, '存档并返回主页');
  assert.equal(await oldSave(), old);
  await tap(p, '开始新局');
  await tap(p, '新开一局');
  assert.equal(JSON.parse(await snapshot()).itinerary.length, 3);
  assert.deepEqual(
    JSON.parse(await snapshot())
      .mapNodes.filter((n) => n.type === 'boss')
      .map((n) => n.floor),
    [20, 40, 60],
  );
  assert.equal(await oldSave(), old);
  await shot(p, 'new-sixty-floors');
  await s.finish();
  console.log(
    'PASS ' +
      previous +
      ' in-progress turn unchanged, exact resume, isolated old save and new 60-floor run',
  );
}

async function verifyExistingInstaller(browser) {
  if (!legacy) return;
  const deepLink = await session(browser, legacy);
  await deepLink.open('?courses=fm&players=4');
  await deepLink.check(0);
  assert.equal((await read(deepLink.p)).screen, 'lobby');
  assert.deepEqual(
    await deepLink.p.evaluate(() => {
      const app = window.__WPH11_APP__;
      return [app.teamSize, ...app.selectedCourses];
    }),
    [4, 'fm-FP1', 'fm-FP2', 'fm-FP3', 'fm-M3', 'fm-S3'],
  );
  await deepLink.finish();
  const s = await session(browser, legacy);
  await s.open('?unit=U4-U5');
  await s.check(0);
  assert.ok(s.calls.some((file) => file === baseline + '/app.js'));
  // Simulate a busy device opening the cache. The user may reload with
  // no network the moment the game allows the first action.
  await s.p.evaluate(() => {
    const originalOpen = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, ...args) {
      const req = originalOpen.call(this, name, ...args);
      if (name.startsWith('physics-tower-h5-v1:')) {
        req.addEventListener(
          'success',
          (e) => {
            e.stopImmediatePropagation();
            setTimeout(() => req.onsuccess?.call(req, e), 275);
          },
          { capture: true, once: true },
        );
      }
      return req;
    };
    const originalTransaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = originalTransaction.apply(this, args);
      if (tx.mode === 'readwrite' && this.name.startsWith('physics-tower-h5-v1:')) {
        tx.addEventListener('complete', () => {
          window.towerCacheCommitted = true;
        });
      }
      return tx;
    };
  });
  s.publish(1);
  await tap(s.p, /单人爬塔/);
  await s.check(1);
  assert.equal((await read(s.p)).phase, 'map');
  assert.equal(
    await s.p.evaluate(() => window.towerCacheCommitted),
    true,
    'cache commit must precede game start',
  );
  s.mode('down');
  await s.open('?unit=U4-U5');
  await s.check(1);
  assert.equal(await s.p.evaluate(() => document.documentElement.dataset.gameSource), 'cache');
  // A blocked IndexedDB must not strand a student on the menu.
  await s.p.evaluate(() => {
    IDBFactory.prototype.open = function () {
      return {};
    };
  });
  s.mode('ok');
  s.publish(2);
  await tap(s.p, /组队挑战|双人组队/);
  await s.check(2);
  await s.p.waitForFunction(() => window.__WPH11_APP__?.screen === 'lobby', null, {
    timeout: 3000,
  });
  await s.finish(2);
  console.log(
    'PASS existing installer, slow cache commit, offline restart and blocked cache fallback',
  );
}

(async () => {
  const browser = await launch();
  try {
    await verifyEntry(browser);
    await verifyExistingInstaller(browser);
    await verifyClassicMigration(browser);
    await verifyChoices(browser);
    await verifyFallback(browser);
    await verifyGuard(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
