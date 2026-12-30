import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { questionsFor } from '../src/core/academy.js';
import {
  makeTeam,
  resumeTeam,
  teamStep,
  type Seat,
  type PartySize,
  type TeamAction,
  type TeamSave,
} from '../src/core/team.js';
import type { PeerWire } from '../src/platform/peer.js';
import { TeamController } from '../src/ui/team-controller.js';

const config = { size: 4, seed: 'FUSION-201', rank: 'study', unitId: 'U1' } as const;

// Charge the actual bolts dealt by this seed, 2 + 2 + 1 per seat in the
// first battle. No edits to streaks, questions or energy.
function earnBonus() {
  const t = makeTeam({ ...config, simultaneous: true, fusion: true });
  const go = (seat: Seat, action: TeamAction) => {
    if (!teamStep(t, seat, action)) throw Error('invalid fixture move ' + t.save.moves.length);
  };
  go(0, { type: 'route', index: 0 });
  const hands = [
    [8, 10, 8, 5],
    [3, 2, 6, 6],
    [7, 5, 5, 11],
    [6, 1, 7, 10],
    [10, 6, 5, 11],
  ];
  for (const [i, hand] of hands.entries()) {
    for (const seat of [0, 1, 2, 3] as const) {
      go(seat, { type: 'play', uid: 'C' + hand[seat], charge: true });
      const q = t.live!.pending[seat]!.question;
      go(seat, {
        type: 'answer',
        answer:
          q.kind === 'mcq'
            ? { kind: q.kind, selectedIndex: q.correctIndex }
            : { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit },
      });
      if (t.fusion?.phase === 'armed') return t.save;
      go(seat, { type: 'continue' });
    }
    if (i % 2) for (const seat of [0, 1, 2, 3] as const) go(seat, { type: 'pass' });
  }
  throw Error('missing trial fixture');
}
const earned = earnBonus();

