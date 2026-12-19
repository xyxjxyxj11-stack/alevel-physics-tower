import type { BattleState, CardDef, CardInstance, RelicEffectTag, RunState } from './types.js';
import type { SeededRng } from './prng.js';
import type { GameCatalog } from './battle-engine.js';

export function resetCircuit(run: RunState, b: BattleState) {
  if (!run.itinerary) return;
  b.circuit = {
    devices: run.relicIds.filter((id) => id.startsWith('loop_')),
    shuffles: 0,
    exhausts: 0,
    energyGained: 0,
    pulseAmount: 0,
    draws: 0,
    attacks: 0,
    guards: 0,
    shifts: 0,
    spent: 0,
    cellUsed: false,
    rebound: 0,
    hasLast: false,
    lastAttack: false,
    alternations: 0,
  };
}
function has(b: BattleState, id: RelicEffectTag) {
  return b.circuit?.devices.includes('loop_' + id);
}
function power(b: BattleState, n: number, action: string) {
  if (!n || !b.circuit) return;
  b.energy += n;
  b.circuit.energyGained += n;
  const c = b.circuit;
  c.pulseAmount += n;
  if (!c.lastPulse) c.lastPulse = action;
  else if (!c.lastPulse.includes(action)) c.lastPulse = '组合';
}
function addVolts(b: BattleState, n: number) {
  b.playerStatuses.voltage = Math.min(4, b.playerStatuses.voltage + n);
}
function irradiate(b: BattleState, n: number) {
  for (const enemy of b.enemies) if (enemy.hp > 0) enemy.statuses.decay += n;
}
function shuffle(b: BattleState) {
  const c = b.circuit;
  if (!c) return;
  c.shuffles++;
  power(b, c.rebound + Number(has(b, 'dynamo')), '洗牌');
  if (has(b, 'shuffle_guard')) b.playerBuffer += 4;
  if (has(b, 'spring_clutch')) b.playerStatuses.elasticStore += 5;
  if (has(b, 'coil_bank')) addVolts(b, 2);
  if (has(b, 'spectrum')) irradiate(b, 3);
}
// Only an actual transfer of a nonempty discard pile counts. A resolved card
// goes back AFTER all draws, so it cannot keep triggering itself.
export function drawCards(b: BattleState, count: number, rng: SeededRng) {
  for (let i = 0; i < count && b.hand.length < 10; i++) {
    if (!b.drawPile.length) {
      if (!b.discardPile.length) break;
      b.drawPile = rng.shuffle(b.discardPile);
      b.discardPile = [];
      shuffle(b);
    }
    const next = b.drawPile.pop();
    if (next) {
      b.hand.push(next);
      if (b.circuit) b.circuit.draws++;
    }
  }
}
export function exhaust(b: BattleState, card: CardInstance, rng: SeededRng) {
  b.exhaustPile.push(card);
  if (!b.circuit) return;
  b.circuit.exhausts++;
  if (has(b, 'burn_energy')) power(b, 1, '消耗');
  if (has(b, 'burn_draw')) drawCards(b, 1, rng);
  if (has(b, 'counterweight')) {
    b.playerStatuses.momentum = Math.min(25, b.playerStatuses.momentum + 1);
    b.playerBuffer += 3;
  }
  if (has(b, 'polarizer')) {
    b.playerBuffer += 4;
    addVolts(b, 1);
  }
  if (has(b, 'cryostat')) b.playerBuffer += 5;
}
// A lean build can cycle on two cards. Never strip the last recurring attack.
// Evaluate candidates again after each trigger: a filter can draw or reshuffle.
export function purge(b: BattleState, count: number, cat: GameCatalog, rng: SeededRng) {
  const def = (card: CardInstance) => cat.cards.find((d) => d.id === card.defId)!;
  for (let i = 0; i < count; i++) {
    const piles = [b.hand, b.discardPile, b.drawPile],
      all = piles.flat();
    const repeatable = all.filter((c) => !def(c).exhaustOnPlay && def(c).category !== 'power');
    if (repeatable.length <= 2) break;
    const attacks = repeatable.filter((c) => def(c).category === 'attack');
    const eligible = (card: CardInstance) =>
      def(card).rarity === 'starter' && (attacks.length > 1 || def(card).category !== 'attack');
    const next = all.find((c) => !c.upgraded && eligible(c)) ?? all.find(eligible);
    if (!next) break;
    const pile = piles.find((p) => p.includes(next))!;
    pile.splice(pile.indexOf(next), 1);
    exhaust(b, next, rng);
  }
}
export function onPlay(run: RunState, b: BattleState, d: CardDef, cost: number, rng: SeededRng) {
  const c = b.circuit;
  if (!c) return;
  c.lastPulse = undefined;
  c.pulseAmount = 0;
  c.firstType ??= d.category;
  c.spent += cost;
  const attacks = d.category === 'attack';
  if (c.hasLast && c.lastAttack !== attacks) c.alternations++;
  c.hasLast = true;
  c.lastAttack = attacks;
  if (attacks) c.attacks++;
  if (d.category === 'defense') {
    c.guards++;
    if (c.guards === 1 && has(b, 'friction_pad')) b.playerBuffer += 4;
    if (c.guards === 1 && has(b, 'field_gate')) addVolts(b, 2);
  }
  run.stats.bestChain = Math.max(run.stats.bestChain ?? 0, b.playsThisTurn);
  if (cost > 0 && !b.energy && !c.cellUsed && has(b, 'reserve_cell')) {
    c.cellUsed = true;
    power(b, 1, '电芯');
    drawCards(b, 1, rng);
  }
  if (b.playsThisTurn % 3 === 0 && has(b, 'cadence')) power(b, 1, '连出');
}
export function afterPlay(b: BattleState, d: CardDef) {
  if (d.category !== 'attack' || b.circuit?.attacks !== 2) return;
  if (has(b, 'impulse_meter')) b.playerStatuses.momentum = Math.min(25, b.playerStatuses.momentum + 2);
  if (has(b, 'half_life')) irradiate(b, 5);
}
export function shift(b: BattleState, rng: SeededRng) {
  if (!b.circuit) return;
  b.circuit.shifts++;
  if (b.circuit.shifts === 1 && has(b, 'pendulum')) {
    power(b, 1, '换相');
    drawCards(b, 1, rng);
  }
}
export function discharge(b: BattleState) {
  if (!b.discharged && has(b, 'resonator')) power(b, 1, '放电');
}
export function linkCounters(b: BattleState, next: BattleState) {
  if (!b.circuit || !next.circuit) return;
  const { attacks, guards, shuffles, exhausts, shifts, spent, alternations, firstType } = b.circuit;
  next.circuit.partner = {
    attacks,
    guards,
    shuffles,
    exhausts,
    shifts,
    spent,
    alternations,
    firstType,
    plays: b.playsThisTurn,
    lastAttack: b.circuit.hasLast ? b.circuit.lastAttack : undefined,
    savedEnergy: b.playsThisTurn > 0 && b.energy > 0,
    momentum: b.circuit.momentumAtEnd ?? b.playerStatuses.momentum,
    voltage: b.playerStatuses.voltage,
    edge: b.playerStatuses.phase === 'edge',
  };
}
