// Controlled scenes use the shipping battle engine, cards and graphics.
// A known hand and enemy move let us photograph the same exchange every time.
module.exports = async function scenes() {
  const { createNewRun } = await import('../../src/core/run-engine.ts');
  const { createBattleState } = await import('../../src/core/battle-engine.ts');
  const { getCatalogForUnit } = await import('../../src/core/catalog.ts');
  const { SeededRng } = await import('../../src/core/prng.ts');
  const specs = {
    jab: ['U1', 'enemy_friction_imp', 'card_impulse_strike'],
    surge: ['U1', 'elite_momentum_warden', 'card_inelastic_slam', { charged: true }],
    arc: ['U4', 'u4_elite_quark_collider', 'u4_card_cap_discharge', { charged: true, voltage: 4 }],
    wave: ['U5', 'u5_elite_fission_reactor', 'u5_card_critical_damping', { charged: true }],
    guard: ['U1', 'enemy_friction_imp', 'card_freebody_guard'],
    block: ['U1', 'enemy_friction_imp', 'pass', { buffer: 15 }],
    hurt: ['U1', 'enemy_torque_pendulum', 'pass'],
    classicCombo: ['U4', 'u4_elite_capacitor_core', 'pass', { buffer: 8, classic: true }],
    combo: ['U4', 'u4_elite_capacitor_core', 'pass', { buffer: 7 }],
    dual: ['U1', 'enemy_torque_pendulum,enemy_friction_imp', 'card_projectile_volley'],
    second: ['U4', 'u4_enemy_stray_flux,u4_enemy_corona_spark', 'u4_card_flux_cut', { second: true }],
    duoAttack: ['U1', 'enemy_friction_imp,enemy_air_drag_blob', 'pass', { buffer: 5 }],
    burn: ['U5', 'u5_enemy_decay_phantom', 'pass', { tick: 8 }],
    prepare: ['U1', 'enemy_plastic_golem', 'pass'],
    break: ['U4', 'u4_boss_cyclotron', 'shield'],
    boss1: ['U1', 'boss_perpetual_machine', 'pass', { move: 1 }],
    boss2: ['U4', 'u4_boss_cyclotron', 'pass', { buffer: 4 }],
    boss3: ['U5', 'u5_boss_heat_death', 'pass'],
    finish: ['U1', 'enemy_friction_imp', 'card_impulse_strike', { lowHp: 5 }],
    fatal: ['U1', 'enemy_friction_imp', 'pass', { lowHero: 3 }],
  };
  const { guards } = await import('../../src/core/expedition.ts');
  for (const unit of ['U1', 'U4', 'U5'])
    for (const layer of [0, 1, 2]) {
      const cat = getCatalogForUnit(unit);
      for (const warden of guards(unit, layer)) {
        const def = cat.enemies.find((e) => e.id === warden.id);
        const move = def.moves.findIndex((m) => m.name === warden.signature);
        if (move < 0) throw Error('Missing move ' + warden.signature);
        specs['summit-' + warden.id] = [unit, warden.id, 'pass', { move, floor: (layer + 1) * 5 }];
      }
    }
  const out = {};
  for (const [name, [unitId, enemies, card, opt = {}]] of Object.entries(specs)) {
    const seedString = 'QAHIT-' + name;
    const cat = getCatalogForUnit(unitId),
      r = createNewRun(
        { unitId, seedString, rank: 'standard', startedAtMs: 0, classic: opt.classic },
        cat,
      );
    const pool = enemies.split(',').map((id) => cat.enemies.find((e) => e.id === id));
    if (pool.some((e) => !e)) throw Error('Bad fixture ' + name);
    r.phase = 'battle';
    r.floor = pool[0].tier === 'boss' ? (opt.floor ?? 15) : pool[0].tier === 'elite' ? 6 : 2;
    const b = (r.battle = createBattleState(r, pool, cat, new SeededRng(seedString)));
    if (card !== 'pass' && card !== 'shield') {
      b.hand[0] = { ...b.hand[0], defId: card };
      b.litCardUids = [...new Set([...(b.litCardUids || []), b.hand[0].uid])];
    }
    if (opt.buffer) b.playerBuffer = opt.buffer;
    if (opt.voltage) b.playerStatuses.voltage = opt.voltage;
    if (opt.tick) b.enemies[0].statuses.decay = opt.tick;
    if (opt.lowHp) b.enemies[0].hp = opt.lowHp;
    if (opt.lowHero) r.hp = opt.lowHero;
    if (opt.move) {
      b.enemies[0].moveIndex = opt.move;
      b.enemies[0].nextMove = pool[0].moves[opt.move];
    }
    if (card === 'shield') b.enemies[0].topicShield.chargesRemaining = 1;
    out[name] = { r, card, opt };
  }
  return out;
};
