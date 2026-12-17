import type { BattleState } from './types.js';

// Per-action observations belong to the view. Never serialize them with the run,
// send them across a room, or advance a seeded generator to create particles.
export type Impact = {
  kind: 'strike' | 'retaliation' | 'ongoing' | 'brace' | 'break' | 'crack';
  enemy: string;
  lost: number;
  blocked: number;
};
const listeners = new WeakMap<BattleState, Impact[]>();

export function beginImpacts(b: BattleState): Impact[] {
  const events: Impact[] = [];
  listeners.set(b, events);
  return events;
}
export function noteImpact(b: BattleState, kind: Impact['kind'], enemy: string, lost = 0, blocked = 0) {
  listeners.get(b)?.push({ kind, enemy, lost, blocked });
}
export function endImpacts(b: BattleState) {
  listeners.delete(b);
}
