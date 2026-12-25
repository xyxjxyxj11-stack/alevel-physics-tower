const { assert, errs, shot, refresh } = require('./common.cjs');

// The first round uses real touches in desk.cjs. Then use the same client
// controller as the UI, following the seeded bot through a real local room.
module.exports = async function replay(host, ...guests) {
  const { resumeTeam } = await import('../../src/core/team.ts');
  const { duoBot } = await import('../duo-balance.ts');
  const { SeededRng } = await import('../../src/core/prng.ts');
  const players = [host, ...guests];
  const t = resumeTeam(await host.evaluate(() => window.__WPH11_APP__.team.session.save));
  const rng = new SeededRng('qa-coop');
  let checkedRelic = false;
  while (
    !['victory', 'defeat'].includes(t.phase) ||
    (t.phase === 'victory' && t.live?.responders.some((s) => s !== null))
  ) {
    duoBot(t, 1, rng, true);
    const { seat, action } = t.save.moves.at(-1);
    const revision = t.save.moves.length;
    await players[seat].evaluate((action) => window.__WPH11_APP__.team.act(action), action);
    await Promise.all(
      players.map(async (p) => {
        await p.waitForFunction((n) => window.__WPH11_APP__.team.revision === n, revision, {
          timeout: 4000,
        });
        const actual = await p.evaluate(() => JSON.stringify(window.__WPH11_APP__.team.session));
        assert.equal(actual === JSON.stringify(t), true, 'Team state at move ' + revision);
      }),
    );
    if (!checkedRelic && t.phase === 'rewards' && t.elite) {
      assert(
        t.eliteRelicId &&
          t.players.every((r) => r.relicIds.filter((id) => id === t.eliteRelicId).length === 1),
      );
      await Promise.all(
        players.map(async (p, i) => {
          await p.waitForFunction(() => !window.__WPH11_APP__.vfx.finishing, null, {
            timeout: 2500,
          });
          await refresh(p);
          await shot(p, 'relay-relic-' + i);
        }),
      );
      checkedRelic = true;
    }
  }
  if (players.length > 2) {
    await Promise.all(
      players.map(async (p, i) => {
        await p.waitForFunction(() => !window.__WPH11_APP__.vfx.finishing, null, { timeout: 2500 });
        await refresh(p);
        assert(
          await p.evaluate(() => window.__WPH11_APP__.hitZones.some((z) => z.label === '返回首页')),
        );
        await shot(p, 'finish-' + players.length + '-' + i);
      }),
    );
  }
  assert(checkedRelic);
  assert.equal(t.phase, 'victory');
  assert.deepEqual(errs, []);
  console.log(
    'Entire co-op session in sync',
    t.stage + 1,
    'stages',
    t.save.moves.length,
    'actions',
  );
};
