import { afterEach, describe, expect, it, vi } from 'vitest';
import { FUSION_STREAK } from '../src/core/fusion.js';
import { ownerOf, viewOf } from '../src/core/simultaneous.js';
import { makeTeam, seats, teamStep, type Seat, type TeamAction } from '../src/core/team.js';
import { CardFlames } from '../src/ui/card-flames.js';
import { fusionJoints, fusionPose, fusionScene } from '../src/ui/fusion-robot.js';
import { PartyMotion } from '../src/ui/party-motion.js';
import { VfxManager } from '../src/ui/vfx.js';

afterEach(() => vi.unstubAllGlobals());

function room(power: 6 | 12, viewer: Seat = 0) {
  const t = makeTeam({
    size: 4,
    simultaneous: true,
    fusion: true,
    unitId: 'U1',
    seed: 'rig',
    rank: 'study',
  });
  t.fusion!.phase = 'armed';
  t.fusion!.streaks.fill(FUSION_STREAK);
  t.fusion!.roundCorrect.fill(true);
  expect(teamStep(t, 0, { type: 'route', index: 0 })).toBe(true);
  const fx = new VfxManager(),
    hand = new CardFlames(),
    motion = new PartyMotion(fx, hand);
  const frame = (time: number) => fusionScene({ time }, viewOf(t, viewer), fx.clip);
  const step = (seat: Seat, action: TeamAction) => {
    const observe = motion.observe(t, seat, action, viewer, 0);
    const ok = teamStep(t, seat, action);
    observe?.(ok);
    expect(ok).toBe(true);
  };
  const answer = (seat: Seat, miss = false) => {
    const q = t.live!.pending[ownerOf(t, seat)]!.question;
    step(seat, {
      type: 'answer',
      answer: miss
        ? { kind: q.kind, timedOut: true }
        : q.kind === 'mcq'
          ? { kind: q.kind, selectedIndex: q.correctIndex }
          : { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit },
    });
  };
  expect(frame(0)).toBeUndefined();
  // Trial prompts do not expose grading keys. Use the normal timeout flow
  // and choose the visual variant explicitly once the feedback is ready.
  for (const i of seats(t)) answer(i, true);
  expect(t.fusion!.phase).toBe('active');
  t.fusion!.multiplier = power;
  expect(fx.clip).toBeUndefined();
  expect(frame(1)).toBeUndefined(); // wait for the trial explanation
  for (const i of seats(t)) {
    step(i, { type: 'continue' });
    const b = t.players[i]!.battle!;
    b.hand = [
      { uid: 'hit', defId: 'card_vector_strike', upgraded: false },
      { uid: 'guard', defId: 'card_freebody_guard', upgraded: false },
      { uid: 'again', defId: 'card_vector_strike', upgraded: false },
    ];
    b.litCardUids = ['hit'];
    b.enemies[0]!.hp = b.enemies[0]!.maxHp = 1000;
    b.energy = 5;
  }
  const play = (i: Seat, uid = 'hit', charge = false) => step(i, { type: 'play', uid, charge });
  return { t, fx, hand, frame, step, answer, play };
}

describe('Four-pilot fusion presentation', () => {
  it.each([6, 12] as const)(
    'merges once after the trial and releases after the last ×%i impact',
    (power) => {
      const { t, fx, frame, play } = room(power);
      const saved = JSON.stringify(t);
      expect(frame(3)).toMatchObject({ power, join: 0, unfold: 0 });
      expect(frame(3.28)?.pulse).toBeCloseTo(1);
      expect(frame(4)).toMatchObject({ join: 1, unfold: 1, pulse: 0 });
      expect(JSON.stringify(t)).toBe(saved);
      for (const i of seats(t)) {
        play(i);
        const clip = fx.clip!;
        expect(clip.fusion).toBe(power);
        expect(clip.team?.active).toBe(i);
        expect(clip.team?.fusion?.used[i]).toBe(false);
        expect(t.fusion?.used[i]).toBe(true);
        fx.update(clip.beats[0]!.at);
        expect(frame(5)).toMatchObject({ power, unfold: 1 });
        fx.update(clip.life - clip.age - 0.1);
        if (i === 3) expect(frame(6)!.unfold).toBeLessThan(1);
        else expect(frame(6)!.unfold).toBe(1);
        fx.update(1);
      }
      expect(t.fusion?.phase).toBe('spent');
      expect(frame(7)).toBeUndefined();
    },
  );

  it('preserves prior contacts across all four concurrent strikes and never burns a remote card', () => {
    const { t, fx, hand, play } = room(12);
    for (const i of seats(t)) play(i);
    expect(fx.clip?.carry.map((h) => [h.owner, h.fusion])).toEqual([
      [0, 12],
      [1, 12],
      [2, 12],
    ]);
    expect(fx.clip?.team?.active).toBe(3);
    expect(hand.count).toBe(1);
  });

  it('holds the winning blow after the live battle has changed to rewards', () => {
    const { t, fx, play } = room(6);
    t.players[0].battle!.enemies[0]!.hp = 1;
    play(0);
    expect(t.phase).toBe('rewards');
    const clip = fx.clip!;
    expect(clip.finishing).toBe(true);
    fx.update(clip.beats[0]!.at);
    expect(fusionScene({ time: 9 }, clip.team, clip)).toMatchObject({ power: 6, unfold: 1 });
    expect(clip.run.battle!.enemies[0]!.hp).toBe(1);
    expect(fx.enemies([])[0]!.hp).toBe(0);
  });

  it('protects the current pose from a remote guard and spends the glow only on a real hit', () => {
    const { t, fx, play } = room(6);
    t.players[0].battle!.enemies[0]!.buffer = 500;
    play(0);
    const first = fx.clip!;
    expect(first.fusion).toBe(6);
    expect(first.beats[0]?.lost).toBe(0);
    play(1, 'guard');
    expect(fx.clip).toBe(first);
    expect(t.fusion!.used[1]).toBe(false);
    play(0, 'again');
    expect(fx.clip?.fusion).toBeUndefined();
  });

  it('holds a relay strike for its explanation and attributes it to the caster', () => {
    const { fx, step, answer, play } = room(12, 1);
    play(0, 'hit', true);
    step(0, { type: 'relay', to: 1 });
    answer(1);
    expect(fx.clip).toBeUndefined();
    step(1, { type: 'continue' });
    expect(fx.clip).toMatchObject({ fusion: 12, charged: true, team: { active: 0 } });
  });

  it('has a stationary first frame and no rollback animation in reduced motion', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
    const { frame, t, fx, play } = room(6);
    expect(frame(0)).toMatchObject({ reduced: true, join: 1, unfold: 1, pulse: 0 });
    for (const i of seats(t)) play(i);
    fx.update(fx.clip!.life - 0.05);
    expect(frame(9)).toMatchObject({ reduced: true, join: 1, unfold: 1, pulse: 0 });
  });

  it('keeps the blade socket in the chest and moves both hands with the attack pose', () => {
    const idle = fusionJoints(fusionPose(0, 0, 0, 0, false), 160);
    const hit = fusionJoints(fusionPose(0, 1, 0, 0, false), 160);
    const draw = fusionJoints(fusionPose(0, 0, 0, 0, true, { grip: 1, draw: 1, sweep: 0 }), 160);
    expect(hit.fist.x).toBeGreaterThan(idle.fist.x);
    expect(draw.socket).toEqual(idle.socket);
    expect(draw.hilt.x).toBeGreaterThan(draw.socket.x);
    expect(draw.hilt.y).toBeLessThan(draw.socket.y);
  });
});
