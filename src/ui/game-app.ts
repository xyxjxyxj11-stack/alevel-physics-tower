import { drawSprite, getAtlasImage } from '../assets/cc0-atlas.js';
import {
  endPlayerTurn,
  formatSubmissionSummary,
  getCardDef,
  getCardStats,
  type GameCatalog,
  hasRelicEffect,
  playCard,
  resolveBattleQuiz,
  startTopicShieldQuiz,
} from '../core/battle-engine.js';
import { getCatalogForUnit } from '../core/catalog.js';
import { GENERATOR_METAS, validateQuizSubmission } from '../core/generators.js';
import { getDailyDateKey, getDailySeedString, SeededRng } from '../core/prng.js';
import { drawQuestion, makeReviewQuestion } from '../core/question-engine.js';
import {
  applyEventOutcome,
  buyShopCard,
  buyShopRelic,
  claimRewardGold,
  claimRewardRelic,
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
  BASE_UNIT_ORDER,
  type EnemyInstance,
  getUnitModeMeta,
  type MapNodeType,
  parseUnitMode,
  type PhysicsBaseUnitId,
  type PhysicsUnitId,
  type QuizSubmission,
  type Question,
  type RunState,
  toggleBaseUnitInMode,
  TOPIC_LABELS,
} from '../core/types.js';
import {
  getSafeTopInsetPx,
  loadActiveRun,
  loadLeaderboard,
  loadProfile,
  loadWrongBook,
  recordReviewSuccess,
  inCurrentWeek,
  type PlayerProfile,
  readUrlChallengeParams,
  recordWrongQuestionToStorage,
  saveActiveRun,
  saveProfile,
  shareChallengeText,
  submitScoreToLeaderboard,
  vibrateTap,
} from '../platform/adapter.js';
import { sound } from '../platform/sound.js';
import {
  type ActiveQuizUiState,
  appendNumericKey,
  type DeckModalState,
  drawMiniCard,
  type HitZone,
  type QuizFeedbackUiState,
  renderDeckModal,
  renderQuizFeedbackModal,
  renderQuizModal,
} from './modals.js';
import {
  getCardSprite,
  getEnemySprite,
  getRelicSprite,
  HERO_SPRITE,
  MAP_NODE_SPRITES,
} from './sprite-map.js';
import {
  categoryColors,
  drawButton,
  drawEventDiagram,
  drawNotebookBackground,
  drawSketchBox,
  drawWrappedText,
  fitSingleLineText,
  FONT_MONO,
  FONT_SANS,
  PALETTE,
  roundRectPath,
  type Rect,
} from './theme.js';
import { VfxManager } from './vfx.js';

type RootScreen = 'home' | 'run' | 'wrong_book' | 'leaderboard';

export class PhysicsTowerGameApp {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private logicalW = 430;
  private logicalH = 840;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private safeTop = 10;

  private screen: RootScreen = 'home';
  private profile: PlayerProfile;
  private selectedUnit: PhysicsUnitId = 'U1';
  private run: RunState | null = null;
  private seedPresetIdx = 0;
  private urlChallengeSeed: string | null = null;
  private leaderboardDailyOnly = false;
  private leaderboardFilterClass = false;

  private selectedHandCardUid: string | null = null;
  private selectedEnemyUid: string | null = null;
  private mapScrollY = 0;
  private wrongBookPage = 0;

  private activeQuiz: ActiveQuizUiState | null = null;
  private quizFeedback: QuizFeedbackUiState | null = null;
  private deckModal: DeckModalState | null = null;
  private toastText: string | null = null;
  private toastUntilMs = 0;
  private scoreSubmittedForRunSeed: string | null = null;

  private hitZones: HitZone[] = [];
  private vfx = new VfxManager();
  private lastEnemyCoords = new Map<string, { x: number; y: number }>();
  private lastHeroCoord = { x: 88, y: 185 };
  private lastHandCoords = new Map<string, { x: number; y: number }>();
  private lastFrameMs = 0;
  private paused = false;
  private rafId: number | null = null;
  private dragStartY: number | null = null;
  private dragInitialScroll = 0;
  private dragMoved = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context unavailable');
    this.ctx = context;

