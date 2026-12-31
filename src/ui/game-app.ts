import {
  canonicalStudy,
  studyFor,
  studyAt,
  studyLabel,
  themeFor,
  physicsOnly,
  courseInfo,
  inAct,
} from '../core/courses.js';
import { questionsFor } from '../core/academy.js';
import { missionBanner, pickerState, subjectPicker, subjectShelf } from './subject-picker.js';
import { createCircuitPractice } from '../core/practice.js';
import { routeMap, fieldGuide, bossSpoils, portrait, inventory } from './star-map.js';
import {
  currentUnit,
  questionFloor,
  routeStudy,
  shownLayer,
  layerUnit,
  ZONES,
  progressText,
  expectedBoss,
} from '../core/expedition.js';
import { canReceive, teamPending, energyTarget, settled } from '../core/simultaneous.js';
import { teamLength, teamLayer, teamBoss, teamStop, teamTheme } from '../core/team.js';
import { drawSprite, getAtlasImage } from '../assets/cc0-atlas.js';
import {
  canChargeCard,
  endPlayerTurn,
  formatSubmissionSummary,
  getCardDef,
  getCardStats,
  hasFixedCharge,
  hasRelicEffect,
  playCard,
  resolveBattleQuiz,
  startTopicShieldQuiz,
} from '../core/battle-engine.js';
import { getCatalogForUnit } from '../core/catalog.js';
import { questionTime, RANKS, RULES, type Rank } from '../core/difficulty.js';
import { GENERATOR_METAS, validateQuizSubmission } from '../core/generators.js';
import { getDailyDateKey, getDailySeedString, SeededRng } from '../core/prng.js';
import { drawQuestion, makeReviewQuestion } from '../core/question-engine.js';
import {
  applyEventOutcome,
  buyShopCard,
  buyShopRelic,
  claimRewardRelic,
  rewardRelic,
  computeRunScore,
  createNewRun,
  drawRestReviewQuestion,
  enterMapNode,
  finishRewardPhase,
  getAvailableNextNodes,
  leaveEventPhase,
  leaveRestPhase,
  leaveShopPhase,
  pickRewardCard,
  proceedAfterBattleVictory,
  removeCardAtShop,
  restHeal,
  withRunRng,
} from '../core/run-engine.js';
import {
  ROLES,
  STAGES,
  PARTY_SIZES,
  seats,
  teamHeal,
  type PartySize,
  routeOptions,
  teamActor,
  teamScore,
  type TeamAction,
  type TeamSession,
} from '../core/team.js';
import {
  getUnitModeMeta,
  inferBaseUnitFromTopic,
  parseUnitMode,
  TOPIC_LABELS,
  type CardInstance,
  type MapNodeType,
  type PhysicsUnitId,
  type Question,
  type RelicDef,
  type QuizSubmission,
  type RunState,
} from '../core/types.js';
import {
  getSafeTopInsetPx,
  inCurrentWeek,
  loadActiveRun,
  loadLeaderboard,
  loadProfile,
  loadWrongBook,
  readUrlChallengeParams,
  recordReviewSuccess,
  recordWrongQuestionToStorage,
  saveActiveRun,
  saveProfile,
  shareChallengeText,
  storageGet,
  storageSet,
  submitScoreToLeaderboard,
  vibrateTap,
} from '../platform/adapter.js';
import { sound } from '../platform/sound.js';
import type { OpenRoom } from '../platform/peer.js';
import {
  type ActiveQuizUiState,
  appendNumericKey,
  chooseOption,
  submitFusion,
  type QuizFeedbackUiState,
  renderQuiz,
  renderFeedback,
  submitNumber,
} from './modals.js';
import { relicIllustration } from './instruments.js';
import { MAP_NODE_SPRITES } from './sprite-map.js';
import { drawEventDiagram } from './theme.js';
import { VfxManager } from './vfx.js';
import { battleRays, bossCamera, moveBattleTargets } from './fusion-camera.js';
import { CardFlames } from './card-flames.js';
import { PartyMotion } from './party-motion.js';
import {
  C,
  Paint,
  unitIndex,
  preloadArt,
  chargeMode,
  emblem,
  type Hotspot,
  type Tap,
} from './paint.js';
import { shortCardText } from './card-text.js';
import { drawArena } from './arena.js';
import { drawGuide, guideState, type GuideContext } from './mechanics.js';
import { TeamController } from './team-controller.js';

type RootScreen = 'home' | 'run' | 'wrong_book' | 'leaderboard' | 'lobby' | 'team';
export type PlayChoice =
  | 'practice'
  | 'solo'
  | 'daily'
  | 'resume'
  | 'lobby'
  | 'sameScreen'
  | 'host'
  | 'join'
  | 'teamResume'
  | 'invite'
  | 'notebook';
export type MenuState = {
  players?: PartySize;
  study?: string[];
  screen: 'home' | 'lobby';
  unit: PhysicsUnitId;
  rank: Rank;
  classCode: string;
  preset: number;
  challenge: string | null;
};
type Popup = {
  render?: (p: Paint) => void;
  rules?: GuideContext;
  title: string;
  content: string;
  action?: Tap;
  cta?: string;
  alternate?: { label: string; action: Tap };
};
type Deck = {
  title: string;
  cards: CardInstance[];
  mode: 'view' | 'remove' | 'upgrade';
  page: number;
};
const tileNames: Record<MapNodeType, string> = {
  battle: '遭遇',
  elite: '精英',
  event: '实验',
  shop: '商店',
  rest: '营地',
  boss: '首领',
};
const tileTone: Record<MapNodeType, string> = {
  battle: C.blue,
  elite: C.red,
  event: C.violet,
  shop: C.gold,
  rest: C.teal,
  boss: C.gold,
};
declare const __VERSION__: string;
const rankKey = 'ial_tower_rank_v2';
const progress = (right: number, all: number) =>
  all ? Math.round((right / all) * 100) + '%' : '—';
const alive = (r: RunState | null): r is RunState =>
  !!r && r.phase !== 'victory' && r.phase !== 'defeat';

