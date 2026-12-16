import { drawSprite } from '../assets/cc0-atlas.js';
import { getCardDef, getCardStats, type GameCatalog } from '../core/battle-engine.js';
import { getCardSprite } from './sprite-map.js';
import {
  inferBaseUnitFromTopic, getUnitModeMeta, type PhysicsTopic,
  type CardInstance,
  type Question,
  type QuizSubmission,
  type QuizValidationResult,
  TOPIC_LABELS,
} from '../core/types.js';
import {
  categoryColors,
  drawButton,
  drawSketchBox,
  drawWrappedText,
  fitSingleLineText,
  FONT_MONO,
  FONT_SANS,
  PALETTE,
  roundRectPath,
  type Rect,
} from './theme.js';

export interface HitZone {
  rect: Rect;
  onClick: () => void;
}

export interface ActiveQuizUiState {
  title: string;
  subtitle: string;
  question: Question;
  totalSec: number;
  remainingSec: number;
  numericText: string;
  selectedUnit: string | null;
  onSubmit: (sub: QuizSubmission) => void;
}

export interface QuizFeedbackUiState {
  topic: PhysicsTopic;
  title: string;
  result: QuizValidationResult;
  onContinue: () => void;
}

export interface DeckModalState {
  mode: 'view' | 'upgrade_pick' | 'remove_pick';
  title: string;
  cards: CardInstance[];
  scrollY: number;
  onPickCard?: (cardUid: string) => void;
  onClose?: () => void;
}

