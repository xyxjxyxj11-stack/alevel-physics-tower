import { getCatalogForUnit } from './catalog.js';
import { engineIds } from './expansion.js';
import { createNewRun, addCardToDeck, enterMapNode, getAvailableNextNodes } from './run-engine.js';
import { parseUnitMode, type PhysicsUnitId, type RunState } from './types.js';

// A small training deck, but the same battle, relic triggers and shuffle order as a normal run.
// No practice-specific effect is injected into playCard or the answer resolver.
export function createCircuitPractice(selection: PhysicsUnitId, study?: string[]): RunState {
  const unitId = parseUnitMode(selection)[0]!;
  const catalog = getCatalogForUnit(unitId);
  const run = createNewRun({ unitId, seedString: 'FLYWHEEL', rank: 'study' }, catalog);
  if (study) run.study = study;
  run.practice = true;
  const [attack, guard, trim] = engineIds(unitId) as [string, string, string];
  run.deck = run.deck.slice(0, 2);
  for (const id of [trim, attack, guard]) addCardToDeck(run, id);
  run.relicIds = ['loop_dynamo', 'loop_burn_energy', 'loop_cadence'];
  enterMapNode(run, getAvailableNextNodes(run)[0]!.id, catalog);
  const b = run.battle!;
  const order = new Map([trim, attack, guard].map((id, i) => [id, i]));
  b.hand.sort((a, b) => (order.get(a.defId) ?? 3) - (order.get(b.defId) ?? 3));
  const target = b.enemies[0]!;
  target.name = '回能靶机';
  target.practiceTarget = true;
  target.hp = target.maxHp = 96;
  return run;
}

export function circuitHint(run: RunState) {
  const b = run.battle!;
  const ids = engineIds(parseUnitMode(run.unitId)[0]!);
  const cat = getCatalogForUnit(run.unitId);
  const name = (id: string) => cat.cards.find((d) => d.id === id)!.name;
  if (!b.energy) return '能量用完了，结束回合再试。';
  const hand = ids.map((id) => b.hand.some((c) => c.defId === id));
  if (hand[2] && b.exhaustPile.length < 2)
    return '先打「' + name(ids[2]!) + '」，消耗两张初始牌回能。';
  const next = hand[0] ? ids[0] : hand[1] ? ids[1] : null;
  if (!next) return '抽牌堆空时，抽牌会把弃牌洗回。';
  if (b.playsThisTurn < 3) return '打「' + name(next) + '」，抽牌触发洗牌回能。';
  return '继续攻防交替，每洗牌回 1 能量，每出 3 张再回 1。';
}
