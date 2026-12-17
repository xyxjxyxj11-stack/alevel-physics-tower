const { assert, base, launch, page, tap, read, shot, refresh, errs } = require('./common.cjs');
const snapshot = (p) =>
  p.evaluate(() => {
    const app = window.__WPH11_APP__;
    return JSON.stringify([
      app.run,
      app.team.session,
      app.selectedHandCardUid,
      app.handPage,
      app.selectedEnemyUid,
    ]);
  });
const marked = (p, text) => p.evaluate((s) => window.qaText.some((t) => t.includes(s)), text);

(async () => {
  const b = await launch();
  try {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
    ]) {
      const p = await page(b, width, height, 'U1-U4-U5', base + '?unit=U1-U4-U5&seed=QA-145-0');
      const take = (name) => shot(p, 'rules-' + width + '-' + name);
      await p.evaluate(() => {
        const app = window.__WPH11_APP__;
        const ctx = app.ctx,
          print = ctx.fillText.bind(ctx),
          render = app.render.bind(app);
        window.qaText = [];
        ctx.fillText = (msg, ...args) => {
          window.qaText.push(String(msg));
          print(msg, ...args);
        };
        app.render = (t) => {
          window.qaText.length = 0;
          render(t);
        };
      });
      await take('home');
      await tap(p, '机制');
      assert.equal((await read(p)).popup, '机制说明');
      await take('momentum');
      assert(await marked(p, '动量 3'));
      await tap(p, '+');
      assert(await marked(p, '动量 4'));
      await tap(p, '衰变');
      await take('decay');
      for (const s of ['−9', '−4', '−2', '−1']) assert(await marked(p, s));
      await tap(p, '−');
      assert(await marked(p, '−8'));
      await tap(p, '蓄力');
      assert(await marked(p, '50%'));
      await take('charge');
      await tap(p, '返回');
      await tap(p, '玩法');
      await take('intro');
      await tap(p, '机制说明');
      await tap(p, '返回');
      assert.equal((await read(p)).popup, '登塔玩法');
      await tap(p, '知道了');
      await tap(p, /同题挑战/);
      await take('map');
      await tap(p, /前往 .* 遭遇/);
      const original = await snapshot(p);
      await tap(p, '机制');
      await tap(p, '动量');
      await tap(p, '+');
      await tap(p, '返回');
      assert.equal(await snapshot(p), original);
      // Local QA fixtures exercise mixed decks, stacked debuffs, paging and an upgraded card.
      await p.evaluate(() => {
        const b = window.__WPH11_APP__.run.battle;
        Object.assign(b.enemies[0].statuses, { decay: 9, turbulence: 2, stressTurns: 2 });
        Object.assign(b.playerStatuses, { momentum: 3, elasticStore: 4 });
        b.hand.push(...b.drawPile.splice(0, 2));
        Object.assign(b.hand[0], { defId: 'u5_card_exp_decay_dot', upgraded: true });
        Object.assign(b.hand[1], { defId: 'card_inertia_keep', upgraded: false });
      });
      await refresh(p);
      await take('status');
      const before = await snapshot(p);
      await tap(p, '查看动量');
      assert(await marked(p, '当前 3 层'));
      await take('current');
      await tap(p, '返回');
      await tap(p, '查看衰变');
      assert(await marked(p, '预计扣 11 血'));
      await take('tick');
      await tap(p, '+');
      await tap(p, '返回');
      await tap(p, /手牌 1\//);
      await tap(p, /手牌 2\//);
      assert.equal(await snapshot(p), before);
      await tap(p, /手牌 指数放射性侵蚀/);
      assert((await read(p)).zones.includes('答题蓄力'));
      await take('upgraded');
      const picked = await snapshot(p);
      await tap(p, '机制');
      assert(await marked(p, '预计扣 11 血'));
      await take('context');
      await tap(p, '返回');
      assert.equal(await snapshot(p), picked);
      await tap(p, '查看卡牌与状态');
      await take('details');
      await tap(p, '机制说明');
      await tap(p, '返回');
      await tap(p, '知道了');
      assert.equal(await snapshot(p), picked);
      await tap(p, /手牌 并联弹簧矩阵/);
      await take('strong');
      await tap(p, '机制');
      assert(await marked(p, '最多保留'));
      await tap(p, '返回');
      await tap(p, '答题蓄力');
      assert.equal((await read(p)).popup, undefined);
      assert.equal(await p.evaluate(() => window.__WPH11_APP__.activeQuiz.subtitle), '');
      assert.equal(await marked(p, '答错仍按基础效果'), false);
      assert(!(await read(p)).zones.includes('机制'));
      await p.close();
      console.log(
        'Reference examples, card context, status, pagination and read-only checks passed',
        width,
      );
    }
    assert.deepEqual(errs, []);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