export function renderQuizModal(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  quiz: ActiveQuizUiState,
  addHit: (rect: Rect, fn: () => void) => void,
): void {
  // Dim backdrop
  ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
  ctx.fillRect(0, 0, w, h);

  const box: Rect = { x: 16, y: 34, w: w - 32, h: h - 68 };
  drawSketchBox(ctx, box, {
    fill: PALETTE.paperCard,
    stroke: PALETTE.ink,
    lineWidth: 2.4,
    radius: 14,
    shadowOffset: 5,
    headerBandColor: '#FEF08A',
    headerHeight: 54,
  });

  // Header & Timer
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `700 16px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText(quiz.title, box.x + 14, box.y + 24);

  ctx.fillStyle = PALETTE.inkSoft;
  ctx.font = `500 11px ${FONT_SANS}`;
  ctx.fillText(quiz.subtitle, box.x + 14, box.y + 43);

  const secLeft = Math.max(0, quiz.remainingSec);
  ctx.fillStyle = secLeft <= 3.5 ? PALETTE.hpRed : PALETTE.chargePurple;
  ctx.font = `700 17px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${secLeft.toFixed(1)}s`, box.x + box.w - 14, box.y + 28);

  // Countdown bar
  const barX = box.x + 14;
  const barY = box.y + 58;
  const barW = box.w - 28;
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(barX, barY, barW, 7);
  const ratio = Math.max(0, Math.min(1, quiz.remainingSec / quiz.totalSec));
  ctx.fillStyle = secLeft <= 3.5 ? PALETTE.hpRed : '#7C3AED';
  ctx.fillRect(barX, barY, barW * ratio, 7);

  // Topic & difficulty tag
  const q = quiz.question;
  const stars = '★'.repeat(q.difficulty) + '☆'.repeat(3 - q.difficulty);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.defenseAccent;
  ctx.font = `600 12px ${FONT_SANS}`;
  ctx.fillText(
    `考点：${TOPIC_LABELS[q.topic]}   难度：${stars}   ${q.source === 'generator' ? '[参数化实时题]' : '[概念/图像题]'}`,
    barX,
    barY + 23,
  );

  // Prompt text
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `600 14.5px ${FONT_SANS}`;
  const promptTop = barY + 46;
  const usedPromptH = drawWrappedText(ctx, q.prompt, barX, promptTop, barW, 21, 7);

  if (q.kind === 'mcq') {
    let optY = Math.max(promptTop + usedPromptH + 14, box.y + 225);
    const availH = box.y + box.h - optY - 16;
    const gap = 10;
    const optH = Math.min(82, Math.floor((availH - gap * 3) / 4));

    for (let i = 0; i < 4; i++) {
      const optRect: Rect = { x: barX, y: optY + i * (optH + gap), w: barW, h: optH };
      drawSketchBox(ctx, optRect, {
        fill: '#FFFFFF',
        stroke: '#334155',
        lineWidth: 1.6,
        radius: 9,
        shadowOffset: 2,
      });

      // Badge A/B/C/D
      ctx.fillStyle = '#EFF6FF';
      ctx.fillRect(optRect.x + 8, optRect.y + 8, 24, 24);
      ctx.strokeStyle = PALETTE.defenseAccent;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(optRect.x + 8, optRect.y + 8, 24, 24);

      ctx.fillStyle = PALETTE.defenseAccent;
      ctx.font = `700 13px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(String.fromCharCode(65 + i), optRect.x + 20, optRect.y + 24);

      ctx.fillStyle = PALETTE.ink;
      ctx.font = `500 13px ${FONT_SANS}`;
      ctx.textAlign = 'left';
      drawWrappedText(ctx, q.options[i]!, optRect.x + 40, optRect.y + 22, optRect.w - 50, 17, 3);

      const choiceIdx = i;
      addHit(optRect, () => quiz.onSubmit({ kind: 'mcq', selectedIndex: choiceIdx }));
    }
  } else {
    // Numeric + Unit built-in scientific pad
    const panelTop = Math.max(promptTop + usedPromptH + 10, box.y + 205);

    // Input Readout Display
    const dispRect: Rect = { x: barX, y: panelTop, w: barW, h: 46 };
    drawSketchBox(ctx, dispRect, {
      fill: '#F8FAFC',
      stroke: PALETTE.chargePurple,
      lineWidth: 2,
      radius: 8,
      shadowOffset: 1,
    });

    ctx.textAlign = 'left';
    ctx.fillStyle = quiz.numericText ? PALETTE.ink : '#94A3B8';
    ctx.font = `700 20px ${FONT_MONO}`;
    ctx.fillText(quiz.numericText || '输入数值...', dispRect.x + 12, dispRect.y + 29);

    ctx.textAlign = 'right';
    ctx.fillStyle = quiz.selectedUnit ? PALETTE.okGreen : PALETTE.hpRed;
    ctx.font = `700 15px ${FONT_MONO}`;
    ctx.fillText(
      quiz.selectedUnit ? `单位: ${quiz.selectedUnit}` : '← 请必选单位',
      dispRect.x + dispRect.w - 12,
      dispRect.y + 29,
    );

    // 4 Unit selector chips
    const unitTop = dispRect.y + dispRect.h + 10;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.inkSoft;
    ctx.font = `600 12px ${FONT_SANS}`;
    ctx.fillText('第 1 步：点选物理单位（单独判分）', barX, unitTop + 11);

    const chipY = unitTop + 18;
    const chipGap = 6;
    const chipW = (barW - chipGap * 3) / 4;
    for (let i = 0; i < 4; i++) {
      const u = q.unitChoices[i]!;
      const active = quiz.selectedUnit === u;
      const chipRect: Rect = { x: barX + i * (chipW + chipGap), y: chipY, w: chipW, h: 36 };
      drawButton(ctx, chipRect, u, active ? 'charge' : 'secondary', false, 13);
      addHit(chipRect, () => {
        quiz.selectedUnit = u;
      });
    }

    // 4x3 Numeric keypad + Submit
    const padTop = chipY + 46;
    const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '-', '0', '.', '清空', '⌫'];
    const cols = 3;
    const keyGap = 7;
    const keyW = (barW - keyGap * (cols - 1)) / cols;
    const keyH = 40;

    for (let idx = 0; idx < 12; idx++) {
      const r = Math.floor(idx / 3);
      const c = idx % 3;
      const k = keys[idx]!;
      const kr: Rect = {
        x: barX + c * (keyW + keyGap),
        y: padTop + r * (keyH + keyGap),
        w: keyW,
        h: keyH,
      };
      drawButton(ctx, kr, k, 'secondary', false, 16);
      addHit(kr, () => appendNumericKey(quiz, k));
    }

    // Bottom utility row: Clear, Backspace, Submit
    const botY = padTop + 4 * (keyH + keyGap);
    const clearRect: Rect = { x: barX, y: botY, w: keyW * 0.75, h: 44 };
    const backRect: Rect = {
      x: clearRect.x + clearRect.w + keyGap,
      y: botY,
      w: keyW * 0.75,
      h: 44,
    };
    const subX = backRect.x + backRect.w + keyGap;
    const submitRect: Rect = { x: subX, y: botY, w: barX + barW - subX, h: 44 };

    drawButton(ctx, clearRect, '清空', 'ghost', false, 13);
    addHit(clearRect, () => {
      quiz.numericText = '';
    });

    drawButton(ctx, backRect, '退格 ⌫', 'ghost', false, 13);
    addHit(backRect, () => {
      quiz.numericText = quiz.numericText.slice(0, -1);
    });

    const canSubmit =
      quiz.numericText.trim().length > 0 &&
      quiz.numericText !== '-' &&
      quiz.numericText !== '.' &&
      Boolean(quiz.selectedUnit);

    drawButton(ctx, submitRect, '提交数值+单位', 'primary', !canSubmit, 14);
    if (canSubmit) {
      addHit(submitRect, () => {
        quiz.onSubmit({
          kind: 'numeric',
          numericInput: quiz.numericText,
          selectedUnit: quiz.selectedUnit ?? '',
        });
      });
    }
  }
}

