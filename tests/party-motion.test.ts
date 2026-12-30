import { describe, expect, it, vi } from 'vitest';
import { makeTeam, teamStep, type Seat, type TeamAction } from '../src/core/team.js';
import { PartyMotion } from '../src/ui/party-motion.js';
import { VfxManager } from '../src/ui/vfx.js';
import { CardFlames } from '../src/ui/card-flames.js';

function match(local: Seat) {
  const t = makeTeam({
    unitId: 'U1+U4+U5',
    size: 4,
    simultaneous: true,
    seed: 'motion',
    rank: 'study',
  });
  expect(teamStep(t, 0, { type: 'route', index: 0 })).toBe(true);
  const fx = new VfxManager(),
    hand = new CardFlames();
  const motion = new PartyMotion(fx, hand);
  // Different cards very commonly have the same UID on two devices.
  t.players.forEach((p, i) => {
    const b = p.battle!;
    b.hand = [
      {
        uid: 'shared',
        defId: i === 0 ? 'card_vector_strike' : 'card_freebody_guard',
        upgraded: false,
      },
    ];
    b.litCardUids = ['shared'];
    b.enemies[0]!.hp = 200;
  });
  function step(i: Seat, a: TeamAction, accepted = true) {
    const done = motion.observe(t, i, a, local, 0);
    const ok = teamStep(t, i, a);
    done?.(ok);
    expect(ok).toBe(accepted);
  }
  const play = (seat: Seat, charge = false) => step(seat, { type: 'play', uid: 'shared', charge });
  function submit(owner: Seat, actor: Seat = owner) {
    const q = t.live!.pending[owner]!.question;
    step(actor, {
      type: 'answer',
      answer:
        q.kind === 'mcq'
          ? { kind: q.kind, selectedIndex: q.correctIndex }
          : { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit },
    });
  }
  return { t, fx, hand, motion, step, play, submit };
}
describe('Simultaneous card presentation', () => {
  it('never borrows the viewer’s identically numbered card; readiness does not cancel a hit', () => {
    const { fx, hand, motion, step, play } = match(0);
    play(1);
    expect(fx.clip?.spell?.defId).toBe('card_freebody_guard');
    expect(fx.clip?.team?.active).toBe(1);
    expect(hand.count).toBe(0);
    play(0);
    const hit = fx.clip;
    expect(hit?.spell?.defId).toBe('card_vector_strike');
    expect(hand.count).toBe(1);
    play(2);
    step(0, { type: 'pass' });
    step(0, { type: 'pass' });
    expect(fx.clip).toBe(hit);
    expect(hand.count).toBe(1);
    expect(motion.pulse(2)).toBeGreaterThan(0);
    motion.update(1);
    hand.update(1);
    fx.update(1);
    expect(motion.pulse(2)).toBe(0);
    expect(hand.active).toBe(false);
    expect(fx.clip).toBeUndefined();
  });
  it('isolates guard while answering and while reading the explanation', () => {
    const { t, fx, hand, step, play, submit } = match(0);
    const initial = t.players[0].battle!.playerBuffer;
    play(0, true);
    play(1);
    submit(0);
    play(2);
    expect(t.players[0].battle!.playerBuffer).toBeGreaterThan(initial);
    expect(fx.clip).toBeUndefined();
    expect(hand.count).toBe(0);
    step(0, { type: 'continue' });
    expect(fx.clip?.guard).toBe(0);
    expect(fx.clip?.charged).toBe(true);
    expect(fx.clip?.spell?.defId).toBe('card_vector_strike');
    expect(hand.count).toBe(1);
  });
  it.each([0, 1, 2] as const)(
    'relay answers move cards on the caster’s device only, viewer %i',
    (viewer) => {
      const { step, fx, hand, play, submit } = match(viewer);
      const departure = vi.spyOn(hand, 'play');
      play(0, true);
      step(0, { type: 'relay', to: 1 });
      submit(0, 1);
      expect(departure).not.toHaveBeenCalled();
      step(1, { type: 'continue' });
      expect(fx.clip?.team?.active).toBe(0);
      expect(fx.clip?.spell?.defId).toBe('card_vector_strike');
      expect(departure).toHaveBeenCalledTimes(viewer === 0 ? 1 : 0);
      expect(hand.count).toBe(viewer === 0 ? 1 : 0);
    },
  );
  it('does not animate a rejected request', () => {
    const { fx, hand, motion, step } = match(0);
    step(0, { type: 'play', uid: 'missing', charge: false }, false);
    expect(fx.clip).toBeUndefined();
    expect(hand.count).toBe(0);
    expect(motion.pulse(0)).toBe(0);
  });
});
