const { assert, tap, read, refresh, errs } = require('./common.cjs');

// Build up the streaks through legal moves in a live four-page room. The
// hand and each quiz are taken from the actual client, never a debug grant.
module.exports = async function fusion(players, sync, capture) {
  const { getCatalogForUnit } = await import('../../src/core/catalog.ts');
  const { getCardDef, canChargeCard, getCardStats } = await import(
    '../../src/core/battle-engine.ts'
  );
  const { simulationAnswer } = await import('../duo-balance.ts');
  const host = players[0];
  const catalog = getCatalogForUnit('U1');
  let at = 0;
  const snapshot = () => host.evaluate(() => window.__WPH11_APP__.team.session);
  const act = async (seat, action) => {
    await players[seat].evaluate((a) => window.__WPH11_APP__.team.act(a), action);
    await sync(++at);
  };
  await act(0, { type: 'route', index: 0 });
  const seats = [0, 1, 2, 3];
  const history = new Set();
  for (const count of [2, 2, 1]) {
    for (let round = 0; round < count; round++)
      for (const seat of seats) {
        const b = (await snapshot()).players[seat].battle;
        const available = b.hand
          .flatMap((card) => {
            const def = getCardDef(catalog, card.defId);
            const stats = getCardStats(def, card.upgraded);
            return !canChargeCard(b, card, def) || stats.cost > b.energy
              ? []
              : [
                  {
                    uid: card.uid,
                    cost: stats.cost,
                    offense: stats.baseEffects.some((e) => e.type === 'damage'),
                  },
                ];
          })
          .sort((a, b) => Number(a.offense) - Number(b.offense) || a.cost - b.cost);
        assert(available.length, 'No chargeable card on the expected route');
        await act(seat, { type: 'play', uid: available[0].uid, charge: true });
        const q = (await snapshot()).live.pending[seat].question;
        assert(!history.has(q.id));
        history.add(q.id);
        await act(seat, { type: 'answer', answer: simulationAnswer(q, true) });
        if (history.size === 19) assert.deepEqual((await snapshot()).fusion.streaks, [5, 5, 5, 4]);
        await act(seat, { type: 'continue' });
      }
    if (count === 2) for (const seat of seats) await act(seat, { type: 'pass' });
  }
  assert.equal(history.size, 20);
  const trial = await snapshot();
  assert.equal(trial.fusion.phase, 'trial');
  const question = trial.live.pending[0].question;
  assert(!history.has(question.id));
  assert(!('correctIndex' in question));
  for (const p of trial.live.pending) assert.deepEqual(p.question, question);
  const position = simulationAnswer(question, true).selectedIndex;
  const label = (i) => '选项 ' + 'ABCD'[i];
  const checkChoices = async (expected) =>
    Promise.all(
      players.map((page) =>
        page.waitForFunction(
          (list) =>
            JSON.stringify(window.__WPH11_APP__.team.fusionChoices()) === JSON.stringify(list),
          expected,
          { timeout: 5000 },
        ),
      ),
    );
  await Promise.all(players.map((page, i) => tap(page, label(i))));
  await checkChoices(seats);
  await capture(players[1], 'trial-vote');
  await Promise.all(players.map((page) => tap(page, label(position))));
  await checkChoices(seats.map(() => position));
  await sync(at);
  assert.deepEqual((await snapshot()).fusion.locked, [false, false, false, false]);
  await capture(host, 'trial-revise');
  await tap(players[1], /^同步提交/);
  await sync(++at);
  const pending = await snapshot();
  assert.deepEqual(pending.fusion.locked, [false, true, false, false]);
  assert(pending.live.feedback.every((v) => !v));
  assert(pending.fusion.answers.every((v) => v === null));
  assert.equal(
    await players[1].evaluate(() =>
      window.__WPH11_APP__.hitZones.some((z) => /^(选项|同步提交)/.test(z.label)),
    ),
    false,
  );
  await Promise.all([0, 2, 3].map((i) => tap(players[i], /^同步提交/)));
  await sync((at += 3));
  const done = await snapshot();
  assert.equal(done.fusion.multiplier, 12);
  assert(done.live.feedback.every((v) => v.result.correct));
  await capture(host, 'trial-result');
  await Promise.all(players.map(refresh));
  assert.deepEqual(errs, []);
  console.log(
    'Four clients, ' +
      history.size +
      ' legal charge answers, shared ' +
      question.id +
      ', all choices and corrections visible, grading sealed until last lock. ×12 at move ' +
      at,
  );
};
