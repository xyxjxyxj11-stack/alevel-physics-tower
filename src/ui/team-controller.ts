import { ownerOf, viewOf, canReceive, settled } from '../core/simultaneous.js';
import { FUSION_WINDOW_MS } from '../core/fusion.js';
import type { OpenRoom, PeerWire } from '../platform/peer.js';
import { formatSubmissionSummary } from '../core/battle-engine.js';
import {
  makeTeam,
  MAX_MOVES,
  seats,
  nextSeat,
  isSeat,
  resumeTeam,
  teamActor,
  teamStep,
  type TeamAction,
  type TeamSession,
  type Seat,
  type TeamConfig,
  type TeamSave,
} from '../core/team.js';
import { recordWrongQuestionToStorage, storageGet, storageSet } from '../platform/adapter.js';

const KEY = 'ial_party_save_v5';
const LAST_SEAT = 'ial_party_seat_v5';
const MEMBERSHIP = 'ial_party_members_v5';
const RULESET = 'academy-5.2.0';
const newTag = () => crypto.getRandomValues(new Uint32Array(4)).join('-');
type Membership = { seed: string; tags: string[] };
type Pick = { type: 'pick'; at: number; scope: string; sequence: number; index: number };
type TrialClock = {
  at: number;
  origin: number;
  alarm?: ReturnType<typeof setTimeout>;
  choices: (number | null)[];
  sequences: number[];
};

// An unanswered trial or streak question cannot get a new time allowance
// on a different connection. Only accepted answers survive an interruption.
function closeOpenQuizzes(t: TeamSession) {
  const f = t.fusion;
  if (!f || (f.phase !== 'trial' && f.phase !== 'building')) return;
  for (const seat of seats(t)) {
    const pending = t.live!.pending[seat];
    if (pending && !f.locked[seat])
      teamStep(t, t.live!.responders[seat]!, {
        type: 'answer',
        answer: { kind: pending.question.kind, timedOut: true },
      });
  }
}
function switchToLocal(t: TeamSession) {
  closeOpenQuizzes(t);
  if (t.fusion?.phase === 'building' || t.fusion?.phase === 'armed')
    teamStep(t, 0, { type: 'offline' });
}

function noteMistake(feedback: TeamSession['feedback'] | undefined) {
  if (!feedback || feedback.result.correct) return;
  const { question, answer } = feedback;
  recordWrongQuestionToStorage(question, formatSubmissionSummary(question, answer));
}

export class TeamController {
  public session: TeamSession | null = null;
  public wire: PeerWire | null = null;
  public seat: Seat | null = null;
  public openRoom?: OpenRoom;
  public deadline = 0;
  private clocks: number[] = [];
  private roomId = '';
  private trial?: TrialClock;
  private member = storageGet<Membership | null>(MEMBERSHIP, null);
  public waiting = false;
  public disconnected = false;
  public onChange: (newGame: boolean, last?: TeamAction) => void = () => {};
  public report: (msg: string) => void = () => {};
  // Runs at the actual commit boundary on every device. Never animate a request
  // which might still be rejected by the host, or a move replayed on reconnect.
  public observeMove?: (
    team: TeamSession,
    seat: Seat,
    action: TeamAction,
  ) => ((accepted: boolean) => void) | undefined;
  public saved = storageGet<TeamSave | null>(
    KEY,
    storageGet(
      'ial_duo_save_v4',
      storageGet(
        'ial_duo_save_v3',
        storageGet(
          'ial_duo_save_v2_relics',
          storageGet(
            'ial_duo_save_v2_lightning',
            storageGet('ial_duo_save_v2_unlimited', storageGet('ial_duo_save_v2', null)),
          ),
        ),
      ),
    ),
  );
  private lastSync = 0;
  private handshake?: ReturnType<typeof setTimeout>;

