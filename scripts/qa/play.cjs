const { assert, launch, page, read, tap, shot, refresh, errs, base } = require('./common.cjs');
const { getCatalogForUnit } = require('../../src/core/catalog.ts');
const { cards } = getCatalogForUnit('U1+U4+U5');
const def = (id) => cards.find((v) => v.id === id);
const used = new Set();

const dir = process.argv[2] || 'solo';
const courses = process.env.QA_COURSES;
const team = dir === 'duo';
const take = async (p, n) => {
  if (!used.has(n)) {
    used.add(n);
    await shot(p, dir + '-' + n);
  }
};
const info = (p) =>
  p.evaluate(() => {
    const a = window.__WPH11_APP__,
      t = a.team.session,
      r = t ? t.players[t.active] : a.run;
    return {
      r,
      t: t
        ? {
            active: t.active,
            leader: t.leader,
            eliteRelicId: t.eliteRelicId,
            elite: t.elite,
            relics: t.players.map((v) => v.relicIds),
            assist: t.assisted,
            synergy: t.synergy,
          }
        : null,
      handPage: a.handPage,
      deck: a.deckModal?.mode,
      next:
        r &&
        r.mapNodes
          .filter((n) =>
            r.currentNodeId
              ? r.mapNodes.find((c) => c.id === r.currentNodeId).nextIds.includes(n.id)
              : n.floor === 1,
          )
          .map((n) => ({ id: n.id, type: n.type, treasure: n.treasure, ambush: n.ambush })),
    };
  });
