const { chromium } = require('playwright'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  { join } = require('node:path'),
  { pathToFileURL } = require('node:url');
if (!process.argv[2]) throw Error('请提供试牌室单文件 HTML 的路径');
const url = pathToFileURL(process.argv[2]).href,
  dir = process.env.QA_OUTPUT || fs.mkdtempSync(join(require('node:os').tmpdir(), 'card-lab-'));
fs.mkdirSync(dir, { recursive: true });
console.log('QA output', dir);
const report = [],
  errors = [],
  requests = [];
const buttons = [
  'u4_card_cap_discharge',
  'card_impulse_strike',
  'mx_trim',
  'card_elastic_limit_break',
];
const cond = async (p, name) => {
  p.setDefaultTimeout(5000);
  p.on('pageerror', (e) => errors.push(name + ' ' + e.message));
  p.on('request', (r) => {
    if (/^(http|ws)/.test(r.url())) requests.push(r.url());
  });
};
(async () => {
  const b = await chromium.launch({ headless: true });
  try {
    for (const [w, h, red] of [
      [1370, 860, false],
      [390, 844, false],
      [320, 568, true],
      [844, 390, false],
      [768, 1024, false],
    ]) {
      const p = await b.newPage({
        viewport: { width: w, height: h },
        hasTouch: true,
        isMobile: w < 900,
        deviceScaleFactor: 1,
        reducedMotion: red ? 'reduce' : 'no-preference',
      });
      await cond(p, w);
      const shot = (label) =>
        p.screenshot({ path: join(dir, w + '-' + label + '.png'), fullPage: true });
      await p.goto(url);
      await p.waitForTimeout(180);
      console.log('loaded', w, await p.locator('#count').textContent(), errors.slice(-1));
      await shot('idle');
      assert.equal(await p.locator('.row').count(), 132);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), w);
      const tap = async (selector) => p.locator(selector).tap();
      for (const [i, id] of buttons.entries()) {
        await tap('[data-card="' + id + '"]');
        await p.waitForFunction((n) => document.querySelector('#stage').dataset.cast === n, id);
        await p.waitForTimeout([176, 132, 112, 220][i]);
        await shot('cast' + i);
        const state = await p.locator('#stage').evaluate((c) => ({ ...c.dataset }));
        if (i === 2) assert.equal(state.exhaust, '2');
        if (i === 0) assert.equal(state.effect, 'arc');
        if (i === 3) assert.equal(state.effect, 'blade');
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), w);
      }
      await tap('#upgrade');
      await tap('#power');
      await tap('#speed');
      await tap('#sound');
      await tap('#cast');
      await p.locator('#find').fill('抛载');
      assert.equal(await p.locator('.row').count(), 1);
      await tap('.row');
      await shot('filter');
      assert.equal(await p.locator('#stage').getAttribute('data-exhaust'), '3');
      await p.locator('#find').fill('不存在此牌');
      await p.locator('#empty').waitFor();
      await tap('#clear');
      await p.locator('#unit').selectOption({ label: 'U4' });
      assert.equal(await p.locator('.row').count(), 42);
      await p.locator('#style').selectOption('arc');
      assert((await p.locator('.row').count()) > 0);
      await tap('#prev');
      await tap('#next');
      await tap('#direct');
      await tap('#base');
      await tap('#clear');
      assert.equal(await p.locator('.row').count(), 132);
      assert.equal(await p.evaluate(() => localStorage.length), 0);
      report.push({ w, h, red, casts: 4, filter: true });
      console.log('dimensions passed', w);
      await p.close();
    }
    if (process.env.QUICK !== '1') {
      for (const motion of ['no-preference', 'reduce']) {
        const p = await b.newPage({
          viewport: { width: 390, height: 844 },
          deviceScaleFactor: 1,
          reducedMotion: motion,
        });
        await cond(p, motion);
        await p.addInitScript(() => {
          let last = 0;
          window.queue = new Map();
          window.requestAnimationFrame = (cb) => {
            window.queue.set(++last, cb);
            return last;
          };
          window.cancelAnimationFrame = (i) => window.queue.delete(i);
        });
        await p.goto(url);
        // Advance visible frames on a fixed timer only in the catalog pass.
        // The five touch flows above use the browser clock and audio graph.
        const v = await p.evaluate(() => {
          const get = (id) => document.getElementById(id);
          get('sound').click();
          const r = {
            cases: 0,
            ticks: 0,
            styles: {},
            burns: 0,
            notCleared: 0,
            wrong: [],
            rows: [],
          };
          const c = get('stage');
          for (const lv of ['base', 'upgrade'])
            for (const m of ['direct', 'power']) {
              get(lv).click();
              get(m).click();
              for (const b of document.querySelectorAll('.row')) {
                const id = b.dataset.id,
                  n = Number(c.dataset.seq) || 0;
                b.click();
                const started = c.dataset.playing === 'yes';
                const now = performance.now();
                let i = 0;
                while (window.queue.size && i < 60) {
                  const list = Array.from(window.queue.values());
                  window.queue.clear();
                  for (const cb of list) cb(now + (i + 1) * 49);
                  i++;
                }
                r.cases++;
                r.ticks += i;
                if (
                  c.dataset.cast !== id ||
                  Number(c.dataset.seq) !== n + 1 ||
                  !started ||
                  i < 5 ||
                  !c.dataset.effect ||
                  get('stats').textContent.includes('undefined')
                )
                  r.wrong.push([id, lv, m, c.dataset.cast, started, i]);
                if (window.queue.size || c.dataset.playing !== 'no') r.notCleared++;
                r.styles[c.dataset.effect] = (r.styles[c.dataset.effect] || 0) + 1;
                r.burns += Number(c.dataset.exhaust);
                r.rows.push([id, lv, m, c.dataset.effect, c.dataset.exhaust, i]);
              }
            }
          return r;
        });
        console.log('all cards', motion, JSON.stringify({ ...v, rows: undefined }).slice(0, 350));
        report.push({ motion, ...v });
        assert.equal(v.cases, 528);
        assert.equal(Object.keys(v.styles).length, 8);
        assert.equal(v.notCleared, 0);
        assert.equal(v.wrong.length, 0);
        assert.equal(v.burns, 138);
        await p.close();
      }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  } finally {
    await b.close();
    fs.writeFileSync(
      join(dir, process.env.QUICK === '1' ? 'layout.json' : 'exhaustive.json'),
      JSON.stringify({ report, errors, requests }, null, 2),
    );
  }
})().catch((e) => {
  console.error(e.stack?.slice(0, 650));
  process.exitCode = 1;
});
