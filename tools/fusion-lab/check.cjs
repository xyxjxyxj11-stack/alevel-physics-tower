// node tools/fusion-lab/check.cjs path/to/preview.html [output folder]
const { chromium } = require('playwright');
const fs = require('node:fs'),
  p = require('node:path'),
  assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const local = process.argv[2],
  folder = process.argv[3];
if (!local) throw Error('需要试演文件');
const online = /^https:\/\//.test(local);
const url = online ? local : pathToFileURL(p.resolve(local)).href;
if (folder) fs.mkdirSync(folder, { recursive: true });
const strikes = [390, 350, 410, 480];
async function check(browser, width, height, reduced, all) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  const errors = [],
    requests = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (!r.url().startsWith('data:') && !r.url().startsWith(url))
      requests.push(r.url().slice(0, 100));
  });
  const click = (selector) => page.locator(selector).tap();
  const snap = async (name) => {
    if (folder)
      await page.screenshot({ fullPage: true, path: p.join(folder, width + '-' + name + '.png') });
  };
  const dataset = () => page.locator('#demo').evaluate((el) => ({ ...el.dataset }));
  const hp = async (n) => assert.equal(+(await dataset()).hp, n);
  const stop = () =>
    page.waitForFunction(() => document.getElementById('demo').dataset.playing === 'no', null, {
      timeout: 12000,
    });
  try {
    await page.goto(url + '#spear');
    await stop();
    await hp(120);
    assert.equal((await dataset()).seat, '3');
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          !('__WPH11_APP__' in window) &&
          Array.from(document.querySelectorAll('button')).every(
            (e) => e.scrollWidth <= e.clientWidth + 1,
          ),
      ),
    );
    await snap('fire');
    await click('#sound');
    assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'false');
    await click('#sound');
    await click('button[data-speed="0.5"],[data-speed=".5"]');
    await stop();
    await hp(120);
    await click('button[data-speed="1"]');
    const powers = all ? [6, 12] : [6];
    for (const power of powers) {
      await click('button[data-power="' + power + '"]');
      const d = 9 * power * 1.5;
      for (let i = 0; i < 4; i++) {
        await click('button[data-seat="' + i + '"]');
        await click('button[data-phase="0"]');
        await hp(768 - i * d);
        assert.equal((await dataset()).playing, 'no');
        await click('button[data-phase="1"]');
        await hp(768 - i * d);
        await click('button[data-phase="2"]');
        await hp(768 - (i + 1) * d);
        assert.equal(await page.locator('#strike').innerText(), '−' + d);
        assert.equal((await dataset()).seat, String(i));
        if (!reduced)
          assert.equal(await page.locator('#time').innerText(), strikes[i] + 38 + ' ms');
        await snap(power + 'x-' + i);
        await click('button[data-phase="3"]');
        await hp(768 - (i + 1) * d);
      }
      await page.locator('#scrub').focus();
      await page.keyboard.press('Home');
      await hp(768 - 3 * d);
      await page.keyboard.press('End');
      await hp(768 - 4 * d);
      await page.evaluate(() => {
        window.seen = [];
        new MutationObserver(() => {
          const { hp } = document.getElementById('demo').dataset;
          if (window.seen.at(-1) !== hp) window.seen.push(hp);
        }).observe(document.getElementById('demo'), {
          attributes: true,
          attributeFilter: ['data-hp'],
        });
      });
      await click('#all');
      await stop();
      assert.deepEqual(
        await page.evaluate(() => window.seen),
        [0, 1, 2, 3, 4].map((n) => String(768 - n * d)),
      );
      await hp(768 - 4 * d);
      await snap(power + 'x-result');
    }
    if (all) {
      await click('#all');
      await click('#all');
      assert.equal((await dataset()).playing, 'no');
      await page.keyboard.press('Digit2');
      await stop();
      assert.equal((await dataset()).seat, '1');
      await page.emulateMedia({ reducedMotion: reduced ? 'no-preference' : 'reduce' });
      await page.waitForTimeout(130);
      await click('#replay');
      await stop();
      await hp(444);
    }
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log('OK', width, height, reduced ? 'reduced' : 'full', 'touch, scrub, replay', powers);
  } finally {
    if (errors.length) console.error(errors);
    await page.close();
  }
}
(async () => {
  const b = await chromium.launch();
  try {
    for (const a of [
      [390, 844, false, true],
      [1280, 800, false, true],
      [320, 568, true, true],
      [844, 390, false, false],
      [568, 320, false, false],
    ])
      await check(b, ...a);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
