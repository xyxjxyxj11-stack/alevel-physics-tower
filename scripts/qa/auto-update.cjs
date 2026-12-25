// Run against the extracted, independently hosted update package, never the live site.
// node scripts/qa/auto-update.cjs <directory>
const { assert, launch, refresh, tap } = require('./common.cjs');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { join, resolve } = require('node:path');

if (!process.argv[2]) throw Error('请指定解压后的网页自动更新包目录');
const root = resolve(process.argv[2]);
const remote = 'https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/';
const history = JSON.parse(readFileSync(join(root, 'versions/history.json'), 'utf8'));
const baseline = history.at(-1).version;
const body = readFileSync(join(root, 'app.js'));
const shell = readFileSync(join(root, 'versions', baseline, 'index.html'), 'utf8');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(body), history.at(-1).sha256['app.js']);

function release(increment) {
  const version = baseline.replace(/\d+$/, (digits) => String(Number(digits) + increment));
  const js = Buffer.concat([
    Buffer.from(`window.UPDATED='${version}';\n`),
    Buffer.from(body.toString('utf8').replaceAll(baseline.slice(1), version.slice(1))),
  ]);
  const html = shell.replace('app.js?v=' + baseline.slice(1), 'app.js?v=' + version.slice(1));
  const row = { version, sha256: { 'app.js': sha(js), 'index.html': sha(html) } };
  return { version, row, js, html };
}
const good = release(1);
const bad = release(2);
const damaged = Buffer.concat([Buffer.from('window.DAMAGED=true;\n'), bad.js]);

