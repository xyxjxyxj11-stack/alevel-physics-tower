import type { OpenRoom, PeerWire } from '../platform/peer.js';
import { formatSubmissionSummary } from '../core/battle-engine.js';
import {
  makeTeam,
  MAX_MOVES,
  partner,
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

const KEY = 'ial_duo_save_v4';
const RULESET = 'academy-4.0.0';
export class TeamController {
  public session: TeamSession | null = null;
  public wire: PeerWire | null = null;
  public seat: Seat | null = null;
  public openRoom?: OpenRoom;
  public deadline = 0;
  public waiting = false;
  public disconnected = false;
  public onChange: (newGame: boolean, last?: TeamAction) => void = () => {};
  public report: (msg: string) => void = () => {};
  public saved = storageGet<TeamSave | null>(
    KEY,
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
  );
  private lastSync = 0;
  private handshake?: ReturnType<typeof setTimeout>;

  start(config: TeamConfig) {
    this.leave();
    this.session = makeTeam(config);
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
        this.handshake = setTimeout(fail, 12000);
        const sendInit = () => {
          if (!this.session) return;
          const { config, moves, legacyMoves, preLightningMoves, preRelicMoves } =
            this.session.save;
          wire.send({
            type: 'init',
            version: this.session.save.version,
            config,
            rules: RULESET,
            legacyMoves,
            preLightningMoves,
            preRelicMoves,
          });
          for (let i = 0; i < moves.length; i += 60)
            wire.send({ type: 'history', at: i, moves: moves.slice(i, i + 60) });
          wire.send({ type: 'ready', at: moves.length, remaining: this.remaining() });
        };
        // Host serializes commands. Both sides regenerate all gameplay from
        // the same initial seed and log. No profiles or notebooks are shared.
        let restoring: TeamSave | null = null;
        wire.receive = (msg) => {
          if (!msg || typeof msg !== 'object' || this.wire !== wire) return;
          if (msg.type === (host ? 'hello' : 'init') && msg.rules !== RULESET) {
            fail();
            this.report('双方游戏版本不同，请刷新至同一版本再组队');
            return;
          }
          if (host) {
            if (msg.type === 'hello' && !this.session) {
              // Matching a code alone cannot overwrite a previous save.
              clearTimeout(this.handshake);
              try {
                this.session = resume && this.saved ? resumeTeam(this.saved) : makeTeam(config);
              } catch {
                fail();
                return;
              }
              this.update(true);
              sendInit();
              return;
            }
            if (msg.type !== 'request' || !this.session) return;
            // A backgrounded host may receive a command before its next animation frame.
            // Settle an expired quiz first, so relay or a late reply cannot beat the timer.
            if (this.deadline && !this.remaining()) this.tick();
            if (
              msg.at !== this.revision ||
              JSON.stringify(msg.action ?? {}).length > 400 ||
              !this.commit(1, msg.action)
            )
              wire.send({ type: 'reject', at: this.revision });
            return;
          }
          if (
            msg.type === 'init' &&
            (msg.version === 2 || msg.version === 3 || msg.version === 4) &&
            !this.session
          ) {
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
              this.session = resumeTeam(restoring);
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
            return;
          }
          if (msg.type === 'timer' && msg.at === this.revision) {
            this.alignTimer(msg.remaining);
            return;
          }
          if (msg.type !== 'commit') return;
          if (msg.at !== this.revision || !teamStep(this.session, msg.seat, msg.action)) {
            fail();
            return;
          }
          this.waiting = false;
          this.update(false, msg.action);
          this.alignTimer(msg.remaining);
        };
        if (!host) wire.send({ type: 'hello', rules: RULESET });
      },
      invite,
    );
  }
  get revision() {
    return this.session?.save.moves.length ?? 0;
  }
  canAct(seat: Seat) {
    return !this.disconnected && !this.waiting && (this.seat === null || this.seat === seat);
  }
  act(action: TeamAction) {
    const t = this.session;
    if (!t) return;
    const seat = action.type === 'aid' ? partner(t.active) : teamActor(t);
    if (!this.canAct(seat)) return;
    if (this.seat !== 1 && this.deadline && !this.remaining()) {
      this.tick();
      return;
    }
    if (this.seat === 1 && this.wire) {
      this.waiting = true;
      this.wire.send({ type: 'request', at: this.revision, action });
      return;
    }
    if (!this.commit(seat, action)) this.report('当前行动不可用');
  }
  private commit(seat: Seat, action: TeamAction) {
    if (!this.session || !teamStep(this.session, seat, action)) return false;
    this.update(false, action);
    this.wire?.send({
      type: 'commit',
      seat,
      action,
      at: this.revision - 1,
      remaining: this.remaining(),
    });
    return true;
  }
  private update(fresh: boolean, action?: TeamAction) {
    const t = this.session;
    if (!t) return;
    const pending = t.players[t.active].battle?.pendingQuiz;
    if (!pending) this.deadline = 0;
    else if (!this.deadline || fresh) this.deadline = Date.now() + pending.timeLimitSec * 1000;
    if (
      action?.type === 'answer' &&
      t.feedback &&
      !t.feedback.result.correct &&
      (this.seat === null || this.seat === t.feedback.seat)
    ) {
      const { question, answer } = t.feedback;
      recordWrongQuestionToStorage(question, formatSubmissionSummary(question, answer));
    }
    this.saveProgress();
    this.onChange(fresh, action);
  }
  saveProgress(): boolean {
    const t = this.session;
    if (!t) return false;
    // Store an explicit null at the end so an imported v2.0.x game stays retired.
    this.saved = t.phase === 'victory' || t.phase === 'defeat' ? null : t.save;
    return storageSet(KEY, this.saved);
  }
  private alignTimer(ms: number) {
    if (this.deadline && Number.isFinite(ms))
      this.deadline = Date.now() + Math.min(90000, Math.max(0, ms));
  }
  remaining() {
    return Math.max(0, this.deadline - Date.now());
  }
  tick() {
    if (this.disconnected || !this.session || !this.deadline || this.seat === 1) return;
    const q = this.session.players[this.session.active].battle?.pendingQuiz?.question;
    if (!q) return;
    if (this.remaining() <= 0) {
      this.commit(teamActor(this.session), {
        type: 'answer',
        answer: { kind: q.kind, timedOut: true },
      });
    } else if (this.wire && Date.now() - this.lastSync > 2000) {
      this.lastSync = Date.now();
      this.wire.send({ type: 'timer', remaining: this.remaining(), at: this.revision });
    }
  }
}
