const { assert, launch, page, read, tap, shot, refresh, errs, base } = require('./common.cjs');
(async () => {
  const b = await launch(),
    c = process.env.SAME ? b : await launch();
  try {
    const host = await page(
        b,
        390,
        844,
        '',
        process.env.QA_FULL ? base + '?courses=math-P3,bio-U5,econ-U4' : base + '?unit=U4-U5',
      ),
      guest = await page(c, 375, 667);
    for (const p of [host, guest]) {
      await tap(p, '研习');
      await tap(p, /组队挑战|双人组队/);
    }
    await tap(host, '建房');
    await tap(guest, '加入');
    await host.waitForFunction(() =>
      document.querySelector('#classroom output')?.value.match(/^\d{6}$/),
    );
    const code = await host.locator('#classroom output').textContent();
    const url = await host.getByLabel('邀请链接', { exact: true }).inputValue();
    assert.equal(url, new URL(host.url()).origin + '/#desk=' + code);
    await shot(host, 'desk-qr');
    await guest.locator('#classroom .entry input').fill('000000');
    await guest.getByText('房间不存在或已满').waitFor({ timeout: 2500 });
    if (process.env.QA_FULL) await guest.goto(url);
    else await guest.locator('#classroom .entry input').fill(code);
    await Promise.all(
      [host, guest].map(async (p, i) => {
        await p
          .waitForFunction(() => window.__WPH11_APP__.screen === 'team', null, { timeout: 10000 })
          .catch(async (e) => {
            console.log(
              'conn failed',
              i,
              await p
                .locator('#classroom small')
                .textContent()
                .catch(() => null),
            );
            throw e;
          });
      }),
    );
    const sync = async () => {
      await guest.waitForFunction(() => !window.__WPH11_APP__.team.waiting, null, {
        timeout: 5000,
      });
      const hs = await read(host);
      await guest.waitForFunction((rev) => window.__WPH11_APP__.team.revision === rev, hs.revision);
      await Promise.all([refresh(host), refresh(guest)]);
      const data = (p) => p.evaluate(() => JSON.stringify(window.__WPH11_APP__.team.session));
      const a = await data(host),
        g = await data(guest);
      assert.equal(a === g, true, 'Replica mismatch at ' + hs.revision);
    };
    await sync();
    assert.equal((await read(guest)).room, 1);
    assert.equal((await read(host)).room, 0);
    assert(!(await read(guest)).zones.some((z) => z.startsWith('路线')));
    if (process.env.QA_FULL)
      for (const p of [host, guest])
        assert.deepEqual(
          await p.evaluate(() => window.__WPH11_APP__.team.session.save.config.study),
          ['math-P3', 'bio-U5', 'econ-U4'],
        );
    await tap(host, /路线/);
    await sync();
    await shot(guest, 'desk-guest');
    await shot(host, 'desk-host');
    await tap(host, '存档并返回主页');
    assert.equal((await read(host)).popup, '离开联机？');
    await shot(host, 'desk-confirm');
    await tap(host, '取消');
    assert.equal((await read(host)).room, 0);
    await sync();
    await tap(guest, /送 5 盾/);
    await sync();
    await tap(host, /^手牌 .* · 可蓄力$/);
    await tap(host, '答题蓄力');
    await sync();
    const initial = await host.evaluate(() => window.__WPH11_APP__.team.clocks[0]);
    await tap(host, /交给队友/);
    await sync();
    const after = await host.evaluate(() => window.__WPH11_APP__.team.clocks[0]);
    assert.equal(after, initial);
    assert.equal((await read(host)).zones.length, 0);
    await shot(guest, 'desk-relay');
    const q = (await read(guest)).quiz;
    if (process.env.QA_FULL) assert.equal(q.course, 'math-P3');
    if (q.kind === 'mcq') await tap(guest, '选项 ' + 'ABCD'[q.correctIndex]);
    else {
      await guest.keyboard.type(String(q.numericAnswer), { delay: 25 });
      await tap(guest, q.correctUnit);
      await tap(guest, '确定');
    }
    await sync();
    await shot(host, 'desk-feedback');
    assert.equal(await host.evaluate(() => window.__WPH11_APP__.team.session.stats[1].correct), 1);
    await tap(guest, '继续');
    await sync();
    await tap(host, '我准备好了');
    await sync();
    assert.equal(await guest.evaluate(() => window.__WPH11_APP__.team.session.live.ready[0]), true);
    await tap(guest, '我准备好了');
    await sync();
    // A pass by the second player animates the counterattack on both peers.
    const moves = await Promise.all(
      [host, guest].map((p) =>
        p.evaluate(() => {
          const clip = window.__WPH11_APP__.vfx.clip;
          return clip?.incoming
            ? clip.beats.map(({ kind, enemy, lost, blocked }) => ({ kind, enemy, lost, blocked }))
            : [];
        }),
      ),
    );
    assert(moves[0].length > 0);
    assert.deepEqual(moves[0], moves[1]);
    const now = await read(host);
    console.log('ordered', now.revision, 'turn', now.turn, 'hp', now.ally, 'actor', now.active);
    assert.equal(now.turn, 2);
    if (process.env.QA_FULL) {
      await require('./replay.cjs')(host, guest);
      return;
    }
    await tap(guest, '存档并返回主页');
    await tap(guest, '存档并离开');
    assert.equal((await read(guest)).screen, 'home');
    // Normal navigation releases the seat immediately, unlike a dropped network.
    await guest.goto('about:blank');
    await guest.close();
    await host.waitForFunction(() => window.__WPH11_APP__.team.disconnected, null, {
      timeout: 11000,
    });
    await tap(host, '转为同屏');
    assert.equal((await read(host)).disconnect, false);
    await tap(host, '存档并返回主页');
    await host.reload();
    await refresh(host);
    await tap(host, /组队挑战|双人组队/);
    await tap(host, /同屏续玩/);
    assert.equal((await read(host)).revision, now.revision);
    console.log('Disconnect -> hotseat -> save -> reload -> replay verified', errs);
    assert.deepEqual(errs, []);
  } finally {
    await b.close();
    if (c !== b) await c.close();
  }
})().catch((e) => {
  console.error(e.message, e.stack.slice(0, 440));
  process.exitCode = 1;
});