export class PhysicsTowerGameApp {
  private ctx: CanvasRenderingContext2D;
  private logicalH = 840;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private dpr = 1;
  private stageOnly = false;
  private safeTop = 12;
  private screen: RootScreen = 'home';
  private profile = loadProfile();
  private selectedUnit: PhysicsUnitId = 'U1';
  private teamSize: PartySize = 2;
  private selectedCourses = studyFor('U1');
  private rank: Rank = RANKS.find((r) => r === storageGet(rankKey, 'standard')) ?? 'standard';
  private run: RunState | null = null;
  private seedPresetIdx = 0;
  private urlChallengeSeed: string | null = null;
  private leaderboardDailyOnly = false;
  private leaderboardFilterClass = false;
  private selectedHandCardUid: string | null = null;
  private selectedEnemyUid: string | null = null;
  private handPage = 0;
  private mapScrollY = 0;
  private mapLimit = 640;
  private wrongBookPage = 0;
  private wrongList = loadWrongBook();
  private activeQuiz: ActiveQuizUiState | null = null;
  private quizFeedback: QuizFeedbackUiState | null = null;
  private deckModal: Deck | null = null;
  private popup: Popup | null = null;
  private toastText = '';
  private toastUntilMs = 0;
  private hitZones: Hotspot[] = [];
  private readonly vfx = new VfxManager();
  private readonly cardFlames = new CardFlames();
  private readonly partyMotion = new PartyMotion(this.vfx, this.cardFlames);
  private lastFrameMs = 0;
  private lastHomeDraw = -Infinity;
  private paused = false;
  private rafId: number | null = null;
  private dragStartY: number | null = null;
  private dragInitialScroll = 0;
  private dragMoved = false;
  private startedOn = '';
  private team = new TeamController();
  private feedbackDelay = 0;
  private pendingVictory = 0;
  private submitted = '';
  private page = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw Error('Canvas 2D 不可用');
    this.ctx = context;
    preloadArt();
    getAtlasImage();
    const params = readUrlChallengeParams();
    this.teamSize = params.players ?? 2;
    if (params.players) this.screen = 'lobby';
    this.selectedCourses =
      params.study ??
      (params.unitId
        ? studyFor(params.unitId)
        : (this.profile.study ?? studyFor(this.profile.selectedUnit)));
    this.selectedUnit = themeFor(this.selectedCourses);
    if (
      !physicsOnly(this.selectedCourses) &&
      !params.classCode &&
      this.profile.classCode.includes('物理')
    )
      this.profile.classCode = 'IAL 联合挑战';
    if (params.unitId && params.unitId !== this.profile.selectedUnit)
      this.profile.classCode = getUnitModeMeta(params.unitId).classPresets[0]!;
    if (params.classCode) this.profile.classCode = params.classCode.slice(0, 32);
    if (params.seed) this.urlChallengeSeed = params.seed.slice(0, 80);
    if (params.rank) this.rank = params.rank;
    sound.muted = this.profile.muted;
    this.run = loadActiveRun(this.selectedUnit, this.selectedCourses);
    this.wrongList = loadWrongBook(this.selectedUnit, this.selectedCourses);
    this.team.report = (msg) => this.toast(msg);
    this.team.observeMove = (t, seat, action) =>
      this.partyMotion.observe(t, seat, action, this.team.seat, this.handPage);
    this.team.onChange = (fresh, action) => this.onTeam(fresh, action);
  }
  // Web can verify a release before a menu action. Offline and WeChat builds
  // take the same actions immediately. Running games never enter this hook.
  public beforePlay = (choice: PlayChoice) => this.play(choice);
  public onHome?: () => void;
  public menuState(): MenuState | null {
    if (
      (this.screen !== 'home' && this.screen !== 'lobby') ||
      this.popup ||
      this.activeQuiz ||
      this.quizFeedback ||
      this.deckModal ||
      this.team.session ||
      this.team.wire ||
      this.dragStartY !== null
    )
      return null;
    return {
      screen: this.screen,
      players: this.teamSize,
      unit: this.selectedUnit,
      study: this.selectedCourses,
      rank: this.rank,
      classCode: this.profile.classCode,
      preset: this.seedPresetIdx,
      challenge: this.urlChallengeSeed,
    };
  }
  public restoreMenu(state: MenuState) {
    const params = readUrlChallengeParams();
    // A cached v4 menu cannot represent a four-person invitation or new FM IDs.
    const upgrading = state.players === undefined;
    this.screen = upgrading && params.players ? 'lobby' : state.screen;
    this.teamSize = state.players ?? this.teamSize;
    this.selectedCourses =
      (upgrading ? params.study : undefined) ?? state.study ?? params.study ?? studyFor(state.unit);
    this.selectedUnit = themeFor(this.selectedCourses);
    this.rank = state.rank;
    this.profile.classCode = state.classCode;
    this.seedPresetIdx = state.preset;
    this.urlChallengeSeed = state.challenge;
    this.run = loadActiveRun(this.selectedUnit, this.selectedCourses);
    this.wrongList = loadWrongBook(this.selectedUnit, this.selectedCourses);
  }
  public play(choice: PlayChoice) {
    switch (choice) {
      case 'practice':
        this.clearAction();
        this.run = createCircuitPractice(this.selectedUnit, this.selectedCourses);
        this.screen = 'run';
        return;
      case 'solo': {
        const challenge = this.urlChallengeSeed;
        return this.startNewGame(
          challenge ===
            getDailySeedString(getDailyDateKey(), getUnitModeMeta(this.selectedUnit).code),
          challenge ?? undefined,
        );
      }
      case 'daily':
        return this.startNewGame(true);
      case 'resume':
        if (!alive(this.run)) return;
        this.clearAction();
        this.screen = 'run';
        this.scrollToMap();
        if (
          this.run.phase === 'reward' &&
          this.run.reward?.relicDroppedId &&
          !this.run.reward.relicClaimed
        ) {
          claimRewardRelic(this.run);
          saveActiveRun(this.run);
        }
        if (this.run.battle?.pendingQuiz) this.showPending(this.run);
        return;
      case 'lobby':
        this.screen = 'lobby';
        return;
      case 'notebook':
        this.wrongBookPage = 0;
        this.screen = 'wrong_book';
        return;
      case 'teamResume':
        return this.team.resume();
      case 'invite':
        return this.team.connect(true, this.teamConfig(), undefined, true);
      case 'sameScreen':
      case 'host':
      case 'join': {
        const launch = () =>
          choice === 'sameScreen'
            ? this.team.start(this.teamConfig())
            : this.team.connect(choice === 'host', this.teamConfig());
        if (!this.team.saved) launch();
        else
          this.popup = {
            title: '新开一支队伍？',
            content: '新局开始后会替换这台设备的组队存档。单人进度不受影响。',
            cta: '新开队伍',
            action: launch,
          };
      }
    }
  }
  private roomMode: 'online' | 'local' | 'manual' = 'online';
  public enableRooms(open: OpenRoom, mode: 'online' | 'local' | 'manual' = 'online') {
    this.team.openRoom = open;
    this.roomMode = mode;
  }
  public acceptInvitation(invitation: string) {
    this.screen = 'lobby';
    const join = () => this.team.connect(false, this.teamConfig(), invitation);
    if (!this.team.saved) return join();
    this.popup = {
      title: '加入队友的房间？',
      content: '连接成功后，队友的进度会替换本机组队存档。单人进度不变。',
      cta: '加入房间',
      action: join,
    };
  }
  public waitingSince: number | null = null;
  public start() {
    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }
  public setPaused(value: boolean) {
    if (this.paused === value) return;
    this.paused = value;
    if (value) {
      if (this.rafId !== null && typeof cancelAnimationFrame === 'function')
        cancelAnimationFrame(this.rafId);
      this.rafId = null;
    } else {
      this.lastFrameMs = performance.now();
      this.loop(this.lastFrameMs);
    }
  }
  public resize(w: number, h: number, dpr: number) {
    this.logicalH = w > h * 0.72 ? 840 : Math.max(722, Math.min(934, Math.round((430 * h) / w)));
    this.scale = Math.min(w / 430, h / this.logicalH);
    this.offsetX = (w - 430 * this.scale) / 2;
    this.offsetY = (h - this.logicalH * this.scale) / 2;
    // On the web the centered stage can supply the margins itself. Leave
    // pointer coordinates in viewport space and allocate only the playfield.
    // Embedded and WeChat canvases still paint and position their own margins.
    this.stageOnly =
      this.canvas.parentElement?.id === 'stage-root' && (this.offsetX > 1 || this.offsetY > 1);
    const width = this.stageOnly ? 430 * this.scale : w;
    const height = this.stageOnly ? this.logicalH * this.scale : h;
    const budget = Math.sqrt(4_190_000 / Math.max(1, width * height));
    this.dpr = Math.min(3, Math.max(1, dpr || 1), budget);
    const pixelsX = Math.max(1, Math.round(width * this.dpr));
    const pixelsY = Math.max(1, Math.round(height * this.dpr));
    if (this.canvas.width !== pixelsX) this.canvas.width = pixelsX;
    if (this.canvas.height !== pixelsY) this.canvas.height = pixelsY;
    if (this.canvas.style) {
      this.canvas.style.width = width + 'px';
      this.canvas.style.height = height + 'px';
    }
    this.safeTop = Math.min(94, Math.round(getSafeTopInsetPx(h) / this.scale) + 4);
    this.hitZones = [];
  }
  private currentZone(x: number, y: number) {
    for (let i = this.hitZones.length - 1; i >= 0; i--) {
      const z = this.hitZones[i]!,
        r = z.rect;
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return z;
    }
    return null;
  }
  private modalId() {
    if (this.popup) return 'dialog';
    if (this.vfx.finishing) return 'impact';
    if (this.quizFeedback) return 'feedback';
    if (this.activeQuiz) return 'quiz';
    if (this.deckModal) return 'deck';
    const t = this.team.view;
    if (t?.live)
      return [
        t.phase,
        t.stage,
        t.active,
        t.players[t.active]!.battle?.turn,
        t.live.ready[t.active],
      ].join('-');
    return this.screen + '-' + (this.run?.phase ?? '') + '-' + this.team.revision;
  }
  public handlePointerDown(_x: number, y: number) {
    // Keep the question and its controls intact while the transport retries.
    if (this.screen === 'team' && this.team.wire?.recovering) return this.cancelPointer();
    this.dragStartY = (y - this.offsetY) / this.scale;
    this.dragMoved = false;
    this.dragInitialScroll = this.mapScrollY;
    this.startedOn = this.modalId();
  }
  private canScrollMap() {
    return (
      this.screen === 'run' &&
      this.run?.phase === 'map' &&
      !this.activeQuiz &&
      !this.deckModal &&
      !this.quizFeedback &&
      !this.popup
    );
  }
  public handlePointerMove(_x: number, y: number) {
    if (this.dragStartY === null) return;
    const delta = this.dragStartY - (y - this.offsetY) / this.scale;
    if (Math.abs(delta) > 10 && this.canScrollMap()) {
      this.dragMoved = true;
      this.mapScrollY = Math.max(0, Math.min(this.mapLimit, this.dragInitialScroll + delta));
    }
  }
  public cancelPointer() {
    this.dragStartY = null;
    this.dragMoved = false;
  }
  public handlePointerUp(x: number, y: number) {
    if (this.dragStartY === null) return;
    this.dragStartY = null;
    if (this.screen === 'team' && this.team.wire?.recovering) return;
    if (this.dragMoved || this.startedOn !== this.modalId()) return;
    const zone = this.currentZone((x - this.offsetX) / this.scale, (y - this.offsetY) / this.scale);
    if (!zone) return;
    this.hitZones = [];
    vibrateTap();
    sound.playTap();
    zone.onClick();
  }
  public handleWheel(delta: number) {
    if (this.canScrollMap())
      this.mapScrollY = Math.max(0, Math.min(this.mapLimit, this.mapScrollY + delta * 0.66));
  }
  public handleKeyDown(key: string) {
    if (this.screen === 'team' && this.team.wire?.recovering) return;
    if (this.popup || this.deckModal) return;
    if (this.quizFeedback) {
      if ((key === 'Enter' || key === ' ') && performance.now() > this.feedbackDelay) {
        this.hitZones = [];
        this.quizFeedback.onContinue?.();
      }
      return;
    }
    const q = this.activeQuiz;
    if (!q || q.watched) return;
    this.hitZones = [];
    if (q.question.kind === 'mcq') {
      const idx = '1234'.indexOf(key),
        i = idx >= 0 ? idx : 'abcd'.indexOf(key.toLowerCase());
      if (i >= 0) chooseOption(q, i);
      else if (key === 'Enter' && q.fusion) submitFusion(q);
    } else if (key === 'Enter') submitNumber(q);
    else appendNumericKey(q, key);
  }
  private toast(msg: string, ms = 2500) {
    this.toastText = msg;
    this.toastUntilMs = performance.now() + ms;
  }
  private loop = (now: number) => {
    if (this.paused) return;
    const dt = Math.min(0.1, Math.max(0, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;
    this.update(dt);
    // Only the distant stars move on the cover. Input and resize invalidate
    // hitZones, so they always redraw on the next frame, even at 120 Hz.
    const resting = this.screen === 'home' && !this.popup && this.hitZones.length > 0;
    if (!resting || now - this.lastHomeDraw >= 1000 / 24 - 0.6) {
      this.render(now / 1000);
      this.lastHomeDraw = now;
    }
    if (typeof requestAnimationFrame === 'function') this.rafId = requestAnimationFrame(this.loop);
  };
  private update(dt: number) {
    const finishing = this.vfx.finishing;
    this.vfx.update(dt);
    if (this.cardFlames.active) this.cardFlames.update(dt);
    if (this.screen === 'team') {
      this.partyMotion.update(dt);
      if (finishing && !this.vfx.finishing && this.team.session?.phase === 'victory')
        sound.playVictory();
      this.team.tick();
      if (this.activeQuiz)
        this.activeQuiz.remainingSec =
          (this.activeQuiz.fusion ? this.team.trialRemaining() : this.team.remaining()) / 1000;
      return;
    }
    if (this.activeQuiz && !this.quizFeedback) {
      this.activeQuiz.remainingSec -= dt;
      if (this.activeQuiz.remainingSec <= 0)
        this.activeQuiz.onSubmit({ kind: this.activeQuiz.question.kind, timedOut: true });
    }
    const r = this.run;
    if (
      this.screen !== 'run' ||
      !r ||
      this.activeQuiz ||
      this.quizFeedback ||
      this.popup ||
      this.deckModal
    )
      return;
    if (r.practice && (r.battle?.victory || r.phase === 'defeat' || r.battle?.defeat)) {
      if (this.vfx.finishing) return;
      const c = r.battle?.circuit;
      this.popup = {
        title: r.battle?.victory ? '练习完成' : '再练一次？',
        content:
          '最长连出 ' +
          (r.stats.bestChain ?? 0) +
          ' 张牌' +
          '\n本回合洗牌 ' +
          (c?.shuffles ?? 0) +
          ' 次，回能 ' +
          (c?.energyGained ?? 0) +
          ' 点。',
        cta: '返回主页',
        action: () => this.back(),
        alternate: { label: '再练一次', action: () => this.play('practice') },
      };
      return;
    }
    if (r.battle?.victory && r.phase === 'battle') {
      // A live finisher already provides its own hold. Only resumed victories lack one.
      if (!this.pendingVictory)
        this.pendingVictory = performance.now() + (this.vfx.finishing ? 0 : 430);
      if (performance.now() >= this.pendingVictory && !this.vfx.finishing) {
        this.pendingVictory = 0;
        proceedAfterBattleVictory(r, getCatalogForUnit(r.unitId));
        this.clearAction();
        saveActiveRun(r);
      }
    }
    if (
      (r.phase === 'victory' || r.phase === 'defeat') &&
      this.submitted !== r.seedString + '_' + r.stats.startedAtMs
    ) {
      this.submitted = r.seedString + '_' + r.stats.startedAtMs;
      r.score = computeRunScore(r);
      if (r.phase === 'victory') {
        sound.playVictory();
        this.profile.victories++;
        saveProfile(this.profile);
      }
      submitScoreToLeaderboard(r, this.profile);
      saveActiveRun(null, r.unitId, r.study);
      this.wrongList = loadWrongBook(r.unitId, r.study);
    }
    if (r.phase === 'rest' && r.upgradePending) this.chooseUpgrade(r);
  }
  private render(time: number) {
    const c = this.ctx;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#040b18';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.stageOnly) c.translate(this.offsetX * this.dpr, this.offsetY * this.dpr);
    c.scale(this.scale * this.dpr, this.scale * this.dpr);
    c.beginPath();
    c.rect(0, 0, 430, this.logicalH);
    c.clip();
    this.hitZones = [];
    const p = new Paint(c, this.logicalH, this.safeTop, time, this.hitZones);
    const clip = this.vfx.clip;
    const hit = this.vfx.bossImpact;
    const camera =
      hit &&
      this.screen === 'team' &&
      !this.activeQuiz &&
      !this.quizFeedback &&
      !this.popup &&
      !this.deckModal &&
      (clip?.finishing || this.team.session?.phase === 'battle')
        ? bossCamera(hit, p.h)
        : undefined;
    c.save();
    if (camera) {
      c.translate(camera.x, camera.y);
      c.scale(camera.zoom, camera.zoom);
    }
    p.sky();
    if (
      clip?.finishing &&
      (this.screen === 'team' || this.screen === 'run') &&
      !this.activeQuiz &&
      !this.quizFeedback
    ) {
      this.hud(p, clip.run, clip.team);
      this.arena(p, clip.run, clip.team);
      p.targets.length = 0;
    } else if (this.screen === 'home') this.home(p);
    else if (this.screen === 'lobby') this.lobby(p);
    else if (this.screen === 'run' && this.run) this.solo(p, this.run);
    else if (this.screen === 'team' && this.team.session) this.renderTeam(p, this.team.view!);
    else if (this.screen === 'wrong_book') this.notebook(p);
    else if (this.screen === 'leaderboard') this.records(p);
    c.restore();
    if (camera && hit) {
      moveBattleTargets(p.targets, camera);
      battleRays(c, p.h, hit, camera.edge);
    }
    if (this.deckModal) {
      p.targets.length = 0;
      this.deck(p, this.deckModal);
    }
    if (this.activeQuiz) {
      p.targets.length = 0;
      renderQuiz(p, this.activeQuiz);
    }
    if (this.quizFeedback) {
      p.targets.length = 0;
      renderFeedback(p, this.quizFeedback);
      if (performance.now() < this.feedbackDelay) p.targets.length = 0;
    }
    if (this.popup) {
      p.targets.length = 0;
      this.dialog(p, this.popup);
    }
    if (this.waitingSince !== null && performance.now() - this.waitingSince > 400) {
      p.rect(135, p.h / 2 - 23, 160, 46, '#050e20f7', C.teal);
      p.center('正在加载…', p.h / 2, 16, C.teal, 650);
    } else if (this.toastText && performance.now() < this.toastUntilMs && !this.popup) {
      const y = this.safeTop + 40;
      p.rect(17, y, 396, 65, '#050e20f7', C.teal);
      p.para(this.toastText, 30, y + 22, 371, 14, C.ink, 21, 2);
    }
    c.restore();
  }

  private dialog(p: Paint, d: Popup) {
    if (d.render) return d.render(p);
    p.c.fillStyle = '#000817d9';
    p.c.fillRect(0, 0, 430, p.h);
    const height = Math.min(
      p.h - p.top - 30,
      195 + Math.ceil(d.content.length / 24) * 21 + d.content.split('\n').length * 18,
    );
    const y = (p.h + p.top - height) / 2;
    p.rect(20, y, 390, height, C.panel, C.line, 20);
    p.label(d.title, 41, y + 38, 21, C.gold, 700, 'left', 347);
    p.para(d.content, 41, y + 84, 344, 15, C.ink, 23, Math.floor((height - 138) / 23));
    const close = () => {
      this.popup = null;
    };
    const hasSecondary = !!(d.action || d.alternate);
    if (hasSecondary)
      p.button(d.alternate?.label ?? '取消', 37, y + height - 67, 117, 47, () => {
        close();
        d.alternate?.action();
      });
    if (d.rules) p.button('机制说明', 37, y + height - 67, 117, 47, () => this.explain(d.rules));
    const wide = !d.rules && !hasSecondary;
    p.button(
      d.cta ?? '知道了',
      wide ? 37 : 164,
      y + height - 67,
      wide ? 356 : 229,
      47,
      () => {
        close();
        d.action?.();
      },
      C.teal,
    );
  }
  private clearAction(preserveMotion = false) {
    this.toastUntilMs = 0;
    this.handPage = 0;
    this.selectedHandCardUid = null;
    this.selectedEnemyUid = null;
    this.activeQuiz = null;
    this.quizFeedback = null;
    this.deckModal = null;
    this.popup = null;
    this.pendingVictory = 0;
    if (!preserveMotion) {
      this.vfx.clearAll();
      this.cardFlames.clearAll();
      this.partyMotion.clear();
    }
    this.hitZones = [];
  }
  private back() {
    this.clearAction();
    this.team.leave();
    this.screen = 'home';
    this.page = 0;
    this.run = loadActiveRun(this.selectedUnit, this.selectedCourses);
    this.wrongList = loadWrongBook(this.selectedUnit, this.selectedCourses);
    this.toastUntilMs = 0;
    this.onHome?.();
  }
  private unit(id: PhysicsUnitId, ids = studyFor(id)) {
    this.selectedCourses = canonicalStudy(ids);
    this.profile.study = this.selectedCourses;
    this.selectedUnit = id;
    this.profile.selectedUnit = id;
    this.profile.classCode = physicsOnly(ids)
      ? getUnitModeMeta(id).classPresets[0]!
      : 'IAL 联合挑战';
    this.seedPresetIdx = 0;
    this.urlChallengeSeed = null;
    this.run = loadActiveRun(id, ids);
    this.wrongList = loadWrongBook(id, ids);
    saveProfile(this.profile);
  }
  private changeRank(rank: Rank) {
    this.rank = rank;
    storageSet(rankKey, rank);
  }
  private rankSelector(p: Paint, y: number) {
    p.rect(17, y - 2, 396, 46, '#102338', '#2b445e', 12);
    RANKS.forEach((id, i) => {
      const x = 17 + i * 99,
        selected = id === this.rank;
      if (selected) p.rect(x + 3, y + 1, 93, 40, '#234c58', '#70e2ce97', 10);
      p.label(
        RULES[id].name,
        x + 49.5,
        y + 21,
        15.5,
        selected ? C.teal : C.soft,
        selected ? 800 : 550,
        'center',
        88,
      );
      p.zone(RULES[id].name, x, y - 2, 99, 46, () => this.changeRank(id));
    });
  }
  private startNewGame(daily = false, explicit?: string) {
    const unitId = this.selectedUnit,
      meta = getUnitModeMeta(unitId);
    const seed =
      explicit ?? (this.seedPresetIdx ? meta.seedPresets[this.seedPresetIdx] : undefined);
    const launch = () => {
      this.clearAction();
      this.run = createNewRun(
        {
          unitId,
          study: this.selectedCourses,
          rank: this.rank,
          isDailyChallenge: daily,
          seedString: seed,
          classCode: this.profile.classCode,
        },
        getCatalogForUnit(unitId),
      );
      this.screen = 'run';
      this.submitted = '';
      this.profile.runsPlayed++;
      this.profile.selectedUnit = unitId;
      this.profile.study = this.selectedCourses;
      saveProfile(this.profile);
      saveActiveRun(this.run);
      this.scrollToMap();
    };
    if (alive(this.run))
      this.popup = {
        title: '开始新的单人局？',
        content: progressText(this.run) + ' 还有存档。开新局会替换这一局的进度。',
        action: launch,
        cta: '新开一局',
      };
    else launch();
  }
  private scrollToMap() {
    this.mapScrollY = this.run?.study ? -1 : Math.max(0, (14 - (this.run?.floor ?? 0)) * 72 - 250);
  }

  private home(p: Paint) {
    const tools = p.h - 63,
      secondary = tools - 64,
      primary = secondary - 69;
    const rankY = primary - 68,
      unitsY = rankY - 136;
    const coverHeight = unitsY - 28;
    const heroSpace = coverHeight - p.top;
    const titleY = p.top + Math.max(76, heroSpace * 0.32);
    p.cover(0, coverHeight);
    const bar = p.top + 21;
    p.label('A–LEVEL   /   IAL', 20, bar, 12.5, C.teal, 800, 'left', 165, true);
    p.rect(196, bar - 18, 217, 36, '#06142adc', '#819eca44', 18);
    const shortcuts: [string, number, number, Tap][] = [
      ['回能练习', 196, 89, () => this.beforePlay('practice')],
      ['机制', 285, 62, () => this.explain()],
      ['玩法', 347, 66, () => this.guide()],
    ];
    for (const [name, x, w, tap] of shortcuts) {
      if (x > 196) p.line(x, bar - 7, x, bar + 7, '#516986');
      p.label(name, x + w / 2, bar, 14, C.ink, 600, 'center', w - 7);
      p.zone(name, x, bar - 21, w, 42, tap);
    }
    const title = heroSpace > 276 ? 43 : 38;
    p.label('星轨全科塔', 16, titleY + 2, title, '#0a183b', 850, 'left', 219);
    p.label('星轨全科塔', 16, titleY, title, C.paper, 850, 'left', 219);
    p.line(21, titleY + 42, 49, titleY + 42, C.gold, 2);
    p.dot(53, titleY + 42, 2, C.gold);
    p.label('3 关  ·  60 层', 65, titleY + 42, 15, C.gold, 650, 'left', 150);
    subjectShelf(p, unitsY, this.selectedCourses, (tab) => this.pickStudy(tab));

    p.label('难度', 19, rankY - 26, 16, C.ink, 650);
    p.label(
      ['答题时间更充裕', '攻防均衡', '精英与首领强化', '首领护盾加厚'][RANKS.indexOf(this.rank)]!,
      409,
      rankY - 26,
      14,
      C.soft,
      500,
      'right',
      309,
    );
    this.rankSelector(p, rankY);
    const existing = alive(this.run);
    const challenge = this.urlChallengeSeed;
    const text = challenge ? '同题挑战' : '单人爬塔';
    const start = () => this.beforePlay('solo');
    if (existing) {
      const r = this.run!;
      p.button(
        '继续 ' + RULES[r.rank].name + ' · ' + progressText(r),
        17,
        primary,
        242,
        55,
        () => this.beforePlay('resume'),
        C.gold,
        17,
      );
      p.button(challenge ? '应战同局' : '开始新局', 268, primary, 145, 55, start, 'plain', 16);
    } else {
      p.rect(17, primary + 3, 396, 56, '#b4793f', '', 14);
      p.rect(17, primary, 396, 56, C.gold, '#ffe9b2', 14);
      // Put a long challenge seed on its own line so it cannot squeeze
      // the action label to a few pixels on smaller screens.
      p.center(text, primary + (challenge ? 18 : 28), 20, C.dark, 800);
      if (challenge) {
        const seed = challenge.length > 30 ? challenge.slice(0, 25) + '…' : challenge;
        p.center(seed, primary + 39, 13, '#664121', 600, 300);
      }
      p.line(383, primary + 21, 390, primary + 28, '#563819', 2.3);
      p.line(390, primary + 28, 383, primary + 35, '#563819', 2.3);
      p.zone(challenge ? text + ' · ' + challenge : text, 17, primary, 396, 56, start);
    }
    p.button(
      '组队挑战 · 2–4 人',
      17,
      secondary,
      195,
      49,
      () => this.beforePlay('lobby'),
      'plain',
      16,
    );
    p.button('每日挑战', 222, secondary, 191, 49, () => this.beforePlay('daily'), 'plain', 16);
    p.line(19, tools - 3, 411, tools - 3, C.line);
    const pending = this.wrongList.filter((q) => !q.mastered).length;
    const buttons: [string, Tap][] = [
      ['错题本' + (pending ? ' · ' + pending : ''), () => this.beforePlay('notebook')],
      [
        '本机战绩',
        () => {
          this.screen = 'leaderboard';
          this.page = 0;
        },
      ],
      ['设置', () => this.settings()],
    ];
    buttons.forEach(([label, action], i) => {
      const x = 17 + i * 133;
      p.label(
        label,
        x + 63,
        tools + 24,
        14.5,
        i === 0 && pending ? C.gold : C.soft,
        650,
        'center',
        120,
      );
      if (i > 0) p.line(x - 3, tools + 14, x - 3, tools + 34, C.line);
      p.zone(label, x, tools, 131, 48, action);
    });
  }
  private explain(ctx: GuideContext = {}) {
    const previous = this.popup;
    const guide = guideState(ctx);
    this.popup = {
      title: '机制说明',
      content: '',
      render: (p) =>
        drawGuide(p, guide, () => {
          this.popup = previous;
        }),
    };
  }
  private guide() {
    const gen = GENERATOR_METAS.filter((m) =>
      this.selectedCourses.includes('physics-' + m.unitId),
    ).length;
    const count = this.selectedCourses.reduce(
      (sum, key) =>
        sum +
        questionsFor(key).length +
        (physicsOnly([key]) ? getCatalogForUnit(themeFor([key])).questions.length : 0),
      0,
    );
    this.popup = {
      title: '登塔玩法',
      rules: {},
      content: [
        getCatalogForUnit(this.selectedUnit).cards.length +
          ' 张牌 · ' +
          count +
          ' 道题' +
          (gen ? ' · ' + gen + ' 种计算模板' : ''),
        '三关各 20 层，保留牌组和遗物。',
        '闪电牌答对有加成，答错保留基础效果。',
        '计算题需选单位，误差 ±2%。',
        '科学计数法　3e5 = 3 × 10⁵。',
        '错题改对后，隔日再答对一次算掌握。',
      ].join('\n'),
    };
  }
  private settings() {
    this.page = -1;
    this.screen = 'leaderboard';
  }
  private header(p: Paint, title: string, back: Tap = () => this.back()) {
    p.button('‹ 返回', 16, p.top, 76, 40, back, 'dark', 14);
    p.label(title, 107, p.top + 21, 20, C.ink, 750, 'left', 303);
    return p.top + 58;
  }
  private pickStudy(tab?: Parameters<typeof pickerState>[1]) {
    const state = pickerState(this.selectedCourses, tab);
    this.popup = {
      title: '选择单元',
      content: '',
      render: (paint) =>
        subjectPicker(
          paint,
          state,
          () => {
            this.popup = null;
          },
          (ids) => {
            this.unit(themeFor(ids), ids);
            this.popup = null;
          },
        ),
    };
  }
  private teamConfig() {
    return {
      size: this.teamSize,
      unitId: this.selectedUnit,
      study: this.selectedCourses,
      rank: this.rank,
      seed:
        this.urlChallengeSeed ??
        (this.seedPresetIdx
          ? getUnitModeMeta(this.selectedUnit).seedPresets[this.seedPresetIdx]!
          : 'PARTY-' + Date.now().toString(36).toUpperCase()),
    };
  }
  private lobby(p: Paint) {
    const y = this.header(p, '组队挑战');
    const saved = this.team.saved;
    const bottom = p.h - 70;
    const start = bottom - (saved ? 61 : 0);
    const online = !!this.team.openRoom;
    const height = Math.min(96, Math.max(74, (start - y) * 0.14));
    const actionY = start - height - 16;
    const ranks = online ? actionY - 56 : start - 61;
    const selector = ranks - 58;
    const artH = Math.max(96, Math.min(262, (selector - y) * 0.61));
    const count = this.teamSize;
    const manual = this.roomMode === 'manual';
    p.stage(unitIndex(parseUnitMode(this.selectedUnit)[0]!), y, artH);
    const gap = Math.min(143, 394 / count),
      size = Math.min(gap * 1.09, artH * 0.88);
    for (let i = 0; i < count; i++) {
      const x = 215 + (i - (count - 1) / 2) * gap;
      const tint = [C.gold, C.blue, C.teal, '#ff9ac9'][i]!;
      const foot = y + artH - 9;
      p.pilot(i, x - size / 2, foot - size + Math.sin(p.time * 2 + i) * 2, size);
      p.rect(x - 34, foot - 7, 68, 27, '#0c1b32', tint, 9);
      p.label(ROLES[i]!, x, foot + 6.5, 14, tint, 750, 'center', 64);
    }
    const top = y + artH + 16,
      span = selector - top;
    const cardH = Math.min(115, span - 16),
      topY = top + (span - cardH) / 2;
    p.rect(17, topY, 396, cardH, '#132844', '#284767', 13);
    p.label(
      studyLabel(this.selectedCourses, true),
      34,
      topY + cardH * 0.31,
      17,
      C.ink,
      750,
      'left',
      245,
    );
    p.button('选科　›', 314, topY + cardH * 0.31 - 17, 85, 34, () => this.pickStudy(), 'dark', 14);
    p.line(34, topY + cardH * 0.56, 395, topY + cardH * 0.56, C.line);
    p.label(
      !online || (manual && count > 2)
        ? '同屏轮流出牌 · 共享生命与护盾'
        : '联机同时行动 · 全员准备后敌人反击',
      34,
      topY + cardH * 0.77,
      14,
      C.teal,
      600,
      'left',
      294,
    );
    p.label('60 层', 394, topY + cardH * 0.77, 14, C.gold, 700, 'right', 60);
    PARTY_SIZES.forEach((n, i) => {
      p.button(
        n + ' 人',
        17 + 134 * i,
        selector,
        128,
        43,
        () => {
          this.teamSize = n;
        },
        count === n ? C.gold : 'dark',
        16,
      );
    });
    this.rankSelector(p, ranks);
    if (online) {
      for (const host of [true, false]) {
        const x = host ? 17 : 220,
          mid = actionY + height / 2;
        const color = host ? C.gold : C.teal;
        p.rect(x, actionY + 4, 193, height, host ? '#ab6e39' : '#25726a', '', 15);
        p.rect(x, actionY, 193, height, color, '#ffffff66', 15);
        const cx = x + 35;
        p.rect(cx - 19, mid - 19, 38, 38, C.dark, '', 9);
        if (host) {
          p.rect(cx - 11, mid - 2, 22, 4, color, '', 1);
          p.rect(cx - 2, mid - 11, 4, 22, color, '', 1);
        } else {
          for (let j = 0; j < 9; j++)
            p.rect(cx - 11 + (j % 3) * 8, mid - 11 + Math.floor(j / 3) * 8, 5.5, 5.5, color, '', 1);
        }
        p.label(host ? '创建房间' : '加入房间', x + 68, mid - 11, 19, C.dark, 800, 'left', 117);
        const desc = manual
          ? host
            ? '双人直连'
            : '粘贴邀请'
          : host
            ? count + ' 人 · 扫码'
            : '输入六位码';
        p.label(desc, x + 68, mid + 15, 14, host ? '#62451e' : '#155356', 650, 'left', 117);
        p.zone(host ? '建房' : '加入', x, actionY, 193, height, () =>
          manual && host && count > 2
            ? this.toast('离线文件支持双人直连，多人请打开网页或选同屏')
            : this.beforePlay(host ? 'host' : 'join'),
        );
      }
    }
    p.button(
      '同屏组队 · ' + count + ' 人　›',
      17,
      start,
      396,
      49,
      () => this.beforePlay('sameScreen'),
      online ? 'plain' : C.gold,
      16,
    );
    if (saved) {
      p.button(
        '同屏续玩 · ' +
          (saved.config.size ?? 2) +
          '人 ' +
          (saved.config.study ? studyLabel(saved.config.study, true) : saved.config.unitId),
        17,
        bottom,
        this.team.openRoom && (!manual || !saved.config.size || saved.config.size === 2)
          ? 220
          : 396,
        48,
        () => this.beforePlay('teamResume'),
        'plain',
        14,
      );
      if (this.team.openRoom && (!manual || !saved.config.size || saved.config.size === 2))
        p.button('续局邀请', 247, bottom, 166, 48, () => this.beforePlay('invite'), 'plain', 14);
    }
  }
  private hud(p: Paint, r: RunState, t?: TeamSession) {
    const y = p.top;
    const i = t ? teamLayer(t) : shownLayer(r);
    const title = r.practice
      ? '回能练习'
      : r.study
        ? i + 1 + '关 · ' + (t ? t.stage + 1 : r.floor + (r.phase === 'map' ? 1 : 0)) + '/60'
        : r.itinerary
          ? layerUnit(r.unitId, i) + ' · ' + ((i % 3) + 1) + '/3 层'
          : t
            ? '第 ' + (t.stage + 1) + '/5 关'
            : (r.unitId === 'U1+U4+U5' ? '全科' : r.unitId) + ' · ' + r.floor + '/15';
    p.label(title, 12, y + 20, 14, C.ink, 750, 'left', t ? 73 : 94);
    p.label(
      '♥ ' + this.vfx.heroHp(r.hp) + '/' + r.maxHp,
      t ? 92 : 112,
      y + 20,
      14.5,
      C.red,
      750,
      'left',
      77,
      true,
    );
    if (t)
      p.label(
        (this.team.seat === null ? (t.live ? ROLES[t.active] : '同屏') : ROLES[this.team.seat]) +
          ' · ' +
          (r.battle?.turn ?? 1) +
          '轮',
        174,
        y + 20,
        13,
        C.teal,
        700,
        'left',
        72,
      );
    else p.label('◆ ' + r.gold, 194, y + 20, 14, C.gold, 700, 'left', 52, true);
    p.button(
      '牌组',
      252,
      y,
      49,
      40,
      () => {
        this.deckModal = {
          title: '牌组 · ' + r.deck.length + ' 张',
          mode: 'view',
          cards: r.deck,
          page: 0,
        };
      },
      'dark',
      13,
    );
    p.button(
      r.practice ? '退出练习' : '存档并返回主页',
      308,
      y,
      110,
      40,
      () => {
        if (r.practice) return this.back();
        const saveAndReturn = () => {
          if (t ? this.team.saveProgress() : saveActiveRun(r)) {
            this.back();
            return;
          }
          this.popup = {
            title: '存档失败',
            content: '请检查本机存储空间或权限。现在返回主页可能丢失进度。',
            cta: '留在本局',
            alternate: { label: '仍然返回', action: () => this.back() },
          };
        };
        if (t && this.team.wire) {
          this.popup = {
            title: '离开联机？',
            content: '离开会断开连接。队友可以转为同屏，也可以稍后重新组队续玩。',
            action: saveAndReturn,
            cta: '存档并离开',
          };
        } else saveAndReturn();
      },
      'dark',
      14,
    );
  }
  private solo(p: Paint, r: RunState) {
    if (r.phase === 'victory' || r.phase === 'defeat') {
      this.settlement(p, r);
      return;
    }
    this.hud(p, r);
    if (r.phase === 'battle' && r.battle) this.arena(p, r);
    if (r.phase === 'map') this.map(p, r);
    if (r.phase === 'reward' && r.reward) this.reward(p, r);
    if (r.phase === 'event' && r.activeEvent) this.event(p, r);
    if (r.phase === 'shop' && r.shop) this.shop(p, r);
    if (r.phase === 'rest') this.rest(p, r);
  }
  private bossBook(r: RunState, i = shownLayer(r)) {
    this.popup = {
      title: '首领图鉴',
      content: '',
      render: (p) =>
        fieldGuide(
          p,
          r,
          i,
          (step) => {
            i += step;
          },
          () => {
            this.popup = null;
          },
          this.team.session ? teamLayer(this.team.session) : undefined,
        ),
    };
  }
  private showRelics(r: RunState) {
    const cat = getCatalogForUnit(r.unitId);
    const list = r.relicIds
      .slice()
      .reverse()
      .flatMap((id) => {
        const d = rewardRelic(cat, id);
        return d ? [{ ...d, description: this.relicText(d, !!this.team.session) }] : [];
      });
    let page = 0;
    this.popup = {
      title: '本局遗物',
      content: '',
      render: (p) =>
        inventory(
          p,
          list,
          page,
          (step) => {
            page += step;
          },
          () => {
            this.popup = null;
          },
        ),
    };
  }
  private map(p: Paint, r: RunState) {
    if (r.itinerary) {
      this.mapLimit = 0;
      routeMap(p, r, {
        scroll: this.mapScrollY,
        onScroll: (value, limit) => {
          this.mapScrollY = value;
          this.mapLimit = limit;
        },
        enter: (n) => {
          enterMapNode(r, n.id, getCatalogForUnit(r.unitId));
          this.clearAction();
          saveActiveRun(r);
        },
        book: () => this.bossBook(r),
        relics: () => this.showRelics(r),
        share: () => this.share(r),
      });
      return;
    }
    const y = p.top + 56,
      top = y + 52,
      end = p.h - 93;
    p.label('登塔路线', 17, y + 13, 21, C.ink, 750);
    p.label(
      (r.isDailyChallenge ? '每日 · ' : '') +
        RULES[r.rank].name +
        '　 /　下一站 ' +
        Math.min(15, r.floor + 1) +
        ' 层',
      321,
      y + 13,
      14,
      C.gold,
      650,
      'right',
      193,
    );
    p.button('定位', 340, y - 5, 73, 36, () => this.scrollToMap(), 'dark', 13);
    p.line(18, top - 8, 412, top - 8);
    const pts = getAvailableNextNodes(r);
    const can = new Set(pts.map((n) => n.id));
    this.mapLimit = Math.max(0, 15 * 72 + 17 - (end - top));
    const sy = (this.mapScrollY = Math.min(this.mapLimit, this.mapScrollY));
    const map = new Map(r.mapNodes.map((n) => [n.id, n]));
    const pos = (id: string) => {
      const n = map.get(id)!;
      const row = r.mapNodes.filter((m) => m.floor === n.floor);
      const span = row.length === 4 ? 86 : 103;
      return {
        x: 230 + span * (row.indexOf(n) - (row.length - 1) / 2),
        y: top + 39 + (15 - n.floor) * 72 - sy,
      };
    };
    const c = p.c;
    c.save();
    c.beginPath();
    c.rect(0, top - 1, 430, end - top);
    c.clip();
    for (const node of r.mapNodes) {
      const a = pos(node.id);
      if (a.y < top - 30 || a.y > end + 88) continue;
      for (const id of node.nextIds) {
        const dest = pos(id),
          chosen = map.get(id)!.visited && node.visited;
        const open = node.id === r.currentNodeId;
        if (!chosen && !open) c.setLineDash([5, 5]);
        p.line(
          a.x,
          a.y,
          dest.x,
          dest.y,
          chosen ? C.teal : open ? C.gold : '#345372',
          chosen || open ? 2.8 : 1.5,
        );
        c.setLineDash([]);
      }
    }
    for (const n of r.mapNodes) {
      const a = pos(n.id);
      if (a.y < top - 26 || a.y > end + 30) continue;
      const active = can.has(n.id),
        tone = active ? C.gold : n.visited ? C.teal : tileTone[n.type];
      if (!n.visited && !active) c.globalAlpha = 0.73;
      if (active) p.dot(a.x, a.y - 5, 29 + 1.5 * Math.sin(p.time * 3), '#ffcc7224');
      p.dot(
        a.x,
        a.y - 5,
        22,
        n.visited ? '#16453e' : active ? '#563c22' : C.panel,
        tone,
        active ? 2.4 : 1.3,
      );
      if (n.visited) p.label('✓', a.x, a.y - 4, 23, C.teal, 800, 'center', 35);
      else drawSprite(c, MAP_NODE_SPRITES[n.type], a.x - 15, a.y - 20, 30, 30);
      p.rect(a.x - 25, a.y + 12, 50, 19, C.deep, '', 6);
      p.label(tileNames[n.type], a.x, a.y + 22, 12.5, tone, 700, 'center', 46);
      c.globalAlpha = 1;
      if (active && a.y > top + 8 && a.y < end - 8) {
        p.zone(
          '前往 ' + n.id + ' ' + tileNames[n.type],
          a.x - 36,
          Math.max(top, a.y - 31),
          72,
          Math.min(end, a.y + 32) - Math.max(top, a.y - 31),
          () => {
            enterMapNode(r, n.id, getCatalogForUnit(r.unitId));
            this.clearAction();
            saveActiveRun(r);
          },
        );
      }
    }
    for (let i = 1; i <= 15; i++) {
      const Y = top + 39 + (15 - i) * 72 - sy;
      p.label(
        String(i).padStart(2, '0'),
        18,
        Y,
        13,
        i === r.floor + 1 ? C.gold : C.muted,
        650,
        'left',
        26,
        true,
      );
    }
    c.restore();
    p.line(18, end + 4, 412, end + 4);
    const cat = getCatalogForUnit(r.unitId);
    p.label('遗物', 17, end + 29, 13, C.muted, 600);
    const relics = r.relicIds;
    relics.slice(-8).forEach((id, i) => {
      const x = 62 + 44 * i,
        def = rewardRelic(cat, id);
      p.rect(x, end + 12, 38, 36, C.panel, C.line, 9);
      relicIllustration(c, id, x + 5, end + 16, 28);
      if (def)
        p.zone(def.name, x, end + 12, 40, 40, () => {
          this.popup = { title: def.name, content: def.description + '\n\n' + def.physicsNote };
        });
    });
    p.label('本局种子　' + r.seedString, 18, end + 67, 12.5, C.soft, 500, 'left', 296);
    p.button('邀战', 338, end + 49, 74, 32, () => this.share(r), 'plain', 13);
  }
  private share(r: RunState) {
    const msg =
      '【星轨全科塔】' +
      (r.study ? studyLabel(r.study) : r.unitId) +
      ' · ' +
      RULES[r.rank].name +
      ' · ' +
      (r.phase === 'victory' ? '通关' : progressText(r)) +
      '，来试试同一张地图。';
    void shareChallengeText(msg, {
      seedString: r.seedString,
      study: r.study,
      classCode: r.classCode,
      unitId: r.unitId,
      rank: r.rank,
    }).then((m) => this.toast(m, 3500));
  }
  private arena(p: Paint, r: RunState, t?: TeamSession) {
    const b = r.battle!;
    this.handPage = Math.max(0, Math.min(this.handPage, Math.ceil(b.hand.length / 5) - 1));
    if (!b.hand.some((c) => c.uid === this.selectedHandCardUid)) this.selectedHandCardUid = null;
    const linking = t?.fusion?.phase === 'trial' || t?.fusion?.phase === 'armed';
    const can =
      !linking && !b.victory && !b.defeat && !b.pendingQuiz && (!t || this.team.canAct(t.active));
    drawArena(p, {
      run: r,
      team: t,
      vfx: this.vfx,
      pulse: this.partyMotion.pulse,
      waiting: !!t && this.team.waiting,
      canAct: can && !t?.live?.ready[t.active],
      canPass: can,
      helper: linking ? undefined : this.team.supportSeat,
      trialRemainingMs: linking ? this.team.trialRemaining() : undefined,
      recipient: t?.live ? energyTarget(t, t.active) : undefined,
      selectedHandCardUid: this.selectedHandCardUid,
      selectedEnemyUid: this.selectedEnemyUid,
      handPage: this.handPage,
      select: (uid) => {
        this.selectedHandCardUid = this.selectedHandCardUid === uid ? null : uid;
      },
      target: (uid) => {
        this.selectedEnemyUid = uid;
      },
      next: () => {
        this.handPage = this.handPage ? 0 : 1;
        this.selectedHandCardUid = null;
      },
      details: () => this.battleDetails(r),
      explain: (enemy, topic) => {
        const card = b.hand.find((c) => c.uid === this.selectedHandCardUid);
        this.explain({
          run: r,
          enemy,
          card,
          def: card ? getCardDef(getCatalogForUnit(r.unitId), card.defId) : undefined,
          topic,
        });
      },
      cast: (uid, charge) =>
        t ? this.team.act({ type: 'play', uid, charge }) : this.cast(r, uid, charge),
      shield: (uid) => (t ? this.team.act({ type: 'shield' }) : this.cast(r, uid, false, true)),
      aid: (resource, to) =>
        this.team.act({ type: 'aid', resource, ...(to !== undefined ? { to } : {}) }),
      pass: () => {
        if (t) {
          this.team.act({ type: 'pass' });
          return;
        }
        this.vfx.watch(r);
        withRunRng(r, (rng) => endPlayerTurn(r, getCatalogForUnit(r.unitId), rng));
        this.vfx.play({ type: 'pass' });
        this.selectedHandCardUid = null;
        this.handPage = 0;
        saveActiveRun(r);
      },
    });
    if (this.cardFlames.active) this.cardFlames.draw(p);
    if (!can && b.victory) p.targets.length = 0;
  }
  private battleDetails(r: RunState) {
    const b = r.battle!,
      s = b.playerStatuses,
      cat = getCatalogForUnit(r.unitId);
    const e =
      b.enemies.find((v) => v.uid === this.selectedEnemyUid && v.hp > 0) ??
      b.enemies.find((v) => v.hp > 0) ??
      b.enemies[0]!;
    const inst = b.hand.find((c) => c.uid === this.selectedHandCardUid);
    const card = inst ? getCardDef(cat, inst.defId) : null;
    const stat = card && inst ? getCardStats(card, inst.upgraded) : null;
    const shield =
      e.topicShield && !e.topicShield.shattered
        ? (r.study && !physicsOnly(r.study) ? '答题护盾' : TOPIC_LABELS[e.topicShield.topic]) +
          ' · 减伤 ' +
          Math.round(e.topicShield.damageReductionRatio * 100) +
          '%'
        : '无考点护盾';
    const positive = (entries: [string, number][]) =>
      entries
        .filter(([, v]) => v > 0)
        .map(([k, v]) => k + ' ' + v)
        .join('　');
    const note =
      card && inst && stat
        ? [
            stat.description,
            (canChargeCard(b, inst, card) ? chargeMode(inst, card) : '点亮后') +
              ' · ' +
              (stat.chargeHint ?? ''),
            r.study && !physicsOnly(r.study) ? '' : card.physicsNote,
          ]
        : [
            e.name + ' · ' + e.nextMove.name,
            shield,
            positive([
              ['敌方力量', e.statuses.strength],
              ['易伤', e.statuses.stressTurns],
              ['阻尼', e.statuses.dampingTurns],
              ['湍流', e.statuses.turbulence],
              ['衰变', e.statuses.decay],
            ]),
            positive([
              ['动量', s.momentum],
              ['储能', s.elasticStore],
              ['护盾', b.playerBuffer],
              ['虚弱', s.weakenedTurns],
              ['减伤', s.cushionTurns],
              ['惯性', s.inertia],
            ]),
            b.circuit && b.playsThisTurn
              ? '连出 ' +
                b.playsThisTurn +
                ' 张　洗牌 ' +
                b.circuit.shuffles +
                ' 次　回能 +' +
                b.circuit.energyGained
              : '',
            ...b.battleLog.filter((v) => !v.startsWith('实验遭遇开始')).slice(-2),
          ].filter(Boolean);
    this.popup = {
      title: card?.name ?? '战况详情',
      content: note.join('\n'),
      rules: { run: r, enemy: e, card: inst, def: card ?? undefined },
    };
  }
  private cast(r: RunState, uid: string, charge: boolean, shield = false) {
    const cat = getCatalogForUnit(r.unitId);
    if (!charge && !shield) {
      this.vfx.watch(r);
      this.cardFlames.watch(r, this.handPage, uid);
    }
    const result = withRunRng(r, (rng) =>
      shield
        ? startTopicShieldQuiz(r, uid, cat, rng)
        : playCard(r, uid, charge, this.selectedEnemyUid ?? undefined, cat, rng),
    );
    if (result.error) {
      this.vfx.unwatch();
      this.toast(result.error);
      return;
    }
    saveActiveRun(r);
    if (result.startedQuiz) this.showPending(r);
    else {
      this.selectedHandCardUid = null;
      this.vfx.play({ type: 'play', uid, target: this.selectedEnemyUid ?? undefined });
      if (this.cardFlames.play(uid) > 0) sound.playBurn();
    }
  }
  private quiz(
    question: Question,
    title: string,
    subtitle: string,
    time: number,
    onSubmit: (answer: QuizSubmission) => void,
  ) {
    this.hitZones = [];
    this.activeQuiz = {
      english: !!question.english && storageGet('ial_tower_english_v4', true),
      onLanguage: (english) => {
        storageSet('ial_tower_english_v4', english);
      },
      question,
      title,
      subtitle,
      totalSec: time,
      remainingSec: time,
      numericText: '',
      selectedUnit: null,
      onSubmit: (sub) => {
        if (this.activeQuiz?.question !== question) return;
        // Guests keep seeing the shared question while their lock is in flight.
        if (!this.activeQuiz.fusion) this.activeQuiz = null;
        this.hitZones = [];
        onSubmit(sub);
      },
    };
  }
  private showPending(r: RunState) {
    this.vfx.watch(r);
    const pending = r.battle!.pendingQuiz!,
      cat = getCatalogForUnit(r.unitId);
    const shield = pending.purpose === 'topic_shield',
      q = pending.question;
    if (!shield) this.cardFlames.watch(r, this.handPage, pending.cardUid);
    this.quiz(q, shield ? '破解考点护盾' : '答题蓄力', '', pending.timeLimitSec, (sub) => {
      const result = withRunRng(r, (rng) =>
        resolveBattleQuiz(r, sub, cat, rng, (question, summary) => {
          if (!r.practice) recordWrongQuestionToStorage(question, summary);
        }),
      );
      const remaining = r.battle!.enemies.find((e) => e.uid === pending.targetEnemyUid)?.topicShield
        ?.chargesRemaining;
      const title = shield
        ? result.correct
          ? remaining
            ? '护盾还剩 ' + remaining + ' 层'
            : '护盾击碎 · 共振'
          : '本轮未破盾'
        : result.correct
          ? r.battle!.quizStreak > 1
            ? '蓄力成功 · 连对 ' + r.battle!.quizStreak + ' 题'
            : '蓄力成功'
          : '已打出基础效果';
      this.selectedHandCardUid = null;
      saveActiveRun(r);
      this.feedback(q, sub, title, () => {
        this.vfx.play({ type: 'answer', correct: result.correct });
        if (!shield && this.cardFlames.play() > 0) sound.playBurn();
      });
    });
  }
  private feedback(q: Question, sub: QuizSubmission, title: string, after?: Tap) {
    const result = validateQuizSubmission(q, sub);
    if (result.correct) sound.playCorrect();
    else sound.playWrong();
    this.feedbackDelay = performance.now() + 240;
    this.quizFeedback = {
      title,
      question: q,
      result,
      submitted: formatSubmissionSummary(q, sub),
      onContinue: () => {
        this.quizFeedback = null;
        this.hitZones = [];
        after?.();
      },
    };
  }
  private toMap(r: RunState) {
    this.clearAction();
    this.scrollToMap();
    this.page = 0;
    saveActiveRun(r);
  }
  private relicText(relic: RelicDef, team: boolean) {
    if (team && relic.effectTag === 'win_heal5_gold12')
      return '每场战斗胜利后，全队回复 5 点生命。';
    if (team && relic.effectTag === 'maxhp12_rest36') return '全队生命上限 +12，回复 12 点生命。';
    return relic.description;
  }
  private relicPanel(p: Paint, y: number, relic: RelicDef, team: boolean) {
    p.rect(16, y, 398, 87, '#282438', '#b38a53', 14);
    p.rect(28, y + 17, 53, 53, '#15182b', '#78613f', 11);
    relicIllustration(p.c, relic.id, 32, y + 21, 45);
    p.label(relic.name, 93, y + 22, 17, C.gold, 750, 'left', 205);
    p.label(team ? '全队遗物' : '精英遗物', 400, y + 22, 13, C.teal, 650, 'right', 93);
    p.para(this.relicText(relic, team), 93, y + 48, 306, 13.5, C.ink, 19, 2, 550);
  }
  private reward(p: Paint, r: RunState) {
    const w = r.reward!,
      cat = getCatalogForUnit(r.unitId);
    const y = p.top + 65;
    if (w.bossRelics?.length) {
      bossSpoils(p, r, (id) => {
        finishRewardPhase(r, cat, id);
        this.toMap(r);
      });
      return;
    }
    const relic = rewardRelic(cat, w.relicDroppedId);
    if (relic) {
      p.label('击败精英', 18, y + 18, 23, C.gold, 800);
      p.label('经费 +' + w.goldEarned, 411, y + 18, 16, C.soft, 650, 'right', 172);
      this.relicPanel(p, y + 46, relic, false);
    } else {
      p.center('战斗胜利', y + 23, 29, C.gold, 800);
      p.center('经费 +' + w.goldEarned, y + 60, 14, C.soft);
    }
    const first = y + (relic ? 174 : 125),
      end = p.h - 96;
    p.label(w.cardPicked ? '已加入牌组' : '选牌', 17, first - 17, 16, C.ink, 650);
    if (!w.cardPicked) {
      const itemH = Math.min(147, (end - first - 18) / 3);
      w.cardChoices.forEach((card, i) => {
        const def = getCardDef(cat, card.defId);
        p.cardRow(
          card,
          cat,
          16,
          first + i * (itemH + 9),
          398,
          itemH,
          () => {
            pickRewardCard(r, card.uid);
            saveActiveRun(r);
            sound.playCard();
          },
          def.rarity === 'rare' ? '稀有' : def.rarity === 'uncommon' ? '进阶' : '普通',
        );
      });
    } else {
      const hero = unitIndex(parseUnitMode(currentUnit(r))[0]!);
      p.tile(hero, 143, first + 13, 144, true);
      p.center(
        '已选 ' + getCardDef(cat, r.deck[r.deck.length - 1]!.defId).name,
        first + 187,
        18,
        C.teal,
        700,
      );
      p.center('现在有 ' + r.deck.length + ' 张牌', first + 221, 14, C.soft, 500);
    }
    p.button(
      w.cardPicked ? '继续爬塔' : '跳过选牌',
      16,
      p.h - 73,
      398,
      50,
      () => {
        finishRewardPhase(r, cat);
        this.toMap(r);
      },
      C.gold,
      16,
    );
  }
  private deck(p: Paint, d: Deck) {
    const t = this.team.view,
      r = t ? t.players[t.active]! : this.run;
    if (!r) return;
    const cat = getCatalogForUnit(r.unitId);
    const y = Math.max(14, p.top);
    p.c.fillStyle = '#010816da';
    p.c.fillRect(0, 0, 430, p.h);
    p.rect(8, y, 414, p.h - y - 10, C.bg, C.line, 20);
    p.label(d.title, 24, y + 34, 18, C.ink, 700, 'left', d.mode === 'view' ? 197 : 286);
    if (d.mode === 'view')
      p.button(
        '遗物 ' + r.relicIds.length,
        227,
        y + 13,
        94,
        40,
        () => this.showRelics(r),
        'plain',
        14,
      );
    if (d.mode !== 'upgrade')
      p.button(
        '关闭',
        335,
        y + 13,
        70,
        40,
        () => {
          this.deckModal = null;
        },
        'dark',
        14,
      );
    const n = Math.max(3, Math.floor((p.h - y - 145) / 113)),
      pages = Math.ceil(d.cards.length / n);
    const rowH = Math.min(134, (p.h - y - 137) / n - 9);
    d.cards.slice(d.page * n, (d.page + 1) * n).forEach((card, i) => {
      const def = getCardDef(cat, card.defId);
      p.cardRow(
        d.mode === 'upgrade' ? { ...card, upgraded: true } : card,
        cat,
        20,
        y + 70 + i * (rowH + 9),
        390,
        rowH,
        () => {
          if (d.mode === 'view') {
            this.popup = {
              title: def.name,
              rules: { card, def },
              content:
                getCardStats(def, card.upgraded).description +
                '\n' +
                chargeMode(card, def) +
                ' · ' +
                (getCardStats(def, card.upgraded).chargeHint ?? '') +
                (r.study && !physicsOnly(r.study) ? '' : '\n\n' + def.physicsNote),
            };
            return;
          }
          if (d.mode === 'remove') {
            this.popup = {
              title: '移除 ' + def.name + '？',
              content: '支付 ' + r.shop?.removeServicePrice + ' 经费，从本局牌组永久移除这张牌。',
              cta: '确认移除',
              action: () => {
                if (removeCardAtShop(r, card.uid)) {
                  this.deckModal = null;
                  saveActiveRun(r);
                  this.toast('已从牌组移除');
                }
              },
            };
            return;
          }
          const target = r.deck.find((c) => c.uid === card.uid);
          if (target && r.upgradePending && r.phase === 'rest') {
            target.upgraded = true;
            r.upgradePending = false;
            this.deckModal = null;
            saveActiveRun(r);
            this.toast(def.name + ' 已升级');
          }
        },
        d.mode === 'upgrade' ? '升级后' : d.mode === 'remove' ? '移除' : '详情',
      );
    });
    this.pages(
      p,
      d.page,
      pages,
      (v) => {
        d.page = v;
      },
      p.h - 68,
    );
  }
  private pages(p: Paint, page: number, total: number, move: (page: number) => void, y: number) {
    p.button('上一页', 22, y, 116, 41, page > 0 ? () => move(page - 1) : undefined, 'plain', 14);
    p.center(page + 1 + '  /  ' + Math.max(1, total), y + 22, 14, C.soft);
    p.button(
      '下一页',
      292,
      y,
      116,
      41,
      page + 1 < total ? () => move(page + 1) : undefined,
      'plain',
      14,
    );
  }
  private rest(p: Paint, r: RunState) {
    const cat = getCatalogForUnit(r.unitId),
      y = p.top + 55;
    const artH = Math.min(250, (p.h - y) * 0.33);
    p.stage(unitIndex(parseUnitMode(currentUnit(r))[0]!), y, artH);
    p.tile(2, 159, y + artH * 0.86 - 105, 112, true);
    const Y = y + artH + 20;
    p.center('星光营地', Y, 24, C.gold, 750);
    const amount = Math.min(
      r.maxHp - r.hp,
      Math.max(12, Math.round(r.maxHp * (hasRelicEffect(r, cat, 'maxhp12_rest36') ? 0.36 : 0.3))),
    );
    const available = !r.restCompleted;
    if (!available) p.center('整备完成', Y + 36, 14, C.soft);
    p.button(
      '休息　·　回复 ' + amount + ' 生命',
      22,
      Y + 71,
      386,
      56,
      available && !!amount
        ? () => {
            const gain = restHeal(r, cat);
            saveActiveRun(r);
            this.toast('已回复 ' + gain + ' 生命');
          }
        : undefined,
      C.teal,
      16,
    );
    p.button(
      '复习　·　答对升级一张牌',
      22,
      Y + 143,
      386,
      56,
      available && r.deck.some((c) => !c.upgraded)
        ? () => {
            const { question: q, fromNotebook } = drawRestReviewQuestion(
              r,
              loadWrongBook(r.unitId, r.study),
              cat,
            );
            this.quiz(
              q,
              fromNotebook ? '营地 · 错题再练' : '营地 · 巩固训练',
              '',
              q.kind === 'numeric' ? 45 : 28,
              (sub) => {
                const result = validateQuizSubmission(q, sub);
                r.restCompleted = true;
                r.stats.questionsAttempted++;
                if (result.correct) {
                  r.stats.questionsCorrect++;
                  r.upgradePending = true;
                  if (fromNotebook) recordReviewSuccess(q);
                } else recordWrongQuestionToStorage(q, formatSubmissionSummary(q, sub));
                saveActiveRun(r);
                this.feedback(q, sub, result.correct ? '通过 · 选择升级卡牌' : '复习未通过', () => {
                  if (r.upgradePending) this.chooseUpgrade(r);
                });
              },
            );
          }
        : undefined,
      C.gold,
      16,
    );
    p.center(
      r.isDailyChallenge ? '每日挑战只抽当天公共题库' : '优先抽取错题',
      Y + 232,
      13.5,
      C.soft,
      500,
    );
    p.button(
      available
        ? '不整备，直接离开'
        : r.itinerary && (!r.study || inAct(r.floor) === 19)
          ? '前往首领　›'
          : '前往下一层　›',
      22,
      p.h - 72,
      386,
      49,
      () => {
        leaveRestPhase(r);
        this.toMap(r);
      },
      available ? 'plain' : C.teal,
    );
  }
  private chooseUpgrade(r: RunState) {
    const cards = r.deck.filter((c) => !c.upgraded);
    if (!cards.length) {
      r.upgradePending = false;
      saveActiveRun(r);
      return;
    }
    this.deckModal = { title: '选一张升级 · 升级后必亮', mode: 'upgrade', cards, page: 0 };
  }
  private shop(p: Paint, r: RunState) {
    const shop = r.shop!,
      cat = getCatalogForUnit(r.unitId),
      y = p.top + 59;
    const x = 17,
      w = 396;
    p.label('器材商店', x, y + 23, 22, C.ink, 750);
    p.button(
      '卡牌',
      197,
      y,
      102,
      41,
      () => {
        this.page = 0;
      },
      this.page === 0 ? C.teal : 'plain',
    );
    p.button(
      '器材',
      308,
      y,
      105,
      41,
      () => {
        this.page = 1;
      },
      this.page === 1 ? C.teal : 'plain',
    );
    const first = y + 58,
      slot = (p.h - 95 - first) / 5;
    if (this.page === 0) {
      shop.cards.forEach((item, i) => {
        const def = getCardDef(cat, item.card.defId),
          stats = getCardStats(def, item.card.upgraded),
          Y = first + slot * i;
        p.rect(x, Y, w, slot - 7, C.panel, C.line);
        const side = Math.min(slot - 24, 65);
        p.cardArt(def, x + 10, Y + 9, side);
        p.label(def.name, x + side + 22, Y + 20, 15, C.ink, 700, 'left', w - side - 190);
        p.tag(
          chargeMode(item.card, def),
          252,
          Y + 9,
          65,
          hasFixedCharge(item.card, def) ? C.gold : C.teal,
          22,
        );
        p.para(
          stats.cost + ' 费 · ' + shortCardText(def, stats),
          x + side + 22,
          Y + 43,
          w - side - 120,
          13,
          C.soft,
          17,
          Math.max(1, Math.floor((slot - 45) / 17)),
        );
        p.zone('查看 ' + def.name, x, Y, 299, slot - 7, () => {
          this.popup = {
            title: def.name,
            rules: { card: item.card, def },
            content:
              stats.description +
              '\n' +
              chargeMode(item.card, def) +
              ' · ' +
              (stats.chargeHint ?? '') +
              (r.study && !physicsOnly(r.study) ? '' : '\n\n' + def.physicsNote),
          };
        });
        p.button(
          item.sold ? '已购' : '◆ ' + item.price,
          327,
          Y + (slot - 50) / 2,
          76,
          42,
          !item.sold && item.price <= r.gold
            ? () => {
                if (buyShopCard(r, item.uid)) {
                  saveActiveRun(r);
                  this.toast('获得 ' + def.name);
                  sound.playCard();
                }
              }
            : undefined,
          C.gold,
          14,
        );
      });
    } else if (!shop.relics.length) p.center('已集齐当前可用器材', first + 48, 15, C.soft);
    else
      shop.relics.forEach((item, i) => {
        const def = cat.relics.find((v) => v.id === item.relicId)!,
          Y = first + i * 169;
        p.rect(x, Y, w, 156, C.panel, C.line);
        relicIllustration(p.c, item.relicId, x + 12, Y + 12, 50);
        p.label(def.name, x + 75, Y + 37, 17, C.ink, 700, 'left', 209);
        p.para(def.description, x + 17, Y + 84, 362, 14.5, C.soft, 21, 3);
        p.button(
          item.sold ? '已购' : '◆ ' + item.price,
          310,
          Y + 15,
          88,
          43,
          !item.sold && item.price <= r.gold
            ? () => {
                if (buyShopRelic(r, item.relicId, cat)) {
                  saveActiveRun(r);
                  this.toast('获得 ' + def.name);
                  sound.playCard();
                }
              }
            : undefined,
          C.gold,
          14,
        );
      });
    p.button(
      shop.removeUsed ? '已移除' : '移除卡牌　◆ ' + shop.removeServicePrice,
      x,
      p.h - 73,
      194,
      49,
      !shop.removeUsed && r.deck.length > 5 && r.gold >= shop.removeServicePrice
        ? () => {
            this.deckModal = { mode: 'remove', cards: r.deck, title: '选择要移除的牌', page: 0 };
          }
        : undefined,
      'plain',
      14,
    );
    p.button(
      '离开商店　›',
      222,
      p.h - 73,
      191,
      49,
      () => {
        leaveShopPhase(r);
        this.toMap(r);
      },
      C.teal,
    );
  }
  private event(p: Paint, r: RunState) {
    const ev = r.activeEvent!,
      def = ev.def,
      cat = getCatalogForUnit(r.unitId),
      y = p.top + 60;
    p.label(def.title, 17, y + 21, 18, C.gold, 750, 'left', 396);
    const diagramH = Math.min(208, (p.h - y - 358) * 0.65);
    if (def.course) missionBanner(p, def.course, y + 52, diagramH);
    else drawEventDiagram(p.c, def.diagramType, { x: 19, y: y + 52, w: 392, h: diagramH });
    const Y = y + diagramH + 79;
    p.para(def.scenario, 20, Y, 388, 15, C.ink, 22, 4, 550);
    const first = Y + 101;
    if (ev.outcomeText) {
      const boxH = p.h - first - 89;
      p.rect(17, first, 396, boxH, C.panel, C.line);
      const [reason, change] = ev.outcomeText.split('\n');
      p.para(
        reason!,
        35,
        first + 22,
        360,
        15,
        C.ink,
        20,
        Math.max(3, Math.floor((boxH - 59) / 20)),
      );
      if (change) p.para(change, 35, first + boxH - 39, 360, 14.5, C.teal, 19, 2, 650);
      p.button(
        '继续爬塔　›',
        17,
        p.h - 73,
        396,
        48,
        () => {
          leaveEventPhase(r);
          this.toMap(r);
        },
        C.gold,
      );
      return;
    }
    const slot = Math.min(136, (p.h - first - 13) / def.options.length);
    def.options.forEach((opt, i) => {
      const y = first + slot * i;
      p.rect(17, y, 396, slot - 8, C.panel, opt.requiresQuiz ? C.gold : C.line);
      p.para(opt.label, 31, y + 20, 367, 14.5, C.ink, 19, slot > 105 ? 3 : 2, 600);
      p.label(
        opt.detail,
        31,
        y + slot - 25,
        13,
        opt.requiresQuiz ? C.gold : C.teal,
        600,
        'left',
        365,
      );
      p.zone('实验 ' + i, 17, y, 396, slot - 8, () => {
        if (!opt.requiresQuiz) {
          ev.outcomeText = applyEventOutcome(r, opt.onPass, cat);
          saveActiveRun(r);
          return;
        }
        const q = withRunRng(r, (rng) =>
          drawQuestion({
            unitId: currentUnit(r),
            study: def.course ? [def.course] : routeStudy(r),
            floor: questionFloor(r),
            topic: def.course ? undefined : (opt.quizTopic ?? def.topic),
            purpose: 'event_quiz',
            usedQuestionIds: r.usedQuestionIds,
            handcraftedBank: cat.questions,
            rng,
          }),
        );
        this.quiz(
          q,
          def.course ? '学科委托' : '实验挑战',
          opt.detail,
          Math.max(questionTime(r, q), q.kind === 'numeric' ? 46 : 27),
          (sub) => {
            const res = validateQuizSubmission(q, sub);
            r.stats.questionsAttempted++;
            if (res.correct) r.stats.questionsCorrect++;
            else recordWrongQuestionToStorage(q, formatSubmissionSummary(q, sub));
            ev.outcomeText = applyEventOutcome(
              r,
              res.correct ? opt.onPass : (opt.onFail ?? opt.onPass),
              cat,
            );
            saveActiveRun(r);
            this.feedback(
              q,
              sub,
              def.course
                ? res.correct
                  ? '委托完成'
                  : '委托未完成'
                : res.correct
                  ? '实验成功'
                  : '实验出现偏差',
            );
          },
        );
      });
    });
  }
  private lastPartyFocus = '';
  private fusionCue = '';
  private syncFusionSound(t: TeamSession, fresh: boolean) {
    const f = t.fusion;
    // Resolving the shared question opens feedback on each client. Delay
    // the armour impact until this player's battlefield becomes visible.
    const cue = t.feedback?.fusion ? 'feedback' : (f?.phase ?? '');
    if (!fresh && !this.team.disconnected && cue !== this.fusionCue) {
      if (cue === 'trial') sound.playFusionLock();
      if (
        cue === 'active' &&
        f &&
        f.multiplier !== 1 &&
        (this.fusionCue === 'feedback' || this.fusionCue === 'trial' || this.fusionCue === 'armed')
      )
        sound.playFusionBurst(f.multiplier);
    }
    this.fusionCue = cue;
  }
  private onTeam(fresh: boolean, action?: TeamAction) {
    const ctrl = this.team,
      t = ctrl.view;
    if (!t) return;
    this.screen = 'team';
    const r = t.players[t.active]!,
      b = r.battle,
      pend = teamPending(t);
    this.syncFusionSound(t, fresh);
    if (t.live) {
      const moved = t.save.moves.at(-1)?.seat;
      const focus =
        pend || t.feedback
          ? [t.stage, t.active, pend?.question.id, t.answering, t.feedback?.question.id].join(':')
          : [t.stage, t.phase, t.active, b?.turn].join(':');
      const same = focus === this.lastPartyFocus;
      this.lastPartyFocus = focus;
      // A teammate can play while I type, inspect a card, or read feedback.
      // Only a change to my own focus may rebuild these controls.
      if (
        !fresh &&
        action &&
        ctrl.seat !== null &&
        moved !== ctrl.seat &&
        same &&
        !ctrl.disconnected
      ) {
        return;
      }
    }
    // The commit listener has already captured the acting seat's effects.
    // Keep the last impact until the result screen can be shown. A lethal
    // charged card can change phase while its explanation is still open.
    if (
      fresh ||
      action?.type === 'route' ||
      action?.type === 'pass' ||
      (t.phase !== 'battle' && !pend && !t.feedback)
    )
      this.clearAction(!fresh && (action?.type === 'pass' || this.vfx.finishing));
    this.hitZones = [];
    if (ctrl.disconnected && settled(t)) {
      // A teammate may leave as soon as everyone's last response is scored.
      // The result must still be dismissible on devices showing feedback.
      this.popup = null;
      this.activeQuiz = null;
      this.quizFeedback = null;
      return;
    }
    if (ctrl.disconnected) {
      this.popup = {
        title: '连接已中断',
        content:
          ctrl.seat === 0
            ? '进度已保存。重新邀请队友，继续本局。'
            : '进度已保存。输入房主的新房间码继续。',
        cta: ctrl.seat === 0 ? '重新邀请' : '重新加入',
        alternate: { label: '转为同屏', action: () => ctrl.offline() },
        action: () => {
          const host = ctrl.seat === 0;
          this.clearAction();
          ctrl.leave();
          this.screen = 'lobby';
          ctrl.connect(host, t.save.config, undefined, host);
        },
      };
      return;
    }
    this.popup = null;
    this.deckModal = null;
    if (action?.type === 'play' || action?.type === 'answer') this.selectedHandCardUid = null;
    if (t.feedback) {
      const { question, result, answer, seat } = t.feedback;
      const enemy = b?.enemies[0],
        shield = enemy?.topicShield;
      const title = t.feedback.fusion
        ? '合体试炼'
        : t.feedback.charged
          ? result.correct
            ? '蓄力成功 · 已答对 ' + t.stats[seat]!.correct + ' 题'
            : '已打出基础效果'
          : result.correct
            ? shield && shield.chargesRemaining > 0
              ? '答对 · 剩 ' + shield.chargesRemaining + ' 层护盾'
              : '护盾击碎 · 共振'
            : '本轮未破盾';
      this.activeQuiz = null;
      this.feedbackDelay = performance.now() + 240;
      this.quizFeedback = {
        title: ROLES[seat] + ' ' + title,
        fusion: t.feedback.fusion ? t.fusion : undefined,
        question,
        result,
        submitted: formatSubmissionSummary(question, answer),
        onContinue: ctrl.canAct(seat) ? () => ctrl.act({ type: 'continue' }) : undefined,
      };
      if (result.correct) sound.playCorrect();
      else sound.playWrong();
      return;
    }
    this.quizFeedback = null;
    if (pend) {
      const actor = teamActor(t),
        me = ctrl.canAct(actor),
        q = pend.question;
      this.quiz(
        q,
        pend.purpose === 'fusion'
          ? '四人合体 · 同步试炼'
          : ROLES[actor] +
              (actor !== t.active ? '接力' : '') +
              ' · ' +
              (pend.purpose === 'topic_shield' ? '破盾' : '蓄力'),
        '',
        pend.timeLimitSec,
        (sub) => ctrl.act({ type: 'answer', answer: sub }),
      );
      this.activeQuiz!.watched = !me;
      if (pend.purpose === 'fusion' && t.fusion) {
        const quiz = this.activeQuiz!,
          seat = ctrl.seat ?? t.active;
        quiz.mySeat = seat;
        quiz.fusion = t.fusion;
        quiz.choice = ctrl.fusionChoices()[seat] ?? undefined;
        quiz.onPick = (index) => ctrl.pickFusion(index);
        quiz.choices = () => ctrl.fusionChoices();
        quiz.watched = !me || !!t.fusion.locked[seat];
      } else if (!t.relayed && me && t.phase === 'battle') {
        if (t.players.length === 2 && !t.live)
          this.activeQuiz!.relay = () => ctrl.act({ type: 'relay' });
        else
          this.activeQuiz!.targets = () =>
            seats(t)
              .filter((i) => i !== t.active)
              .map((to) => ({
                label: t.players.length === 2 ? '交给队友' : '交给' + ROLES[to],
                go:
                  ctrl.session?.phase === 'battle' && canReceive(t, to)
                    ? () => ctrl.act({ type: 'relay', to })
                    : undefined,
              }));
      }
      this.activeQuiz!.remainingSec =
        (pend.purpose === 'fusion' ? ctrl.trialRemaining() : ctrl.remaining()) / 1000;
    } else {
      this.activeQuiz = null;
    }
    if (t.phase === 'victory' && !this.vfx.finishing) sound.playVictory();
  }
  private renderTeam(p: Paint, t: TeamSession) {
    const r = t.players[t.active]!,
      ctrl = this.team;
    const isMine = ctrl.canAct(t.active) && !t.live?.ready[t.active];
    if (t.phase === 'victory' || t.phase === 'defeat') {
      this.teamEnd(p, t);
      return;
    }
    if (t.phase === 'battle' && t.feedback && !r.battle) return;
    this.hud(p, r, t);
    if (t.phase === 'battle') {
      this.arena(p, r, t);
      return;
    }
    const y = p.top + 62;
    const who =
      t.live && t.phase === 'rewards'
        ? ROLES[t.active] +
          (t.live.ready[t.active] ? ' 已选 ' : ' 补给 ') +
          t.live.ready.filter(Boolean).length +
          '/' +
          t.players.length
        : t.live && ctrl.seat !== null
          ? (isMine ? '你来选路' : '领队选路') + '  ·  ' + ROLES[t.leader]
          : (ctrl.seat === null ? '同屏' : isMine ? '你的回合' : '等待队友') +
            '　·　' +
            ROLES[t.active];
    p.tag(who, 16, y, 165, isMine ? C.teal : C.gold, 34);
    p.label(
      RULES[r.rank].name +
        '  /  ' +
        (r.study ? studyLabel(studyAt(r.study, t.stage + 1), true) : r.unitId),
      413,
      y + 17,
      15,
      C.soft,
      650,
      'right',
      207,
    );
    if (t.phase === 'route') {
      const i = teamLayer(t),
        unit = teamTheme(t),
        gate = expectedBoss(r, i);
      const stop = teamStop(t);
      if (stop) {
        const first = y + Math.min(260, (p.h - y) * 0.33);
        p.stage(unitIndex(unit), y + 49, first - y - 66);
        p.c.fillStyle = '#07142f99';
        p.c.fillRect(0, y + 49, 430, first - y - 66);
        p.center(stop.title, y + 49 + (first - y - 66) * 0.36, 24, C.paper, 800);
        p.center(
          '第 ' + (t.stage + 1) + ' 层   ·   ◆ ' + r.gold + '   ·   协作 ' + t.synergy + '/3',
          y + 49 + (first - y - 66) * 0.68,
          15,
          C.gold,
          700,
        );
        const height = Math.min(132, (p.h - first - 69) / stop.options.length);
        stop.options.forEach((choice, index) => {
          const top = first + height * index,
            ok = choice.price <= r.gold && choice.cost < r.hp;
          const clickable = isMine && ok;
          p.rect(
            16,
            top,
            398,
            height - 9,
            clickable ? C.panel : C.deep,
            clickable ? C.teal : C.line,
            13,
          );
          if (choice.relic) relicIllustration(p.c, choice.relic, 27, top + height * 0.45 - 22, 44);
          const x = choice.relic ? 83 : 32;
          p.label(choice.label, x, top + height * 0.27, 17, ok ? C.ink : C.muted, 700, 'left', 220);
          p.label(
            ok
              ? choice.price > 0
                ? '◆ ' + choice.price + '   ›'
                : '›'
              : choice.cost >= r.hp
                ? '生命不足'
                : '金币不足',
            398,
            top + height * 0.27,
            14,
            ok ? C.gold : C.red,
            650,
            'right',
            107,
          );
          p.para(choice.detail, x, top + height * 0.57, 398 - x, 13.5, C.soft, 18, 2, 550);
          if (clickable)
            p.zone('选择 ' + choice.label, 16, top, 398, height - 9, () =>
              ctrl.act({ type: 'route', index }),
            );
        });
        p.center(isMine ? '为全队选择一项' : '等待领队选择', p.h - 32, 14, C.soft);
        return;
      }
      const options = routeOptions(t);
      const artH = Math.min(241, (p.h - y) * 0.28);
      p.stage(unitIndex(inferBaseUnitFromTopic(options[0]!.topic)), y + 49, artH);
      const size = artH * 0.69;
      const count = t.players.length,
        gap = Math.min(100, 252 / count);
      const leadY = y + 49 + artH * 0.86;
      t.players.forEach((_, index) => {
        const s = Math.min(size, gap * 1.36) * (index === t.leader ? 1 : 0.88);
        const cx = 133 + (index - (count - 1) / 2) * gap;
        p.pilot(index, cx - s / 2, leadY - s, s);
        p.label(
          ROLES[index]!,
          cx,
          leadY + 9,
          12,
          index === t.leader ? C.gold : C.ink,
          700,
          'center',
          48,
        );
      });
      if (gate) {
        portrait(p, gate, unitIndex(unit), 335, y + 49 + artH * 0.84, size);
        p.zone('首领图鉴', 270, y + 49, 150, artH, () => this.bossBook(r, i));
      } else if (t.stage === 4)
        p.tile(
          unitIndex(inferBaseUnitFromTopic(options[0]!.topic)) + 3,
          281,
          y + 49 + artH * 0.84 - size,
          1.08 * size,
          true,
        );
      if (r.relicIds.length > 6)
        p.button(
          '全队遗物　' + (r.relicIds.length - 1),
          19,
          y + 57,
          132,
          40,
          () => this.showRelics(r),
          'dark',
          14,
        );
      else
        r.relicIds.slice(1).forEach((id, i) => {
          const relic = rewardRelic(getCatalogForUnit(r.unitId), id);
          const x = 22 + i * 45;
          p.rect(x, y + 57, 40, 40, C.deep, C.gold, 10);
          relicIllustration(p.c, id, x + 4, y + 61, 32);
          if (relic)
            p.zone('遗物 ' + relic.name, x, y + 57, 40, 40, () => {
              this.popup = {
                title: '全队遗物 · ' + relic.name,
                content: this.relicText(relic, true),
              };
            });
        });
      const first = y + artH + 76;
      if (gate) {
        p.center(
          ZONES[unit][i % 3] +
            '　·　' +
            (r.study
              ? teamBoss(t)
                ? '首领'
                : options.some((e) => e.tier === 'elite')
                  ? '岔路'
                  : '遭遇'
              : ['遭遇', '岔路', '首领'][t.stage % 3]),
          first,
          23,
          C.gold,
          750,
        );
        p.center(
          teamBoss(t) ? gate.tell : '关底首领　' + gate.name + '　›',
          first + 29,
          14,
          gate.hue,
          600,
        );
        p.zone('查看关底首领', 21, first + 12, 388, 33, () => this.bossBook(r, i));
        p.center(
          r.study
            ? '第 ' + (i + 1) + ' 关　·　第 ' + inAct(t.stage + 1) + ' / 20 层'
            : '第 ' +
                (i + 1) +
                ' / ' +
                r.itinerary!.length +
                ' 层　·　第 ' +
                ((t.stage % 3) + 1) +
                ' / 3 战',
          first + 58,
          13,
          C.soft,
          600,
        );
      } else {
        p.center(STAGES[t.stage]!, first, 24, C.gold, 750);
        p.center(t.message, first + 31, 14, C.soft);
      }
      const Y = first + 86,
        H = Math.min(130, (p.h - Y - 67) / options.length);
      options.forEach((e, i) => {
        const top = Y + i * H,
          elite = e.tier === 'elite',
          boss = e.tier === 'boss';
        p.rect(16, top, 398, H - 10, C.panel, elite ? C.red : C.line, 14);
        p.tile(emblem[e.topic], 27, top + (H - 63) / 2, 54);
        p.label(e.name.replace('终幕Boss·', ''), 93, top + H * 0.3, 16, C.ink, 700, 'left', 213);
        p.label(
          elite
            ? '精英 · 全队遗物 + 稀有牌'
            : boss
              ? t.stage === teamLength(t) - 1
                ? '最终决战 · 共享胜负'
                : '关底首领 · 全队遗物'
              : r.study
                ? studyLabel(studyAt(r.study, t.stage + 1), true)
                : TOPIC_LABELS[e.topic],
          93,
          top + H * 0.58,
          13,
          elite ? C.red : C.soft,
          500,
          'left',
          211,
        );
        const go = () => ctrl.act({ type: 'route', index: i });
        p.button(
          boss ? '决战' : '出发',
          319,
          top + H / 2 - 28,
          83,
          44,
          isMine ? go : undefined,
          elite ? C.gold : C.teal,
          14,
        );
        if (isMine) p.zone('路线 ' + i, 16, top, 398, H - 10, go);
      });
      p.center(
        isMine ? (r.study ? '下一层交换领队' : '下一关交换领队') : '队友正在选路',
        p.h - 32,
        14,
        C.soft,
        500,
      );
    } else {
      const relic = rewardRelic(getCatalogForUnit(r.unitId), t.bossRelicId ?? t.eliteRelicId);
      if (relic) {
        p.label(t.bossRelicId ? '击败首领 · 协作点回满' : '击败精英', 17, y + 63, 21, C.gold, 750);
        p.label('协作 ' + t.synergy + '/3', 411, y + 63, 14, C.soft, 650, 'right', 181);
        this.relicPanel(p, y + 86, relic, true);
      } else {
        p.label('选择补给', 17, y + 72, 22, C.gold, 750);
        p.label(t.message, 17, y + 106, 14, C.soft, 500, 'left', 396);
      }
      const first = y + (relic ? 188 : 134),
        slot = Math.min(151, (p.h - first - 91) / 3);
      t.rewards[t.active]!.forEach((id, i) => {
        const cat = getCatalogForUnit(r.unitId),
          d = getCardDef(cat, id),
          up = t.elite && d.rarity !== 'rare';
        p.cardRow(
          { uid: 're' + i, defId: id, upgraded: up },
          cat,
          16,
          first + slot * i,
          398,
          slot - 9,
          isMine ? () => ctrl.act({ type: 'reward', index: i }) : undefined,
          d.rarity === 'rare' ? '稀有' : up ? '已升级' : '选取',
        );
      });
      p.button(
        isMine ? '跳过选牌 · 全队回复 ' + teamHeal(t) + ' 生命' : '等待队友领取补给',
        16,
        p.h - 72,
        398,
        48,
        isMine ? () => ctrl.act({ type: 'reward', index: 3 }) : undefined,
        C.teal,
      );
    }
  }
  private teamEnd(p: Paint, t: TeamSession) {
    const win = t.phase === 'victory';
    const y = p.top + 19;
    p.cover(0, Math.min(285, p.h * 0.3));
    p.label(win ? '共登塔顶' : '再试一次', 21, y + 42, 30, C.paper, 800);
    p.label(
      t.stage +
        1 +
        '/' +
        teamLength(t) +
        (t.save.version >= 4 ? ' 层　·　' : ' 战　·　') +
        RULES[t.save.config.rank].name,
      22,
      y + 82,
      15,
      C.soft,
    );
    const first = p.h * 0.34;
    p.center('团队得分　' + teamScore(t), first + 12, 24, C.gold, 750);
    const step = Math.min(128, (p.h - first - 175) / t.stats.length);
    t.stats.forEach((s, i) => {
      const Y = first + 42 + i * step,
        h = step - 7,
        size = Math.min(85, h);
      p.rect(16, Y, 398, h, C.panel, C.line);
      p.pilot(i, 24 + (85 - size) / 2, Y + (h - size) / 2, size);
      p.label(
        ROLES[i] + '   ·   ' + s.hits + ' 伤害',
        118,
        Y + h * 0.23,
        16,
        i ? C.teal : C.gold,
        700,
      );
      p.label(
        '答对 ' + s.correct + ' / ' + s.attempts + '　·　' + progress(s.correct, s.attempts),
        118,
        Y + h * 0.51,
        14,
        C.ink,
      );
      p.label(
        '打出 ' + s.cards + ' 张牌　　支援 ' + s.assists + ' 次',
        118,
        Y + h * 0.78,
        13,
        C.soft,
        500,
      );
    });
    p.center(
      '团队生命 ' + t.players[0].hp + ' / ' + t.players[0].maxHp,
      first + 58 + step * t.stats.length,
      15,
      C.soft,
    );
    if (settled(t)) p.button('返回首页', 17, p.h - 77, 396, 51, () => this.back(), C.teal);
    else p.center('队友正在完成最后一题', p.h - 52, 16, C.teal, 600);
  }
  private settlement(p: Paint, r: RunState) {
    const win = r.phase === 'victory',
      Y = p.h * 0.33;
    p.cover(0, Y);
    p.label(win ? '登顶成功' : '挑战结束', 20, p.top + 52, 31, C.paper, 800);
    p.label(
      RULES[r.rank].name + '  ·  ' + progressText(r),
      21,
      p.top + 93,
      15,
      C.teal,
      600,
      'left',
      204,
    );
    p.center(String(computeRunScore(r)) + ' 分', Y + 28, 31, C.gold, 800);
    const st = r.stats;
    const summary = [
      [
        '答题正确率',
        progress(st.questionsCorrect, st.questionsAttempted) +
          '　' +
          st.questionsCorrect +
          ' / ' +
          st.questionsAttempted,
      ],
      ['蓄力成功', st.chargeCorrect + ' / ' + st.chargeAttempts],
      ['击破护盾', st.shieldsShattered + ' 次'],
      [
        '精英 / 首领',
        st.elitesDefeated + ' / ' + (st.bossesDefeated ?? (r.phase === 'victory' ? 1 : 0)),
      ],
      ['最高连出', (st.bestChain ?? 0) + ' 张'],
      ['剩余生命', r.hp + ' / ' + r.maxHp],
      ['牌组 / 器材', r.deck.length + ' / ' + r.relicIds.length],
      ['本局种子', r.seedString],
    ];
    const slot = Math.min(51, (p.h - Y - 190) / summary.length);
    summary.forEach(([key, val], i) => {
      const y = Y + 72 + i * slot;
      p.label(key!, 24, y, 14, C.soft, 500);
      p.label(val!, 404, y, 15, C.ink, 650, 'right', 265);
      p.line(21, y + slot * 0.5, 409, y + slot * 0.5, C.line);
    });
    p.button('分享同局挑战', 16, p.h - 128, 398, 45, () => this.share(r), 'plain');
    p.button('返回首页', 16, p.h - 70, 398, 48, () => this.back(), C.gold);
  }
  private notebook(p: Paint) {
    const y = this.header(p, '错题本　·　' + studyLabel(this.selectedCourses, true));
    const list = this.wrongList;
    if (!list.length) {
      p.tile(15, 139, p.h * 0.3, 152, false, 32);
      p.center('暂时没有错题', p.h * 0.3 + 198, 21, C.ink, 700);
      p.center('错题按单元保存在这台设备上', p.h * 0.3 + 234, 14, C.soft, 500);
      return;
    }
    const count = 3,
      pages = Math.ceil(list.length / count);
    const slot = (p.h - y - 96) / count;
    list.slice(this.wrongBookPage * count, (this.wrongBookPage + 1) * count).forEach((item, i) => {
      const q = item.question,
        Y = y + 12 + i * slot;
      p.rect(16, Y, 398, slot - 12, C.panel, C.line);
      p.tag(
        item.mastered ? '已掌握' : item.correctedOn ? '待隔日复测' : '待订正',
        29,
        Y + 12,
        95,
        item.mastered ? C.teal : item.correctedOn ? C.gold : C.red,
        26,
      );
      p.label(
        q.course
          ? courseInfo.get(q.course)!.label + ' · ' + (q.concept ?? TOPIC_LABELS[q.topic])
          : TOPIC_LABELS[q.topic],
        137,
        Y + 25,
        13,
        C.soft,
        600,
        'left',
        262,
      );
      p.para(
        q.prompt,
        30,
        Y + 61,
        362,
        14.5,
        C.ink,
        20,
        Math.max(2, Math.floor((slot - 104) / 20)),
        550,
      );
      p.label('累计答错 ' + item.wrongCount + ' 次', 30, Y + slot - 43, 13, C.soft, 500);
      p.button(
        q.kind === 'numeric' ? '换数再练' : '重新作答',
        276,
        Y + slot - 64,
        121,
        39,
        () => {
          const test = makeReviewQuestion(q, new SeededRng(Date.now()));
          this.quiz(test, '错题复测', '', q.kind === 'numeric' ? 60 : 40, (sub) => {
            const ok = validateQuizSubmission(test, sub).correct;
            const mastered = ok && recordReviewSuccess(test);
            if (!ok) recordWrongQuestionToStorage(test, formatSubmissionSummary(test, sub));
            this.feedback(
              test,
              sub,
              mastered ? '已掌握' : ok ? '改对了 · 隔日再测' : '继续巩固',
              () => {
                this.wrongList = loadWrongBook(this.selectedUnit, this.selectedCourses);
              },
            );
          });
        },
        C.teal,
        14,
      );
    });
    this.pages(
      p,
      this.wrongBookPage,
      pages,
      (n) => {
        this.wrongBookPage = n;
      },
      p.h - 66,
    );
  }
  private records(p: Paint) {
    const m = getUnitModeMeta(this.selectedUnit);
    const presets = physicsOnly(this.selectedCourses)
      ? m.classPresets
      : ['IAL 联合挑战', 'AS 练习组', 'A2 练习组', '公开挑战组'];
    if (this.page === -1) {
      const y = this.header(p, '设置');
      p.label('单人 / 组队地图种子', 18, y + 32, 16, C.soft);
      p.button(m.seedPresets[this.seedPresetIdx] + '　›', 17, y + 58, 396, 52, () => {
        this.seedPresetIdx = (this.seedPresetIdx + 1) % m.seedPresets.length;
      });
      p.label('战绩筛选班级码', 18, y + 156, 16, C.soft);
      p.button(this.profile.classCode + '　›', 17, y + 182, 396, 52, () => {
        this.profile.classCode =
          presets[(presets.indexOf(this.profile.classCode) + 1) % presets.length]!;
        saveProfile(this.profile);
      });
      p.button('音效　' + (sound.muted ? '已关闭' : '已开启'), 17, y + 269, 396, 52, () => {
        sound.muted = !sound.muted;
        this.profile.muted = sound.muted;
        saveProfile(this.profile);
        sound.playTap();
      });
      p.para(
        '班级码只筛选本机记录。每日挑战固定使用标准档和当天的种子。',
        18,
        y + 369,
        390,
        15,
        C.soft,
        22,
        3,
      );
      p.center('星轨全科塔   /   V' + __VERSION__, p.h - 49, 13, C.muted, 550);
      return;
    }
    const y = this.header(p, '本机战绩　·　' + studyLabel(this.selectedCourses, true));
    const today = getDailyDateKey(),
      seed = getDailySeedString(today, m.code);
    p.button(
      this.leaderboardDailyOnly ? '每日挑战 · 今日' : '本周单人局',
      17,
      y,
      191,
      41,
      () => {
        this.leaderboardDailyOnly = !this.leaderboardDailyOnly;
        this.page = 0;
      },
      'plain',
      14,
    );
    p.button(
      this.leaderboardFilterClass ? this.profile.classCode : '全部班级码',
      218,
      y,
      195,
      41,
      () => {
        this.leaderboardFilterClass = !this.leaderboardFilterClass;
        this.page = 0;
      },
      'plain',
      14,
    );
    const list = loadLeaderboard(this.selectedUnit, this.selectedCourses).filter(
      (e) =>
        (this.leaderboardDailyOnly
          ? e.dateKey === today && e.seedString === seed && !!e.daily
          : inCurrentWeek(e.dateKey)) &&
        (!this.leaderboardFilterClass || e.classCode === this.profile.classCode),
    );
    const count = Math.max(4, Math.floor((p.h - y - 222) / 70)),
      pages = Math.ceil(list.length / count);
    if (!list.length) p.center('本机还没有符合条件的战绩', p.h / 2, 16, C.soft);
    list.slice(this.page * count, (this.page + 1) * count).forEach((e, i) => {
      const Y = y + 62 + i * 70;
      p.rect(17, Y, 396, 61, C.panel, C.line);
      p.label(
        e.dateKey +
          '　' +
          RULES[e.rank ?? 'standard'].name +
          '　' +
          (e.victory ? '已通关' : '第 ' + (e.layerReached ?? e.floorReached) + ' 层'),
        30,
        Y + 18,
        14,
        C.ink,
        650,
        'left',
        287,
      );
      p.label(
        e.classCode + '　·　答对率 ' + e.accuracyPct + '%',
        30,
        Y + 42,
        13,
        C.soft,
        500,
        'left',
        270,
      );
      p.label(String(e.score), 397, Y + 30, 18, C.gold, 750, 'right', 81, true);
    });
    if (pages > 1)
      this.pages(
        p,
        this.page,
        pages,
        (v) => {
          this.page = v;
        },
        p.h - 165,
      );
    p.center('只显示这台设备的单人战绩', p.h - 98, 13, C.soft, 500);
    p.button(
      '邀请同学挑战今日种子',
      17,
      p.h - 73,
      396,
      49,
      () => {
        void shareChallengeText(
          '一起挑战星轨全科塔 · ' + studyLabel(this.selectedCourses) + ' 今日同局',
          {
            unitId: this.selectedUnit,
            study: this.selectedCourses,
            seedString: seed,
            rank: 'standard',
            classCode: this.profile.classCode,
          },
        ).then((m) => this.toast(m));
      },
      C.gold,
    );
  }
}
