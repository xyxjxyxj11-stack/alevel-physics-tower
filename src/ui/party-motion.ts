import { canReceive, ownerOf } from '../core/simultaneous.js';
import type { Seat, TeamAction, TeamSession } from '../core/team.js';
import { sound } from '../platform/sound.js';
import type { CardFlames } from './card-flames.js';
import { reducedMotion, type VfxManager } from './vfx.js';

// A turn is simultaneous. Four hands may use identical card UIDs. Resolve
// ownership before the step, while a quiz relay still points at its caster.
export class PartyMotion {
  private readonly light = [0, 0, 0, 0];
  private delayed?: { owner: Seat; correct: boolean; card: boolean };
  constructor(
    private fx: VfxManager,
    private flames: CardFlames,
  ) {}
  pulse = (seat: number) => this.light[seat] ?? 0;
  update(dt: number) {
    for (let i = 0; i < this.light.length; i++) {
      if (this.light[i]) this.light[i] = Math.max(0, this.light[i]! - dt * 2.4);
    }
  }
  clear() {
    this.light.fill(0);
    this.delayed = undefined;
  }
  observe(t: TeamSession, seat: Seat, a: TeamAction, local: Seat | null, page: number) {
    const owner = ownerOf(t, seat);
    const ownHand = !t.live || local === null || owner === local;
    const visible = ownHand || seat === local;
    // The answer, not "continue", is the atomic game move. Play exactly the
    // recorded result after the learner finishes reading the explanation.
    if (a.type === 'continue') {
      const delayed = this.delayed;
      if (!delayed || delayed.owner !== owner) return;
      return (ok: boolean) => {
        if (!ok) return;
        this.delayed = undefined;
        this.fx.play({ type: 'answer', correct: delayed.correct });
        if (delayed.card && this.flames.play() > 0) sound.playBurn();
      };
    }
    if (
      t.phase !== 'battle' ||
      (a.type !== 'play' && a.type !== 'answer' && a.type !== 'pass' && a.type !== 'aid')
    )
      return;
    if (a.type === 'play' && a.charge) return; // opening a question costs no card
    const pass = a.type === 'pass';
    if (t.live && pass && (t.live.ready[seat] || t.live.ready.some((yes, i) => i !== seat && !yes)))
      return; // toggling readiness must not cut off an ongoing spell
    const source = pass && t.live ? t.leader : owner;
    const run = t.players[source];
    const board = run?.battle;
    if (!run || !board) return;
    const announce = (ok: boolean) => {
      if (ok && !pass) this.light[owner] = reducedMotion() ? 0.55 : 1;
    };
    // The synchronization trial has its own reveal and never casts a card.
    if (a.type === 'answer' && t.live?.pending[owner]?.purpose === 'fusion') return announce;
    // Do not interrupt another local action. In a quiet arena a teammate's
    // spell still uses the correct pilot, but never removes a local hand card.
    if (this.delayed || (!visible && !pass && local !== null && !canReceive(t, local)))
      return announce;
    // A near-simultaneous fusion strike may replace the pose but the previous
    // contact is still drawn and sounded by VfxManager. Ordinary casts wait.
    const busy = !visible && !pass && !!this.fx.clip;
    if (busy && (t.fusion?.phase !== 'active' || t.fusion.used[owner] || a.type === 'aid'))
      return announce;
    // Relay responders share the animation, but their own hand is already
    // back on screen by the time they dismiss the caster's explanation.
    const card =
      ownHand &&
      (a.type === 'play' || (a.type === 'answer' && board.pendingQuiz?.purpose === 'charge_card'));
    this.fx.watch(run, { ...t, active: source });
    if (card) this.flames.watch(run, page, a.type === 'play' ? a.uid : undefined);
    return (ok: boolean) => {
      if (!ok) {
        this.fx.unwatch();
        return;
      }
      announce(true);
      if (busy && !t.fusion?.used[owner]) {
        this.fx.unwatch();
        return;
      }
      if (a.type === 'answer') {
        const result = t.live ? t.live.feedback[owner] : t.feedback;
        const correct = !!result?.result.correct;
        if (visible) {
          this.fx.freeze();
          this.delayed = { owner, correct, card };
        } else this.fx.play({ type: 'answer', correct });
      } else {
        this.fx.play(a.type === 'play' ? a : { type: a.type === 'aid' ? 'aid' : 'pass' });
        if (card && a.type === 'play' && this.flames.play(a.uid) > 0) sound.playBurn();
      }
    };
  }
}
