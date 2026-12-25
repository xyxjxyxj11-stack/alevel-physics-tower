const { launch, assert, errs, shot, refresh } = require('./common.cjs');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
(async () => {
  const b = await launch();
  try {
    const p = await b.newPage({
      viewport: { width: 375, height: 667 },
      isMobile: true,
      deviceScaleFactor: 1,
    });
    p.on('pageerror', (e) => {
      errs.push(e.message);
      console.error(e.message);
    });
    await p.goto(pathToFileURL(resolve('dist/wxgame/game.json')).href);
    await p.evaluate(() => {
      document.querySelector('head').innerHTML =
        '<meta name="viewport" content="width=device-width, initial-scale=1">';
      document.body.innerHTML = '<canvas id="c"></canvas>';
      document.body.style.margin = '0';
      const memo = new Map(),
        art = [];
      const c = document.querySelector('#c'),
        ctx = c.getContext('2d');
      const draw = ctx.fillText.bind(ctx),
        clear = ctx.setTransform.bind(ctx);
      window.texts = [];
      window.memo = memo;
      window.art = art;
      ctx.setTransform = (...args) => {
        window.texts = [];
        clear(...args);
      };
      ctx.fillText = (txt, x, y, ...rest) => {
        const v = ctx.getTransform().transformPoint({ x, y });
        window.texts.push([txt, v.x / 2, v.y / 2]);
        draw(txt, x, y, ...rest);
      };
      window.wx = {
        createCanvas: () => c,
        createImage: () => {
          const a = new Image();
          art.push(a);
          return a;
        },
        getWindowInfo: () => ({ windowWidth: 375, windowHeight: 667, pixelRatio: 2 }),
        getMenuButtonBoundingClientRect: () => ({ top: 40, bottom: 72 }),
        getStorageSync: (k) => memo.get(k),
        setStorageSync: (k, v) => memo.set(k, v),
        removeStorageSync: (k) => memo.delete(k),
        getLaunchOptionsSync: () => ({ query: { unit: 'U4-U5' } }),
        onHide: (f) => (window.hide = f),
        onShow: (f) => (window.show = f),
        onTouchStart: (f) => (window.down = f),
        onTouchEnd: (f) => (window.up = f),
        onWindowResize: (f) => (window.resizeWX = f),
      };
    });
    // Load UTF-8 source directly. WebKit guesses a legacy encoding for a raw file:// JSON page.
    await p.addScriptTag({ path: resolve('dist/wxgame/game.js') });
    await p.waitForFunction(
      () => window.art.length >= 4 && window.art.every((i) => i.naturalWidth > 0),
      null,
      { timeout: 4500 },
    );
    const touch = async (text) => {
      const list = await p.evaluate((text) => {
        const zone = window.texts.find(([s]) => s.includes(text));
        if (!zone) return window.texts.map(([s]) => s);
        const point = { clientX: zone[1], clientY: zone[2] };
        window.down({ touches: [point] });
        window.up({ changedTouches: [point] });
      }, text);
      assert.ok(!list, JSON.stringify(list));
      await refresh(p);
    };
    await shot(p, 'wx-home');
    await touch('组队挑战');
    await shot(p, 'wx-lobby');
    assert.equal(await p.evaluate(() => window.texts.some(([s]) => s === '建房')), false);
    await touch('同屏组队');
    await shot(p, 'wx-route');
    const saved = await p.evaluate(() => JSON.parse(memo.get('ial_party_save_v5')));
    assert.equal(saved.config.unitId, 'U4+U5');
    await touch('出发');
    await touch('送 5 盾');
    await p.waitForFunction(() => window.texts.some(([s]) => s === '护盾 8'), null, {
      timeout: 2200,
    });
    await shot(p, 'wx-shield');
    await touch('交给队友');
    await touch('全队结束');
    await p.waitForFunction(() => window.texts.some(([s]) => s.includes('2轮')), null, {
      timeout: 2200,
    });
    await refresh(p);
    await shot(p, 'wx-battle');
    await touch('存档并返回主页');
    await touch('组队挑战');
    await touch('同屏续玩');
    assert(await p.evaluate(() => window.texts.some(([s]) => s.includes('2轮'))));
    await p.evaluate(() => {
      hide();
      resizeWX({ windowWidth: 375, windowHeight: 812 });
      show();
    });
    await refresh(p);
    assert.equal(await p.evaluate(() => document.querySelector('#c').height), 1624);
    assert.deepEqual(errs, []);
    console.log(
      'wx game.js mock passed, local images, window safe area, touch, storage, hide, resize, resume',
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
