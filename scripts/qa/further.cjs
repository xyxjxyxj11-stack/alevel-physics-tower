const { assert, launch, refresh, read, page, tap, shot, errs, base } = require('./common.cjs');
const units = ['FP1', 'FP2', 'FP3', 'M3', 'S3'].map((name) => 'fm-' + name);
const selected = (p) => p.evaluate(() => window.__WPH11_APP__.selectedCourses);
const snap = (p, name) => shot(p, 'further-' + name);

async function course(b, id) {
  const p = await page(b, 320, 568, '', base + '?courses=' + id + '&seed=FIRST-0&rank=study');
  try {
    assert.deepEqual(await selected(p), [id]);
    await tap(p, /同题挑战/);
    await tap(p, /^前往 .* 遭遇/);
    await tap(p, /^手牌 .* · 可蓄力$/);
    await tap(p, '答题蓄力');
    const q = (await read(p)).quiz;
    assert(q.english && q.prompt && q.explanation && q.id.startsWith('further-'));
    assert.equal(q.course, id);
    await snap(p, id + '-en');
    await tap(p, '中文');
    await snap(p, id + '-zh');
    assert.deepEqual((await read(p)).quiz, q);
    await tap(p, '选项 ' + 'ABCD'[(q.correctIndex + 1) % 4]);
    await snap(p, id + '-explanation');
    await tap(p, '继续');
    await tap(p, '存档并返回主页');
    await tap(p, /错题本/);
    await tap(p, '重新作答');
    const retry = (await read(p)).quiz;
    assert.equal(retry.id, q.id);
    assert.notEqual(retry.correctIndex, q.correctIndex);
    assert.equal(retry.options[retry.correctIndex], q.options[q.correctIndex]);
    await tap(p, '选项 ' + 'ABCD'[retry.correctIndex]);
    await tap(p, '继续');
    await tap(p, /返回/);
    await tap(p, /选单元/);
    await tap(p, '清空');
    await tap(p, '单元 ' + units[(units.indexOf(id) + 1) % units.length]);
    await tap(p, /确认选科/);
    await tap(p, /错题本/);
    assert(!(await read(p)).zones.includes('重新作答'));
  } finally {
    await p.close();
  }
}
async function group(b) {
  const p = await page(b, 375, 740, '', base + '?courses=fm&players=4&rank=study');
  try {
    assert.deepEqual(await selected(p), units);
    assert.equal((await read(p)).screen, 'lobby');
    await snap(p, 'party-lobby');
    await tap(p, /^选科/);
    await snap(p, 'units');
    await tap(p, '数学选修');
    await tap(p, '单元 math-S1');
    await tap(p, '进阶');
    await tap(p, '清空');
    for (const id of units.slice(0, 3)) await tap(p, '单元 ' + id);
    await tap(p, /确认选科/);
    assert.deepEqual(await selected(p), units.slice(0, 3));
    await tap(p, /同屏组队 · 4 人/);
    await tap(p, /路线/);
    for (const i of [0, 1, 2, 3]) {
      const s = await read(p);
      assert.equal(s.active, i);
      assert.equal(s.turn, 1);
      if (i === 3) await snap(p, 'hotseat-4');
      await tap(p, '我准备好了');
    }
    assert.equal((await read(p)).turn, 2);
    await tap(p, '存档并返回主页');
    await p.reload();
    await refresh(p);
    await tap(p, /同屏续玩/);
    assert.equal((await read(p)).turn, 2);
    assert.deepEqual(
      await p.evaluate(() => window.__WPH11_APP__.team.session.save.config.study),
      units.slice(0, 3),
    );
  } finally {
    await p.close();
  }
}
(async () => {
  const b = await launch();
  try {
    for (const id of units) await course(b, id);
    await group(b);
    assert.deepEqual(errs, []);
    console.log(
      'Further Maths: 5 units, bilingual stems, review corrections, unit isolation, 4 hands and resume passed',
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
