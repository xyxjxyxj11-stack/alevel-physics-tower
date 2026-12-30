import { ownerOf, viewOf, canReceive, settled } from '../core/simultaneous.js';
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
const RULESET = 'academy-5.0.0';
export class TeamController {
  public session: TeamSession | null = null;
  public wire: PeerWire | null = null;
  public seat: Seat | null = null;
  public openRoom?: OpenRoom;
  public deadline = 0;
  private clocks: number[] = [];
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

  start(config: TeamConfig) {
    this.leave();
    // A new 3/4 player hotseat uses the same round log as a network
    // room, so moving that save online enables simultaneous control.
    this.session = makeTeam((config.size ?? 2) > 2 ? { ...config, simultaneous: true } : config);
    this.update(true);
  }
  resume() {
    if (!this.saved) return;
    try {
      this.leave();
      this.session = resumeTeam(this.saved);
      this.update(true);
    } catch {
      this.report('组队存档无法还原，单人存档不受影响');
    }
  }
  leave() {
    clearTimeout(this.handshake);
    const wire = this.wire;
    this.wire = null;
    wire?.close();
    this.seat = null;
    this.session = null;
    this.waiting = false;
    this.disconnected = false;
    this.deadline = 0;
    this.clocks = [];
  }
  offline() {
    clearTimeout(this.handshake);
    const wire = this.wire;
    this.wire = null;
    wire?.close();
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
    const size = host ? ((resume ? this.saved?.config : config)?.size ?? 2) : 2;
    this.openRoom(
      host,
      (wire) => {
        this.leave();
        this.wire = wire;
        this.seat = host ? 0 : 1;
        const fail = () => {
          if (this.wire !== wire) return;
          clearTimeout(this.handshake);
          this.wire = null;
          if (!this.session) this.seat = null;
          wire.close();
          this.waiting = false;
          this.disconnected = true;
          this.report(this.session ? '已断开，可在本机继续' : '连接未完成，请重新建房');
          this.onChange(false);
        };
        wire.lost = fail;
        this.handshake = setTimeout(fail, 30000);
        // Transport IDs are assigned by the host, independent of the role
        // requested by a returning guest. Never trust a request's own seat.
        const preferences = new Map<number, number>();
        const assigned = new Map<number, Seat>();
        const sendInit = () => {
          if (!this.session) return;
          const { config, moves, legacyMoves, preLightningMoves, preRelicMoves } =
            this.session.save;
          for (const [peer, seat] of assigned)
            wire.send(
              {
                type: 'init',
                seat,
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
        wire.receive = (msg, from = 1) => {
          if (!msg || typeof msg !== 'object' || this.wire !== wire) return;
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
              if (preferences.size !== size - 1) return;
              // Matching a code alone cannot overwrite a previous save.
              clearTimeout(this.handshake);
              try {
                this.session =
                  resume && this.saved
                    ? resumeTeam(this.saved)
                    : makeTeam({ ...config, simultaneous: true });
              } catch {
                fail();
                return;
              }
              const vacant = seats(this.session).slice(1);
              if (resume)
                for (const [peer, wanted] of preferences) {
                  if (isSeat(this.session, wanted) && vacant.includes(wanted)) {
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
            if (msg.type !== 'request' || !this.session || sender === undefined) return;
            // A backgrounded host may receive a command before its next animation frame.
            // Settle an expired quiz first, so relay or a late reply cannot beat the timer.
            this.tick();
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
                msg.at >= 0 &&
                msg.at <= this.revision &&
                msg.scope === this.scope(sender) &&
                !this.session.save.moves.slice(msg.at).some((m) => m.seat === sender)
              : concurrentAid || msg.at === this.revision;
            if (
              !current ||
              JSON.stringify(msg.action ?? {}).length > 400 ||
              !this.commit(sender, msg.action)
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
              this.session = restored;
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
          wire.send({ type: 'hello', rules: RULESET, preferred: storageGet(LAST_SEAT, 0) });
      },
      invite,
      size,
    );
  }
  get revision() {
    return this.session?.save.moves.length ?? 0;
  }
  canAct(seat: Seat) {
    return !this.disconnected && !this.waiting && (this.seat === null || this.seat === seat);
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
      ? ['question', q.question.id]
      : f
        ? ['feedback', f.question.id]
        : [t.phase, t.players[i]!.battle?.turn, t.live.ready[i]];
    return JSON.stringify([t.stage, i, t.live.responders[i], ...focus]);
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
    const t = this.session;
    if (!t) return;
    const seat = action.type === 'aid' ? this.supportSeat : teamActor(this.view!);
    if (seat === undefined || !this.canAct(seat)) return;
    if (!this.guest) {
      const before = this.scope(seat),
        revision = this.revision;
      this.tick();
      if (t.live ? before !== this.scope(seat) : revision !== this.revision) return;
    }
    if (this.guest && this.wire) {
      this.waiting = true;
      this.wire.send({ type: 'request', at: this.revision, scope: this.scope(seat), action });
      return;
    }
    if (!this.commit(seat, action)) this.report('当前行动不可用');
  }
  private step(seat: Seat, action: TeamAction) {
    const t = this.session;
    if (!t || !isSeat(t, seat) || !action || typeof action !== 'object') return false;
    const finish = this.observeMove?.(t, seat, action);
    const ok = teamStep(t, seat, action);
    finish?.(ok);
    return ok;
  }
  private commit(seat: Seat, action: TeamAction) {
    if (!this.step(seat, action)) return false;
    this.update(false, action);
    this.wire?.send({
      type: 'commit',
      seat,
      action,
      at: this.revision - 1,
      remaining: this.times(),
    });
    return true;
  }
  private update(fresh: boolean, action?: TeamAction) {
    const t = this.session;
    if (!t) return;
    if (t.live) {
      const now = Date.now();
      this.clocks = t.live.pending.map((q, i) =>
        !q ? 0 : !fresh && this.clocks[i] ? this.clocks[i]! : now + q.timeLimitSec * 1000,
      );
    } else {
      const pending = t.players[t.active]!.battle?.pendingQuiz;
      if (!pending) this.deadline = 0;
      else if (!this.deadline || fresh) this.deadline = Date.now() + pending.timeLimitSec * 1000;
    }
    const actor = t.save.moves.at(-1)?.seat;
    const feedback =
      t.live && actor !== undefined ? t.live.feedback[ownerOf(t, actor)] : t.feedback;
    if (
      action?.type === 'answer' &&
      feedback &&
      !feedback.result.correct &&
      (this.seat === null || this.seat === feedback.seat)
    ) {
      const { question, answer } = feedback;
      recordWrongQuestionToStorage(question, formatSubmissionSummary(question, answer));
    }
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
  private alignTimer(ms: number | number[]) {
    const now = Date.now();
    if (Array.isArray(ms)) {
      this.clocks = this.clocks.map((time, i) =>
        time && Number.isFinite(ms[i]) ? Math.min(time, now + Math.max(0, ms[i]!)) : time,
      );
    } else if (this.deadline && Number.isFinite(ms))
      this.deadline = now + Math.min(180000, Math.max(0, ms));
  }
  private times() {
    return this.session?.live
      ? this.clocks.map((time) => Math.max(0, time - Date.now()))
      : this.remaining();
  }
  remaining() {
    const t = this.session;
    const time = t?.live ? (this.clocks[ownerOf(t, this.seat ?? t.active)] ?? 0) : this.deadline;
    return Math.max(0, time - Date.now());
  }
  tick() {
    if (this.disconnected || !this.session || this.guest) return;
    if (this.session.live) {
      const l = this.session.live;
      if (!this.clocks.some(Boolean)) return;
      const now = Date.now();
      for (const i of seats(this.session)) {
        const q = l.pending[i];
        if (q && this.clocks[i]! <= now)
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