  private remember(tags: string[]) {
    this.member = { seed: this.session!.save.config.seed, tags };
    storageSet(MEMBERSHIP, this.member);
  }
  private closeWire() {
    const wire = this.wire;
    this.wire = null;
    if (!wire) return;
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', wire.lost);
    wire.close();
  }
  start(config: TeamConfig) {
    this.leave();
    // A new 3/4 player hotseat uses the same round log as a network
    // room, so moving that save online enables simultaneous control.
    const { fusion: _networkOnly, ...local } = config;
    this.session = makeTeam((local.size ?? 2) > 2 ? { ...local, simultaneous: true } : local);
    this.update(true);
  }
  resume() {
    if (!this.saved) return;
    try {
      this.leave();
      this.session = resumeTeam(this.saved);
      switchToLocal(this.session);
      this.update(true);
    } catch {
      this.report('组队存档无法还原，单人存档不受影响');
    }
  }
  leave() {
    clearTimeout(this.handshake);
    this.interruptQuizzes();
    this.closeWire();
    this.seat = null;
    this.session = null;
    this.waiting = false;
    this.disconnected = false;
    this.deadline = 0;
    this.clocks = [];
    this.roomId = '';
  }
  offline() {
    clearTimeout(this.handshake);
    this.interruptQuizzes();
    if (this.session) switchToLocal(this.session);
    this.closeWire();
    this.roomId = '';
    this.seat = null;
    this.waiting = false;
    this.disconnected = false;
    this.update(false);
  }
  connect(host: boolean, config: TeamConfig, invite?: string, resume = false) {
    if (!this.openRoom) {
      this.report('请打开网页版联机');
      return;
    }
    if (host && resume && !this.saved) {
      this.report('没有可继续的组队存档');
      return;
    }
    const size = host ? ((resume ? this.saved?.config : config)?.size ?? 2) : 2;
    this.openRoom(
      host,
      (wire) => {
        this.leave();
        this.wire = wire;
        this.seat = host ? 0 : 1;
        const fail = (event?: Event) => {
          if ((event as PageTransitionEvent | undefined)?.persisted) return;
          if (this.wire !== wire) return;
          clearTimeout(this.handshake);
          this.closeWire();
          if (!this.session) this.seat = null;
          this.waiting = false;
          this.disconnected = true;
          this.interruptQuizzes();
          this.report(this.session ? '已断开，可在本机继续' : '连接未完成，请重新建房');
          this.onChange(false);
        };
        wire.lost = fail;
        if (typeof window !== 'undefined') window.addEventListener('pagehide', fail);
        this.handshake = setTimeout(fail, 30000);
        // Transport IDs are assigned by the host, independent of the role
        // requested by a returning guest. Never trust a request's own seat.
        const preferences = new Map<number, number>();
        const returning = new Map<number, string>();
        const assigned = new Map<number, Seat>();
        let badge = '';
        const sendInit = () => {
          if (!this.session) return;
          const { config, moves, legacyMoves, preLightningMoves, preRelicMoves } =
            this.session.save;
          for (const [peer, seat] of assigned)
            wire.send(
              {
                type: 'init',
                seat,
                roomId: this.roomId,
                badge: this.session.fusion ? this.member?.tags?.[seat] : undefined,
                version: this.session.save.version,
                config,
                rules: RULESET,
                legacyMoves,
                preLightningMoves,
                preRelicMoves,
              },
              peer,
            );
          for (let i = 0; i < moves.length; i += 60)
            wire.send({ type: 'history', at: i, moves: moves.slice(i, i + 60) });
          wire.send({ type: 'ready', at: moves.length, remaining: this.times() });
        };
        // Host serializes commands. All players regenerate all gameplay from
        // the same initial seed and log. No profiles or notebooks are shared.
        let restoring: TeamSave | null = null;
        wire.receive = (msg, from = host && size === 2 ? 1 : 0) => {
          if (!msg || typeof msg !== 'object' || this.wire !== wire) return;
          if (!host && from !== 0) return;
          if (msg.type === (host ? 'hello' : 'init') && msg.rules !== RULESET) {
            fail();
            this.report('队员游戏版本不同，请刷新至同一版本再组队');
            return;
          }
          if (host) {
            if (!Number.isInteger(from) || from < 1 || from >= size) return;
            if (msg.type === 'hello' && !this.session) {
              if (preferences.has(from)) return;
              preferences.set(from, msg.preferred);
              if (typeof msg.badge === 'string') returning.set(from, msg.badge);
              if (preferences.size !== size - 1) return;
              // Matching a code alone cannot overwrite a previous save.
              clearTimeout(this.handshake);
              try {
                // Three distinct transport-assigned guest IDs are required.
                // A saved game keeps its original rules even in a new room.
                const t = resume
                  ? resumeTeam(this.saved!)
                  : makeTeam({
                      ...config,
                      size,
                      simultaneous: true,
                      fusion: size === 4 || undefined,
                    });
                if (t.players.length !== size) throw Error('队伍人数不符');
                closeOpenQuizzes(t);
                if (t.fusion?.phase === 'trial') throw Error('试炼记录无法结算');
                // Bind requests to this connection, including same-seed rematches.
                if (t.fusion) this.roomId = newTag();
                this.session = t;
              } catch {
                fail();
                return;
              }
              const vacant = seats(this.session).slice(1);
              const f = this.session.fusion;
              if (f) {
                // Tags are random for this run only. The host keeps the roster
                // outside the replay. Each guest learns only their own tag.
                const old = this.member;
                const tags =
                  resume &&
                  old?.seed === this.session.save.config.seed &&
                  Array.isArray(old.tags) &&
                  old.tags.length === size &&
                  old.tags.every((s) => typeof s === 'string' && s.length > 0)
                    ? old.tags
                    : [];
                for (const [peer, tag] of returning) {
                  const match = vacant.findIndex((s) => tag && tags[s] === tag);
                  if (match >= 0) assigned.set(peer, vacant.splice(match, 1)[0]!);
                }
                if (resume && (f.phase === 'building' || f.phase === 'armed')) {
                  const replaced = tags.length ? vacant : seats(this.session);
                  for (const seat of replaced)
                    if (f.streaks[seat] || f.roundCorrect[seat])
                      teamStep(this.session, 0, { type: 'replace', seat });
                }
                this.remember(seats(this.session).map(newTag));
              }
              if (resume)
                for (const [peer, wanted] of preferences) {
                  if (
                    !assigned.has(peer) &&
                    isSeat(this.session, wanted) &&
                    vacant.includes(wanted)
                  ) {
                    assigned.set(peer, wanted);
                    vacant.splice(vacant.indexOf(wanted), 1);
                  }
                }
              for (let peer = 1; peer < size; peer++)
                if (!assigned.has(peer)) assigned.set(peer, vacant.shift()!);
              this.update(true);
              sendInit();
              return;
            }
            const sender = assigned.get(from);
            if (!this.session || sender === undefined) return;
            if (msg.type !== 'request' && msg.type !== 'pick') return;
            // A backgrounded host may receive a command before its next animation frame.
            // Settle an expired quiz first, so relay or a late reply cannot beat the timer.
            const receivedAt = this.now();
            this.checkTimers(receivedAt);
            if (this.wire !== wire) return;
            if (msg.type === 'pick') {
              if (Object.keys(msg).length === 5 && this.acceptPick(sender, msg))
                wire.send({ ...msg, seat: sender, at: this.revision });
              return;
            }
            // Independent assists may cross on the wire. Revalidate against
            // current resources only if nobody has played or passed since.
            const concurrentAid =
              msg.action?.type === 'aid' &&
              Number.isInteger(msg.at) &&
              msg.at >= 0 &&
              msg.at < this.revision &&
              this.revision - msg.at < size &&
              this.session.save.moves.slice(msg.at).every((m) => m.action.type === 'aid');
            // The other three players may have acted since this input.
            // The same hand, question or reward must still belong to sender.
            const current = this.session.live
              ? Number.isInteger(msg.at) &&
                msg.at >= (this.trial?.at ?? 0) &&
                msg.at <= this.revision &&
                msg.scope === this.scope(sender) &&
                !this.session.save.moves.slice(msg.at).some((m) => m.seat === sender)
              : concurrentAid || msg.at === this.revision;
            if (
              !current ||
              (msg.seat !== undefined && msg.seat !== sender) ||
              (this.trial && (msg.action?.type !== 'answer' || Object.keys(msg).length !== 4)) ||
              (msg.action?.type === 'answer' && msg.action.answer?.timedOut) ||
              JSON.stringify(msg.action ?? {}).length > 400 ||
              !this.commit(sender, msg.action, receivedAt)
            )
              wire.send({ type: 'reject', at: this.revision }, from);
            return;
          }
          if (
            msg.type === 'init' &&
            [2, 3, 4, 5].includes(msg.version) &&
            !restoring &&
            !this.session
          ) {
            if (!Number.isInteger(msg.seat) || msg.seat < 1 || msg.seat > 3) {
              fail();
              return;
            }
            this.seat = msg.seat;
            this.roomId = typeof msg.roomId === 'string' ? msg.roomId : '';
            badge = typeof msg.badge === 'string' ? msg.badge : '';
            restoring = {
              version: msg.version,
              config: msg.config,
              moves: [],
              legacyMoves: msg.legacyMoves,
              preLightningMoves: msg.preLightningMoves,
              preRelicMoves: msg.preRelicMoves,
            };
            return;
          }
          if (
            msg.type === 'history' &&
            restoring &&
            msg.at === restoring.moves.length &&
            Array.isArray(msg.moves) &&
            msg.moves.length <= 60 &&
            restoring.moves.length + msg.moves.length <= MAX_MOVES
          ) {
            restoring.moves.push(...msg.moves);
            return;
          }
          if (msg.type === 'ready' && restoring && msg.at === restoring.moves.length) {
            clearTimeout(this.handshake);
            try {
              const restored = resumeTeam(restoring);
              if (!isSeat(restored, this.seat)) throw Error('座位无效');
              if (restored.fusion?.phase === 'trial' || (restored.fusion && !this.roomId))
                throw Error('试炼不可重新计时');
              this.session = restored;
              if (badge && restored.fusion) this.remember([badge]);
              storageSet(LAST_SEAT, this.seat);
            } catch {
              fail();
              return;
            }
            restoring = null;
            this.update(true);
            this.alignTimer(msg.remaining);
            return;
          }
          if (!this.session) return;
          if (msg.type === 'pick' && isSeat(this.session, msg.seat)) {
            this.acceptPick(msg.seat, msg);
            return;
          }
          if (msg.type === 'reject') {
            this.waiting = false;
            this.report('队伍状态已改变，请重新选择');
            this.onChange(false);
            return;
          }
          if (msg.type === 'timer' && msg.at === this.revision) {
            this.alignTimer(msg.remaining);
            return;
          }
          if (msg.type !== 'commit') return;
          if (msg.at !== this.revision || !this.step(msg.seat, msg.action)) {
            fail();
            return;
          }
          if (msg.seat === this.seat) this.waiting = false;
          this.update(false, msg.action);
          this.alignTimer(msg.remaining);
        };
        if (!host)
          wire.send({
            type: 'hello',
            rules: RULESET,
            preferred: storageGet(LAST_SEAT, 0),
            badge:
              this.saved?.config?.fusion &&
              this.member?.seed === this.saved.config.seed &&
              this.member?.tags?.length === 1
                ? this.member.tags[0]
                : undefined,
          });
      },
      invite,
      size,
    );
  }
  get revision() {
    return this.session?.save.moves.length ?? 0;
  }
  canAct(seat: Seat) {
    return (
      !this.disconnected &&
      !this.waiting &&
      (this.seat === null || this.seat === seat) &&
      !(this.trial && this.session?.fusion?.locked[seat])
    );
  }
  get view() {
    return this.session ? viewOf(this.session, this.seat) : null;
  }
  private scope(seat: Seat) {
    const t = this.session!;
    if (!t.live) return '';
    const i = ownerOf(t, seat);
    const q = t.live.pending[i],
      f = t.live.feedback[i];
    const focus = q
      ? ['question', q.purpose, q.question.id]
      : f
        ? ['feedback', f.question.id]
        : [t.phase, t.players[i]!.battle?.turn, t.live.ready[i]];
    return JSON.stringify([t.stage, i, t.live.responders[i], ...focus, this.roomId]);
  }
  // Previews are transient. Their scope includes the connection, owner,
  // responder and exact question. Only a real answer locks a choice.
  private acceptPick(seat: Seat, pick: Pick) {
    const trial = this.trial;
    const t = this.session;
    if (
      !trial ||
      !t ||
      t.fusion?.phase !== 'trial' ||
      t.fusion.locked[seat] ||
      !Number.isInteger(pick.at) ||
      pick.at < trial.at ||
      pick.at > this.revision ||
      pick.scope !== this.scope(seat) ||
      pick.sequence !== trial.sequences[seat]! + 1 ||
      ![0, 1, 2, 3].includes(pick.index)
    )
      return false;
    trial.choices[seat] = pick.index;
    trial.sequences[seat] = pick.sequence;
    return true;
  }
  pickFusion(index: number) {
    if (this.wire?.recovering) return;
    const seat = this.seat;
    if (!this.trial || seat === null || !this.canAct(seat)) return;
    this.tick();
    if (!this.wire || !this.trial || this.trial.choices[seat] === index) return;
    const pick: Pick = {
      type: 'pick',
      at: this.revision,
      scope: this.scope(seat),
      sequence: this.trial.sequences[seat]! + 1,
      index,
    };
    if (this.acceptPick(seat, pick)) this.wire.send(this.guest ? pick : { ...pick, seat });
  }
  fusionChoices(): (number | null)[] {
    const f = this.session?.fusion;
    return (
      f?.picks.map((pick, i) => (f.locked[i] ? pick : (this.trial?.choices[i] ?? null))) ?? [
        null,
        null,
        null,
        null,
      ]
    );
  }
  get supportSeat(): Seat | undefined {
    const t = this.session;
    if (t?.live && t.phase === 'battle') {
      const seat = this.seat ?? t.active;
      return this.canAct(seat) && canReceive(t, seat) && !t.assisted[seat] ? seat : undefined;
    }
    if (!t || t.phase !== 'battle' || t.feedback || t.players[t.active]!.battle?.pendingQuiz)
      return;
    for (let s = nextSeat(t); s !== t.active; s = nextSeat(t, s))
      if (!t.assisted[s] && this.canAct(s)) return s;
  }
  private get guest() {
    return this.seat !== null && this.seat !== 0;
  }
  act(action: TeamAction) {
    if (this.wire?.recovering) return;
    const t = this.session;
    if (!t || action.type === 'offline' || action.type === 'replace') return;
    const receivedAt = this.now();
    const seat = action.type === 'aid' ? this.supportSeat : teamActor(this.view!);
    if (seat === undefined || !this.canAct(seat)) return;
    if (!this.guest) {
      const before = this.scope(seat),
        revision = this.revision;
      this.checkTimers(receivedAt);
      if (this.disconnected || this.session !== t) return;
      if (t.live ? before !== this.scope(seat) : revision !== this.revision) return;
    }
    if (this.trial && (action.type !== 'answer' || action.answer?.timedOut)) return;
    if (this.guest && this.wire) {
      this.waiting = true;
      this.wire.send({ type: 'request', at: this.revision, scope: this.scope(seat), action });
      return;
    }
    if (!this.commit(seat, action, receivedAt)) this.report('当前行动不可用');
  }
  private step(seat: Seat, action: TeamAction) {
    const t = this.session;
    if (!t || !isSeat(t, seat) || !action || typeof action !== 'object') return false;
    if (action.type === 'offline' || action.type === 'replace') return false;
    const finish = this.observeMove?.(t, seat, action);
    const ok = teamStep(t, seat, action);
    finish?.(ok);
    return ok;
  }
  private commit(seat: Seat, action: TeamAction, receivedAt = this.now()) {
    if (!this.step(seat, action)) return false;
    this.update(false, action, receivedAt);
    this.wire?.send({
      type: 'commit',
      seat,
      action,
      at: this.revision - 1,
      remaining: this.times(),
    });
    return true;
  }
  private update(fresh: boolean, action?: TeamAction, receivedAt = this.now()) {
    const t = this.session;
    if (!t) return;
    const resolving = this.trial && t.fusion?.phase !== 'trial';
    if (t.live) {
      const now = this.now();
      const opening = !this.trial && t.fusion?.phase === 'trial';
      if (opening) {
        this.trial = {
          at: this.revision,
          origin: now - Math.floor(performance.now()),
          choices: t.players.map(() => null),
          sequences: t.players.map(() => 0),
        };
      }
      if (resolving) this.resetTrialClock();
      // The first valid answer can only shorten the original deadline.
      const first =
        this.trial && action?.type === 'answer' && t.fusion!.locked.filter(Boolean).length === 1;
      const cap = first ? receivedAt + FUSION_WINDOW_MS : Infinity;
      this.clocks = t.live.pending.map((q, i) => {
        if (!q || (this.trial && t.fusion!.locked[i])) return 0;
        const existing = !fresh && !opening && this.clocks[i];
        return Math.min(existing || now + q.timeLimitSec * 1000, cap);
      });
      if (this.trial && !this.guest && (opening || first)) this.armAlarm(this.trial);
    } else {
      const pending = t.players[t.active]!.battle?.pendingQuiz;
      if (!pending) this.deadline = 0;
      else if (!this.deadline || fresh) this.deadline = Date.now() + pending.timeLimitSec * 1000;
    }
    // All four trial verdicts become visible in the final commit. Record
    // the local learner's mistake even when someone else submitted last.
    const actor = resolving ? this.seat : t.save.moves.at(-1)?.seat;
    const feedback = t.live && actor != null ? t.live.feedback[ownerOf(t, actor)] : t.feedback;
    if (action?.type === 'answer' && (this.seat === null || this.seat === feedback?.seat))
      noteMistake(feedback);
    this.saveProgress();
    this.onChange(fresh, action);
  }
  saveProgress(): boolean {
    const t = this.session;
    if (!t) return false;
    // Store an explicit null at the end so an imported v2.0.x game stays retired.
    this.saved = settled(t) ? null : t.save;
    return storageSet(KEY, this.saved);
  }
  // A suspended host must catch up by wall time. A backwards wall-clock
  // correction must not buy time either, so also keep a monotonic floor.
  private now() {
    const wall = Date.now();
    if (!this.trial) return wall;
    const elapsed = Math.floor(performance.now());
    this.trial.origin = Math.max(this.trial.origin, wall - elapsed);
    return this.trial.origin + elapsed;
  }
  private alignTimer(ms: number | number[]) {
    const now = this.now();
    if (Array.isArray(ms)) {
      this.clocks = this.clocks.map((time, i) =>
        time && Number.isFinite(ms[i]) ? Math.min(time, now + Math.max(0, ms[i]!)) : time,
      );
    } else if (this.deadline && Number.isFinite(ms))
      this.deadline = now + Math.min(180000, Math.max(0, ms));
  }
  private times() {
    const now = this.now();
    return this.session?.live
      ? this.clocks.map((time) => Math.max(0, time - now))
      : this.remaining();
  }
  remaining() {
    const t = this.session;
    const time = t?.live ? (this.clocks[ownerOf(t, this.seat ?? t.active)] ?? 0) : this.deadline;
    return Math.max(0, time - this.now());
  }
  trialRemaining() {
    return this.trial ? Math.max(0, Math.max(...this.clocks) - this.now()) : 0;
  }
  private armAlarm(trial: TrialClock) {
    clearTimeout(trial.alarm);
    trial.alarm = setTimeout(() => {
      if (this.trial !== trial) return;
      this.tick();
      if (this.trial === trial && this.trialRemaining() > 0) this.armAlarm(trial);
    }, this.trialRemaining());
  }
  private resetTrialClock() {
    clearTimeout(this.trial?.alarm);
    this.trial = undefined;
  }
  private interruptQuizzes() {
    this.resetTrialClock();
    const t = this.session;
    if (!t?.fusion || !t.live?.pending.some(Boolean)) return;
    const before = t.save.moves.length;
    const me = this.seat;
    const prior = me !== null ? t.live.feedback[ownerOf(t, me)] : null;
    closeOpenQuizzes(t);
    if (before === t.save.moves.length) return;
    this.clocks.fill(0);
    if (me !== null) {
      const feedback = t.live.feedback[ownerOf(t, me)];
      if (feedback !== prior && feedback?.seat === me) noteMistake(feedback);
    }
    this.saveProgress();
  }
  tick() {
    this.checkTimers(this.now());
  }
  private checkTimers(now: number) {
    if (this.disconnected || !this.session || this.guest) return;
    if (this.session.live) {
      const l = this.session.live;
      if (!this.clocks.some(Boolean)) return;
      for (const i of seats(this.session)) {
        const q = l.pending[i];
        if (q && this.clocks[i] && this.clocks[i]! <= now)
          this.commit(l.responders[i]!, {
            type: 'answer',
            answer: { kind: q.question.kind, timedOut: true },
          });
      }
      if (this.wire && now - this.lastSync > 2000) {
        this.lastSync = now;
        this.wire.send({ type: 'timer', remaining: this.times(), at: this.revision });
      }
      return;
    }
    if (!this.deadline) return;
    const q = this.session.players[this.session.active]!.battle?.pendingQuiz?.question;
    if (!q) return;
    if (this.remaining() <= 0) {
      this.commit(teamActor(this.session), {
        type: 'answer',
        answer: { kind: q.kind, timedOut: true },
      });
    } else if (this.wire && Date.now() - this.lastSync > 2000) {
      this.lastSync = Date.now();
      this.wire.send({ type: 'timer', remaining: this.times(), at: this.revision });
    }
  }
}
