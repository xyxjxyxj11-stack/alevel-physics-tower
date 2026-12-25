const { assert, launch, refresh, page, tap, shot, read, errs, base } = require('./common.cjs');
const { engineIds } = require('../../src/core/expansion.ts');
const { getCatalogForUnit } = require('../../src/core/catalog.ts');

const state = (p) =>
  p.evaluate(() => {
    const a = window.__WPH11_APP__;
    const b = a.run?.battle,
      c = b?.circuit;
    return {
      practice: !!a.run?.practice,
      hand: b?.hand.map((v) => v.defId),
      shuffles: c?.shuffles,
      burn: c?.exhausts,
      turn: b?.turn,
      energy: b?.energy,
      gain: c?.energyGained,
      plays: b?.playsThisTurn,
      over: !!b?.victory,
      chain: a.run?.stats.bestChain,
      saved: JSON.stringify(
        Object.entries(localStorage)
          .filter(([k]) =>
            /active_run|ial_tower_run_v[45]|leaderboard|wrong|profile|duo_save|party_save/.test(k),
          )
          .sort(),
      ),
    };
  });
async function practice(b, unit, width, height) {
  const p = await page(b, width, height, unit, base + '?unit=' + unit + '&lab=loop');
  await p.waitForFunction(() => window.__WPH11_APP__.run?.practice);
  const [attack, guard, trim] = engineIds(unit);
  const cards = getCatalogForUnit(unit).cards;
  const initial = await state(p);
  const prefix = 'cycle-' + unit;
  assert.deepEqual(initial.hand.slice(0, 3), [trim, attack, guard]);
  await shot(p, prefix + '-start');
  let n = 0;
  while (n < 55) {
    const before = await state(p);
    if (before.over) break;
    const id = n === 0 ? trim : n % 2 ? attack : guard;
    const name = cards.find((c) => c.id === id).name;
    assert(before.hand.includes(id), name + ' must be in hand');
    await tap(p, new RegExp('^手牌 ' + name + ' · '));
    if (n === 0) await shot(p, prefix + '-detail');
    await tap(p, '直接打出');
    const after = await state(p);
    n++;
    assert.equal(after.turn, 1);
    assert.equal(after.plays, n);
    assert.equal(after.burn, 2);
    assert.equal(after.shuffles, n - 1);
    assert.equal(after.energy, initial.energy + 1 + Math.floor(n / 3));
    assert.equal(after.gain, 2 + after.shuffles + Math.floor(n / 3));
    if (n === 6) await shot(p, prefix + '-chain');
  }
  const result = await state(p);
  assert(result.over && n >= 10);
  await p.waitForFunction(() => window.__WPH11_APP__.popup?.title === '练习完成');
  await refresh(p);
  await shot(p, prefix + '-victory');
  await tap(p, '再练一次');
  assert.equal((await state(p)).plays, 0);
  await tap(p, '退出练习');
  assert.equal((await read(p)).screen, 'home');
  assert.equal((await state(p)).saved, initial.saved);
  console.log(
    unit,
    'defeated target in turn 1, cards',
    n,
    'energy returned',
    result.gain,
    'remaining',
    result.energy,
  );
  await p.close();
}
async function tour(b) {
  const p = await page(b, 375, 667, 'U1-U4-U5');
  await shot(p, 'expedition-home');
  await tap(p, /单人爬塔/);
  await shot(p, 'expedition-map');
  const itinerary = await p.evaluate(() => window.__WPH11_APP__.run.itinerary);
  assert.equal(itinerary.length, 3);
  await tap(p, '首领图鉴');
  for (let i = 0; i < 3; i++) {
    assert.equal((await read(p)).popup, '首领图鉴');
    await shot(p, 'book-' + (i + 1));
    if (i !== 2) await tap(p, /下一关/);
  }
  assert.deepEqual(await p.evaluate(() => window.__WPH11_APP__.run.itinerary), itinerary);
  await tap(p, /返回/);
  await tap(p, /^遗物 /);
  await shot(p, 'expedition-inventory');
  await tap(p, /返回/);
  await tap(p, /^前往 .* 遭遇/);
  await tap(p, '结束回合');
  const live = await state(p);
  await tap(p, '存档并返回主页');
  await tap(p, '回能练习');
  await tap(p, /^手牌 抛载加速/);
  await tap(p, '直接打出');
  await tap(p, '退出练习');
  assert.deepEqual(await state(p), live);
  await tap(p, /^继续/);
  assert.deepEqual(await state(p), live);
  await shot(p, 'expedition-resume');
  await p.close();
  console.log('3 acts / 60 floors, inventory, practice exit and exact resume passed');
}
(async () => {
  const b = await launch();
  try {
    await tour(b);
    await practice(b, 'U1', 320, 568);
    await practice(b, 'U4', 393, 852);
    await practice(b, 'U5', 375, 667);
    assert.deepEqual(errs, []);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
