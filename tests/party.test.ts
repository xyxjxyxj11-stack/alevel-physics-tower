import { describe, it, expect, vi } from 'vitest';
import { TeamController } from '../src/ui/team-controller.js';
import type { PeerWire } from '../src/platform/peer.js';
import {
  makeTeam,
  teamStep,
  resumeTeam,
  seats,
  teamActor,
  teamStop,
  type Seat,
  type TeamConfig,
  type TeamAction,
  type TeamSession,
  type PartySize,
} from '../src/core/team.js';
import { viewOf, teamPending, settled } from '../src/core/simultaneous.js';
import { canChargeCard, getCardDef, getCardStats } from '../src/core/battle-engine.js';
import { getCatalogForUnit } from '../src/core/catalog.js';
import { SeededRng } from '../src/core/prng.js';
import { duoBot } from '../scripts/duo-balance.js';
import type { Question, QuizSubmission } from '../src/core/types.js';

const config: TeamConfig = { size: 4, seed: 'SYNC', rank: 'study', unitId: 'U1+U4+U5' };
function charge(t: TeamSession, i: Seat): TeamAction {
  const p = t.players[i]!,
    b = p.battle!,
    cat = getCatalogForUnit(p.unitId);
  const card = b.hand.find(
    (c) =>
      canChargeCard(b, c, getCardDef(cat, c.defId)) &&
      getCardStats(getCardDef(cat, c.defId), c.upgraded).cost <= b.energy,
  );
  if (!card) throw Error('fixture has no lightning ' + i);
  return { type: 'play', uid: card.uid, charge: true };
}
function answer(q: Question): QuizSubmission {
  return q.kind === 'mcq'
    ? { kind: 'mcq', selectedIndex: q.correctIndex }
    : { kind: 'numeric', numericInput: q.numericAnswer, selectedUnit: q.correctUnit };
}
function room(size: PartySize = 4, old?: TeamSession) {
  const messages: (() => void)[] = [];
  const peers = Array.from({ length: size }, () => new TeamController());
  const host = peers[0]!,
    wires: PeerWire[] = [];
  if (old) host.saved = old.save;
  for (const [i, c] of peers.entries()) {
    const wire: PeerWire = {
      host: i === 0,
      lost: vi.fn(),
      receive: vi.fn(),
      close: vi.fn(),
      send(message, to) {
        const serialized = JSON.stringify(message);
        messages.push(() => {
          if (i === 0)
            wires.forEach((w, j) => {
              if (j && (!to || to === j)) w.receive(JSON.parse(serialized), 0);
            });
          else wires[0]!.receive(JSON.parse(serialized), i);
        });
      },
    };
    wires.push(wire);
    c.openRoom = (_, ready) => ready(wire);
    c.connect(!i, { ...config, size }, undefined, !!old);
  }
  const flush = () => {
    while (messages.length) messages.shift()!();
  };
  flush();
  const synced = () => {
    for (const c of peers) {
      expect(c.waiting).toBe(false);
      expect(c.session).toEqual(host.session);
    }
  };
  return { peers, host, flush, synced, wires };
}
describe('2–4 player expedition', () => {
  it('commits four overlapping questions, answers and ready signals once each', () => {
    const { peers, host, flush, synced } = room();
    expect(peers.map((p) => p.seat)).toEqual([0, 1, 2, 3]);
    const t = host.session!;
    host.act({ type: 'route', index: 0 });
    flush();
    for (const c of peers) c.act(charge(c.session!, c.seat!));
    flush();
    synced();
    const ids = peers.map((c) => teamPending(c.view!)!.question.id);
    expect(new Set(ids).size).toBe(4);
    for (const c of peers)
      c.act({ type: 'answer', answer: answer(teamPending(c.view!)!.question) });
    flush();
    synced();
    expect(t.stats.map((s) => s.correct)).toEqual([1, 1, 1, 1]);
    for (const c of peers) c.act({ type: 'continue' });
    flush();
    synced();
    if (t.phase === 'battle') {
      for (const c of peers.slice(1)) c.act({ type: 'pass' });
      flush();
      synced();
      expect(t.players.every((p) => p.battle!.turn === 1)).toBe(true);
      expect(t.live!.ready).toEqual([false, true, true, true]);
      host.act({ type: 'pass' });
      flush();
      synced();
      expect(t.players.map((p) => p.battle!.turn)).toEqual([2, 2, 2, 2]);
    }
    expect(resumeTeam(t.save)).toEqual(t);
    peers.forEach((p) => p.leave());
  });
  it('can answer a relay while two teammates are solving other problems, without extending the clock', () => {
    vi.useFakeTimers();
    try {
      const { peers, host, flush, synced } = room();
      host.act({ type: 'route', index: 0 });
      flush();
      const t = host.session!;
      host.act(charge(t, 0));
      flush();
      const left = host.remaining();
      vi.advanceTimersByTime(3200);
      peers[2]!.act(charge(t, 2));
      peers[1]!.act(charge(t, 1));
      flush();
      expect(teamStep(t, 0, { type: 'relay', to: 2 })).toBe(false);
      host.act({ type: 'relay', to: 3 });
      flush();
      synced();
      expect(peers[3]!.remaining()).toBe(left - 3200);
      expect(peers[3]!.view!.active).toBe(0);
      expect(teamActor(peers[3]!.view!)).toBe(3);
      vi.advanceTimersByTime(120000);
      host.tick();
      flush();
      synced();
      expect(t.stats.map((s) => s.attempts)).toEqual([0, 1, 1, 1]);
      expect(t.live!.feedback.filter(Boolean)).toHaveLength(3);
      expect(t.live!.feedback[0]!.answer.timedOut).toBe(true);
      peers.forEach((p) => p.leave());
    } finally {
      vi.useRealTimers();
    }
  });
  it('one shared retaliation after the final confirmation, with cancel and protection against repeated packets', () => {
    const { peers, host, flush, synced, wires } = room();
    host.act({ type: 'route', index: 0 });
    flush();
    const t = host.session!;
    peers[3]!.act({ type: 'pass' });
    flush();
    expect(teamStep(t, 3, charge(t, 3))).toBe(false);
    peers[3]!.act({ type: 'pass' });
    flush();
    expect(t.live!.ready.every((v) => !v)).toBe(true);
    const stale = t.save.moves.length;
    for (const c of peers) c.act({ type: 'pass' });
    flush();
    synced();
    expect(t.players.map((p) => p.battle!.turn)).toEqual([2, 2, 2, 2]);
    expect(new Set(t.players.map((p) => p.hp)).size).toBe(1);
    expect(t.players[0].hp).toBeLessThan(80);
    wires[0]!.receive(
      {
        type: 'request',
        at: stale,
        seat: 3,
        scope: JSON.stringify([0, 1, null, 'battle', 1, false]),
        action: { type: 'pass' },
      },
      1,
    );
    flush();
    synced();
    expect(t.live!.ready.every((v) => !v)).toBe(true);
    peers.forEach((p) => p.leave());
  });
  it('retains pending quizzes after a knockout, allows concurrent rewards and one reward per player', () => {
    const t = makeTeam({ ...config, simultaneous: true });
    const go = (i: Seat, a: TeamAction) => expect(teamStep(t, i, a)).toBe(true);
    go(0, { type: 'route', index: 0 });
    go(2, charge(t, 2));
    go(3, charge(t, 3));
    const q = teamPending(viewOf(t, 2))!.question;
    const run = t.players[0],
      b = run.battle!;
    b.enemies[0]!.hp = 1;
    const atk = b.hand.find(
      (c) => getCardDef(getCatalogForUnit(run.unitId), c.defId).category === 'attack',
    )!;
    go(0, { type: 'play', uid: atk.uid, charge: false });
    expect(t.phase).toBe('rewards');
    go(1, { type: 'reward', index: 3 });
    expect(teamStep(t, 1, { type: 'reward', index: 3 })).toBe(false);
    expect(teamStep(t, 2, { type: 'reward', index: 0 })).toBe(false);
    go(2, { type: 'answer', answer: answer(q) });
    go(3, { type: 'answer', answer: answer(teamPending(viewOf(t, 3))!.question) });
    for (const i of [3, 2] as const) {
      expect(t.stats[i]!.correct).toBe(1);
      go(i, { type: 'continue' });
      go(i, { type: 'reward', index: 0 });
    }
    go(0, { type: 'reward', index: 2 });
    expect(t.phase).toBe('route');
    expect(t.leader).toBe(1);
    expect(t.players.every((p) => p.gold === 20)).toBe(true);
  });
  it('keeps a playable final save until the last outstanding answer or timeout, without extra damage', () => {
    const c = new TeamController();
    c.start(config);
    c.act({ type: 'route', index: 0 });
    const t = c.session!;
    t.stage = 59;
    // End the game with two other hands still answering.
    for (const i of [2, 3] as const) expect(teamStep(t, i, charge(t, i))).toBe(true);
    const b = t.players[0].battle!;
    b.enemies[0]!.hp = 1;
    const atk = b.hand.find(
      (x) => getCardDef(getCatalogForUnit(t.players[0].unitId), x.defId).category === 'attack',
    )!;
    expect(teamStep(t, 0, { type: 'play', charge: false, uid: atk.uid })).toBe(true);
    expect(t.phase).toBe('victory');
    expect(settled(t)).toBe(false);
    c.saveProgress();
    expect(c.saved).toBe(t.save);
    expect(teamStep(t, 2, { type: 'relay', to: 1 })).toBe(false);
    const q = teamPending(viewOf(t, 2))!.question;
    expect(teamStep(t, 2, { type: 'answer', answer: answer(q) })).toBe(true);
    expect(settled(t)).toBe(false);
    expect(
      teamStep(t, 3, {
        type: 'answer',
        answer: { kind: teamPending(viewOf(t, 3))!.question.kind, timedOut: true },
      }),
    ).toBe(true);
    expect(settled(t)).toBe(true);
    expect(t.stats[2]!.correct).toBe(1);
    expect(t.stats[3]!.attempts).toBe(1);
    expect(t.stats[2]!.hits + t.stats[3]!.hits).toBe(0);
    c.saveProgress();
    expect(c.saved).toBeNull();
    c.leave();
  });
  it.each([2, 3, 4] as const)(
    '%i seats can finish a 60-floor run with an identical remote replay',
    (size) => {
      const t = makeTeam({ ...config, seed: 'play-' + size, size, simultaneous: true }),
        rng = new SeededRng('play');
      const bosses: number[] = [];
      while (
        !['victory', 'defeat'].includes(t.phase) ||
        (t.phase === 'victory' && t.live?.responders.some((s) => s !== null))
      ) {
        if (t.phase === 'route' && !teamStop(t) && (t.stage + 1) % 20 === 0)
          bosses.push(t.stage + 1);
        duoBot(t, 0.96, rng);
      }
      expect(bosses).toEqual([20, 40, 60]);
      expect(t.phase).toBe('victory');
      expect(t.stats.every((s) => s.attempts && s.cards)).toBe(true);
      expect(resumeTeam(t.save)).toEqual(t);
      const { peers, synced } = room(size, t);
      synced();
      peers.forEach((p) => p.leave());
    },
  );
  it.each([3, 4] as const)(
    'same-device %i player saves rotate through each hand and reward',
    (size) => {
      const t = makeTeam({ ...config, size }),
        rng = new SeededRng('shared');
      teamStep(t, 0, { type: 'route', index: 0 });
      for (const seat of seats(t)) {
        expect(t.active).toBe(seat);
        expect(teamStep(t, seat, { type: 'pass' })).toBe(true);
      }
      expect(t.players.every((p) => p.battle?.turn === 2)).toBe(true);
      for (let i = 0; i < 250; i++) duoBot(t, 0.92, rng);
      expect(t.stats.every((s) => s.cards && s.attempts)).toBe(true);
      expect(resumeTeam(t.save)).toEqual(t);
    },
  );
  it('rejects a fifth player, invalid counts, invalid seats and forged saved modes', () => {
    for (const size of [1, 5, 3.5, 0, '4', null])
      expect(() => makeTeam({ ...config, size: size as PartySize })).toThrow();
    const t = makeTeam(config);
    for (const seat of [-1, 4, 2.5, '1'])
      expect(teamStep(t, seat as Seat, { type: 'route', index: 0 })).toBe(false);
    expect(() => resumeTeam({ ...t.save, version: 4 })).toThrow();
    expect(() => resumeTeam({ ...t.save, config: { ...config, size: undefined } })).toThrow();
  });
});
