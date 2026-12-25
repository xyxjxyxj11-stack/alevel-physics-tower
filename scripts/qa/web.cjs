const { launch, page, tap, read, shot, assert, errs, refresh, base } = require('./common.cjs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
(async () => {
  const b = await launch();
  try {
    const system = process.env.WEBKIT ? 'webkit' : 'chromium';
    for (const [name, w, h] of [
      ['se', 320, 568],
      ['iphone', 393, 852],
      ['pad', 820, 1180],
      ['wide', 1366, 768],
      ['offline', 375, 667],
    ]) {
      const url =
        name === 'offline'
          ? pathToFileURL(path.resolve('dist/星轨全科塔-单文件版.html')).href
          : base + '?unit=U4-U5';
      const p = await page(b, w, h, 'U4-U5', url);
      const take = (n) => shot(p, system + '-' + name + '-' + n);
      await take('home');
      await tap(p, '设置');
      await take('settings');
      await tap(p, /返回/);
      await tap(p, /单人爬塔/);
      await tap(p, /前往 .* 遭遇/);
      await tap(p, /^手牌 .* · 可蓄力$/);
      await tap(p, '直接打出');
      await tap(p, '结束回合');
      assert.equal((await read(p)).turn, 2);
      const snapshot = () => p.evaluate(() => JSON.stringify(window.__WPH11_APP__.run));
      const saved = await snapshot();
      await take('solo');
      if (name === 'se') {
        await p.evaluate(() => {
          window.restoreSave = Storage.prototype.setItem;
          Storage.prototype.setItem = () => {
            throw new DOMException('full', 'QuotaExceededError');
          };
        });
        await tap(p, '存档并返回主页');
        assert.equal((await read(p)).popup, '存档失败');
        await take('save-error');
        await tap(p, '留在本局');
        assert.equal((await read(p)).screen, 'run');
        assert.equal(await snapshot(), saved);
        await p.evaluate(() => {
          Storage.prototype.setItem = window.restoreSave;
        });
      }
      await tap(p, '存档并返回主页');
      assert.equal((await read(p)).screen, 'home');
      await p.reload();
      await refresh(p);
      await tap(p, /^继续 /);
      assert.equal((await read(p)).phase, 'battle');
      assert.equal(await snapshot(), saved, 'Resume must preserve the full battle state');
      await take('solo-resumed');
      await tap(p, '存档并返回主页');
      await tap(p, /组队挑战|双人组队/);
      await tap(p, /同屏组队/);
      await tap(p, /路线/);
      await tap(p, /^手牌 .* · 可蓄力$/);
      await take('arena');
      await tap(p, '答题蓄力');
      await take('quiz');
      await tap(p, /交给队友/);
      assert.equal((await read(p)).answering, 1);
      await p.reload();
      await refresh(p);
      await tap(p, /组队挑战|双人组队/);
      // A touch confirming a saved-game replacement must not activate
      // the Cancel button on the newly mounted dialog in the same gesture.
      await tap(p, '加入');
      await tap(p, '新开队伍');
      await refresh(p);
      const room = p.locator('dialog[open]');
      assert.equal(await room.count(), 1, 'Join must stay open after touch confirmation');
      await room.locator('#room-cancel, #leaveDesk').tap();
      await refresh(p);
      assert.equal(await room.count(), 0);
      await tap(p, /同屏续玩/);
      assert.equal((await read(p)).answering, 1);
      await take('resume');
      console.log(system, name, w, h, 'save, reload, resume, touch relay ok');
      await p.close();
    }
    assert.deepEqual(errs, []);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