    this.profile = loadProfile();
    getAtlasImage(); // preload OpenGameArt CC0 sprite atlas immediately
    const urlParams = readUrlChallengeParams();
    this.selectedUnit = urlParams.unitId ?? this.profile.selectedUnit ?? 'U1';
    if (urlParams.unitId && urlParams.unitId !== this.profile.selectedUnit) {
      this.profile.selectedUnit = urlParams.unitId;
      if (!urlParams.classCode) {
        this.profile.classCode = getUnitModeMeta(urlParams.unitId).classPresets[0]!;
      }
      saveProfile(this.profile);
    }
    if (urlParams.classCode) {
      this.profile.classCode = urlParams.classCode;
      saveProfile(this.profile);
    }
    if (urlParams.seed) {
      this.urlChallengeSeed = urlParams.seed;
    }
    sound.muted = this.profile.muted;
    this.run = loadActiveRun(this.selectedUnit);
  }

  private getActiveUnitId(): PhysicsUnitId {
    return this.screen === 'run' && this.run ? this.run.unitId : this.selectedUnit;
  }

  private getActiveCatalog(): GameCatalog {
    return getCatalogForUnit(this.getActiveUnitId());
  }

  private applyUnitSelection(nextMode: PhysicsUnitId): void {
    if (nextMode === this.selectedUnit) return;
    this.selectedUnit = nextMode;
    this.profile.selectedUnit = nextMode;
    const meta = getUnitModeMeta(nextMode);
    if (!meta.classPresets.includes(this.profile.classCode)) {
      this.profile.classCode = meta.classPresets[0]!;
    }
    this.seedPresetIdx = 0;
    this.wrongBookPage = 0;
    saveProfile(this.profile);
    this.run = loadActiveRun(nextMode);

    const cat = getCatalogForUnit(nextMode);
    const baseUnits = parseUnitMode(nextMode);
    const genCount = GENERATOR_METAS.filter((g) => baseUnits.includes(g.unitId)).length;
    this.showToast(
      `已切换【${meta.shortLabel}】：${cat.cards.length}张牌 · ${cat.questions.length}题 + ${genCount}生成器`,
      2200,
    );
  }

  public start(): void {
    if (typeof window !== 'undefined') this.resize(
      typeof window !== 'undefined' ? window.innerWidth : 430,
      typeof window !== 'undefined' ? window.innerHeight : 840,
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 2,
    );
    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused) {
      this.lastFrameMs = performance.now();
      if (this.rafId === null) {
        this.loop(this.lastFrameMs);
      }
    } else if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resize(cssW: number, cssH: number, dpr: number): void {
    const safeDpr = Math.min(3, Math.max(1, dpr || 1));
    this.canvas.width = Math.round(cssW * safeDpr);
    this.canvas.height = Math.round(cssH * safeDpr);
    if (this.canvas.style) {
      this.canvas.style.width = `${cssW}px`;
      this.canvas.style.height = `${cssH}px`;
    }

    // Responsive portrait notebook frame (430 logical width)
    const targetAspect = Math.min(2.15, Math.max(1.68, cssH / Math.max(1, cssW)));
    if (cssW > cssH * 0.72) {
      // Desktop / Tablet wide viewport: center a crisp 430x840 lab notebook sheet
      this.logicalW = 430;
      this.logicalH = 840;
      this.scale = Math.min(cssW / 446, cssH / 856);
    } else {
      // Native Mobile / WeChat portrait screen: fill full width & dynamic height
      this.logicalW = 430;
      this.logicalH = Math.round(430 * targetAspect);
      this.scale = Math.min(cssW / this.logicalW, cssH / this.logicalH);
    }

    this.offsetX = Math.round((cssW - this.logicalW * this.scale) / 2);
    this.offsetY = Math.round((cssH - this.logicalH * this.scale) / 2);
    this.safeTop = Math.round(getSafeTopInsetPx(cssH) / Math.max(0.5, this.scale));
  }

  public handlePointerDown(cssX: number, cssY: number): void {
    const pt = this.toLogical(cssX, cssY);
    this.dragStartY = pt.y;
    this.dragMoved = false;
    this.dragInitialScroll = this.deckModal ? this.deckModal.scrollY : this.mapScrollY;
  }

  public handlePointerMove(cssX: number, cssY: number): void {
    if (this.dragStartY === null || this.activeQuiz || this.quizFeedback) return;
    const pt = this.toLogical(cssX, cssY);
    const dy = this.dragStartY - pt.y;
    if (Math.abs(dy) > 8) {
      this.dragMoved = true;
      if (this.deckModal) {
        this.deckModal.scrollY = Math.max(0, this.dragInitialScroll + dy);
      } else if (this.screen === 'run' && this.run?.phase === 'map') {
        this.mapScrollY = Math.max(0, Math.min(620, this.dragInitialScroll + dy));
      }
    }
  }

  public handlePointerUp(cssX: number, cssY: number): void {
    const wasDrag = this.dragMoved;
    this.dragStartY = null;
    this.dragMoved = false;
    if (wasDrag) return;

    const pt = this.toLogical(cssX, cssY);
    for (let i = this.hitZones.length - 1; i >= 0; i--) {
      const z = this.hitZones[i]!;
      if (
        pt.x >= z.rect.x &&
        pt.x <= z.rect.x + z.rect.w &&
        pt.y >= z.rect.y &&
        pt.y <= z.rect.y + z.rect.h
      ) {
        vibrateTap();
        sound.playTap();
        this.hitZones = [];
        z.onClick();
        return;
      }
    }
  }

  public handleWheel(deltaY: number): void {
    if (this.activeQuiz || this.quizFeedback) return;
    if (this.deckModal) {
      this.deckModal.scrollY = Math.max(0, this.deckModal.scrollY + deltaY * 0.6);
    } else if (this.screen === 'run' && this.run?.phase === 'map') {
      this.mapScrollY = Math.max(0, Math.min(620, this.mapScrollY + deltaY * 0.6));
    }
  }

  public handleKeyDown(key: string): void {
    if (this.quizFeedback) {
      if (key === 'Enter' || key === ' ') {
        this.hitZones = [];
        this.quizFeedback.onContinue();
      }
      return;
    }
    if (!this.activeQuiz) return;
    const q = this.activeQuiz.question;
    if (q.kind === 'mcq') {
      const upper = key.toUpperCase();
      const map: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, A: 0, B: 1, C: 2, D: 3 };
      const idx = map[upper];
      if (idx !== undefined) {
        this.activeQuiz.onSubmit({ kind: 'mcq', selectedIndex: idx });
      }
    } else {
      if (/^[0-9.\-]$/.test(key)) {
        appendNumericKey(this.activeQuiz, key);
      } else if (key === 'Backspace') {
        this.activeQuiz.numericText = this.activeQuiz.numericText.slice(0, -1);
      } else if (key === 'Enter') {
        if (this.activeQuiz.numericText && this.activeQuiz.selectedUnit) {
          this.activeQuiz.onSubmit({
            kind: 'numeric',
            numericInput: this.activeQuiz.numericText,
            selectedUnit: this.activeQuiz.selectedUnit,
          });
        }
      }
    }
  }

  private toLogical(cssX: number, cssY: number): { x: number; y: number } {
    return {
      x: (cssX - this.offsetX) / this.scale,
      y: (cssY - this.offsetY) / this.scale,
    };
  }

  private addHit(rect: Rect, onClick: () => void): void {
    this.hitZones.push({ rect, onClick });
  }

  private showToast(msg: string, durationMs = 2600): void {
    this.toastText = msg;
    this.toastUntilMs = performance.now() + durationMs;
  }

  private loop = (nowMs: number): void => {
    if (this.paused) {
      this.rafId = null;
      return;
    }
    const dtSec = Math.min(0.1, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    this.update(dtSec);
    this.render(nowMs / 1000);

    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private update(dtSec: number): void {
    this.vfx.update(dtSec);
    if (this.run?.battle) {
      this.vfx.syncHpSmooth('hero', this.run.hp, dtSec);
      for (const e of this.run.battle.enemies) {
        this.vfx.syncHpSmooth(e.uid, e.hp, dtSec);
      }
    }
    if (this.activeQuiz && !this.quizFeedback) {
      this.activeQuiz.remainingSec -= dtSec;
      if (this.activeQuiz.remainingSec <= 0) {
        this.activeQuiz.remainingSec = 0;
        const cb = this.activeQuiz.onSubmit;
        cb({ kind: this.activeQuiz.question.kind, timedOut: true });
      }
    }
  }

  private startNewGame(isDaily: boolean, explicitSeed?: string): void {
    const unitMeta = getUnitModeMeta(this.selectedUnit);
    const preset = unitMeta.seedPresets[this.seedPresetIdx];
    const customSeed =
      explicitSeed ?? (!isDaily && preset && preset !== '随机种子' ? preset : undefined);
    const catalog = getCatalogForUnit(this.selectedUnit);

    this.run = createNewRun(
      {
        unitId: this.selectedUnit,
        isDailyChallenge: isDaily,
        seedString: customSeed,
        classCode: this.profile.classCode,
      },
      catalog,
    );
    this.profile.runsPlayed += 1;
    saveProfile(this.profile);
    saveActiveRun(this.run);
    this.scoreSubmittedForRunSeed = null;
    this.selectedHandCardUid = null;
    this.selectedEnemyUid = null;
    this.scrollToCurrentMapFloor();
    this.screen = 'run';
  }

  private scrollToCurrentMapFloor(): void {
    if (!this.run) return;
    // Floor 1 is at bottom, Floor 15 is at top
    const floorIdx = Math.max(1, this.run.floor + 1);
    const targetY = Math.max(0, (15 - floorIdx) * 62 - 220);
    this.mapScrollY = Math.min(620, targetY);
  }

  private render(timeSec: number): void {
    const ctx = this.ctx;
    const dpr = this.canvas.width / Math.max(1, this.logicalW * this.scale + this.offsetX * 2);
    const realDpr =
      typeof window !== 'undefined' ? Math.min(3, Math.max(1, window.devicePixelRatio || 1)) : dpr || 2;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#27303F';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.translate(this.offsetX * realDpr, this.offsetY * realDpr);
    ctx.scale(this.scale * realDpr, this.scale * realDpr);

    this.hitZones = [];
    const w = this.logicalW;
    const h = this.logicalH;

    drawNotebookBackground(ctx, w, h);

    const shake = this.vfx.getShakeOffset();
    ctx.save();
    ctx.translate(shake.ox, shake.oy);

    if (this.screen === 'home') {
      this.renderHomeScreen(ctx, w, h, timeSec);
    } else if (this.screen === 'wrong_book') {
      this.renderWrongBookScreen(ctx, w, h);
    } else if (this.screen === 'leaderboard') {
      this.renderLeaderboardScreen(ctx, w, h);
    } else if (this.screen === 'run' && this.run) {
      this.renderRunScreen(ctx, w, h, this.run, timeSec);
    }

    this.vfx.render(ctx, w, h);
    ctx.restore();

    if (this.deckModal) {
      this.hitZones = [];
      renderDeckModal(
        ctx,
        w,
        h,
        this.deckModal,
        this.getActiveCatalog(),
        (r, fn) => this.addHit(r, fn),
      );
    }
    if (this.activeQuiz) {
      this.hitZones = [];
      renderQuizModal(ctx, w, h, this.activeQuiz, (r, fn) => this.addHit(r, fn));
    }
    if (this.quizFeedback) {
      this.hitZones = [];
      renderQuizFeedbackModal(ctx, w, h, this.quizFeedback, (r, fn) => this.addHit(r, fn));
    }

    if (this.toastText && performance.now() < this.toastUntilMs) {
      const tr: Rect = { x: 24, y: this.safeTop + 56, w: w - 48, h: 46 };
      drawSketchBox(ctx, tr, {
        fill: '#1E293B',
        stroke: '#FACC15',
        lineWidth: 2,
        radius: 10,
      });
      ctx.fillStyle = '#FFFDF7';
      ctx.font = `600 12px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      drawWrappedText(ctx, this.toastText, tr.x + tr.w / 2, tr.y + 20, tr.w - 20, 16, 2);
    }

    ctx.restore();
  }

  private renderHomeScreen(ctx: CanvasRenderingContext2D, w: number, h: number, timeSec = 0): void {
    const top = this.safeTop + 10;
    const unitMeta = getUnitModeMeta(this.selectedUnit);
    const selectedBases = parseUnitMode(this.selectedUnit);
    const unitCatalog = getCatalogForUnit(this.selectedUnit);
    const genCount = GENERATOR_METAS.filter((g) => selectedBases.includes(g.unitId)).length;

    // 1. Illustrated Dark-Lab Showcase Hero Banner (Dynamic per selected Unit/Combo!)
    const hero: Rect = { x: 24, y: top, w: w - 42, h: 148 };
    drawSketchBox(ctx, hero, {
      fill: PALETTE.paperCard,
      stroke: PALETTE.ink,
      lineWidth: 2.3,
      radius: 14,
      shadowOffset: 4,
    });

    // Dark pixel-tiled stage showcase strip inside top of hero banner
    ctx.save();
    roundRectPath(ctx, hero.x + 2, hero.y + 2, hero.w - 4, 100, 12);
    ctx.clip();
    const bgGrad = ctx.createLinearGradient(hero.x, hero.y, hero.x, hero.y + 102);
    bgGrad.addColorStop(0, unitMeta.stageBgTop);
    bgGrad.addColorStop(1, unitMeta.stageBgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(hero.x, hero.y, hero.w, 102);

    // Subtle stone floor strip at bottom of showcase
    for (let tx = hero.x; tx < hero.x + hero.w; tx += 32) {
      drawSprite(ctx, 'tile_floor_a', tx, hero.y + 74, 32, 32);
    }
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    ctx.fillRect(hero.x, hero.y + 74, hero.w, 30);

    // Drifting ambient lab sparks
    for (let i = 0; i < 9; i++) {
      const sx = hero.x + 25 + ((i * 47 + timeSec * 18) % (hero.w - 50));
      const sy = hero.y + 14 + Math.sin(timeSec * 2 + i) * 22 + 20;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(250, 204, 21, 0.55)' : 'rgba(56, 189, 248, 0.5)';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hero on left vs Boss on right
    const bobA = Math.sin(timeSec * 3.1) * 2.5;
    const bobB = Math.cos(timeSec * 2.5) * 3.0;
    drawSprite(ctx, HERO_SPRITE, hero.x + 18, hero.y + 24 + bobA, 60, 60);
    if (selectedBases.length > 1) {
      const glow = ctx.createRadialGradient(
        hero.x + hero.w - 52,
        hero.y + 52,
        6,
        hero.x + hero.w - 52,
        hero.y + 52,
        42,
      );
      glow.addColorStop(0, 'rgba(250, 204, 21, 0.45)');
      glow.addColorStop(1, 'rgba(147, 51, 234, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(hero.x + hero.w - 52, hero.y + 52, 42, 0, Math.PI * 2);
      ctx.fill();
    }
    drawSprite(ctx, unitMeta.bossSprite, hero.x + hero.w - 84, hero.y + 20 + bobB, 64, 64);

    // Title over dark stage
    ctx.textAlign = 'center';
    ctx.fillStyle = '#38BDF8';
    ctx.font = `700 10px ${FONT_MONO}`;
    ctx.fillText(`EDEXCEL IAL · ${unitMeta.code} LAB TOWER`, hero.x + hero.w / 2, hero.y + 20);

    ctx.fillStyle = '#FFFDF7';
    ctx.font = `900 19px ${FONT_SANS}`;
    ctx.fillText(fitSingleLineText(ctx, unitMeta.title, hero.w - 150), hero.x + hero.w / 2, hero.y + 50);

    ctx.fillStyle = '#FDE047';
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.fillText(
      fitSingleLineText(ctx, `⚡ ${unitMeta.subtitle}`, hero.w - 146),
      hero.x + hero.w / 2,
      hero.y + 76,
    );
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.inkSoft;
    ctx.font = `500 11px ${FONT_SANS}`;
    drawWrappedText(
      ctx,
      '不答题也能直接出牌；点「⚡蓄力」10秒快答触发翻倍特效，答错零惩罚并自动收录错题本！',
      hero.x + 12,
      hero.y + 118,
      hero.w - 24,
      15,
      2,
    );

    let curY = hero.y + hero.h + 10;

    // 2. Multi-Unit Selector & Combo Mashup Bar (Toggle U1/U4/U5 freely + 1-tap A2/ALL presets!)
    const selBox: Rect = { x: 24, y: curY, w: w - 42, h: 86 };
    drawSketchBox(ctx, selBox, {
      fill: '#FFFDF7',
      stroke: unitMeta.accentHex,
      lineWidth: 1.8,
      radius: 10,
      shadowOffset: 2,
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.fillText('选择单元（可自由多选混编）', selBox.x + 10, selBox.y + 16);

    ctx.textAlign = 'right';
    ctx.fillStyle = unitMeta.accentHex;
    ctx.font = `700 10.5px ${FONT_MONO}`;
    ctx.fillText(
      `${unitCatalog.cards.length}牌·${unitCatalog.questions.length}题+${genCount}算`,
      selBox.x + selBox.w - 10,
      selBox.y + 16,
    );

    // Row 1: 3 base unit checkboxes (U1 / U4 / U5)
    const baseLabels: Record<PhysicsBaseUnitId, string> = {
      U1: 'U1 力学',
      U4: 'U4 电磁',
      U5: 'U5 热核',
    };
    const uGap = 6;
    const uBtnW = (selBox.w - 20 - uGap * 2) / 3;
    BASE_UNIT_ORDER.forEach((baseId, idx) => {
      const checked = selectedBases.includes(baseId);
      const r: Rect = {
        x: selBox.x + 10 + idx * (uBtnW + uGap),
        y: selBox.y + 23,
        w: uBtnW,
        h: 28,
      };
      drawButton(
        ctx,
        r,
        `${checked ? '☑' : '☐'} ${baseLabels[baseId]}`,
        checked ? 'primary' : 'secondary',
        false,
        11.5,
      );
      this.addHit(r, () => {
        const toggled = toggleBaseUnitInMode(this.selectedUnit, baseId);
        if (toggled === this.selectedUnit) {
          this.showToast('至少保留 1 个物理单元！');
        } else {
          this.applyUnitSelection(toggled);
        }
      });
    });

    // Row 2: One-tap Combo Presets (A2 U4+U5 / Full IAL U1+U4+U5)
    const cGap = 8;
    const cBtnW = (selBox.w - 20 - cGap) / 2;
    const comboA2Rect: Rect = { x: selBox.x + 10, y: selBox.y + 55, w: cBtnW, h: 25 };
    const comboAllRect: Rect = { x: selBox.x + 10 + cBtnW + cGap, y: selBox.y + 55, w: cBtnW, h: 25 };
    const isA2 = this.selectedUnit === 'U4+U5';
    const isAll = this.selectedUnit === 'U1+U4+U5';

    drawButton(
      ctx,
      comboA2Rect,
      isA2 ? '★ A2联考 (U4+U5)' : '⚡ 一键 A2联考 (U4+U5)',
      isA2 ? 'charge' : 'ghost',
      false,
      11,
    );
    this.addHit(comboA2Rect, () => this.applyUnitSelection('U4+U5'));

    drawButton(
      ctx,
      comboAllRect,
      isAll ? '★ 全科通刷 (U1+U4+U5)' : '🔥 一键全科 (U1+U4+U5)',
      isAll ? 'charge' : 'ghost',
      false,
      11,
    );
    this.addHit(comboAllRect, () => this.applyUnitSelection('U1+U4+U5'));

    curY += selBox.h + 10;

    // If opened from a WeChat Group challenge link (?seed=...), highlight instant accept button!
    if (this.urlChallengeSeed) {
      const chalRect: Rect = { x: 26, y: curY, w: w - 46, h: 46 };
      drawButton(
        ctx,
        chalRect,
        `🔥 应战群友同局种子（${this.urlChallengeSeed.slice(0, 18)}）`,
        'charge',
        false,
        13.5,
      );
      const targetSeed = this.urlChallengeSeed;
      this.addHit(chalRect, () => this.startNewGame(false, targetSeed));
      curY += 54;
    }

    // Continue Saved Run button if available for current unit mode
    if (this.run && this.run.phase !== 'victory' && this.run.phase !== 'defeat') {
      const contRect: Rect = { x: 26, y: curY, w: w - 46, h: 44 };
      drawButton(
        ctx,
        contRect,
        `▶ 继续【${unitMeta.shortLabel}】（第 ${Math.max(1, this.run.floor)}/15 层 · ♥ ${this.run.hp}/${this.run.maxHp}）`,
        'success',
        false,
        13,
      );
      this.addHit(contRect, () => {
        this.scrollToCurrentMapFloor();
        this.screen = 'run';
      });
      curY += 52;
    }

    // New Standard Run
    const stdRect: Rect = { x: 26, y: curY, w: w - 46, h: 48 };
    drawButton(
      ctx,
      stdRect,
      `⚔ 开启【${unitMeta.shortLabel}】爬塔（15 层 → ${unitMeta.bossName}）`,
      'primary',
      false,
      13.5,
    );
    this.addHit(stdRect, () => this.startNewGame(false));
    curY += 56;

    // Daily Seed Challenge
    const todayKey = getDailyDateKey();
    const dailyRect: Rect = { x: 26, y: curY, w: w - 46, h: 46 };
    drawButton(
      ctx,
      dailyRect,
      `⚡ 每日同种挑战（${unitMeta.code} · ${todayKey}）`,
      'charge',
      false,
      13,
    );
    this.addHit(dailyRect, () => this.startNewGame(true));
    curY += 54;

    // Seed & Class Code quick bar
    const halfW = (w - 46 - 10) / 2;
    const seedBtn: Rect = { x: 26, y: curY, w: halfW, h: 40 };
    const classBtn: Rect = { x: 26 + halfW + 10, y: curY, w: halfW, h: 40 };
    const curSeedPreset = unitMeta.seedPresets[this.seedPresetIdx] ?? '随机种子';
    drawButton(ctx, seedBtn, `种子: ${curSeedPreset}`, 'secondary', false, 11.5);
    this.addHit(seedBtn, () => {
      this.seedPresetIdx = (this.seedPresetIdx + 1) % unitMeta.seedPresets.length;
    });

    drawButton(ctx, classBtn, `班级码: ${this.profile.classCode}`, 'secondary', false, 11.5);
    this.addHit(classBtn, () => {
      const idx = unitMeta.classPresets.indexOf(this.profile.classCode);
      this.profile.classCode = unitMeta.classPresets[(idx + 1) % unitMeta.classPresets.length]!;
      saveProfile(this.profile);
    });
    curY += 48;

    // Wrong Question Notebook & Leaderboard
    const wrongList = loadWrongBook(this.selectedUnit);
    const unmasteredCount = wrongList.filter((x) => !x.mastered).length;
    const wbRect: Rect = { x: 26, y: curY, w: halfW, h: 44 };
    const lbRect: Rect = { x: 26 + halfW + 10, y: curY, w: halfW, h: 44 };

    drawButton(
      ctx,
      wbRect,
      `✎ 错题本 (${unmasteredCount}/${wrongList.length})`,
      'secondary',
      false,
      13,
    );
    this.addHit(wbRect, () => {
      this.wrongBookPage = 0;
      this.screen = 'wrong_book';
    });

    drawButton(ctx, lbRect, '★ 班级 / 好友排行', 'secondary', false, 13);
    this.addHit(lbRect, () => {
      this.screen = 'leaderboard';
    });
    curY += 54;

    // Sound toggle + Quick Guide Box
    const guideH = Math.max(92, h - curY - 16);
    const guideRect: Rect = { x: 26, y: curY, w: w - 46, h: guideH };
    drawSketchBox(ctx, guideRect, {
      fill: 'rgba(255,253,247,0.85)',
      stroke: '#94A3B8',
      lineWidth: 1.3,
      dashed: true,
      shadowOffset: 0,
    });

    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 12px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText('实验室操作速览（Edexcel IAL 标准常数）', guideRect.x + 12, guideRect.y + 20);

    const muteBtn: Rect = { x: guideRect.x + guideRect.w - 86, y: guideRect.y + 5, w: 76, h: 24 };
    drawButton(ctx, muteBtn, sound.muted ? '🔇 静音' : '🔊 音效', 'ghost', false, 11);
    this.addHit(muteBtn, () => {
      sound.muted = !sound.muted;
      this.profile.muted = sound.muted;
      saveProfile(this.profile);
    });

    ctx.fillStyle = PALETTE.inkSoft;
    ctx.font = `400 11px ${FONT_SANS}`;
    drawWrappedText(
      ctx,
      '• 自由多选 U1/U4/U5 可跨单元混编卡牌、遗物与题库，15层 Boss 也会随机抽选！\n• 点「⚡蓄力」快答触发翻倍特效，答错零惩罚；精英/Boss 护盾须用「⚡破盾答题」击碎。\n• 数值计算题允许 ±2% 误差，物理单位须单独选对。',
      guideRect.x + 12,
      guideRect.y + 40,
      guideRect.w - 24,
      16,
      5,
    );
  }

  private renderWrongBookScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const top = this.safeTop + 10;
    const unitMeta = getUnitModeMeta(this.selectedUnit);
    const backBtn: Rect = { x: 26, y: top, w: 84, h: 34 };
    drawButton(ctx, backBtn, '← 返回', 'secondary', false, 13);
    this.addHit(backBtn, () => {
      this.screen = 'home';
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 17px ${FONT_SANS}`;
    ctx.fillText(`${unitMeta.code} 随身错题本`, 122, top + 23);

    const list = loadWrongBook(this.selectedUnit);
    if (list.length === 0) {
      const emptyBox: Rect = { x: 26, y: top + 60, w: w - 46, h: 180 };
      drawSketchBox(ctx, emptyBox, { dashed: true });
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.font = `500 14px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('暂无错题记录！', emptyBox.x + emptyBox.w / 2, emptyBox.y + 76);
      ctx.font = `400 12.5px ${FONT_SANS}`;
      ctx.fillText('爬塔途中答错的题目会自动整理到这里供随时复盘。', emptyBox.x + emptyBox.w / 2, emptyBox.y + 104);
      return;
    }

    const perPage = 3;
    const maxPage = Math.max(0, Math.ceil(list.length / perPage) - 1);
    this.wrongBookPage = Math.min(this.wrongBookPage, maxPage);
    const slice = list.slice(this.wrongBookPage * perPage, (this.wrongBookPage + 1) * perPage);

    let y = top + 46;
    const cardH = Math.floor((h - y - 62) / 3) - 8;

    for (const item of slice) {
      const box: Rect = { x: 26, y, w: w - 46, h: cardH };
      drawSketchBox(ctx, box, {
        fill: PALETTE.paperCard,
        stroke: item.mastered ? PALETTE.okGreen : PALETTE.attackAccent,
        lineWidth: 1.8,
        headerBandColor: item.mastered ? '#DCFCE7' : '#FEE2E2',
        headerHeight: 28,
      });

      ctx.textAlign = 'left';
      ctx.fillStyle = item.mastered ? '#14532D' : '#991B1B';
      ctx.font = `700 11.5px ${FONT_SANS}`;
      ctx.fillText(
        `${item.mastered ? '✓ 已掌握' : item.correctedOn ? '待隔日复测' : `待复习 (错 ${item.wrongCount} 次)`} · ${TOPIC_LABELS[item.question.topic]}`,
        box.x + 10,
        box.y + 19,
      );

      const retryBtn: Rect = { x: box.x + box.w - 86, y: box.y + 3, w: 78, h: 22 };
      drawButton(ctx, retryBtn, '再练一次', 'charge', false, 11);
      this.addHit(retryBtn, () => {
        this.openStandaloneReviewQuiz(item.question);
      });

      ctx.fillStyle = PALETTE.ink;
      ctx.font = `600 12px ${FONT_SANS}`;
      const ph = drawWrappedText(ctx, item.question.prompt, box.x + 10, box.y + 45, box.w - 20, 16, 4);

      ctx.fillStyle = PALETTE.inkSoft;
      ctx.font = `400 11px ${FONT_SANS}`;
      drawWrappedText(
        ctx,
        item.mastered ? '已经通过隔日复测' : item.correctedOn ? '改对了，次日或以后再答对一次即可掌握。' : '独立作答后查看解析，隔日再测加深记忆。',
        box.x + 10,
        box.y + 50 + ph,
        box.w - 20,
        15,
        4,
      );

      y += cardH + 10;
    }

    const prevRect: Rect = { x: 26, y: h - 48, w: 110, h: 36 };
    const nextRect: Rect = { x: w - 130, y: h - 48, w: 110, h: 36 };
    drawButton(ctx, prevRect, '上一页', 'secondary', this.wrongBookPage <= 0, 12.5);
    drawButton(ctx, nextRect, '下一页', 'secondary', this.wrongBookPage >= maxPage, 12.5);
    if (this.wrongBookPage > 0) {
      this.addHit(prevRect, () => {
        this.wrongBookPage -= 1;
      });
    }
    if (this.wrongBookPage < maxPage) {
      this.addHit(nextRect, () => {
        this.wrongBookPage += 1;
      });
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.inkSoft;
    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.fillText(`${this.wrongBookPage + 1} / ${maxPage + 1}`, w / 2, h - 25);
  }

  private openStandaloneReviewQuiz(original: Question): void {
    const question = makeReviewQuestion(original, new SeededRng(Date.now()));
    this.activeQuiz = {
      title: '错题本专项重做',
      subtitle: '先独立作答，隔日再答对才算掌握',
      question,
      totalSec: 25,
      remainingSec: 25,
      numericText: '',
      selectedUnit: null,
      onSubmit: (sub: QuizSubmission) => {
        this.activeQuiz = null;
        const res = validateQuizSubmission(question, sub);
        const mastered = res.correct && recordReviewSuccess(question);
        if (res.correct) sound.playCorrect();
        else {
          sound.playWrong();
          recordWrongQuestionToStorage(question, formatSubmissionSummary(question, sub));
        }
        this.quizFeedback = {
          title: mastered ? '通过隔日复测 · 已掌握' : res.correct ? '已改对 · 请隔日再测' : '仍需留意关键概念',
          topic: question.topic,
          result: res,
          onContinue: () => {
            this.quizFeedback = null;
          },
        };
      },
    };
  }

  private renderLeaderboardScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const top = this.safeTop + 10;
    const unitMeta = getUnitModeMeta(this.selectedUnit);
    const backBtn: Rect = { x: 26, y: top, w: 84, h: 34 };
    drawButton(ctx, backBtn, '← 返回', 'secondary', false, 13);
    this.addHit(backBtn, () => {
      this.screen = 'home';
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 17px ${FONT_SANS}`;
    ctx.fillText(`${unitMeta.shortLabel} · 本机战绩`, 122, top + 23);

    const tabW = (w - 46 - 8) / 2;
    const t1: Rect = { x: 26, y: top + 44, w: tabW, h: 34 };
    const t2: Rect = { x: 26 + tabW + 8, y: top + 44, w: tabW, h: 34 };
    drawButton(
      ctx,
      t1,
      this.leaderboardDailyOnly ? '今日 · 每日挑战' : '本周 · 本机',
      'secondary',
      false,
      12,
    );
    this.addHit(t1, () => {
      this.leaderboardDailyOnly = !this.leaderboardDailyOnly;
    });

    drawButton(
      ctx,
      t2,
      this.leaderboardFilterClass ? `仅看 ${this.profile.classCode}` : '看全部班级',
      'secondary',
      false,
      12,
    );
    this.addHit(t2, () => {
      this.leaderboardFilterClass = !this.leaderboardFilterClass;
    });

    const todayKey = getDailyDateKey();
    let entries = loadLeaderboard(this.selectedUnit).filter((e) => inCurrentWeek(e.dateKey));
    if (this.leaderboardDailyOnly) {
      entries = entries.filter(
        (e) =>
          e.dateKey === todayKey &&
          e.seedString === getDailySeedString(todayKey, unitMeta.code),
      );
    }
    if (this.leaderboardFilterClass) {
      entries = entries.filter((e) => e.classCode === this.profile.classCode);
    }

    const listBox: Rect = { x: 26, y: top + 88, w: w - 46, h: h - top - 150 };
    drawSketchBox(ctx, listBox, { fill: PALETTE.paperCard });

    if (entries.length === 0) {
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.font = `500 13.5px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('本机还没有符合条件的战绩', listBox.x + listBox.w / 2, listBox.y + 80);
    } else {
      entries.slice(0, 9).forEach((e, idx) => {
        const ry = listBox.y + 14 + idx * 48;
        if (ry + 40 > listBox.y + listBox.h) return;
        ctx.fillStyle = idx === 0 ? '#FEF3C7' : idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF';
        ctx.fillRect(listBox.x + 8, ry, listBox.w - 16, 42);

        ctx.textAlign = 'left';
        ctx.fillStyle = idx < 3 ? PALETTE.goldAmber : PALETTE.inkSoft;
        ctx.font = `700 14px ${FONT_MONO}`;
        ctx.fillText(`#${idx + 1}`, listBox.x + 16, ry + 26);

        ctx.fillStyle = PALETTE.ink;
        ctx.font = `700 13px ${FONT_SANS}`;
        ctx.fillText(`${e.playerName} (${e.classCode})`, listBox.x + 48, ry + 18);

        ctx.fillStyle = PALETTE.inkSoft;
        ctx.font = `400 11px ${FONT_SANS}`;
        ctx.fillText(
          `${e.victory ? '★通关' : `第${e.floorReached}层`} · 答对率 ${e.accuracyPct}%`,
          listBox.x + 48,
          ry + 35,
        );

        ctx.textAlign = 'right';
        ctx.fillStyle = PALETTE.defenseAccent;
        ctx.font = `700 15px ${FONT_MONO}`;
        ctx.fillText(`${e.score} 分`, listBox.x + listBox.w - 16, ry + 26);
      });
    }

    const shareBtn: Rect = { x: 26, y: h - 52, w: w - 46, h: 40 };
    drawButton(ctx, shareBtn, '分享班级码与今日挑战口令拉同学比拼', 'charge', false, 13);
    this.addHit(shareBtn, () => {
      const seed = getDailySeedString(todayKey, unitMeta.code);
      shareChallengeText(
        `【${unitMeta.title}】我在班级 ${this.profile.classCode} 发起今日同种挑战（种子 ${seed}），来比谁先通关！`,
        { seedString: seed, classCode: this.profile.classCode, unitId: this.selectedUnit },
      ).then((msg) => this.showToast(msg));
    });
  }

  private renderRunScreen(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    run: RunState,
    timeSec: number,
  ): void {
    const hudBottom = this.renderRunHud(ctx, w, run);

    switch (run.phase) {
      case 'map':
        this.renderMapPhase(ctx, w, h, hudBottom, run, timeSec);
        break;
      case 'battle':
        this.renderBattlePhase(ctx, w, h, hudBottom, run, timeSec);
        break;
      case 'reward':
        this.renderRewardPhase(ctx, w, h, hudBottom, run);
        break;
      case 'rest':
        this.renderRestPhase(ctx, w, h, hudBottom, run);
        break;
      case 'shop':
        this.renderShopPhase(ctx, w, h, hudBottom, run);
        break;
      case 'event':
        this.renderEventPhase(ctx, w, h, hudBottom, run);
        break;
      case 'victory':
      case 'defeat':
        this.renderSettlementPhase(ctx, w, h, hudBottom, run);
        break;
    }
  }

  private renderRunHud(ctx: CanvasRenderingContext2D, w: number, run: RunState): number {
    const y = this.safeTop;
    const box: Rect = { x: 22, y, w: w - 34, h: 66 };
    drawSketchBox(ctx, box, {
      fill: '#FFFDF7',
      stroke: PALETTE.ink,
      lineWidth: 1.8,
      radius: 10,
      shadowOffset: 2,
    });

    // Top row stats: Unit/Floor, HP, Gold, Deck, Menu
    const catalog = getCatalogForUnit(run.unitId);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 12.5px ${FONT_MONO}`;
    const unitBadge = run.unitId === 'U1+U4+U5' ? 'ALL' : run.unitId;
    ctx.fillText(`${unitBadge} F${run.floor}/15`, box.x + 8, box.y + 21);

    ctx.fillStyle = PALETTE.hpRed;
    ctx.fillText(`♥${run.hp}/${run.maxHp}`, box.x + 104, box.y + 21);

    ctx.fillStyle = PALETTE.goldAmber;
    ctx.fillText(`￥${run.gold}`, box.x + 178, box.y + 21);

    const deckBtn: Rect = { x: box.x + box.w - 154, y: box.y + 5, w: 68, h: 24 };
    drawButton(ctx, deckBtn, `牌组(${run.deck.length})`, 'secondary', false, 11);
    this.addHit(deckBtn, () => {
      this.deckModal = {
        mode: 'view',
        title: '当前实验手稿牌组',
        cards: [...run.deck],
        scrollY: 0,
        onClose: () => {
          this.deckModal = null;
        },
      };
    });

    const homeBtn: Rect = { x: box.x + box.w - 80, y: box.y + 5, w: 72, h: 24 };
    drawButton(ctx, homeBtn, '暂存回封面', 'ghost', false, 11);
    this.addHit(homeBtn, () => {
      saveActiveRun(run);
      this.screen = 'home';
    });

    // Second row: Relics strip
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = `600 10.5px ${FONT_SANS}`;
    ctx.fillText('器材:', box.x + 10, box.y + 49);

    let rx = box.x + 42;
    for (const rid of run.relicIds) {
      const rdef = catalog.relics.find((r) => r.id === rid);
      if (!rdef) continue;
      const rw = 26;
      if (rx + rw > box.x + box.w - 8) break;
      const rr: Rect = { x: rx, y: box.y + 32, w: rw, h: 26 };
      drawSketchBox(ctx, rr, {
        fill: '#1E293B',
        stroke: '#CA8A04',
        lineWidth: 1.4,
        radius: 6,
        shadowOffset: 0,
      });
      drawSprite(ctx, getRelicSprite(rid), rr.x + 3, rr.y + 3, 20, 20);
      this.addHit(rr, () => {
        this.showToast(`【${rdef.name}】${rdef.description}`, 3400);
      });
      rx += rw + 5;
    }

    return box.y + box.h + 8;
  }

  private renderMapPhase(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    topY: number,
    run: RunState,
    timeSec: number,
  ): void {
    const titleH = 30;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 14px ${FONT_SANS}`;
    ctx.fillText(
      `实验塔路线图（点闪烁节点前进 · 种子 ${run.seedString}）`,
      26,
      topY + 18,
    );

    const mapArea: Rect = { x: 22, y: topY + titleH, w: w - 34, h: h - topY - titleH - 46 };
    drawSketchBox(ctx, mapArea, { fill: 'rgba(255, 253, 247, 0.85)', shadowOffset: 2 });

    const nextNodes = new Set(getAvailableNextNodes(run).map((n) => n.id));
    const rowStep = 62;
    const contentTop = mapArea.y + 36 - this.mapScrollY;

    const nodePos = (floor: number, col: number) => {
      const ny = contentTop + (15 - floor) * rowStep;
      const nx =
        floor === 15
          ? mapArea.x + mapArea.w / 2
          : mapArea.x + 54 + col * ((mapArea.w - 108) / 3);
      return { x: nx, y: ny };
    };

    ctx.save();
    ctx.beginPath();
    ctx.rect(mapArea.x + 2, mapArea.y + 2, mapArea.w - 4, mapArea.h - 4);
    ctx.clip();

    // Draw connecting dashed ink edges
    for (const node of run.mapNodes) {
      const p1 = nodePos(node.floor, node.col);
      for (const nid of node.nextIds) {
        const child = run.mapNodes.find((n) => n.id === nid);
        if (!child) continue;
        const p2 = nodePos(child.floor, child.col);
        const activeEdge = node.id === run.currentNodeId && nextNodes.has(child.id);
        ctx.save();
        ctx.strokeStyle = activeEdge ? PALETTE.chargePurple : 'rgba(71, 85, 105, 0.35)';
        ctx.lineWidth = activeEdge ? 2.4 : 1.4;
        ctx.setLineDash(activeEdge ? [] : [4, 4]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Floor labels + nodes
    for (let f = 1; f <= 15; f++) {
      const py = contentTop + (15 - f) * rowStep;
      if (py < mapArea.y - 30 || py > mapArea.y + mapArea.h + 30) continue;
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = `600 10.5px ${FONT_MONO}`;
      ctx.fillText(`${f}F`, mapArea.x + 8, py + 4);
    }

    for (const node of run.mapNodes) {
      const pos = nodePos(node.floor, node.col);
      if (pos.y < mapArea.y - 26 || pos.y > mapArea.y + mapArea.h + 26) continue;

      const isSelectable = nextNodes.has(node.id);
      const isCurrent = node.id === run.currentNodeId;
      const style = mapNodeBadge(node.type);
      const r = node.type === 'boss' ? 23 : 18;

      if (isSelectable) {
        const pulse = 3 + Math.sin(timeSec * 5) * 2.5;
        ctx.strokeStyle = PALETTE.chargePurple;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r + pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = node.visited ? '#E2E8F0' : style.bg;
      ctx.strokeStyle = isCurrent ? PALETTE.okGreen : isSelectable ? PALETTE.chargePurple : style.stroke;
      ctx.lineWidth = isCurrent || isSelectable ? 2.6 : 1.6;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (node.visited) {
        ctx.fillStyle = '#64748B';
        ctx.font = `700 13px ${FONT_SANS}`;
        ctx.textAlign = 'center';
        ctx.fillText('✓', pos.x, pos.y + 5);
      } else {
        const iconSize = node.type === 'boss' ? 30 : 22;
        drawSprite(
          ctx,
          MAP_NODE_SPRITES[node.type],
          Math.round(pos.x - iconSize / 2),
          Math.round(pos.y - iconSize / 2),
          iconSize,
          iconSize,
        );
      }

      if (isSelectable) {
        this.addHit({ x: pos.x - r - 6, y: pos.y - r - 6, w: (r + 6) * 2, h: (r + 6) * 2 }, () => {
          this.vfx.clearAll();
          enterMapNode(run, node.id, getCatalogForUnit(run.unitId));
          this.selectedHandCardUid = null;
          this.selectedEnemyUid = run.battle?.enemies[0]?.uid ?? null;
          saveActiveRun(run);
        });
      }
    }
    ctx.restore();

    // Map Scroll buttons at bottom
    const upBtn: Rect = { x: 22, y: h - 38, w: 120, h: 30 };
    const curBtn: Rect = { x: w / 2 - 52, y: h - 38, w: 116, h: 30 };
    const dnBtn: Rect = { x: w - 132, y: h - 38, w: 120, h: 30 };
    drawButton(ctx, upBtn, '▲ 看高层(Boss)', 'ghost', false, 11.5);
    drawButton(ctx, curBtn, '定位当前层', 'secondary', false, 11.5);
    drawButton(ctx, dnBtn, '▼ 看低层(起点)', 'ghost', false, 11.5);
    this.addHit(upBtn, () => {
      this.mapScrollY = Math.max(0, this.mapScrollY - 180);
    });
    this.addHit(curBtn, () => this.scrollToCurrentMapFloor());
    this.addHit(dnBtn, () => {
      this.mapScrollY = Math.min(620, this.mapScrollY + 180);
    });
  }

  private renderBattlePhase(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    topY: number,
    run: RunState,
    timeSec: number,
  ): void {
    const battle = run.battle;
    if (!battle) return;
    const catalog = getCatalogForUnit(run.unitId);
    const unitMeta = getUnitModeMeta(run.unitId);

    if (battle.victory && this.quizFeedback) return;
    if (battle.victory) {
      proceedAfterBattleVictory(run, catalog);
      if (run.phase === 'victory') sound.playVictory();
      saveActiveRun(run);
      return;
    }

    const livingEnemies = battle.enemies.filter((e) => e.hp > 0);
    if (!this.selectedEnemyUid || !livingEnemies.some((e) => e.uid === this.selectedEnemyUid)) {
      this.selectedEnemyUid = livingEnemies[0]?.uid ?? null;
    }

    // 1. Dark Stone-Tiled Confrontation Stage (Hero Left vs Enemies Right!)
    const arena: Rect = { x: 22, y: topY, w: w - 34, h: 218 };
    drawSketchBox(ctx, arena, {
      fill: '#0F172A',
      stroke: PALETTE.ink,
      lineWidth: 2.2,
      radius: 12,
      shadowOffset: 3,
    });

    ctx.save();
    roundRectPath(ctx, arena.x + 2, arena.y + 2, arena.w - 4, arena.h - 4, 10);
    ctx.clip();

    // Tiled back wall + laboratory marble floor
    for (let tx = arena.x; tx < arena.x + arena.w; tx += 32) {
      drawSprite(ctx, 'tile_wall_a', tx, arena.y, 32, 32);
      drawSprite(ctx, 'tile_wall_a', tx, arena.y + 32, 32, 32);
      drawSprite(ctx, 'tile_wall_a', tx, arena.y + 64, 32, 32);
      drawSprite(ctx, 'tile_wall_a', tx, arena.y + 96, 32, 32);
      drawSprite(ctx, 'tile_floor_a', tx, arena.y + 128, 32, 32);
      drawSprite(ctx, 'tile_floor_a', tx, arena.y + 160, 32, 32);
      drawSprite(ctx, 'tile_floor_a', tx, arena.y + 192, 32, 32);
    }

    // Atmospheric vignette & subtle unit-themed stage spotlight
    const stageWash = ctx.createLinearGradient(arena.x, arena.y, arena.x, arena.y + arena.h);
    stageWash.addColorStop(0, `${unitMeta.stageBgTop}BF`);
    stageWash.addColorStop(0.55, `${unitMeta.stageBgBottom}77`);
    stageWash.addColorStop(1, `${unitMeta.stageBgTop}CC`);
    ctx.fillStyle = stageWash;
    ctx.fillRect(arena.x, arena.y, arena.w, arena.h);

    // Subtle chalk formulas etched on laboratory wall
    ctx.fillStyle = 'rgba(203, 213, 225, 0.22)';
    ctx.font = `700 10.5px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      fitSingleLineText(ctx, unitMeta.chalkFormulas, arena.w - 28),
      arena.x + 14,
      arena.y + 21,
    );

    // Floor horizon trim line
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(arena.x, arena.y + 128);
    ctx.lineTo(arena.x + arena.w, arena.y + 128);
    ctx.stroke();

    // --- LEFT SIDE: PHYSICIST HERO SPRITE ---
    const heroAnim = this.vfx.getEntityAnim('hero', run.hp);
    const heroCx = arena.x + 68 + heroAnim.lungeX;
    const heroCy = arena.y + 114 + Math.sin(timeSec * 3.2) * 2.2;
    this.lastHeroCoord = { x: heroCx, y: heroCy };

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.beginPath();
    ctx.ellipse(heroCx, arena.y + 144, 28, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Charge golden glow aura
    if (heroAnim.chargeGlow > 0 || battle.playerStatuses.momentum > 0) {
      const auraR = 40 + Math.sin(timeSec * 6) * 3;
      const g = ctx.createRadialGradient(heroCx, heroCy, 8, heroCx, heroCy, auraR);
      g.addColorStop(0, 'rgba(250, 204, 21, 0.36)');
      g.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(heroCx, heroCy, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hero CC0 sprite
    drawSprite(ctx, HERO_SPRITE, Math.round(heroCx - 32), Math.round(heroCy - 32), 64, 64);

    // Hero red hit-flash overlay
    if (heroAnim.hitFlash > 0) {
      ctx.fillStyle = `rgba(239, 68, 68, ${Math.min(0.6, heroAnim.hitFlash * 2)})`;
      ctx.beginPath();
      ctx.arc(heroCx, heroCy, 28, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing cyan shield dome when playerBuffer > 0
    if (battle.playerBuffer > 0 || heroAnim.shieldPulse > 0) {
      ctx.save();
      ctx.strokeStyle = heroAnim.shieldPulse > 0 ? '#7DD3FC' : 'rgba(56, 189, 248, 0.85)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = heroAnim.shieldPulse > 0 ? 3 : 2;
      ctx.beginPath();
      ctx.arc(heroCx, heroCy, 36 + (heroAnim.shieldPulse > 0 ? 3 : 0), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Hero label + delayed smooth HP bar
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('物理学家', heroCx, arena.y + 162);

    const hBarW = 86;
    const hBarX = heroCx - hBarW / 2;
    const hBarY = arena.y + 168;
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(hBarX, hBarY, hBarW, 11);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(hBarX, hBarY, hBarW * Math.max(0, heroAnim.displayHp / run.maxHp), 11);
    ctx.fillStyle = '#22C55E';
    ctx.fillRect(hBarX, hBarY, hBarW * Math.max(0, run.hp / run.maxHp), 11);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1;
    ctx.strokeRect(hBarX, hBarY, hBarW, 11);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 9px ${FONT_MONO}`;
    ctx.fillText(`${run.hp}/${run.maxHp}`, heroCx, hBarY + 8.5);

    if (battle.playerBuffer > 0) {
      ctx.fillStyle = '#38BDF8';
      ctx.font = `800 11px ${FONT_MONO}`;
      ctx.fillText(`🛡 缓冲 ${battle.playerBuffer}`, heroCx, hBarY + 24);
    }

    // --- RIGHT SIDE: ENEMY SPRITE FORMATION ---
    const count = battle.enemies.length;
    const rightStart = arena.x + 132;
    const rightW = arena.x + arena.w - rightStart - 8;
    const slotW = rightW / Math.max(1, count);

    battle.enemies.forEach((enemy, idx) => {
      const sx = rightStart + idx * slotW;
      const eAnim = this.vfx.getEntityAnim(enemy.uid, enemy.hp);
      const cx = sx + slotW / 2 + eAnim.lungeX;
      const cy = arena.y + 106 + Math.cos(timeSec * 2.6 + idx * 1.4) * 2.5;
      this.lastEnemyCoords.set(enemy.uid, { x: cx, y: cy });

      if (enemy.hp <= 0) {
        ctx.fillStyle = '#64748B';
        ctx.font = `600 11.5px ${FONT_SANS}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${enemy.name} (已清除)`, sx + slotW / 2, arena.y + 114);
        return;
      }

      const isTarget = enemy.uid === this.selectedEnemyUid;
      if (count > 1) {
        const targetBox: Rect = { x: sx + 2, y: arena.y + 8, w: slotW - 4, h: arena.h - 14 };
        if (isTarget) {
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 3]);
          roundRectPath(ctx, targetBox.x, targetBox.y, targetBox.w, targetBox.h, 8);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        this.addHit(targetBox, () => {
          this.selectedEnemyUid = enemy.uid;
        });
      }

      // Intent Bubble above enemy head
      const intentStr = formatEnemyIntent(enemy, battle.playerStatuses.cushionTurns > 0);
      const ibW = Math.min(176, slotW - 4);
      const ibRect: Rect = { x: cx - ibW / 2, y: arena.y + 28, w: ibW, h: 22 };
      ctx.fillStyle = 'rgba(153, 27, 27, 0.92)';
      roundRectPath(ctx, ibRect.x, ibRect.y, ibRect.w, ibRect.h, 11);
      ctx.fill();
      ctx.strokeStyle = '#FCA5A5';
      ctx.lineWidth = 1.2;
      roundRectPath(ctx, ibRect.x, ibRect.y, ibRect.w, ibRect.h, 11);
      ctx.stroke();
      ctx.fillStyle = '#FFFDF7';
      ctx.font = `700 10.5px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(fitSingleLineText(ctx, intentStr, ibW - 10), cx, ibRect.y + 15);

      // Ground shadow
      const sprSize = enemy.tier === 'boss' ? 78 : enemy.tier === 'elite' ? 70 : 62;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.beginPath();
      ctx.ellipse(cx, arena.y + 144, sprSize * 0.42, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Active Hexagonal Topic Shield Field behind & around Elite/Boss
      const hasShield = Boolean(enemy.topicShield && !enemy.topicShield.shattered);
      if (hasShield) {
        ctx.save();
        ctx.strokeStyle = '#38BDF8';
        ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = timeSec * 0.7 + (i * Math.PI) / 3;
          const px = cx + Math.cos(ang) * (sprSize * 0.58);
          const py = cy + Math.sin(ang) * (sprSize * 0.58);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // OpenGameArt CC0 Monster Sprite!
      drawSprite(
        ctx,
        getEnemySprite(enemy.defId),
        Math.round(cx - sprSize / 2),
        Math.round(cy - sprSize / 2),
        sprSize,
        sprSize,
      );

      // White/Red Hit Flash overlay on enemy
      if (eAnim.hitFlash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.7, eAnim.hitFlash * 2.5)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, sprSize * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }

      // Enemy Name + Smooth Delayed HP Bar
      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 11.5px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(fitSingleLineText(ctx, enemy.name, slotW - 4), cx, arena.y + 157);

      const hpW = Math.min(148, slotW - 10);
      const hpX = cx - hpW / 2;
      const hpY = arena.y + 162;
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(hpX, hpY, hpW, 11);
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(hpX, hpY, hpW * Math.max(0, eAnim.displayHp / enemy.maxHp), 11);
      ctx.fillStyle = '#EF4444';
      ctx.fillRect(hpX, hpY, hpW * Math.max(0, enemy.hp / enemy.maxHp), 11);
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      ctx.strokeRect(hpX, hpY, hpW, 11);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 9px ${FONT_MONO}`;
      const bufTxt = enemy.buffer > 0 ? ` +🛡${enemy.buffer}` : '';
      ctx.fillText(`${enemy.hp}/${enemy.maxHp}${bufTxt}`, cx, hpY + 8.5);

      // Enemy status tags
      const tags: string[] = [];
      if (enemy.statuses.dampingTurns > 0) tags.push(`阻尼${enemy.statuses.dampingTurns}`);
      if (enemy.statuses.stressTurns > 0) tags.push(`易伤${enemy.statuses.stressTurns}`);
      if (enemy.statuses.turbulence > 0) tags.push(`湍流${enemy.statuses.turbulence}`);
      if (enemy.statuses.strength > 0) tags.push(`强+${enemy.statuses.strength}`);
      if (tags.length > 0 && !hasShield) {
        ctx.fillStyle = '#FDE047';
        ctx.font = `700 9.5px ${FONT_SANS}`;
        ctx.fillText(tags.join('·'), cx, hpY + 23);
      }

      // Topic Shield Break Button inside lower arena
      if (hasShield && enemy.topicShield) {
        const sbW = Math.min(176, slotW - 4);
        const sbRect: Rect = { x: cx - sbW / 2, y: arena.y + 180, w: sbW, h: 30 };
        const cd = enemy.topicShield.cooldownThisTurn;
        const topicShort = TOPIC_LABELS[enemy.topicShield.topic].slice(0, 4);
        drawButton(
          ctx,
          sbRect,
          cd ? '本回合已尝试破盾' : `⚡破盾(${topicShort}·${enemy.topicShield.chargesRemaining}层)`,
          'charge',
          cd,
          10.5,
        );
        if (!cd) {
          this.addHit(sbRect, () => this.triggerTopicShieldQuiz(run, enemy.uid));
        }
      } else if (enemy.topicShield && enemy.topicShield.shattered) {
        ctx.fillStyle = '#4ADE80';
        ctx.font = `700 10.5px ${FONT_SANS}`;
        ctx.fillText('✓ 考点护盾已击破', cx, arena.y + 196);
      }
    });

    ctx.restore();

    // 2. Player Status & Energy Strip
    const midY = arena.y + arena.h + 6;
    const statusBox: Rect = { x: 22, y: midY, w: w - 34, h: 66 };
    drawSketchBox(ctx, statusBox, { fill: '#F8FAFC', shadowOffset: 1 });

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.defenseAccent;
    ctx.font = `700 13px ${FONT_SANS}`;
    ctx.fillText(
      `⚡能量 ${battle.energy}/${battle.maxEnergy}   🛡缓冲 ${battle.playerBuffer}`,
      statusBox.x + 10,
      statusBox.y + 20,
    );

    const pTags: string[] = [];
    const ps = battle.playerStatuses;
    if (ps.momentum > 0) pTags.push(`动量p+${ps.momentum}`);
    if (ps.elasticStore > 0) pTags.push(`储能+${ps.elasticStore}`);
    if (ps.cushionTurns > 0) pTags.push(`延时减伤(${ps.cushionTurns})`);
    if (ps.terminalVelocity > 0) pTags.push(`终端速度×${ps.terminalVelocity}`);
    if (ps.inertia > 0) pTags.push(`惯性×${ps.inertia}`);
    if (ps.weakenedTurns > 0) pTags.push(`视差干扰(${ps.weakenedTurns})`);

    ctx.fillStyle = PALETTE.inkSoft;
    ctx.font = `600 10.5px ${FONT_SANS}`;
    const statusLine =
      pTags.length > 0
        ? pTags.join(' | ')
        : `抽牌堆 ${battle.drawPile.length} · 弃牌堆 ${battle.discardPile.length}`;
    ctx.fillText(
      fitSingleLineText(ctx, statusLine, statusBox.w - 110),
      statusBox.x + 10,
      statusBox.y + 40,
    );

    const lastLog = battle.battleLog[battle.battleLog.length - 1] ?? '';
    ctx.fillStyle = PALETTE.inkMuted;
    ctx.font = `400 10.5px ${FONT_SANS}`;
    ctx.fillText(
      fitSingleLineText(ctx, lastLog, statusBox.w - 110),
      statusBox.x + 10,
      statusBox.y + 57,
    );

    const endTurnRect: Rect = {
      x: statusBox.x + statusBox.w - 94,
      y: statusBox.y + 12,
      w: 86,
      h: 42,
    };
    drawButton(ctx, endTurnRect, '结束回合', 'danger', false, 13);
    this.addHit(endTurnRect, () => {
      const hpBefore = run.hp;
      const bufBefore = battle.playerBuffer;
      const attackerUids = battle.enemies
        .filter((e) => e.hp > 0 && (e.nextMove.damage ?? 0) > 0)
        .map((e) => e.uid);

      withRunRng(run, (rng) => endPlayerTurn(run, catalog, rng));

      // Trigger juicy enemy counterattack VFX
      for (const uid of attackerUids) {
        const e = battle.enemies.find((x) => x.uid === uid);
        this.vfx.triggerLunge(uid, -1, e?.hp ?? 0);
      }
      const hpLost = hpBefore - run.hp;
      if (hpLost > 0) {
        this.vfx.triggerHit('hero', run.hp);
        this.vfx.triggerShake(Math.min(10, 4 + hpLost * 0.4), 0.25);
        this.vfx.playerHurtFlash = 0.85;
        this.vfx.spawnSlash(this.lastHeroCoord.x, this.lastHeroCoord.y, '#EF4444');
        this.vfx.spawnBurst(this.lastHeroCoord.x, this.lastHeroCoord.y, '#EF4444', 14);
        this.vfx.spawnFloat(`-${hpLost}`, this.lastHeroCoord.x, this.lastHeroCoord.y - 24, '#FCA5A5', 22);
      } else if (attackerUids.length > 0 && bufBefore > 0) {
        this.vfx.triggerShieldPulse('hero', run.hp);
        this.vfx.spawnRing(this.lastHeroCoord.x, this.lastHeroCoord.y, 52, '#38BDF8');
        this.vfx.spawnFloat('🛡 完美格挡!', this.lastHeroCoord.x, this.lastHeroCoord.y - 24, '#7DD3FC', 15);
      }
      this.selectedHandCardUid = null;
      saveActiveRun(run);
    });

    // 3. Selected Card Action Bar (Direct Play vs 10s Charge Quiz!)
    const actY = statusBox.y + statusBox.h + 6;
    const selectedInst = battle.hand.find((c) => c.uid === this.selectedHandCardUid) ?? battle.hand[0] ?? null;
    if (selectedInst) {
      this.selectedHandCardUid = selectedInst.uid;
    }

    const actBox: Rect = { x: 22, y: actY, w: w - 34, h: 74 };
    drawSketchBox(ctx, actBox, { fill: '#FFFDF7', shadowOffset: 1 });

    if (selectedInst) {
      const def = getCardDef(catalog, selectedInst.defId);
      const stats = getCardStats(def, selectedInst.upgraded);
      const canAfford = battle.energy >= stats.cost;

      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.ink;
      ctx.font = `700 11.5px ${FONT_SANS}`;
      const selHeader = `已选：【${def.name}${selectedInst.upgraded ? '+' : ''}】(${stats.cost}费) — ${
        def.canCharge && stats.chargeHint ? stats.chargeHint : def.physicsNote
      }`;
      ctx.fillText(
        fitSingleLineText(ctx, selHeader, actBox.w - 20),
        actBox.x + 10,
        actBox.y + 18,
      );

      if (def.canCharge) {
        const half = (actBox.w - 26) / 2;
        const directBtn: Rect = { x: actBox.x + 10, y: actBox.y + 28, w: half, h: 38 };
        const chargeBtn: Rect = { x: actBox.x + 16 + half, y: actBox.y + 28, w: half, h: 38 };

        drawButton(ctx, directBtn, '直接打出 (基础)', 'primary', !canAfford, 12.5);
        const timerSec = hasRelicEffect(run, catalog, 'quiz_time_plus5_block3') ? 15 : 10;
        drawButton(ctx, chargeBtn, `⚡蓄力答题 (${timerSec}s强化!)`, 'charge', !canAfford, 12.5);

        if (canAfford) {
          this.addHit(directBtn, () => this.executePlayCard(run, selectedInst.uid, false));
          this.addHit(chargeBtn, () => this.executePlayCard(run, selectedInst.uid, true));
        }
      } else {
        const directBtn: Rect = { x: actBox.x + 10, y: actBox.y + 28, w: actBox.w - 20, h: 38 };
        drawButton(ctx, directBtn, '打出此牌', 'primary', !canAfford, 13.5);
        if (canAfford) {
          this.addHit(directBtn, () => this.executePlayCard(run, selectedInst.uid, false));
        }
      }
    } else {
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = `500 12.5px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('本回合手牌已打空，请点击右侧「结束回合」', actBox.x + actBox.w / 2, actBox.y + 42);
    }

    // 4. Hand Cards Grid (max 3 columns so every card stays wide and legible!)
    const handTop = actBox.y + actBox.h + 8;
    const handAvailH = h - handTop - 10;
    const handCount = battle.hand.length;
    const cols = handCount <= 2 ? 2 : 3;
    const rows = Math.max(1, Math.ceil(handCount / cols));
    const gap = 6;
    const cardW = (w - 34 - gap * (cols - 1)) / cols;
    const cardH = Math.min(136, Math.floor((handAvailH - gap * (rows - 1)) / rows));

    battle.hand.forEach((inst, i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const rect: Rect = {
        x: 22 + c * (cardW + gap),
        y: handTop + r * (cardH + gap),
        w: cardW,
        h: cardH,
      };
      const def = getCardDef(catalog, inst.defId);
      const stats = getCardStats(def, inst.upgraded);
      const isSel = inst.uid === this.selectedHandCardUid;
      this.lastHandCoords.set(inst.uid, { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 });

      drawMiniCard(ctx, rect, inst, catalog, isSel, battle.energy < stats.cost);
      this.addHit(rect, () => {
        if (this.selectedHandCardUid === inst.uid && !def.canCharge && battle.energy >= stats.cost) {
          // Double-tap convenience for non-charge cards
          this.executePlayCard(run, inst.uid, false);
        } else {
          this.selectedHandCardUid = inst.uid;
        }
      });
    });
  }

  private triggerCardResolutionVfx(
    run: RunState,
    defId: string,
    cardUid: string,
    beforeSnapshot: { hpByEnemy: Map<string, number>; buffer: number; momentum: number },
    chargedSuccess: boolean,
  ): void {
    const b = run.battle;
    if (!b) return;
    const def = getCardDef(getCatalogForUnit(run.unitId), defId);
    const cat = categoryColors(def.category);
    const startPt = this.lastHandCoords.get(cardUid) ?? { x: this.logicalW / 2, y: this.logicalH - 120 };

    let totalDealt = 0;
    let hitEnemyCoord = this.lastHeroCoord;

    for (const e of b.enemies) {
      const prevHp = beforeSnapshot.hpByEnemy.get(e.uid) ?? e.hp;
      const dmg = Math.max(0, prevHp - e.hp);
      if (dmg > 0) {
        totalDealt += dmg;
        const pos = this.lastEnemyCoords.get(e.uid) ?? { x: 280, y: 185 };
        hitEnemyCoord = pos;
        this.vfx.triggerHit(e.uid, e.hp);
        this.vfx.spawnSlash(pos.x, pos.y, chargedSuccess ? '#FACC15' : '#F87171');
        this.vfx.spawnBurst(pos.x, pos.y, chargedSuccess ? '#FACC15' : '#F87171', chargedSuccess ? 22 : 14);
        this.vfx.spawnFloat(
          chargedSuccess ? `⚡-${dmg}!` : `-${dmg}`,
          pos.x,
          pos.y - 26,
          chargedSuccess ? '#FDE047' : '#FCA5A5',
          chargedSuccess ? 23 : 19,
        );
      }
    }

    const isOffensive = def.category === 'attack' || totalDealt > 0;
    this.vfx.spawnCardFlight(
      startPt.x,
      startPt.y,
      isOffensive ? hitEnemyCoord.x : this.lastHeroCoord.x,
      isOffensive ? hitEnemyCoord.y : this.lastHeroCoord.y,
      getCardSprite(defId),
      cat.bg,
    );

    if (isOffensive) {
      this.vfx.triggerLunge('hero', 1, run.hp);
      if (totalDealt >= 12 || chargedSuccess) {
        this.vfx.triggerShake(chargedSuccess ? 8 : 5, 0.22);
      }
      if (def.base.baseEffects.some((ef) => ef.type === 'damage_all')) {
        this.vfx.spawnRing(hitEnemyCoord.x, hitEnemyCoord.y, 90, '#F59E0B');
      }
    }

    const bufGain = b.playerBuffer - beforeSnapshot.buffer;
    if (bufGain > 0) {
      this.vfx.triggerShieldPulse('hero', run.hp);
      this.vfx.spawnRing(this.lastHeroCoord.x, this.lastHeroCoord.y, 54, '#38BDF8');
      this.vfx.spawnBurst(this.lastHeroCoord.x, this.lastHeroCoord.y, '#38BDF8', 12);
      this.vfx.spawnFloat(`+${bufGain} 缓冲`, this.lastHeroCoord.x, this.lastHeroCoord.y - 24, '#7DD3FC', 16);
    }

    const momGain = b.playerStatuses.momentum - beforeSnapshot.momentum;
    if (momGain > 0) {
      this.vfx.triggerChargeGlow('hero', run.hp);
      this.vfx.spawnFloat(`+${momGain} 动量`, this.lastHeroCoord.x, this.lastHeroCoord.y - 44, '#FDE047', 14);
    }

    if (chargedSuccess) {
      this.vfx.triggerChargeGlow('hero', run.hp);
      this.vfx.spawnBurst(this.lastHeroCoord.x, this.lastHeroCoord.y, '#FACC15', 16);
    }
  }

  private executePlayCard(run: RunState, cardUid: string, useCharge: boolean): void {
    if (!run.battle) return;
    const targetUid = this.selectedEnemyUid ?? undefined;
    const cardInst = run.battle.hand.find((c) => c.uid === cardUid);
    const cardDefId = cardInst?.defId ?? 'card_vector_strike';
    const captureSnap = () => ({
      hpByEnemy: new Map(run.battle!.enemies.map((e) => [e.uid, e.hp])),
      buffer: run.battle!.playerBuffer,
      momentum: run.battle!.playerStatuses.momentum,
    });
    const beforeSnap = captureSnap();

    const catalog = getCatalogForUnit(run.unitId);
    const res = withRunRng(run, (rng) =>
      playCard(run, cardUid, useCharge, targetUid, catalog, rng),
    );
    if (res.error) {
      this.showToast(res.error);
      return;
    }
    if (!res.startedQuiz) {
      sound.playCard();
      this.triggerCardResolutionVfx(run, cardDefId, cardUid, beforeSnap, false);
      this.selectedHandCardUid = null;
      saveActiveRun(run);
      return;
    }

    const pending = run.battle.pendingQuiz;
    if (!pending) return;
    this.activeQuiz = {
      title: '⚡ 蓄力强化快答',
      subtitle: '答对翻倍/触发特效；答错仍按基础效果出牌，无额外惩罚',
      question: pending.question,
      totalSec: pending.timeLimitSec,
      remainingSec: pending.timeLimitSec,
      numericText: '',
      selectedUnit: null,
      onSubmit: (sub: QuizSubmission) => {
        this.activeQuiz = null;
        const quizBeforeSnap = captureSnap();
        const val = withRunRng(run, (rng) =>
          resolveBattleQuiz(run, sub, catalog, rng, (q, sum) =>
            recordWrongQuestionToStorage(q, sum, run.unitId),
          ),
        );
        if (val.correct) sound.playCorrect();
        else sound.playWrong();
        this.selectedHandCardUid = null;
        saveActiveRun(run);
        this.quizFeedback = {
          title: val.correct ? '蓄力成功！强化效果已触发' : '蓄力未中（已按基础效果打出）',
          result: val, topic: pending.question.topic,
          onContinue: () => {
            this.quizFeedback = null;
            this.triggerCardResolutionVfx(run, cardDefId, cardUid, quizBeforeSnap, val.correct);
          },
        };
      },
    };
  }

  private triggerTopicShieldQuiz(run: RunState, enemyUid: string): void {
    const catalog = getCatalogForUnit(run.unitId);
    const res = withRunRng(run, (rng) =>
      startTopicShieldQuiz(run, enemyUid, catalog, rng),
    );
    if (res.error) {
      this.showToast(res.error);
      return;
    }
    const pending = run.battle?.pendingQuiz;
    if (!pending) return;

    this.activeQuiz = {
      title: '⚡ 击破精英/Boss 考点护盾',
      subtitle: '免费削去一层，最后一层触发共振与易伤',
      question: pending.question,
      totalSec: pending.timeLimitSec,
      remainingSec: pending.timeLimitSec,
      numericText: '',
      selectedUnit: null,
      onSubmit: (sub: QuizSubmission) => {
        this.activeQuiz = null;
        const val = withRunRng(run, (rng) =>
          resolveBattleQuiz(run, sub, catalog, rng, (q, sum) =>
            recordWrongQuestionToStorage(q, sum, run.unitId),
          ),
        );
        const shield = run.battle?.enemies.find((e) => e.uid === enemyUid)?.topicShield;
        const broken = Boolean(shield?.shattered);
        if (val.correct) broken ? sound.playShieldBreak() : sound.playCorrect();
        else sound.playWrong();
        saveActiveRun(run);
        this.quizFeedback = {
          title: val.correct ? broken ? '考点护盾共振击破！' : `削去一层 · 还剩 ${shield?.chargesRemaining} 层` : '护盾暂未击穿（下回合可继续破盾）',
          result: val, topic: pending.question.topic,
          onContinue: () => {
            this.quizFeedback = null;
            if (val.correct && broken) {
              const pos = this.lastEnemyCoords.get(enemyUid) ?? { x: 280, y: 185 };
              const enemy = run.battle?.enemies.find((e) => e.uid === enemyUid);
              this.vfx.triggerHit(enemyUid, enemy?.hp ?? 0);
              this.vfx.triggerShake(10, 0.3);
              this.vfx.spawnRing(pos.x, pos.y, 88, '#38BDF8');
              this.vfx.spawnBurst(pos.x, pos.y, '#38BDF8', 26, 'shard');
              this.vfx.spawnBurst(pos.x, pos.y, '#FDE047', 16, 'spark');
              this.vfx.spawnFloat('⚡护盾击碎!', pos.x, pos.y - 32, '#38BDF8', 20);
            }
          },
        };
      },
    };
  }

  private renderRewardPhase(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    topY: number,
    run: RunState,
  ): void {
    const rw = run.reward;
    if (!rw) return;
    const catalog = getCatalogForUnit(run.unitId);

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 18px ${FONT_SANS}`;
    ctx.fillText('实验战果整理', 26, topY + 24);

    let y = topY + 38;
    if (!rw.goldClaimed) {
      const gBtn: Rect = { x: 26, y, w: w - 46, h: 42 };
      drawButton(ctx, gBtn, `￥ 领取实验经费 +${rw.goldEarned}`, 'charge', false, 14);
      this.addHit(gBtn, () => {
        claimRewardGold(run);
        saveActiveRun(run);
      });
      y += 50;
    }

    if (rw.relicDroppedId && !rw.relicClaimed) {
      const rdef = catalog.relics.find((r) => r.id === rw.relicDroppedId);
      const rBtn: Rect = { x: 26, y, w: w - 46, h: 48 };
      drawButton(
        ctx,
        rBtn,
        `★ 拾取精英遗物：【${rdef?.name ?? ''}】`,
        'success',
        false,
        13.5,
      );
      this.addHit(rBtn, () => {
        claimRewardRelic(run, catalog);
        if (rdef) this.showToast(`获得【${rdef.name}】：${rdef.description}`);
        saveActiveRun(run);
      });
      y += 56;
    }

    ctx.fillStyle = PALETTE.inkSoft;
    ctx.font = `600 13px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      rw.cardPicked ? '✓ 已挑选新实验手稿入库' : '从以下 3 张实验手稿中选 1 张加入牌组（或跳过）：',
      26,
      y + 16,
    );
    y += 26;

    if (!rw.cardPicked) {
      const cardH = Math.min(138, Math.floor((h - y - 70) / 3) - 8);
      for (const inst of rw.cardChoices) {
        const def = getCardDef(catalog, inst.defId);
        const stats = getCardStats(def, inst.upgraded);
        const box: Rect = { x: 26, y, w: w - 46, h: cardH };
        drawMiniCard(ctx, box, inst, catalog, false);

        // Physics note on right half
        ctx.textAlign = 'right';
        ctx.fillStyle = PALETTE.inkMuted;
        ctx.font = `400 10.5px ${FONT_SANS}`;
        ctx.fillText(`耗能 ${stats.cost} · 点击选入卡组`, box.x + box.w - 10, box.y + box.h - 10);

        this.addHit(box, () => {
          pickRewardCard(run, inst.uid);
          sound.playCard();
          saveActiveRun(run);
        });
        y += cardH + 10;
      }
    }

    const nextBtn: Rect = { x: 26, y: h - 54, w: w - 46, h: 44 };
    drawButton(
      ctx,
      nextBtn,
      rw.cardPicked ? '继续前往下一层 →' : '跳过选牌，继续爬塔 →',
      'primary',
      false,
      14,
    );
    this.addHit(nextBtn, () => {
      finishRewardPhase(run, catalog);
      this.scrollToCurrentMapFloor();
      saveActiveRun(run);
    });
  }

  private renderRestPhase(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    topY: number,
    run: RunState,
  ): void {
    const catalog = getCatalogForUnit(run.unitId);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 18px ${FONT_SANS}`;
    ctx.fillText('实验室自习休息站（二选一）', 26, topY + 26);

    const healPct = hasRelicEffect(run, catalog, 'maxhp12_rest36') ? 0.36 : 0.3;
    const healAmt = Math.max(12, Math.round(run.maxHp * healPct));
    const wrongCount = loadWrongBook(run.unitId).filter((x) => !x.mastered).length;

    const c1: Rect = { x: 26, y: topY + 48, w: w - 46, h: 150 };
    drawSketchBox(ctx, c1, {
      fill: PALETTE.paperCard,
      headerBandColor: '#DCFCE7',
      headerHeight: 34,
    });
    ctx.fillStyle = '#14532D';
    ctx.font = `700 15px ${FONT_SANS}`;
    ctx.fillText('选项 A：课间休整回血', c1.x + 14, c1.y + 23);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `500 13px ${FONT_SANS}`;
    drawWrappedText(
      ctx,
      `放下器材喝杯热茶，立即回复 ${healAmt} 点生命值（当前 ${run.hp}/${run.maxHp}）。`,
      c1.x + 14,
      c1.y + 58,
      c1.w - 28,
      19,
      3,
    );
    const b1: Rect = { x: c1.x + 14, y: c1.y + c1.h - 48, w: c1.w - 28, h: 36 };
    drawButton(ctx, b1, `回复 +${healAmt} 生命`, 'success', run.restCompleted, 13.5);
    if (!run.restCompleted) {
      this.addHit(b1, () => {
        const gained = restHeal(run, catalog);
        this.showToast(`休整完毕，回复了 ${gained} 点生命！`);
        saveActiveRun(run);
      });
    }

    const c2: Rect = { x: 26, y: c1.y + c1.h + 18, w: w - 46, h: 175 };
    drawSketchBox(ctx, c2, {
      fill: PALETTE.paperCard,
      headerBandColor: '#FEF08A',
      headerHeight: 34,
    });
    ctx.fillStyle = '#4C1D95';
    ctx.font = `700 15px ${FONT_SANS}`;
    ctx.fillText('选项 B：错题复盘 → 升级卡牌', c2.x + 14, c2.y + 23);
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `500 13px ${FONT_SANS}`;
    drawWrappedText(
      ctx,
      wrongCount > 0
        ? `从你的错题本中抽取 1 道待攻克错题（当前有 ${wrongCount} 道），答对即可任选牌组中 1 张卡牌永久升级（+）！`
        : '你的错题本目前零欠账！将抽取 1 道当前层巩固题，答对即可任选牌组中 1 张卡牌永久升级（+）！',
      c2.x + 14,
      c2.y + 58,
      c2.w - 28,
      19,
      4,
    );
    const hasUpgradable = run.deck.some((c) => !c.upgraded);
    const b2: Rect = { x: c2.x + 14, y: c2.y + c2.h - 48, w: c2.w - 28, h: 36 };
    drawButton(
      ctx,
      b2,
      hasUpgradable ? '⚡ 复习答题并升级 1 张牌' : '牌组已全部满级',
      'charge',
      run.restCompleted || !hasUpgradable,
      13.5,
    );
    if (!run.restCompleted && hasUpgradable) {
      this.addHit(b2, () => this.triggerRestUpgradeQuiz(run));
    }

    if (run.restCompleted) {
      const leaveBtn: Rect = { x: 26, y: h - 56, w: w - 46, h: 44 };
      drawButton(ctx, leaveBtn, '离开休息站，继续爬塔 →', 'primary', false, 14);
      this.addHit(leaveBtn, () => {
        leaveRestPhase(run);
        this.scrollToCurrentMapFloor();
        saveActiveRun(run);
      });
    }
  }

  private triggerRestUpgradeQuiz(run: RunState): void {
    const catalog = getCatalogForUnit(run.unitId);
    const wb = loadWrongBook(run.unitId);
    const { question, fromNotebook } = drawRestReviewQuestion(run, wb, catalog);

    this.activeQuiz = {
      title: fromNotebook ? '✎ 错题本复盘挑战' : '✎ 实验室巩固复习题',
      subtitle: '答对即可任选牌组中 1 张卡牌升级（+）！',
      question,
      totalSec: 22,
      remainingSec: 22,
      numericText: '',
      selectedUnit: null,
      onSubmit: (sub: QuizSubmission) => {
        this.activeQuiz = null;
        const res = validateQuizSubmission(question, sub);
        run.stats.questionsAttempted += 1;
        run.restCompleted = true;

        if (res.correct) {
          run.stats.questionsCorrect += 1;
          sound.playCorrect();
          if (fromNotebook) recordReviewSuccess(question);
        } else {
          sound.playWrong();
          recordWrongQuestionToStorage(question, formatSubmissionSummary(question, sub), run.unitId);
        }
        saveActiveRun(run);

        this.quizFeedback = {
          title: res.correct ? '复习通过！请选择要升级的卡牌' : '复习未通过（已更新至错题本）',
          topic: question.topic,
          result: res,
          onContinue: () => {
            this.quizFeedback = null;
            if (res.correct) {
              const upgradables = run.deck.filter((c) => !c.upgraded);
              if (upgradables.length > 0) {
                this.deckModal = {
                  mode: 'upgrade_pick',
                  title: '点击选择 1 张卡牌升级（+）',
                  cards: upgradables,
                  scrollY: 0,
                  onPickCard: (uid) => {
                    const target = run.deck.find((c) => c.uid === uid);
                    if (target) {
                      target.upgraded = true;
                      const def = getCardDef(catalog, target.defId);
                      this.showToast(`【${def.name}+】升级完成！`);
                    }
                    this.deckModal = null;
                    saveActiveRun(run);
                  },
                };
              }
            }
          },
        };
      },
    };
  }

  private renderShopPhase(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    topY: number,
    run: RunState,
  ): void {
    const shop = run.shop;
    if (!shop) return;
    const catalog = getCatalogForUnit(run.unitId);

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 17px ${FONT_SANS}`;
    ctx.fillText(`实验器材补给室（持有 ￥${run.gold}）`, 26, topY + 20);

    // Relics shelf
    let y = topY + 30;
    for (const rItem of shop.relics) {
      const rdef = catalog.relics.find((r) => r.id === rItem.relicId);
      if (!rdef) continue;
      const box: Rect = { x: 26, y, w: w - 46, h: 48 };
      drawSketchBox(ctx, box, { fill: rItem.sold ? '#F1F5F9' : '#FEFCE8', shadowOffset: 1 });
      drawSprite(ctx, getRelicSprite(rItem.relicId), box.x + 8, box.y + 8, 32, 32);
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.ink;
      ctx.font = `700 12px ${FONT_SANS}`;
      ctx.fillText(`器材【${rdef.name}】`, box.x + 46, box.y + 18);
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.font = `400 10.5px ${FONT_SANS}`;
      ctx.fillText(fitSingleLineText(ctx, rdef.description, box.w - 134), box.x + 46, box.y + 36);

      const buyBtn: Rect = { x: box.x + box.w - 78, y: box.y + 9, w: 70, h: 30 };
      const canBuy = !rItem.sold && run.gold >= rItem.price;
      drawButton(ctx, buyBtn, rItem.sold ? '已售' : `￥${rItem.price}`, 'charge', !canBuy, 12);
      if (canBuy) {
        this.addHit(buyBtn, () => {
          buyShopRelic(run, rItem.relicId, catalog);
          sound.playCorrect();
          saveActiveRun(run);
        });
      }
      y += 54;
    }

    // 5 Cards shelf (2 cols)
    const cols = 2;
    const gap = 8;
    const cardW = (w - 46 - gap) / cols;
    const cardH = 114;

    shop.cards.slice(0, 4).forEach((item, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const rect: Rect = {
        x: 26 + c * (cardW + gap),
        y: y + r * (cardH + 30),
        w: cardW,
        h: cardH,
      };
      drawMiniCard(ctx, rect, item.card, catalog, false, item.sold);
      const pBtn: Rect = { x: rect.x, y: rect.y + cardH + 2, w: cardW, h: 24 };
      const canBuy = !item.sold && run.gold >= item.price;
      drawButton(ctx, pBtn, item.sold ? '已购入' : `购入 ￥${item.price}`, 'secondary', !canBuy, 11);
      if (canBuy) {
        this.addHit(pBtn, () => {
          buyShopCard(run, item.uid);
          sound.playCard();
          saveActiveRun(run);
        });
      }
    });

    const bottomActionsY = y + 2 * (cardH + 30) + 6;
    const remBtn: Rect = { x: 26, y: bottomActionsY, w: (w - 54) / 2, h: 38 };
    const canRem = !shop.removeUsed && run.gold >= shop.removeServicePrice && run.deck.length > 5;
    drawButton(
      ctx,
      remBtn,
      shop.removeUsed ? '已使用精简服务' : `✂ 删 1 张牌(￥${shop.removeServicePrice})`,
      'danger',
      !canRem,
      11.5,
    );
    if (canRem) {
      this.addHit(remBtn, () => {
        this.deckModal = {
          mode: 'remove_pick',
          title: '选择要从牌组移除的 1 张手稿',
          cards: [...run.deck],
          scrollY: 0,
          onClose: () => {
            this.deckModal = null;
          },
          onPickCard: (uid) => {
            removeCardAtShop(run, uid);
            this.deckModal = null;
            this.showToast('已精简移除 1 张卡牌！');
            saveActiveRun(run);
          },
        };
      });
    }

    const leaveBtn: Rect = {
      x: 26 + (w - 54) / 2 + 8,
      y: bottomActionsY,
      w: (w - 54) / 2,
      h: 38,
    };
    drawButton(ctx, leaveBtn, '离开器材室 →', 'primary', false, 12.5);
    this.addHit(leaveBtn, () => {
      leaveShopPhase(run);
      this.scrollToCurrentMapFloor();
      saveActiveRun(run);
    });
  }

  private renderEventPhase(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    topY: number,
    run: RunState,
  ): void {
    const evState = run.activeEvent;
    if (!evState) return;
    const ev = evState.def;

    const card: Rect = { x: 24, y: topY + 4, w: w - 40, h: h - topY - 18 };
    drawSketchBox(ctx, card, {
      fill: PALETTE.paperCard,
      headerBandColor: '#E0E7FF',
      headerHeight: 38,
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = '#312E81';
    ctx.font = `700 15px ${FONT_SANS}`;
    ctx.fillText(ev.title, card.x + 14, card.y + 25);

    // Custom Physics Lab Diagram
    const diagRect: Rect = { x: card.x + 14, y: card.y + 48, w: card.w - 28, h: 112 };
    drawEventDiagram(ctx, ev.diagramType, diagRect);

    ctx.fillStyle = PALETTE.ink;
    ctx.font = `500 13px ${FONT_SANS}`;
    const sh = drawWrappedText(
      ctx,
      ev.scenario,
      card.x + 14,
      diagRect.y + diagRect.h + 22,
      card.w - 28,
      19,
      6,
    );

    let oy = diagRect.y + diagRect.h + 34 + sh;

    if (evState.outcomeText) {
      const outBox: Rect = { x: card.x + 14, y: oy, w: card.w - 28, h: 120 };
      drawSketchBox(ctx, outBox, { fill: '#DCFCE7', stroke: PALETTE.okGreen });
      ctx.fillStyle = '#14532D';
      ctx.font = `600 13px ${FONT_SANS}`;
      drawWrappedText(ctx, evState.outcomeText, outBox.x + 12, outBox.y + 26, outBox.w - 24, 19, 5);

      const contBtn: Rect = { x: card.x + 14, y: card.y + card.h - 56, w: card.w - 28, h: 42 };
      drawButton(ctx, contBtn, '收好实验记录，继续前进 →', 'primary', false, 14);
      this.addHit(contBtn, () => {
        leaveEventPhase(run);
        this.scrollToCurrentMapFloor();
        saveActiveRun(run);
      });
    } else {
      for (const opt of ev.options) {
        const optBox: Rect = { x: card.x + 14, y: oy, w: card.w - 28, h: 74 };
        drawSketchBox(ctx, optBox, {
          fill: opt.requiresQuiz ? '#FEFCE8' : '#F8FAFC',
          stroke: opt.requiresQuiz ? PALETTE.chargePurple : PALETTE.ink,
          lineWidth: 1.6,
        });
        ctx.textAlign = 'left';
        ctx.fillStyle = PALETTE.ink;
        ctx.font = `700 12px ${FONT_SANS}`;
        drawWrappedText(ctx, opt.label, optBox.x + 10, optBox.y + 20, optBox.w - 20, 16, 2);

        ctx.fillStyle = opt.requiresQuiz ? PALETTE.chargePurple : PALETTE.okGreen;
        ctx.font = `600 11px ${FONT_SANS}`;
        ctx.fillText(opt.detail.slice(0, 34), optBox.x + 10, optBox.y + 60);

        this.addHit(optBox, () => {
          const catalog = getCatalogForUnit(run.unitId);
          if (opt.requiresQuiz) {
            const q = withRunRng(run, (rng) =>
              drawQuestion({
                unitId: run.unitId,
                floor: run.floor,
                topic: opt.quizTopic ?? ev.topic,
                purpose: 'event_quiz',
                usedQuestionIds: run.usedQuestionIds,
                handcraftedBank: catalog.questions,
                rng,
              }),
            );
            this.activeQuiz = {
              title: `⚡ ${ev.title}`,
              subtitle: opt.detail,
              question: q,
              totalSec: 20,
              remainingSec: 20,
              numericText: '',
              selectedUnit: null,
              onSubmit: (sub: QuizSubmission) => {
                this.activeQuiz = null;
                const val = validateQuizSubmission(q, sub);
                run.stats.questionsAttempted += 1;
                if (val.correct) {
                  run.stats.questionsCorrect += 1;
                  sound.playCorrect();
                  evState.outcomeText = applyEventOutcome(run, opt.onPass, catalog);
                } else {
                  sound.playWrong();
                  recordWrongQuestionToStorage(q, formatSubmissionSummary(q, sub), run.unitId);
                  evState.outcomeText = applyEventOutcome(
                    run,
                    opt.onFail ?? opt.onPass,
                    catalog,
                  );
                }
                saveActiveRun(run);
                this.quizFeedback = {
                  title: val.correct ? '实验判定成功！' : '实验出现偏差（已记入错题本）',
                  result: val, topic: q.topic,
                  onContinue: () => {
                    this.quizFeedback = null;
                  },
                };
              },
            };
          } else {
            evState.outcomeText = applyEventOutcome(run, opt.onPass, catalog);
            saveActiveRun(run);
          }
        });
        oy += 84;
      }
    }
  }

  private renderSettlementPhase(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    topY: number,
    run: RunState,
  ): void {
    const win = run.phase === 'victory';
    const unitMeta = getUnitModeMeta(run.unitId);
    run.score = computeRunScore(run);

    if (this.scoreSubmittedForRunSeed !== `${run.seedString}_${run.stats.startedAtMs}`) {
      this.scoreSubmittedForRunSeed = `${run.seedString}_${run.stats.startedAtMs}`;
      if (win) {
        this.profile.victories += 1;
        saveProfile(this.profile);
      }
      submitScoreToLeaderboard(run, this.profile);
      saveActiveRun(null, run.unitId);
    }

    const box: Rect = { x: 24, y: topY + 8, w: w - 40, h: h - topY - 24 };
    drawSketchBox(ctx, box, {
      fill: PALETTE.paperCard,
      stroke: win ? PALETTE.okGreen : PALETTE.hpRed,
      lineWidth: 2.5,
      headerBandColor: win ? '#DCFCE7' : '#FEE2E2',
      headerHeight: 54,
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = win ? '#14532D' : '#991B1B';
    ctx.font = `800 18px ${FONT_SANS}`;
    ctx.fillText(
      fitSingleLineText(
        ctx,
        win ? `★ 实验通关！制霸 ${unitMeta.shortLabel}` : `${unitMeta.shortLabel} · 手稿待完善`,
        box.w - 32,
      ),
      box.x + 16,
      box.y + 34,
    );

    const acc =
      run.stats.questionsAttempted > 0
        ? Math.round((run.stats.questionsCorrect / run.stats.questionsAttempted) * 100)
        : 0;
    const durMin = Math.max(
      1,
      Math.round(((run.stats.finishedAtMs ?? Date.now()) - run.stats.startedAtMs) / 60000),
    );

    const rows: [string, string][] = [
      ['最终总积分', `${run.score} 分`],
      ['抵达塔层', `第 ${run.floor} / 15 层`],
      ['剩余生命值', `${run.hp} / ${run.maxHp}`],
      ['物理题答对率', `${run.stats.questionsCorrect} / ${run.stats.questionsAttempted} (${acc}%)`],
      ['蓄力强化触发', `${run.stats.chargeCorrect} / ${run.stats.chargeAttempts} 次`],
      ['击碎考点护盾', `${run.stats.shieldsShattered} 次`],
      ['收集器材遗物', `${run.relicIds.length} 件 · 卡组 ${run.deck.length} 张`],
      ['单局用时 / 种子', `约 ${durMin} 分钟 · ${run.seedString}`],
    ];

    rows.forEach(([k, v], idx) => {
      const ry = box.y + 78 + idx * 36;
      ctx.fillStyle = idx === 0 ? '#FEF9C3' : idx % 2 === 0 ? '#F8FAFC' : '#FFFFFF';
      ctx.fillRect(box.x + 14, ry - 16, box.w - 28, 30);

      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.font = `600 13px ${FONT_SANS}`;
      ctx.fillText(k, box.x + 22, ry + 4);

      ctx.textAlign = 'right';
      ctx.fillStyle = idx === 0 ? PALETTE.defenseAccent : PALETTE.ink;
      ctx.font = `700 ${idx === 0 ? 17 : 13.5}px ${FONT_MONO}`;
      ctx.fillText(v, box.x + box.w - 22, ry + 4);
    });

    const shareBtn: Rect = { x: box.x + 16, y: box.y + box.h - 154, w: box.w - 32, h: 42 };
    drawButton(ctx, shareBtn, '⚡ 分享战绩与同局种子给同学挑战', 'charge', false, 13.5);
    this.addHit(shareBtn, () => {
      shareChallengeText(
        `【${unitMeta.title}】我在种子 ${run.seedString} 打出 ${run.score} 分（第${run.floor}层，物理答对率 ${acc}%），敢来同种挑战吗？`,
        {
          seedString: run.seedString,
          classCode: run.classCode ?? this.profile.classCode,
          unitId: run.unitId,
        },
      ).then((m) => this.showToast(m));
    });

    const half = (box.w - 40) / 2;
    const wbBtn: Rect = { x: box.x + 16, y: box.y + box.h - 104, w: half, h: 40 };
    const againBtn: Rect = { x: box.x + 24 + half, y: box.y + box.h - 104, w: half, h: 40 };
    drawButton(ctx, wbBtn, '✎ 复盘本局错题', 'secondary', false, 13);
    this.addHit(wbBtn, () => {
      this.screen = 'wrong_book';
    });

    drawButton(ctx, againBtn, '⚔ 再开一局！', 'primary', false, 13.5);
    this.addHit(againBtn, () => this.startNewGame(run.isDailyChallenge));

    const homeBtn: Rect = { x: box.x + 16, y: box.y + box.h - 54, w: box.w - 32, h: 38 };
    drawButton(ctx, homeBtn, '返回实验室封面', 'ghost', false, 12.5);
    this.addHit(homeBtn, () => {
      this.screen = 'home';
    });
  }
}

function mapNodeBadge(type: MapNodeType): { label: string; bg: string; stroke: string } {
  switch (type) {
    case 'battle':
      return { label: '⚔战', bg: '#FFFDF7', stroke: '#334155' };
    case 'elite':
      return { label: '★精', bg: '#FEE2E2', stroke: '#B91C1C' };
    case 'event':
      return { label: '?事', bg: '#E0E7FF', stroke: '#3730A3' };
    case 'rest':
      return { label: '☕休', bg: '#DCFCE7', stroke: '#15803D' };
    case 'shop':
      return { label: '￥店', bg: '#FEF3C7', stroke: '#B45309' };
    case 'boss':
      return { label: '♛BOSS', bg: '#FCE7F3', stroke: '#9D174D' };
  }
}

function formatEnemyIntent(enemy: EnemyInstance, playerHasCushion: boolean): string {
  const m = enemy.nextMove;
  const hits = m.hits ?? (m.damage ? 1 : 0);
  let dmg = (m.damage ?? 0) + enemy.statuses.strength;
  if (enemy.statuses.dampingTurns > 0) dmg *= 0.75;
  if (playerHasCushion) dmg *= 0.75;
  const finalDmg = Math.max(0, Math.round(dmg));

  switch (m.intent) {
    case 'attack':
      return `意图: ⚔ 攻击 ${finalDmg}`;
    case 'multi_attack':
      return `意图: ⚔ 连击 ${finalDmg}×${hits}`;
    case 'attack_defend':
      return `意图: ⚔${finalDmg} + 🛡${m.buffer ?? 0}`;
    case 'defend_buff':
      return `意图: 🛡+${m.buffer ?? 0} 强化+${m.gainStrength ?? 0}`;
    case 'debuff_attack':
      return `意图: ⚔${finalDmg} + 干扰`;
    case 'recharge_shield':
      return `意图: ⚔${finalDmg} + 护盾校准`;
  }
}
