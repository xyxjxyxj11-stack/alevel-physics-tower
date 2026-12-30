// Read-only replay of a seeded classroom session. Nothing from browser storage.
const assert = require('node:assert/strict');
const { resumeTeam, teamStep, teamFloor, teamBoss, ROLES } = require('../../src/core/team.ts');
const { FUSION_WEAPONS } = require('../../src/ui/fusion-names.ts');
const { VfxManager } = require('../../src/ui/vfx.ts');
const { sound } = require('../../src/platform/sound.ts');
const route = require('./battle.json');

// Build the same eight attacks for full and reduced motion. Only the final
// trial choice differs between the two runs. Never assign a multiplier.
function replay(power) {
  const save = structuredClone(route);
  const casts = save.moves.splice(-4);
  const last = save.moves[738];
  assert.equal(last.seat, 3);
  assert.equal(last.action.answer.selectedIndex, 2);
  if (power === 6) last.action.answer.selectedIndex = 3;
  const t = resumeTeam(save);
  assert.equal(teamFloor(t), 20);
  assert(teamBoss(t));
  assert.equal(t.fusion.phase, 'active');
  assert.equal(t.fusion.multiplier, power);
  const expect = 9 * power * 1.5;
  return casts.map(({ seat, action }, i) => {
    assert.equal(seat, i);
    const run = t.players[seat],
      enemy = run.battle.enemies[0];
    const before = 768 - i * expect;
    assert.equal(enemy.hp, before);
    const fx = new VfxManager();
    fx.watch(run, { ...t, active: seat });
    assert(teamStep(t, seat, action));
    fx.play(action);
    const clip = fx.clip;
    assert.equal(clip.fusion, power);
    assert.equal(clip.beats.length, 1);
    assert.equal(clip.beats[0].lost, expect);
    assert.equal(enemy.hp, before - expect);
    assert.equal(t.fusion.phase, i === 3 ? 'spent' : 'active');
    // Extract the fields consumed by drawDuel and VfxManager. Never embed
    // answers, room identifiers, decks, or the rest of the run in the page.
    const { run: old, team, ...timeline } = clip;
    const { playerStatuses, playerBuffer, enemies } = old.battle;
    const { phase, multiplier, used } = team.fusion;
    return {
      role: ROLES[seat],
      weapon: FUSION_WEAPONS[seat],
      before,
      after: enemy.hp,
      enemy: structuredClone(enemy),
      clip: {
        ...timeline,
        run: { battle: { playerStatuses, playerBuffer, enemies } },
        team: {
          active: seat,
          save: {},
          players: [{}, {}, {}, {}],
          fusion: { phase, multiplier, used },
        },
      },
    };
  });
}

module.exports = () => {
  const wasMuted = sound.muted;
  sound.muted = true;
  try {
    const scenes = {};
    for (const reduced of [false, true]) {
      if (reduced) globalThis.window = { matchMedia: () => ({ matches: true }) };
      for (const power of [6, 12]) {
        const rows = replay(power);
        assert(rows.every((r) => r.clip.reduced === reduced));
        scenes[power + (reduced ? '-still' : '')] = rows;
      }
    }
    return scenes;
  } finally {
    delete globalThis.window;
    sound.muted = wasMuted;
  }
};