type Packet = { from: number; to?: number; data: any };
function room(size: PartySize = 4, save?: TeamSave, hold = false, returning?: TeamController[]) {
  const queue: Packet[] = [];
  const peers = returning ?? Array.from({ length: size }, () => new TeamController());
  const wires: PeerWire[] = [];
  const host = peers[0]!;
  if (save) host.saved = structuredClone(save);
  for (const [i, c] of peers.entries()) {
    const wire: PeerWire = {
      host: i === 0,
      close: vi.fn(),
      lost() {},
      receive() {},
      send(data, to) {
        queue.push({ from: i, to, data: JSON.parse(JSON.stringify(data)) });
      },
    };
    wires.push(wire);
    c.openRoom = (_, ready) => ready(wire);
    c.connect(i === 0, { ...config, size }, undefined, i === 0 && !!save);
  }
  const flush = () => {
    while (queue.length) {
      const { from, to, data } = queue.shift()!;
      if (from) wires[0]!.receive(data, from);
      else
        wires.forEach((wire, i) => {
          if (i && (to === undefined || to === i)) wire.receive(structuredClone(data), 0);
        });
    }
  };
  const synced = () => {
    for (const peer of peers) {
      expect(peer.waiting).toBe(false);
      expect(peer.session).toEqual(host.session);
    }
    expect(resumeTeam(host.session!.save)).toEqual(host.session);
  };
  if (!hold) flush();
  return { peers, wires, queue, flush, host, synced };
}
function playTo(end = earned.moves.length) {
  const r = room();
  for (const { seat, action } of earned.moves.slice(0, end)) {
    r.peers[seat]!.act(action);
    r.flush();
  }
  expect(r.host.revision).toBe(end);
  return r;
}
function trial() {
  const r = playTo();
  expect(r.host.session?.fusion?.streaks).toEqual([5, 5, 5, 5]);
  for (const c of r.peers) if (c.view?.feedback) c.act({ type: 'continue' });
  r.flush();
  expect(r.host.session?.fusion?.phase).toBe('trial');
  expect(r.peers.map((c) => c.remaining())).toEqual([30000, 30000, 30000, 30000]);
  return r;
}
function answer(c: TeamController, wrong = false) {
  const q = c.session!.live!.pending[c.seat!]!.question;
  if (q.kind !== 'mcq') throw Error('expected trial choice');
  const key = questionsFor(q.course!).find((item) => item.id === q.id)!.options[0]!;
  const index = q.options.indexOf(key);
  if (index < 0) throw Error('missing solution');
  return {
    type: 'answer' as const,
    answer: { kind: q.kind, selectedIndex: (index + +wrong) % 4 },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('四人合体 · 联机资格', () => {
  it('requires three distinct transport IDs and rejects incompatible rules before launch', () => {
    const { host, wires, queue } = room(4, undefined, true);
    const hello = queue[0]!.data;
    const wire = wires[0]!;
    for (const from of [1, 1, 2, undefined, 0, 4, 1.5])
      wire.receive({ ...hello, seat: 3, preferred: 3 }, from);
    expect(host.session).toBeNull();
    wire.receive({ ...hello, rules: 'academy-5.0.0' }, 3);
    expect(host.disconnected).toBe(true);
    expect(host.session).toBeNull();
    wire.receive(hello, 3);
    expect(host.session).toBeNull();
  });

  it('never opts in a smaller room, a shared device or a pre-fusion save', () => {
    for (const size of [2, 3, 4] as const) {
      const local = new TeamController();
      local.start({ ...config, size, fusion: true });
      expect(local.session!.fusion).toBeUndefined();
      expect(local.saved!.config.fusion).toBeUndefined();
      if (size < 4) expect(room(size).host.session!.fusion).toBeUndefined();
      const old = room(size, local.saved!);
      expect(old.host.session!.fusion).toBeUndefined();
      old.synced();
    }
  });

  it('persists the switch to local before local answers can be counted on another host', () => {
    for (const mode of ['offline', 'resume'] as const) {
      const { host } = playTo(earned.moves.length - 2);
      expect(host.session!.fusion?.phase).toBe('building');
      host[mode]();
      expect(host.session!.fusion).toBeUndefined();
      expect(host.saved!.moves.at(-1)).toEqual({ seat: 0, action: { type: 'offline' } });
      const rejoined = room(4, host.saved!);
      expect(rejoined.host.session!.fusion).toBeUndefined();
      rejoined.synced();
    }
    const { host } = playTo();
    host.offline();
    expect(host.session!.fusion).toMatchObject({ phase: 'active', multiplier: 6 });
    expect(room(4, host.saved!).host.session).toEqual(host.session);
  });
});

describe('四人合体 · 试炼同题与临时选择', () => {
  it('records one local mistake only after the other three seats have locked', () => {
    const { peers, flush } = trial();
    const notes = watchNotebook();
    peers[1]!.act(answer(peers[1]!, true));
    flush();
    expect(notes).toHaveLength(0);
    for (const i of [0, 2, 3]) peers[i]!.act(answer(peers[i]!));
    flush();
    expect(notes).toHaveLength(1);
  });
  it('broadcasts edits without advancing the replay and reveals results only on the last lock', () => {
    const { host, peers, flush, synced, wires, queue } = trial();
    const t = host.session!;
    const rev = host.revision;
    const prior = structuredClone(t.save);
    const q = t.live!.pending[0]!.question;
    expect(q).not.toHaveProperty('correctIndex');
    expect(t.live!.pending.every((p) => p?.question.id === q.id)).toBe(true);
    peers.forEach((c, i) => c.pickFusion(i));
    flush();
    for (const c of peers) expect(c.fusionChoices()).toEqual([0, 1, 2, 3]);
    vi.advanceTimersByTime(3400);
    peers[1]!.pickFusion(3);
    const pick = queue.find((m) => m.data.type === 'pick')!.data;
    flush();
    expect(host.trialRemaining()).toBe(26600);
    for (const c of peers) expect(c.fusionChoices()).toEqual([0, 3, 2, 3]);
    expect(t.save).toEqual(prior);
    const selected = answer(peers[1]!);
    peers[1]!.act(selected);
    flush();
    expect(host.revision).toBe(rev + 1);
    expect(t.fusion!.answers.every((v) => v === null)).toBe(true);
    expect(t.stats.map((s) => s.attempts)).toEqual([5, 5, 5, 5]);
    expect(t.live!.feedback.every((f) => f === null)).toBe(true);
    peers[1]!.pickFusion(0);
    wires[0]!.receive({ ...pick, at: host.revision, index: 0, sequence: pick.sequence + 1 }, 1);
    flush();
    for (const c of peers) expect(c.fusionChoices()[1]).toBe(selected.answer.selectedIndex);
    for (const i of [0, 2, 3]) peers[i]!.act(answer(peers[i]!));
    flush();
    expect(t.fusion?.answers).toEqual([true, true, true, true]);
    expect(t.live!.feedback.every((f) => f?.result.correct)).toBe(true);
    expect(t.fusion?.multiplier).toBe(12);
    host.pickFusion(0);
    expect(queue).toHaveLength(0);
    synced();
  });
  it('drops forged, stale and unsubmitted previews', () => {
    const { host, peers, queue, flush, wires } = trial();
    peers[1]!.pickFusion(1);
    const { data: pick } = queue.shift()!;
    for (const bad of [
      { ...pick, seat: 2 },
      { ...pick, index: -1 },
      { ...pick, index: 0.5 },
      { ...pick, index: 4 },
      { ...pick, at: 0 },
      { ...pick, scope: 'different question' },
      { ...pick, sequence: 3 },
    ])
      wires[0]!.receive(bad, 1);
    wires[0]!.receive(pick, 2);
    expect(host.fusionChoices()).toEqual([null, null, null, null]);
    wires[0]!.receive(pick, 1);
    wires[0]!.receive({ ...pick, index: 2 }, 1);
    flush();
    expect(host.fusionChoices()).toEqual([null, 1, null, null]);
    vi.advanceTimersByTime(30000);
    flush();
    expect(host.fusionChoices()).toEqual([null, null, null, null]);
    expect(host.session!.fusion?.answers).toEqual([false, false, false, false]);
    expect(host.session!.fusion?.multiplier).toBe(6);
  });
});
describe('四人合体 · 房主收件时间', () => {
  it('does not extend the submission window after a backwards wall-clock change', () => {
    const { host, flush, synced } = trial();
    host.act(answer(host));
    flush();
    vi.setSystemTime(Date.now() - 60000);
    vi.advanceTimersByTime(5000);
    flush();
    expect(host.session!.fusion?.answers).toEqual([true, false, false, false]);
    synced();
  });

  it('earns the trial from a new room, accepts overlapping correct answers at 4.999 s and keeps the result', () => {
    const { host, peers, flush, synced } = trial();
    vi.advanceTimersByTime(9100);
    peers[2]!.act(answer(peers[2]!));
    vi.advanceTimersByTime(780); // queued in transit, not yet received by the host
    flush();
    expect(peers.map((p) => p.trialRemaining())).toEqual([5000, 5000, 5000, 5000]);
    expect(peers[2]!.remaining()).toBe(0);
    vi.advanceTimersByTime(3000);
    host.act(answer(host));
    flush();
    expect(host.trialRemaining()).toBe(2000);
    vi.advanceTimersByTime(1999);
    for (const i of [1, 3]) peers[i]!.act(answer(peers[i]!));
    flush();
    expect(host.session!.fusion).toMatchObject({ phase: 'active', multiplier: 12 });
    expect(host.trialRemaining()).toBe(0);
    synced();
    const saved = structuredClone(host.saved!);
    host.resume();
    expect(host.session).toEqual(resumeTeam(saved));
  });

  it.each([false, true])(
    'settles late replies before the next frame, first wrong = %s',
    (wrong) => {
      const { peers, host, flush, synced } = trial();
      host.act(answer(host, wrong));
      flush();
      peers[2]!.act(answer(peers[2]!));
      peers[3]!.act(answer(peers[3]!));
      vi.setSystemTime(Date.now() + 5000); // no timer callback and no animation frame
      flush();
      expect(host.session!.fusion).toMatchObject({
        phase: 'active',
        multiplier: 6,
        answers: [!wrong, false, false, false],
      });
      expect(host.session!.live!.feedback.slice(1).every((f) => f?.answer.timedOut)).toBe(true);
      const rev = host.revision;
      vi.advanceTimersByTime(30000);
      host.tick();
      expect(host.revision).toBe(rev);
      synced();
    },
  );

  it('does not restart the 30 s limit for a late first answer or wait for rendering', () => {
    const { peers, host, flush, synced } = trial();
    vi.advanceTimersByTime(29000);
    peers[1]!.act(answer(peers[1]!));
    flush();
    expect(host.trialRemaining()).toBe(1000);
    vi.advanceTimersByTime(1000);
    flush();
    expect(host.session!.fusion?.answers).toEqual([false, true, false, false]);
    expect(host.session!.fusion?.multiplier).toBe(6);
    synced();
  });

  it('expires a completely silent room and a host response at exactly 30 s', () => {
    const { host, flush, synced } = trial();
    const selected = answer(host);
    vi.setSystemTime(Date.now() + 30000);
    host.act(selected);
    flush();
    expect(host.session!.live!.feedback.every((f) => f?.answer.timedOut)).toBe(true);
    expect(host.session!.fusion?.multiplier).toBe(6);
    synced();
  });

  it('one wrong reply locks 6 even with three prompt correct replies and an early continue', () => {
    const { host, peers, flush, synced } = trial();
    peers[1]!.act(answer(peers[1]!, true));
    flush();
    expect(host.trialRemaining()).toBe(5000);
    host.act(answer(host));
    peers[2]!.act(answer(peers[2]!));
    peers[3]!.act(answer(peers[3]!));
    peers[1]!.act({ type: 'continue' });
    flush();
    expect(host.session!.fusion?.answers).toEqual([true, false, true, true]);
    expect(host.session!.fusion?.multiplier).toBe(6);
    expect(host.session!.live!.feedback[1]?.result.correct).toBe(false);
    synced();
  });

  it('rejects identity, time, timeout, offline, pre-trial, duplicate and cross-room requests', () => {
    const { peers, host, wires, queue, flush, synced } = trial();
    const sender = peers[1]!;
    sender.act(answer(sender));
    const request = queue.shift()!.data;
    const before = host.revision;
    const otherRoom = trial();
    otherRoom.wires[0]!.receive(request, 1);
    expect(otherRoom.host.revision).toBe(before);
    const wire = wires[0]!;
    wire.receive(request, 2);
    for (const patch of [
      { seat: 2 },
      { at: before - 1 },
      { at: before + 1 },
      { sentAt: Date.now() - 100000 },
      { action: { type: 'offline' } },
      { action: { type: 'relay', to: 2 } },
      { action: { type: 'answer', answer: { kind: 'mcq', timedOut: true } } },
      { action: { type: 'answer', answer: { kind: 'mcq', selectedIndex: 4 } } },
      { action: { type: 'answer', answer: { ...request.action.answer, time: 0 } } },
    ])
      wire.receive({ ...request, ...patch }, 1);
    flush();
    expect(host.revision).toBe(before);
    expect(host.trialRemaining()).toBe(30000);
    wire.receive(request, 1);
    wire.receive(request, 1);
    flush();
    expect(host.revision).toBe(before + 1);
    expect(host.session!.fusion?.locked).toEqual([false, true, false, false]);
    expect(host.session!.fusion?.answers).toEqual([null, null, null, null]);
    synced();
  });
});

function watchNotebook() {
  const notes: string[] = [];
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem(key: string, contents: string) {
      if (key.startsWith('ial_tower_wrong_v4_')) notes.push(contents);
    },
  });
  return notes;
}