// Expose only static files at a nested path, with a separate origin for the simulated feed.
const server = createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://127.0.0.1');
  const path = pathname.slice('/physics/'.length) + (pathname.endsWith('/') ? 'index.html' : '');
  const mime = { html: 'text/html', js: 'text/javascript', json: 'application/json' }[
    path.split('.').pop()
  ];
  if (!pathname.startsWith('/physics/') || !mime || !/^[a-z0-9][a-z0-9./_-]*$/i.test(path))
    return res.writeHead(404).end();
  try {
    const bytes = readFileSync(join(root, path));
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' }).end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});

async function test(browser, host) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  const calls = [];
  let mode = 'same';
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const request = route.request();
    const url = request.url().split('?')[0];
    if (url.startsWith(host) && mode === 'strict' && request.resourceType() === 'document') {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: readFileSync(join(root, 'index.html')),
        headers: { 'Content-Security-Policy': "script-src 'self'" },
      });
    }
    if (url.startsWith(host) || url.startsWith('blob:' + new URL(host).origin + '/'))
      return route.continue();
    if (!url.startsWith(remote)) {
      errors.push('Unexpected request ' + url.slice(0, 100));
      return route.abort();
    }
    const file = url.slice(remote.length);
    calls.push(file);
    if (request.headers().referer || request.headers().cookie)
      errors.push('Unexpected referrer or credentials');
    if (mode === 'offline') return route.abort('internetdisconnected');
    const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
    const reply = (contentType, body) => route.fulfill({ status: 200, headers, contentType, body });
    if (file === 'history.json') {
      const rows = mode === 'same' || mode === 'check' ? [...history] : [...history, good.row];
      if (mode === 'wrong-shell')
        rows[rows.length - 1] = {
          ...good.row,
          sha256: { ...good.row.sha256, 'index.html': 'b'.repeat(64) },
        };
      if (mode === 'traversal') rows.push({ ...bad.row, version: 'v9.0.0/../../other' });
      if (mode === 'duplicate') rows.push(good.row);
      if (mode === 'wrong-project')
        rows[history.length - 1] = {
          ...history.at(-1),
          sha256: { ...history.at(-1).sha256, 'app.js': 'a'.repeat(64) },
        };
      if (mode === 'damaged') rows.push(bad.row);
      return reply('application/json', JSON.stringify(rows));
    }
    if (mode === 'check' && file === baseline + '/app.js')
      return reply('application/javascript', body);
    for (const r of [good, bad]) {
      if (file === r.version + '/index.html') return reply('text/html', r.html);
      if (file === r.version + '/app.js')
        return reply('application/javascript', r === good ? good.js : damaged);
    }
    return route.fulfill({ status: 404, headers, body: '' });
  });

  async function open(scenario, expected) {
    calls.length = 0;
    mode = scenario;
    const response = await page.goto(host + '?unit=U4-U5');
    assert.equal(response.status(), 200);
    await page.waitForFunction(
      () => window.__WPH11_APP__?.hitZones.length && !document.getElementById('tower-launch'),
      null,
      { timeout: 16500 },
    );
    await refresh(page);
    const state = await page.evaluate(() => ({
      marker: window.UPDATED || 'local',
      damaged: !!window.DAMAGED,
      actions: window.__WPH11_APP__.hitZones.map((z) => z.label),
      search: location.search,
    }));
    assert.equal(state.damaged, false, 'An invalid bundle executed');
    assert.equal(state.marker, expected, scenario + ' ' + calls.join(', '));
    assert.equal(state.search, '?unit=U4-U5');
    assert.ok(state.actions.some((a) => /组队挑战|双人组队/.test(a)));
    assert.ok(calls.includes('history.json'), 'Expected a manifest check on each new visit');
    assert.deepEqual(errors, []);
    console.log('auto-update', scenario, state.marker, calls.join(' '));
  }

  mode = 'check';
  await page.goto(host + '?update=check');
  await page.waitForFunction(
    () => document.querySelector('#tower-status')?.textContent.includes('自动更新验证通过'),
    null,
    { timeout: 7000 },
  );
  assert.ok(calls.includes(baseline + '/app.js'));
  assert.match(await page.title(), /星轨全科塔/);
  assert.match(await page.locator('.tower-caption').innerText(), /七科.*38 单元/);
  assert.equal(await page.locator('#tower-launch').getAttribute('data-entry'), '1.1.2');
  await page.locator('#tower-skip').tap();
  await page.waitForFunction(() => !document.getElementById('tower-launch'));
  for (const mode of ['traversal', 'wrong-shell', 'duplicate', 'wrong-project']) {
    await open(mode, 'local');
    assert.deepEqual(calls, ['history.json']);
  }
  await open('offline', 'local');
  await open('same', 'local');
  assert.ok(!calls.some((c) => c.endsWith('/app.js')), 'Same version should use the local bundle');
  await open('strict', 'local');
  assert.equal(
    await page.evaluate(() => document.documentElement.dataset.updateStatus),
    '新版启动受限，已回退',
  );
  await open('damaged', 'local');
  assert.ok(calls.includes(bad.version + '/app.js'));
  await open('good', good.version);
  assert.ok(calls.includes(good.version + '/app.js'));
  await tap(page, /组队挑战|双人组队/);
  await page.evaluate(() => localStorage.setItem('qa-existing-progress', 'same-origin'));
  await open('good', good.version);
  assert.deepEqual(calls, ['history.json'], 'Should reuse verified code');
  await open('same', good.version);
  assert.deepEqual(calls, ['history.json'], 'Stale feed must not downgrade');
  await open('offline', good.version);
  await open('damaged', good.version);
  assert.ok(calls.includes(bad.version + '/app.js'));
  assert.equal(
    await page.evaluate(() => localStorage.getItem('qa-existing-progress')),
    'same-origin',
  );

  calls.length = 0;
  mode = 'good';
  for (const version of ['v0.1.0', baseline]) {
    const response = await page.goto(host + 'versions/' + version + '/');
    assert.equal(response.status(), 200);
    await page.waitForFunction(() => window.__WPH11_APP__?.hitZones.length, null, {
      timeout: 6000,
    });
    assert.match(await page.title(), version === 'v0.1.0' ? /实验手稿/ : /星轨(物理|全科)塔/);
    assert.equal(await page.evaluate(() => Boolean(window.UPDATED)), false);
  }
  assert.deepEqual(calls, [], 'Archived versions must remain pinned');
  assert.deepEqual(errors, []);
  console.log(
    'auto-update PASS',
    baseline,
    good.version,
    'damaged update rejected, archives pinned',
  );
}
(async () => {
  const browser = await launch();
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    await test(browser, 'http://127.0.0.1:' + server.address().port + '/physics/');
  } finally {
    server.close();
    server.closeAllConnections();
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
