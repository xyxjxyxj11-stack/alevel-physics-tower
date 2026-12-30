import { canChargeCard, getCardDef, getCardStats } from '../core/battle-engine.js';
import { getCatalogForUnit } from '../core/catalog.js';
import type { BattleState, CardInstance, RunState } from '../core/types.js';
import { drawDeparture, type Departure } from './card-departure.js';
import type { Paint } from './paint.js';
import { reducedMotion } from './vfx.js';

type Watch = {
  battle: BattleState;
  unit: RunState['unitId'];
  hand: CardInstance[];
  uid?: string | null;
  energy: number;
  plays: number;
  turn: number;
  exhausted: number;
};

// A normal action can trim three other cards. Keep two full actions in flight,
// even when the next card is selected before the first fire goes out.
const CAP = 8;

export class CardFlames {
  private observed?: Watch;
  private readonly cards: Departure[] = [];

  get active() {
    return this.cards.length > 0;
  }
  get count() {
    return this.cards.length;
  }

  watch(run: RunState, page = 0, selected?: string | null) {
    const b = run.battle;
    this.observed = b
      ? {
          battle: b,
          unit: run.unitId,
          hand: b.hand.slice(),
          uid:
            b.pendingQuiz?.cardUid ??
            b.hand.find((c, i) => Math.floor(i / 5) === page && c.uid === selected)?.uid,
          energy: b.energy,
          plays: b.playsThisTurn,
          turn: b.turn,
          exhausted: b.exhaustPile.length,
        }
      : undefined;
  }

  // Consume a single committed move. In co-op the original board may outlive
  // run.battle (reward transition), or a replay may supply a replacement board.
  play(uid?: string, settled?: BattleState | null): number {
    const w = this.observed;
    this.observed = undefined;
    if (!w) return 0;
    const b = w.battle.playsThisTurn > w.plays ? w.battle : (settled ?? w.battle);
    const played = w.hand.findIndex((card) => card.uid === (uid ?? w.uid));
    if (played < 0 || w.turn !== b.turn || b.playsThisTurn <= w.plays) return 0;

    // The pile is append-only within a battle. A purge can burn another card
    // in hand, a discarded copy, or a card just drawn by a relic.
    const burned = b.exhaustPile.slice(w.exhausted);
    const selected = w.hand[played]!;
    // The team watcher can predate a page switch. Anchor to the actual cast.
    const page = Math.floor(played / 5);
    const nextPage = Math.max(0, Math.min(page, Math.ceil(b.hand.length / 5) - 1));
    const occupied = Math.max(w.hand.length - 5 * page, b.hand.length - 5 * nextPage);
    const catalog = getCatalogForUnit(w.unit);
    const reduced = reducedMotion();
    let hidden = 0;
    const queue = (card: CardInstance, burn: boolean, order: number) => {
      const def = getCardDef(catalog, card.defId);
      const index = w.hand.findIndex((c) => c.uid === card.uid);
      const slot = Math.floor(index / 5) === page ? index % 5 : -1 - hidden++;
      let seed = 0;
      for (let i = 0; i < card.uid.length; i++) seed = (seed * 31 + card.uid.charCodeAt(i)) % 997;
      if (this.cards.length >= CAP) this.cards.shift();
      this.cards.push({
        def,
        upgraded: card.upgraded,
        selected: card.uid === selected.uid,
        lit: canChargeCard(w.battle, card, def),
        affordable: getCardStats(def, card.upgraded).cost <= w.energy,
        slot,
        spare: slot < 0 && -slot <= (5 - occupied) * 2,
        burn,
        seed,
        reduced,
        age: reduced ? 0 : -Math.min(0.1, order * 0.033),
        life: reduced ? 0.16 : burn ? 0.58 : 0.27,
      });
    };
    if (!burned.some((c) => c.uid === selected.uid)) queue(selected, false, 0);
    burned.forEach((card, i) => queue(card, true, i));
    return burned.length;
  }

  update(dt: number) {
    for (let i = this.count - 1; i >= 0; i--) {
      const card = this.cards[i]!;
      card.age += dt;
      if (card.age >= card.life) this.cards.splice(i, 1);
    }
  }

  draw(p: Paint) {
    for (const card of this.cards) drawDeparture(p, card);
  }

  clearAll() {
    this.cards.length = 0;
    this.observed = undefined;
  }
}