describe('四人合体 · 中断与续档', () => {
  it('only the actual responder gets a notebook entry for an interrupted relay', () => {
    const { host, wires, flush } = playTo(2);
    const notes = watchNotebook();
    host.act({ type: 'relay', to: 1 });
    flush();
    wires[0]!.lost();
    expect(notes).toHaveLength(0);
    wires[1]!.lost();
    expect(notes).toHaveLength(1);
    wires[1]!.lost();
    expect(notes).toHaveLength(1);
  });
  it('restores verified seats even out of order and resets only a substitute', () => {
    const r = playTo();
    const [h, a, b, c] = r.peers as [
      TeamController,
      TeamController,
      TeamController,
      TeamController,
    ];
    r.wires.forEach((w) => w.lost());
    const restored = room(4, h.saved!, false, [h, c, b, a]);
    expect(restored.peers.map((c) => c.seat)).toEqual([0, 3, 2, 1]);
    expect(h.session!.fusion?.streaks).toEqual([5, 5, 5, 5]);
    restored.synced();
    restored.wires.forEach((w) => w.lost());
    const changed = room(4, h.saved!, false, [h, new TeamController(), c, a]);
    expect(changed.peers.map((c) => c.seat)).toEqual([0, 2, 3, 1]);
    expect(h.session!.fusion?.streaks).toEqual([5, 5, 0, 5]);
    expect(h.session!.fusion?.roundCorrect).toEqual([true, true, false, true]);
    expect(h.session!.fusion?.phase).toBe('building');
    expect(h.saved!.moves.at(-1)?.action).toEqual({ type: 'replace', seat: 2 });
    changed.synced();
  });
  it('cannot carry streaks into a new roster or restart a pending ordinary question', () => {
    const withoutMembers = room(4, earned);
    expect(withoutMembers.host.session!.fusion?.streaks).toEqual([0, 0, 0, 0]);
    withoutMembers.synced();
    const r = playTo(earned.moves.length - 1);
    expect(r.host.session!.live!.pending[3]).toBeTruthy();
    r.wires.forEach((w) => w.lost());
    const resumed = room(4, r.host.saved!, false, r.peers);
    expect(resumed.host.session!.live!.feedback[3]?.answer.timedOut).toBe(true);
    expect(resumed.host.session!.fusion?.streaks).toEqual([5, 5, 5, 0]);
    resumed.synced();
  });

  it.each(['disconnect', 'leave', 'offline', 'resume', 'rehost'] as const)(
    'closes only unanswered seats on %s, without reopening the trial',
    (mode) => {
      const { peers, host, flush, wires } = trial();
      peers[2]!.act(answer(peers[2]!));
      flush();
      const saved = structuredClone(host.saved!);
      if (mode === 'disconnect') wires[0]!.lost();
      else if (mode !== 'rehost') host[mode]();
      const rejoined = room(4, mode === 'rehost' ? saved : host.saved!);
      const t = rejoined.host.session!;
      expect(t.fusion).toMatchObject({
        phase: 'active',
        multiplier: 6,
        answers: [false, false, true, false],
      });
      expect(t.live!.feedback.map((f) => !!f?.answer.timedOut)).toEqual([true, true, false, true]);
      expect(t.save.moves.length).toBe(saved.moves.length + 3);
      expect(rejoined.host.trialRemaining()).toBe(0);
      for (const c of rejoined.peers) c.act({ type: 'continue' });
      rejoined.flush();
      expect(t.live!.feedback.every((f) => f === null)).toBe(true);
      rejoined.synced();
      expect(room(4, t.save).host.session).toEqual(t);
    },
  );
});
