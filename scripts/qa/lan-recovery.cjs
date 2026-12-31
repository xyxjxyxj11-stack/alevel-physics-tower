// Real mobile pages. Lose HTTP responses after the server has applied each
// operation, as well as a whole Wi-Fi interruption in an active four-seat run.
const { assert, launch, refresh, page, tap, shot, read, errs, base } = require('./common.cjs');
async function main() {
  const browser = await launch();
  try {
    const host = await page(
      browser,
      390,
      844,
      '',
      base + '?courses=fm-FP1&seed=FOUR-0&rank=standard&players=4',
    );
    const group = [host];
    const all = (fn) => Promise.all(group.map(fn));
    const missing = new Set(['create', 'send', 'poll']);
    await host.route('**/desk/*', async (route) => {
      const k = route.request().url().split('/').pop();
      if (!missing.has(k)) return route.continue();
      const r = await route.fetch();
      if (k === 'poll' && !(await r.json()).items?.length) return route.fulfill({ response: r });
      missing.delete(k);
      await route.abort('connectionreset');
    });
    await tap(host, '建房');
    await host.waitForFunction(() => document.querySelector('dialog output')?.value);
    const link = await host.getByLabel('邀请链接', { exact: true }).inputValue();
    assert.ok(link.startsWith(base + '#desk='));
    for (let i = 1; i < 4; i++) {
      const p = await page(browser, 375, 760, '', link);
      group.push(p);
      if (i < 3)
        await host.waitForFunction(
          (n) => document.querySelector('dialog header span')?.textContent.includes(n + ' / '),
          i + 1,
        );
    }
    const synced = async (n) => {
      await all((p) =>
        p.waitForFunction(
          (n) => {
            const a = window.__WPH11_APP__;
            return (
              a.screen === 'team' &&
              !a.team.waiting &&
              !a.team.wire?.recovering &&
              a.team.revision === n
            );
          },
          n,
          { timeout: 10000 },
        ),
      );
      await all(refresh);
      const sessions = await all((p) =>
        p.evaluate(() => JSON.stringify(window.__WPH11_APP__.team.session)),
      );
      assert(sessions.every((s) => s === sessions[0]));
    };
    await synced(0);
    assert.equal(missing.size, 0);
    const guest = group[1];
    await guest.context().setOffline(true);
    await guest.locator('#tower-net').waitFor({ timeout: 6000 });
    await tap(host, /路线/);
    await guest.waitForTimeout(3300);
    await shot(guest, 'lan-recovering');
    assert.equal((await read(guest)).disconnect, false);
    await guest.context().setOffline(false);
    await synced(1);
    await all((p) => tap(p, /^手牌 .* · 可蓄力$/));
    await all((p) => tap(p, '答题蓄力'));
    await synced(5);
    const q = await all(async (p) => (await read(p)).quiz);
    let lost = 0;
    await guest.route('**/desk/send', async (route) => {
      const accepted = await route.fetch();
      if (!lost && route.request().postDataJSON().data?.action?.type === 'answer') {
        lost++;
        return route.abort('connectionreset');
      }
      return route.fulfill({ response: accepted });
    });
    await all((p, i) => tap(p, '选项 ' + 'ABCD'[q[i].correctIndex]));
    await synced(9);
    assert.equal(lost, 1);
    assert.deepEqual(
      await host.evaluate(() => window.__WPH11_APP__.team.session.stats.map((s) => s.correct)),
      [1, 1, 1, 1],
    );
    await shot(guest, 'lan-rejoined');
    await all((p) => tap(p, '继续'));
    await synced(13);
    assert.deepEqual(errs, []);
    console.log(
      'Four seats agreed at 13 moves. 3.3s offline, lost create, poll, send and answer replies, one credit each.',
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
