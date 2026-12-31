const { assert, launch, refresh, page, tap, read, shot, errs, base } = require('./common.cjs');
const online = !!process.env.QA_WEBRTC;
const system = process.env.WEBKIT ? 'webkit' : 'chromium';
const fusion = process.argv[2] === 'fusion';
const sizes = fusion ? [4] : process.env.QA_SIZE ? [Number(process.env.QA_SIZE)] : [3, 4];
const inRoom = (p) =>
  p.waitForFunction(() => window.__WPH11_APP__?.screen === 'team', null, { timeout: 32000 });
async function test(b, count) {
  const players = [];
  const prefix = (online ? 'rtc' : 'classroom') + count + '-' + system + '-';
  const capture = (p, key) => shot(p, prefix + key);
  const host = await page(
    b,
    390,
    844,
    '',
    fusion
      ? base + '?courses=physics-U1&rank=standard&seed=FUSION-201&players=4'
      : base + '?courses=fm-FP1&seed=FOUR-0&rank=standard' + (count === 3 ? '&players=3' : ''),
  );
  players.push(host);
  const all = (fn) => Promise.all(players.map(fn));
  const sync = async (expected) => {
    await all((p) =>
      p.waitForFunction(
        (n) => {
          const a = window.__WPH11_APP__.team;
          return !a.waiting && a.revision === n;
        },
        expected,
        { timeout: 5500 },
      ),
    );
    await all(refresh);
    const replicas = await all((p) =>
      p.evaluate(() => JSON.stringify(window.__WPH11_APP__.team.session)),
    );
    assert(
      replicas.every((x) => x === replicas[0]),
      'replicas diverged',
    );
  };
  try {
    if (count === 3 || fusion) assert.equal((await read(host)).screen, 'lobby');
    else {
      await capture(host, 'home');
      await tap(host, /组队挑战/);
      await tap(host, count + ' 人');
    }
    await capture(host, 'lobby');
    await tap(host, '建房');
    await host.waitForFunction(
      () => document.querySelector('dialog output')?.value.match(/^\d{6}$/),
      null,
      { timeout: 18000 },
    );
    const link = await host.getByLabel('邀请链接', { exact: true }).inputValue();
    const code = link.slice(-6);
    assert(link.endsWith((online ? '#duo=' : '#desk=') + code));
    for (let i = 1; i < count; i++) {
      const p = await page(b, i === 1 ? 320 : 375, i === 1 ? 568 : 740, '', i % 2 ? link : base);
      players.push(p);
      if (i % 2 === 0) {
        await tap(p, /组队挑战/);
        await tap(p, '加入');
        await p.locator('dialog .entry input').fill(code);
      }
      if (i < count - 1) {
        await host.waitForFunction(
          (n) => document.querySelector('dialog header span')?.textContent.includes(n + ' / '),
          i + 1,
          { timeout: 26000 },
        );
        assert(await host.locator('dialog output').isVisible());
        assert.equal((await read(host)).screen, 'lobby');
        if (i === count - 2) await capture(host, 'invite');
      }
    }
    await all(inRoom);
    await sync(0);
    assert.deepEqual(
      await all(async (p) => (await read(p)).room),
      players.map((_, i) => i),
    );
    if (!online && count === 4) {
      const extra = await host.evaluate(async (code) => {
        const res = await fetch('./desk/join', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        return res.status;
      }, code);
      assert.equal(extra, 404);
    }
    if (fusion) {
      await require('./fusion.cjs')(players, sync, capture);
      return;
    }
    await capture(host, 'route');
    await tap(host, /路线/);
    await sync(1);
    const get = (p) => p.evaluate(() => window.__WPH11_APP__.team.session.save.config);
    for (const p of players)
      assert.deepEqual(await get(p), {
        size: count,
        ...(count === 4 ? { fusion: true } : {}),
        study: ['fm-FP1'],
        rank: 'standard',
        unitId: 'U1+U4+U5',
        seed: 'FOUR-0',
        simultaneous: true,
      });
    await capture(players[1], 'small-battle');
    await capture(host, 'battle');
    await all((p) => tap(p, /^手牌 .* · 可蓄力$/));
    await all((p) => tap(p, '答题蓄力'));
    await sync(1 + count);
    const questions = await all(async (p) => (await read(p)).quiz);
    assert.equal(new Set(questions.map((q) => q.id)).size, count);
    assert(questions.every((q) => q.course === 'fm-FP1'));
    await tap(players[1], '中文');
    await capture(host, 'quiz-en');
    await capture(players[1], 'quiz-zh');
    await all((p, i) => tap(p, '选项 ' + 'ABCD'[questions[i].correctIndex]));
    await sync(1 + 2 * count);
    assert.deepEqual(
      await host.evaluate(() => window.__WPH11_APP__.team.session.stats.map((s) => s.correct)),
      players.map(() => 1),
    );
    await capture(players[1], 'feedback');
    await all((p) => tap(p, '继续'));
    await sync(1 + 3 * count);
    assert.equal((await read(host)).phase, 'battle');
    await Promise.all(players.slice(1).map((p) => tap(p, '我准备好了')));
    await sync(4 * count);
    assert.equal((await read(host)).turn, 1);
    await capture(host, 'ready');
    await tap(players[1], '取消准备');
    await sync(4 * count + 1);
    await Promise.all([players[1], host].map((p) => tap(p, '我准备好了')));
    await sync(4 * count + 3);
    for (const p of players) assert.equal((await read(p)).turn, 2);
    await capture(host, 'round-two');
    console.log(
      prefix,
      'joined by link and code, overlapping answers, feedback, cancel, one enemy round, synchronized',
      4 * count + 3,
    );
    if (process.env.QA_PARTY_FULL && count === 4) {
      await require('./replay.cjs')(...players);
      return;
    }
    if (!online && count === 4) {
      // Deliberately break the connection and return in reverse order.
      // Each guest should still see their original hand on their own device.
      const original = await host.evaluate(() => JSON.stringify(window.__WPH11_APP__.team.session));
      await players[3].goto('about:blank');
      await host.waitForFunction(() => window.__WPH11_APP__.team.disconnected, null, {
        timeout: 15000,
      });
      await tap(host, '重新邀请');
      await host.waitForFunction(() =>
        document.querySelector('dialog output')?.value.match(/^\d{6}$/),
      );
      const fresh = (await host.getByLabel('邀请链接', { exact: true }).inputValue()).slice(-6);
      for (const i of [3, 2, 1]) {
        const p = players[i];
        if (i === 3) {
          await p.goto(base + '?return=3#desk=' + fresh);
          await tap(p, '加入房间');
        } else {
          await tap(p, '重新加入');
          await p.locator('dialog .entry input').fill(fresh);
        }
        if (i > 1)
          await host.waitForFunction(
            (n) => document.querySelector('dialog header span')?.textContent.includes(n + ' / '),
            5 - i,
          );
      }
      await all(inRoom);
      await sync(4 * count + 3);
      assert.deepEqual(await all(async (p) => (await read(p)).room), [0, 1, 2, 3]);
      assert.equal(
        await host.evaluate(() => JSON.stringify(window.__WPH11_APP__.team.session)),
        original,
      );
      await capture(players[3], 'rejoined');
      console.log(
        prefix,
        'restored room in reverse order with seats, full history and hands intact',
      );
    }
    // Abrupt termination bypasses pagehide. Allow one transport grace period.
    await players.at(-1).close();
    await host.waitForFunction(() => window.__WPH11_APP__.team.disconnected, null, {
      timeout: online ? 15000 : 46000,
    });
    await tap(host, '转为同屏');
    await tap(host, '存档并返回主页');
    await host.reload();
    await refresh(host);
    if ((await read(host)).screen !== 'lobby') await tap(host, /组队挑战/);
    await capture(host, 'save');
    await tap(host, /同屏续玩/);
    // A new four-player run records the switch to one screen so its
    // answers can never be replayed as four independent online streaks.
    assert.equal((await read(host)).revision, 4 * count + 3 + Number(count === 4));
    if (count === 4)
      assert.deepEqual(
        await host.evaluate(() => {
          const t = window.__WPH11_APP__.team.session;
          return [t.save.moves.at(-1).action.type, !!t.fusion];
        }),
        ['offline', false],
      );
    assert.equal((await get(host)).size, count);
    assert.deepEqual(errs, []);
  } catch (e) {
    for (const [i, p] of players.entries())
      if (!p.isClosed()) {
        const s = await read(p).catch(() => ({}));
        console.error(
          i,
          s.screen,
          s.phase,
          s.revision,
          s.quiz?.id,
          s.zones?.slice(-8),
          await p.locator('dialog small').allTextContents(),
        );
        await capture(p, 'failure-' + i);
      }
    throw e;
  } finally {
    await all((p) => p.close());
  }
}
(async () => {
  const b = await launch();
  try {
    for (const count of sizes) await test(b, count);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