export function appendNumericKey(quiz: ActiveQuizUiState, key: string): void {
  if (key === '-') {
    if (quiz.numericText.startsWith('-')) {
      quiz.numericText = quiz.numericText.slice(1);
    } else {
      quiz.numericText = '-' + quiz.numericText;
    }
    return;
  }
  if (key === '.') {
    if (!quiz.numericText.includes('.')) {
      quiz.numericText = (quiz.numericText || '0') + '.';
    }
    return;
  }
  if (quiz.numericText.length < 10) {
    quiz.numericText += key;
  }
}

export function renderQuizFeedbackModal(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fb: QuizFeedbackUiState,
  addHit: (rect: Rect, fn: () => void) => void,
): void {
  ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
  ctx.fillRect(0, 0, w, h);

  const box: Rect = { x: 24, y: Math.round(h * 0.2), w: w - 48, h: Math.min(430, h - 180) };
  const ok = fb.result.correct;
  drawSketchBox(ctx, box, {
    fill: PALETTE.paperCard,
    stroke: ok ? PALETTE.okGreen : PALETTE.hpRed,
    lineWidth: 2.5,
    radius: 14,
    shadowOffset: 5,
    headerBandColor: ok ? '#DCFCE7' : '#FEE2E2',
    headerHeight: 48,
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = ok ? '#14532D' : '#991B1B';
  ctx.font = `700 17px ${FONT_SANS}`;
  ctx.fillText(ok ? `✓ ${fb.title}` : `✕ ${fb.title}`, box.x + 16, box.y + 30);

  ctx.fillStyle = PALETTE.ink;
  ctx.font = `700 13.5px ${FONT_SANS}`;
  ctx.fillText('标准答案：', box.x + 16, box.y + 74);
  ctx.font = `600 13.5px ${FONT_SANS}`;
  const ansH = drawWrappedText(
    ctx,
    fb.result.expectedSummary,
    box.x + 16,
    box.y + 96,
    box.w - 32,
    19,
    3,
  );

  ctx.fillStyle = PALETTE.inkSoft;
  ctx.font = `600 13px ${FONT_SANS}`;
  ctx.fillText(`${getUnitModeMeta(inferBaseUnitFromTopic(fb.topic)).code} · 物理解析`, box.x + 16, box.y + 106 + ansH);
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `400 13px ${FONT_SANS}`;
  drawWrappedText(
    ctx,
    fb.result.explanation,
    box.x + 16,
    box.y + 128 + ansH,
    box.w - 32,
    19,
    8,
  );

  const btn: Rect = { x: box.x + 20, y: box.y + box.h - 56, w: box.w - 40, h: 42 };
  drawButton(ctx, btn, ok ? '继续战斗 / 生效奖励' : '记入错题本并继续', ok ? 'success' : 'primary');
  addHit(btn, fb.onContinue);
}

export function renderDeckModal(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  modal: DeckModalState,
  catalog: GameCatalog,
  addHit: (rect: Rect, fn: () => void) => void,
): void {
  ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
  ctx.fillRect(0, 0, w, h);

  const box: Rect = { x: 14, y: 36, w: w - 28, h: h - 72 };
  drawSketchBox(ctx, box, {
    fill: PALETTE.paper,
    stroke: PALETTE.ink,
    lineWidth: 2.2,
    radius: 12,
    headerBandColor: '#E2E8F0',
    headerHeight: 46,
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `700 15px ${FONT_SANS}`;
  ctx.fillText(`${modal.title}（共 ${modal.cards.length} 张）`, box.x + 14, box.y + 29);

  if (modal.onClose) {
    const closeRect: Rect = { x: box.x + box.w - 74, y: box.y + 8, w: 62, h: 30 };
    drawButton(ctx, closeRect, '关闭', 'secondary', false, 12);
    addHit(closeRect, modal.onClose);
  }

  // Scroll buttons if long list
  const listArea: Rect = { x: box.x + 10, y: box.y + 54, w: box.w - 20, h: box.h - 102 };
  ctx.save();
  ctx.beginPath();
  ctx.rect(listArea.x, listArea.y, listArea.w, listArea.h);
  ctx.clip();

  const cols = 2;
  const gap = 8;
  const cardW = (listArea.w - gap) / cols;
  const cardH = 128;

  modal.cards.forEach((inst, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const rect: Rect = {
      x: listArea.x + c * (cardW + gap),
      y: listArea.y + r * (cardH + gap) - modal.scrollY,
      w: cardW,
      h: cardH,
    };
    if (rect.y + rect.h < listArea.y || rect.y > listArea.y + listArea.h) return;

    drawMiniCard(ctx, rect, inst, catalog, false);
    if (modal.onPickCard) {
      addHit(rect, () => modal.onPickCard?.(inst.uid));
    }
  });
  ctx.restore();

  // Pagination / Scroll controls at bottom
  const totalRows = Math.ceil(modal.cards.length / cols);
  const maxScroll = Math.max(0, totalRows * (cardH + gap) - listArea.h);
  const upRect: Rect = { x: box.x + 16, y: box.y + box.h - 40, w: 110, h: 32 };
  const dnRect: Rect = { x: box.x + box.w - 126, y: box.y + box.h - 40, w: 110, h: 32 };
  drawButton(ctx, upRect, '▲ 上一页', 'ghost', modal.scrollY <= 0, 12);
  drawButton(ctx, dnRect, '▼ 下一页', 'ghost', modal.scrollY >= maxScroll, 12);
  if (modal.scrollY > 0) {
    addHit(upRect, () => {
      modal.scrollY = Math.max(0, modal.scrollY - 240);
    });
  }
  if (modal.scrollY < maxScroll) {
    addHit(dnRect, () => {
      modal.scrollY = Math.min(maxScroll, modal.scrollY + 240);
    });
  }
}

export function drawMiniCard(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  inst: CardInstance,
  catalog: GameCatalog,
  selected: boolean,
  unplayable = false,
): void {
  const def = getCardDef(catalog, inst.defId);
  const stats = getCardStats(def, inst.upgraded);
  const cat = categoryColors(def.category);

  drawSketchBox(ctx, rect, {
    fill: unplayable ? '#E2E8F0' : PALETTE.paperCard,
    stroke: selected ? PALETTE.chargePurple : inst.upgraded ? PALETTE.okGreen : cat.accent,
    lineWidth: selected ? 2.8 : inst.upgraded ? 2.1 : 1.7,
    radius: 10,
    shadowOffset: selected ? 5 : 2,
    headerBandColor: cat.bg,
    headerHeight: 24,
  });

  ctx.save();
  roundRectPath(ctx, rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2, 9);
  ctx.clip();

  // Cost energy gem
  const gemGrad = ctx.createRadialGradient(
    rect.x + 12,
    rect.y + 10,
    2,
    rect.x + 14,
    rect.y + 12.5,
    10,
  );
  gemGrad.addColorStop(0, unplayable ? '#CBD5E1' : '#FFFFFF');
  gemGrad.addColorStop(0.35, unplayable ? '#94A3B8' : cat.accent);
  gemGrad.addColorStop(1, unplayable ? '#64748B' : '#0F172A');
  ctx.fillStyle = gemGrad;
  ctx.beginPath();
  ctx.arc(rect.x + 14, rect.y + 12.5, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#FEF08A';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 11.5px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText(String(stats.cost), rect.x + 14, rect.y + 16.5);

  // Charge tag
  if (def.canCharge) {
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(rect.x + rect.w - 38, rect.y + 4, 34, 15);
    ctx.strokeStyle = PALETTE.chargePurple;
    ctx.lineWidth = 1;
    ctx.strokeRect(rect.x + rect.w - 38, rect.y + 4, 34, 15);
    ctx.fillStyle = '#4C1D95';
    ctx.font = `800 9.5px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('⚡蓄力', rect.x + rect.w - 21, rect.y + 14.5);
  }

  // Title fitted cleanly before charge tag or right border
  ctx.textAlign = 'left';
  ctx.fillStyle = inst.upgraded ? PALETTE.okGreen : PALETTE.ink;
  ctx.font = `700 11px ${FONT_SANS}`;
  const title = `${def.name}${inst.upgraded ? '+' : ''}`;
  const maxTitleW = def.canCharge ? rect.w - 69 : rect.w - 32;
  ctx.fillText(fitSingleLineText(ctx, title, maxTitleW), rect.x + 26, rect.y + 16);

  // Illustrated Art Window (OpenGameArt CC0 32x32 artwork!)
  const wideLayout = rect.w >= 210;
  const spriteKey = getCardSprite(def.id);

  if (wideLayout) {
    // Wide reward/list card: left framed artwork medallion + right full text
    const artSize = Math.min(64, rect.h - 38);
    const artX = rect.x + 10;
    const artY = rect.y + 30;
    const artGrad = ctx.createLinearGradient(artX, artY, artX, artY + artSize);
    artGrad.addColorStop(0, '#1E293B');
    artGrad.addColorStop(1, '#334155');
    ctx.fillStyle = artGrad;
    roundRectPath(ctx, artX, artY, artSize, artSize, 8);
    ctx.fill();
    ctx.strokeStyle = cat.accent;
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, artX, artY, artSize, artSize, 8);
    ctx.stroke();

    const pad = 6;
    drawSprite(ctx, spriteKey, artX + pad, artY + pad, artSize - pad * 2, artSize - pad * 2);

    const textX = artX + artSize + 10;
    const textW = rect.x + rect.w - textX - 10;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `600 11.5px ${FONT_SANS}`;
    const used = drawWrappedText(ctx, stats.description, textX, rect.y + 42, textW, 15, 3);
    if (def.canCharge && stats.chargeHint) {
      ctx.fillStyle = PALETTE.chargePurple;
      ctx.font = `600 10.5px ${FONT_SANS}`;
      drawWrappedText(ctx, stats.chargeHint, textX, rect.y + 46 + used, textW, 14, 2);
    }
  } else {
    // Portrait hand / shop / deck card: centered framed CC0 art plate + crisp text below
    const artH = rect.h >= 122 ? 40 : 32;
    const artRect: Rect = { x: rect.x + 7, y: rect.y + 27, w: rect.w - 14, h: artH };
    const plateGrad = ctx.createLinearGradient(artRect.x, artRect.y, artRect.x + artRect.w, artRect.y + artRect.h);
    plateGrad.addColorStop(0, '#1E293B');
    plateGrad.addColorStop(0.5, '#334155');
    plateGrad.addColorStop(1, '#1E293B');
    ctx.fillStyle = plateGrad;
    roundRectPath(ctx, artRect.x, artRect.y, artRect.w, artRect.h, 6);
    ctx.fill();

    // Subtle elemental radial aura behind sprite
    const aura = ctx.createRadialGradient(
      artRect.x + artRect.w / 2,
      artRect.y + artRect.h / 2,
      2,
      artRect.x + artRect.w / 2,
      artRect.y + artRect.h / 2,
      artH * 0.72,
    );
    aura.addColorStop(0, cat.bg);
    aura.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(artRect.x, artRect.y, artRect.w, artRect.h);

    const iconSize = artH - 4;
    drawSprite(
      ctx,
      spriteKey,
      Math.round(artRect.x + (artRect.w - iconSize) / 2),
      Math.round(artRect.y + 2),
      iconSize,
      iconSize,
    );

    ctx.strokeStyle = cat.accent;
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, artRect.x, artRect.y, artRect.w, artRect.h, 6);
    ctx.stroke();

    // Text below art plate
    const textTop = artRect.y + artRect.h + 13;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.font = `500 10px ${FONT_SANS}`;
    const maxDescLines = def.canCharge ? 2 : 4;
    const used = drawWrappedText(ctx, stats.description, rect.x + 7, textTop, rect.w - 14, 12.8, maxDescLines);

    if (def.canCharge && stats.chargeHint && rect.h >= 110) {
      ctx.fillStyle = PALETTE.chargePurple;
      ctx.font = `600 9.4px ${FONT_SANS}`;
      const remainLines = Math.max(1, Math.floor((rect.y + rect.h - 4 - (textTop + used)) / 11.8));
      drawWrappedText(
        ctx,
        stats.chargeHint,
        rect.x + 7,
        textTop + used + 2,
        rect.w - 14,
        11.8,
        Math.min(2, remainLines),
      );
    }
  }
  ctx.restore();
}