const solve = async (p, q, right) => {
  if (q.kind === 'mcq')
    await tap(p, '选项 ' + 'ABCD'[right ? q.correctIndex : (q.correctIndex + 1) % 4]);
  else {
    const val = String(right ? q.numericAnswer : -1.13);
    for (const char of val) await tap(p, { '-': '±', e: '×10ⁿ' }[char] || char);
    await tap(p, q.correctUnit);
    await tap(p, '确定');
  }
};
async function step(p, s, k) {
  const { r, t, next, handPage, deck } = await info(p);
  if (s.fb) {
    await take(p, 'feedback');
    await tap(p, '继续');
    return;
  }
  if (s.quiz) {
    if (s.phase === 'battle') {
      assert.equal(await p.evaluate(() => window.__WPH11_APP__.activeQuiz.subtitle), '');
    }
    if (courses) {
      const { studyAt, selectionFromUrl } = require('../../src/core/courses.ts');
      const expected = studyAt(selectionFromUrl(courses), r.floor);
      if (s.quiz.course)
        assert.ok(
          expected.includes(s.quiz.course),
          JSON.stringify({ floor: r.floor, actual: s.quiz.course, expected }),
        );
      if (r.activeEvent?.def?.course) assert.equal(s.quiz.course, r.activeEvent.def.course);
      await take(p, 'course-' + (s.quiz.course || 'native'));
    }
    await take(p, 'quiz-' + s.quiz.kind);
    if (team && !used.has('handoff') && s.zones.some((v) => v.includes('交给队友'))) {
      await tap(p, /交给队友/);
      await take(p, 'handoff');
      return;
    }
    const bad = !team && !used.has('miss');
    if (bad) used.add('miss');
    await solve(p, s.quiz, !bad);
    return;
  }
  if (deck === 'upgrade') {
    await take(p, 'upgrade');
    await tap(p, s.zones[0]);
    return;
  }
  if (s.phase === 'map') {
    await take(p, 'map');
    const prefer = {
      battle: 2,
      shop: used.has('shop') ? 6 : 12,
      event: used.has('event') ? 3 : 10,
      elite: 8,
      rest: 7,
      boss: 15,
    };
    const pick = [...next].sort((a, b) => prefer[b.type] - prefer[a.type])[0];
    console.log('floor', r.floor + 1, pick.type, 'hp', r.hp);

    await tap(
      p,
      '前往 ' +
        pick.id +
        ' ' +
        (pick.treasure
          ? '宝箱'
          : pick.ambush
            ? '双敌'
            : s.zones.includes('前往 ' + pick.id + ' 委托')
              ? '委托'
              : {
                  battle: '遭遇',
                  elite: '精英',
                  event: '实验',
                  shop: '商店',
                  rest: '营地',
                  boss: '首领',
                }[pick.type]),
    );
    return;
  }
  if (s.phase === 'route') {
    console.log('stage', s.stage + 1, 'hp', s.health);

    await take(p, 'stage' + s.stage);
    if (s.zones.some((z) => z.startsWith('选择 '))) await tap(p, /^选择 /);
    else await tap(p, '路线 0');
    return;
  }
  if (s.phase === 'rewards') {
    if (t.elite) {
      assert(
        t.eliteRelicId &&
          t.relics.every((ids) => ids.filter((id) => id === t.eliteRelicId).length === 1),
      );
      await take(p, 'elite-relic');
    }
    await take(p, 'loot');
    if (s.health < 45) await tap(p, /跳过选牌/);
    else await tap(p, s.zones[2]);
    return;
  }
  if (s.phase === 'battle') {
    const b = r.battle,
      alive = b.enemies.filter((e) => e.hp > 0);
    if (b.victory) {
      await p.waitForFunction(() => window.__WPH11_APP__.run?.phase !== 'battle');
      return;
    }
    await take(p, alive[0].tier);
    const shield = alive.find(
      (e) => e.topicShield && !e.topicShield.shattered && !e.topicShield.cooldownThisTurn,
    );
    // A constructed deck can keep cycling indefinitely. End this bot turn.
    if (b.playsThisTurn >= 24) {
      await tap(p, team ? (t.leader === t.active ? '交给队友' : '全队结束') : '结束回合');
      return;
    }
    if (shield && s.zones.some((z) => z.startsWith('破盾'))) {
      await tap(p, /破盾答题/);
      return;
    }
    const dmg = alive.reduce(
      (n, e) =>
        n +
        (e.nextMove.damage ? e.nextMove.damage + (e.statuses.strength ?? 0) : 0) *
          (e.nextMove.hits ?? 1),
      0,
    );
    if (team && !t.assist[1 - t.active] && t.synergy > 0 && dmg - b.playerBuffer >= 6) {
      await tap(p, /送 5 盾/);
      return;
    }
    const need = dmg > b.playerBuffer + 3;
    const hand = b.hand
      .map((c, i) => ({ c, i, d: def(c.defId) }))
      .filter(({ c, d }) => d[c.upgraded ? 'upgraded' : 'base'].cost <= b.energy);
    if (hand.length) {
      const fn = (d) =>
        d.category === 'power'
          ? 11
          : d.category === 'defense'
            ? need
              ? 8
              : 1
            : d.category === 'attack'
              ? d.rarity === 'starter'
                ? 6
                : 7
              : 3;
      hand.sort((a, b) => fn(b.d) - fn(a.d));
      const { i } = hand[0],
        pageIndex = Math.floor(i / 5);
      if (pageIndex !== handPage) {
        await tap(p, /手牌 \d+\//);
        return;
      }
      const pickNum = i % 5;
      const coords = await p.evaluate((idx) => {
        const a = window.__WPH11_APP__,
          z = a.hitZones.filter((v) => v.label.startsWith('手牌 ') && !v.label.includes('/'))[idx]
            .rect;
        return [(z.x + z.w / 2) * a.scale + a.offsetX, (z.y + z.h / 2) * a.scale + a.offsetY];
      }, pickNum);
      await p.touchscreen.tap(...coords);
      await refresh(p);
      const st = await read(p);
      const canCharge = st.zones.includes('答题蓄力');
      const { c, d } = hand[0];
      const fixed = c.upgraded || ['rare', 'uncommon'].includes(d.rarity);
      const offered = fixed || b.litCardUids.includes(c.uid);
      const visible = st.zones.filter((label) => label.startsWith('手牌 ') && !label.includes('/'));
      assert.equal(
        visible[pickNum].endsWith(' · 可蓄力'),
        offered,
        'Hand marker must match the roll',
      );
      assert.equal(canCharge, offered, 'Each lit card offers a quiz, and only those cards');
      assert.ok(st.zones.includes('直接打出'), 'Any affordable card can still be played directly');
      await take(p, fixed ? 'fixed' : offered ? 'lit' : 'unlit');
      if (b.chargesUsed >= 2 && canCharge) await take(p, 'third-charge');
      if (alive.length > 1) await take(p, 'double');
      if (alive[0].tier === 'boss') await take(p, 'boss-detail');
      await tap(p, canCharge ? '答题蓄力' : '直接打出');
      return;
    }
    if (team && s.zones.some((z) => z.startsWith('送能量')) && b.hand.length) {
      await tap(p, /送能量/);
      return;
    }
    await tap(p, team ? (t.leader === t.active ? '交给队友' : '全队结束') : '结束回合');
    return;
  }
  if (s.phase === 'reward') {
    if (r.reward.bossRelics?.length) {
      await take(p, 'boss-loot');
      await tap(p, /^选择遗物 /);
      return;
    }
    if (r.reward.relicDroppedId) {
      assert(r.reward.relicClaimed && r.relicIds.includes(r.reward.relicDroppedId));
      await take(p, 'elite-relic');
    }
    await take(p, 'loot');
    if (!r.reward.cardPicked && r.deck.length < 18) {
      const v = r.reward.cardChoices,
        chosen = v.find((c) => def(c.defId).rarity === 'rare') ?? v[0];
      await tap(p, def(chosen.defId).name);
    } else await tap(p, /继续爬塔|跳过选牌/);
    return;
  }
  if (s.phase === 'shop') {
    await take(p, 'shop');
    if (!used.has('shop2')) {
      await tap(p, '器材');
      await take(p, 'shop2');
      const buy = (await read(p)).zones.find((z) => z.startsWith('◆'));
      if (buy) await tap(p, buy);
    }
    await tap(p, /离开商店/);
    return;
  }
  if (s.phase === 'rest') {
    await take(p, 'rest');
    if (!r.restCompleted && s.zones.some((z) => z.startsWith('复习'))) {
      await tap(p, /复习/);
    } else await tap(p, /前往下一层|前往首领|直接离开/);
    return;
  }
  if (s.phase === 'event') {
    if (r.activeEvent.def.course) await take(p, 'mission-' + r.activeEvent.def.course);
    await take(p, 'event');
    if (r.activeEvent.outcomeText) {
      await tap(p, /继续爬塔/);
      return;
    }
    let idx = r.activeEvent.def.options.findIndex((o) => o.requiresQuiz);
    await tap(p, '实验 ' + Math.max(idx, 0));
    return;
  }
  throw Error('unknown ' + s.phase);
}
(async () => {
  const b = await launch();
  let p;
  try {
    const unit = process.argv[3] || 'U4-U5';
    p = await page(
      b,
      375,
      667,
      unit,
      base + (courses ? '?courses=' + courses : '?unit=' + unit) + '&seed=QA-145-0',
    );
    await tap(p, '研习');
    if (team) {
      await tap(p, /组队挑战|双人组队/);
      await tap(p, /同屏组队/);
    } else await tap(p, /同题挑战/);
    for (let k = 0; k < 6500; k++) {
      // A terminal hit briefly keeps the old arena visible with input disabled.
      await p.waitForFunction(() => !window.__WPH11_APP__.vfx.finishing, null, { timeout: 2500 });
      const s = await read(p);
      if (['defeat', 'victory'].includes(s.phase)) {
        await refresh(p);
        await take(p, 'finish');
        console.log('finished', s.phase, s.floor, s.health, 'actions', k, 'seen', [...used]);
        assert.equal(s.phase, 'victory');
        for (const kind of ['lit', 'unlit', 'fixed']) assert.ok(used.has(kind), 'Missing ' + kind);
        assert.ok(used.has('third-charge'), 'Expected three charges on the same turn');
        await tap(p, '返回首页');
        if (!team) {
          await tap(p, /错题本/);
          await take(p, 'wrong');
          if ((await read(p)).zones.some((z) => z.includes('作答') || z.includes('练'))) {
            await tap(p, /重新作答|换数再练/);
            const q = (await read(p)).quiz;
            await solve(p, q, true);
            await tap(p, '继续');
            await take(p, 'wrong2');
          }
          await tap(p, /返回/);
          await tap(p, '本机战绩');
          await take(p, 'records');
        }
        assert.deepEqual(errs, []);
        return;
      }
      await step(p, s, k);
    }
    throw Error('stalled');
  } catch (e) {
    if (p) {
      await take(p, 'failed');
      console.error(JSON.stringify(await read(p)).slice(0, 780));
    }
    throw e;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.stack?.slice(0, 550));
  process.exitCode = 1;
});
