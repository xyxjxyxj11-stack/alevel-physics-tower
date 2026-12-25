const { assert, launch, refresh, page, tap, read, shot, errs, base } = require('./common.cjs');
const chosen = (p) => p.evaluate(() => window.__WPH11_APP__.selectedCourses);
const ids = ['math', 'physics', 'chem', 'bio', 'econ', 'acc', 'fm'];
const units = ['P4', 'U6', 'U4', 'U5', 'U3', 'U2', 'FP3'];
const labels = ['数学', '物理', '化学', '生物', '经济', '会计', '进阶数学'];
const system = process.env.WEBKIT ? 'webkit' : 'chromium';
const capture = (p, what) => shot(p, 'ial-' + system + '-' + what);
async function check(b, width, height) {
  const p = await page(b, width, height, '', base);
  await capture(p, width + '-home');
  await tap(p, '选科 数学');
  await capture(p, width + '-picker');
  await tap(p, '单元 math-P4');
  await tap(p, /确认选科/);
  assert.deepEqual(await chosen(p), ['math-P4']);
  await tap(p, '研习');
  await tap(p, /单人爬塔/);
  await capture(p, width + '-map');
  assert.equal((await read(p)).floor, 0);
  const scroll = () => p.evaluate(() => window.__WPH11_APP__.mapScrollY);
  const original = await scroll();
  assert(original > 100);
  await p.mouse.move(width / 2, height * 0.53);
  await p.mouse.down();
  await p.mouse.move(width / 2, height * 0.87, { steps: 6 });
  await p.mouse.up();
  await refresh(p);
  assert((await scroll()) < original);
  await tap(p, '定位');
  assert.equal(await scroll(), original);
  await tap(p, /^前往 .* 遭遇/);
  await tap(p, /^手牌 .* · 可蓄力$/);
  await tap(p, '答题蓄力');
  const { quiz: q } = await read(p);
  assert(q.english && q.course === 'math-P4');
  await capture(p, width + '-question-en');
  await tap(p, '中文');
  await capture(p, width + '-question-zh');
  assert.deepEqual((await read(p)).quiz, q);
  await tap(p, '选项 ' + 'ABCD'[(q.correctIndex + 1) % 4]);
  await capture(p, width + '-explanation');
  await tap(p, '继续');
  const run = () => p.evaluate(() => JSON.stringify(window.__WPH11_APP__.run));
  const before = await run();
  await tap(p, '存档并返回主页');
  await tap(p, /错题本/);
  await capture(p, width + '-review');
  await tap(p, '重新作答');
  const re = (await read(p)).quiz;
  assert.equal(re.id, q.id);
  assert.notEqual(re.correctIndex, q.correctIndex);
  assert.equal(re.options[re.correctIndex], q.options[q.correctIndex]);
  await tap(p, '选项 ' + 'ABCD'[re.correctIndex]);
  await tap(p, '继续');
  await tap(p, /返回/);
  for (const [i, id] of ids.entries()) {
    await tap(p, '选科 ' + labels[i]);
    await tap(p, '清空');
    await tap(p, '单元 ' + id + '-' + units[i]);
    await tap(p, /确认选科/);
    assert.deepEqual(await chosen(p), [id + '-' + units[i]]);
    if (!i) continue;
    assert(!(await read(p)).zones.some((z) => z.startsWith('继续')));
    await tap(p, /错题本/);
    assert(!(await read(p)).zones.includes('重新作答'));
    await tap(p, /返回/);
    await tap(p, /单人爬塔/);
    await tap(p, /前往 .* 遭遇/);
    await tap(p, /^手牌 .* · 可蓄力$/);
    await tap(p, '答题蓄力');
    const quiz = (await read(p)).quiz;
    assert.equal(quiz.course, id + '-' + units[i]);
    assert.equal(quiz.kind, 'mcq');
    await capture(p, width + '-' + id + '-quiz');
    await tap(p, '选项 ' + 'ABCD'[quiz.correctIndex]);
    await tap(p, '继续');
    await tap(p, '存档并返回主页');
  }
  await tap(p, '选科 数学');
  await tap(p, '单元 math-P4');
  await tap(p, /确认选科/);
  await p.reload();
  await refresh(p);
  await tap(p, /^继续/);
  assert.equal(await run(), before);
  await tap(p, '存档并返回主页');
  await tap(p, /选单元/);
  await tap(p, '全科');
  await capture(p, width + '-all');
  await tap(p, /确认选科/);
  assert.equal((await chosen(p)).length, 38);
  await tap(p, '每日挑战');
  assert(await p.evaluate(() => window.__WPH11_APP__.run.isDailyChallenge));
  await tap(p, '存档并返回主页');
  await tap(p, '选科 生物');
  await tap(p, '清空');
  await tap(p, '单元 bio-U3');
  await tap(p, '经济');
  await tap(p, '单元 econ-U4');
  await tap(p, /确认选科/);
  await tap(p, /组队挑战|双人组队/);
  await capture(p, width + '-lobby');
  await tap(p, /同屏组队/);
  assert.deepEqual(await p.evaluate(() => window.__WPH11_APP__.team.session.save.config.study), [
    'bio-U3',
    'econ-U4',
  ]);
  await tap(p, /路线/);
  await tap(p, /^手牌 .* · 可蓄力$/);
  await tap(p, '答题蓄力');
  await tap(p, /交给队友/);
  const turn = await read(p);
  assert.equal(turn.quiz.course, 'bio-U3');
  assert.equal(turn.answering, 1);
  await capture(p, width + '-relay');
  await p.close();
  console.log(
    system,
    width,
    '7 subjects, scroll, language, correction, isolated saves, daily, mixed team relay passed',
  );
}
(async () => {
  const b = await launch();
  try {
    for (const [width, height] of [
      [320, 568],
      [390, 844],
    ])
      await check(b, width, height);
    assert.deepEqual(errs, []);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
