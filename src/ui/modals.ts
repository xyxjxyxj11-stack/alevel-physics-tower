import { ROLES } from '../core/team.js';
import { courseInfo } from '../core/courses.js';
import type { FusionState } from '../core/fusion.js';
import { FUSION_WINDOW_MS } from '../core/fusion.js';
import { drawFusionPreview } from './fusion-robot.js';
import {
  getUnitModeMeta,
  inferBaseUnitFromTopic,
  TOPIC_LABELS,
  type Question,
  type QuizSubmission,
  type QuizValidationResult,
} from '../core/types.js';
import { wrapTextLines, FONT_SANS } from './theme.js';
import { C, Paint, type Tap } from './paint.js';

export interface ActiveQuizUiState {
  title: string;
  subtitle: string;
  question: Question;
  totalSec: number;
  remainingSec: number;
  numericText: string;
  selectedUnit: string | null;
  onSubmit: (sub: QuizSubmission) => void;
  relay?: Tap;
  targets?: () => { label: string; go?: Tap }[];
  watched?: boolean;
  fusion?: FusionState;
  choice?: number;
  mySeat?: number;
  onPick?: (index: number) => void;
  choices?: () => (number | null)[];
  english?: boolean;
  onLanguage?: (english: boolean) => void;
}
export interface QuizFeedbackUiState {
  title: string;
  question: Question;
  result: QuizValidationResult;
  onContinue?: Tap;
  submitted?: string;
  fusion?: FusionState;
}
// The first actual submission starts the common window. A, B, C and D
// only select a candidate during a trial, for touch and keyboard alike.
export function chooseOption(q: ActiveQuizUiState, index: number) {
  if (q.watched || q.question.kind !== 'mcq' || !Number.isInteger(index) || index < 0 || index > 3)
    return;
  if (q.fusion) {
    if (
      q.fusion.phase !== 'trial' ||
      q.fusion.locked[q.mySeat ?? 0] ||
      q.remainingSec <= 0 ||
      q.choice === index
    )
      return;
    q.choice = index;
    q.onPick?.(index);
  } else q.onSubmit({ kind: 'mcq', selectedIndex: index });
}
export function submitFusion(q: ActiveQuizUiState) {
  if (
    !q.watched &&
    q.fusion?.phase === 'trial' &&
    !q.fusion.locked[q.mySeat ?? 0] &&
    q.choice !== undefined &&
    q.remainingSec > 0
  ) {
    q.watched = true;
    q.onSubmit({ kind: 'mcq', selectedIndex: q.choice });
  }
}
export function appendNumericKey(quiz: ActiveQuizUiState, key: string) {
  if (key === '⌫' || key === 'Backspace') quiz.numericText = quiz.numericText.slice(0, -1);
  else if (key === '清空' || key === 'Delete') quiz.numericText = '';
  else if (key === '-') {
    if (quiz.numericText.includes('e'))
      quiz.numericText = quiz.numericText.replace(/e(-?)/, (_, s) => (s ? 'e' : 'e-'));
    else
      quiz.numericText = quiz.numericText.startsWith('-')
        ? quiz.numericText.slice(1)
        : '-' + quiz.numericText;
  } else if (key === '.' && !quiz.numericText.includes('.') && !quiz.numericText.includes('e'))
    quiz.numericText = (quiz.numericText || '0') + '.';
  else if (key.toLowerCase() === 'e' && /^-?\d+(?:\.\d+)?$/.test(quiz.numericText))
    quiz.numericText += 'e';
  else if (/^\d$/.test(key) && quiz.numericText.length < 16) quiz.numericText += key;
}
export function submitNumber(q: ActiveQuizUiState) {
  if (
    !q.watched &&
    q.selectedUnit &&
    q.numericText.trim() &&
    Number.isFinite(Number(q.numericText))
  )
    q.onSubmit({ kind: 'numeric', numericInput: q.numericText, selectedUnit: q.selectedUnit });
}
function quizBase(p: Paint, q: Question, title: string, subtitle: string, fusion?: FusionState) {
  const top = Math.max(14, p.top);
  p.c.fillStyle = '#010815da';
  p.c.fillRect(0, 0, 430, p.h);
  p.rect(10, top, 410, p.h - top - 13, C.bg, fusion ? C.gold : '#547596', 18);
  if (fusion) {
    drawFusionPreview(p, 51, top + 35, 51);
    p.label(title, 84, top + 24, 18, C.gold, 800, 'left', 230);
    p.label(subtitle, 84, top + 50, 13.7, C.ink, 600, 'left', 319);
  } else {
    p.label(title, 27, top + 30, 19, C.ink, 700, 'left', 287);
    if (subtitle) p.label(subtitle, 27, top + 57, 13, C.soft, 500, 'left', 370);
  }
  const contentTop = subtitle || fusion ? top : top - 24;
  const code = q.course
    ? (courseInfo.get(q.course)?.label ?? q.course)
    : getUnitModeMeta(inferBaseUnitFromTopic(q.topic)).code;
  p.tag(code, 26, contentTop + 83, 70);
  p.label(
    q.concept ?? TOPIC_LABELS[q.topic],
    106,
    contentTop + 96,
    13.5,
    C.soft,
    600,
    'left',
    q.english ? 150 : 221,
  );
  p.label(
    '★'.repeat(q.difficulty) + '☆'.repeat(3 - q.difficulty),
    400,
    contentTop + 96,
    14,
    C.gold,
    700,
    'right',
    62,
  );
  return { top, contentTop };
}
// A closed padlock means the player has submitted. Correctness is strictly
// hidden until the host resolves the whole question.
function partyChoices(
  p: Paint,
  y: number,
  f: FusionState,
  selected: (number | null)[],
  me?: number,
) {
  const tints = [C.gold, C.blue, C.teal, '#ff9ac9'];
  const reveal = f.phase !== 'trial';
  for (let i = 0; i < 4; i++) {
    const x = 24 + i * 97,
      locked = f.locked[i],
      val = locked ? f.picks[i] : selected[i];
    const tint = reveal ? (f.answers[i] ? C.teal : C.red) : tints[i]!;
    const letter = val == null ? '–' : 'ABCD'[val]!;
    p.rect(
      x,
      y,
      91,
      38,
      i === me ? '#203957' : C.panel,
      i === me ? tint : C.line,
      9,
      i === me ? 1.7 : 1,
    );
    p.label(ROLES[i]!, x + 9, y + 19, 14, tint, 700, 'left', 32);
    p.label(letter, x + 55, y + 19, 18, val == null ? C.muted : C.ink, 800, 'center', 19, true);
    if (reveal) {
      p.label(f.answers[i] ? '✓' : '×', x + 75, y + 19, 16, tint, 800, 'center', 16);
    } else if (locked) {
      p.rect(x + 71, y + 12, 8, 10, C.panel, tint, 4, 1.5);
      p.rect(x + 69, y + 17, 12, 10, tint, '', 2);
    } else p.dot(x + 75, y + 19, 3, val == null ? C.line : tint);
  }
}
export function renderQuiz(p: Paint, s: ActiveQuizUiState) {
  const q = s.question;
  const fusion = s.fusion;
  const submitted = fusion?.locked.filter(Boolean).length ?? 0;
  const myLock = !!fusion?.locked[s.mySeat ?? 0];
  const sync = !!fusion && submitted > 0;
  const subtitle = !fusion
    ? s.subtitle
    : sync
      ? '同步倒计时 · 全员答对，攻击升至 ×12' + (myLock ? ' · 已锁定' : '')
      : '已合体 ×6 · 首人交卷后 ' + FUSION_WINDOW_MS / 1000 + ' 秒内全员答对升至 ×12';
  const { top: titleTop, contentTop: top } = quizBase(p, q, s.title, subtitle, fusion);
  if (q.english && (!s.watched || fusion))
    p.button(
      s.english ? '中文' : 'EN',
      268,
      top + 81,
      61,
      31,
      () => {
        s.english = !s.english;
        s.onLanguage?.(s.english);
      },
      'plain',
      13,
    );
  const prompt = s.english && q.english ? q.english : q.prompt;
  const urgent = s.remainingSec < 6;
  p.label(
    Math.ceil(s.remainingSec) + ' s',
    398,
    titleTop + 30,
    20,
    urgent ? C.red : C.teal,
    800,
    'right',
    83,
    true,
  );
  p.bar(
    27,
    top + 70,
    376,
    5,
    s.remainingSec,
    sync ? FUSION_WINDOW_MS / 1000 : s.totalSec,
    urgent ? C.red : C.teal,
  );
  const end = p.h - (fusion ? 135 : s.relay || s.targets || s.watched ? 84 : 35);
  const numeric = q.kind === 'numeric';
  const bodyH = end - top - 123;
  const promptH = numeric
    ? Math.min(bodyH - 326, Math.max(116, bodyH * 0.29))
    : Math.min(213, bodyH * 0.34);
  p.rect(24, top + 120, 382, promptH, C.paper, '', 12);
  let size = 17;
  const measure = (sz: number) => {
    p.c.font = '600 ' + sz + 'px ' + FONT_SANS;
    return wrapTextLines(p.c, prompt, 354).length;
  };
  while (size > 12 && measure(size) * (size + 5) > promptH - 17) size -= 0.5;
  p.para(
    prompt,
    38,
    top + 120 + Math.max(17, (promptH - measure(size) * (size + 5)) / 2 + size * 0.67),
    354,
    size,
    C.dark,
    size + 5,
    8,
    600,
  );
  const y = top + promptH + 134,
    space = end - y;
  if (q.kind === 'mcq') {
    const h = (space - 27) / 4;
    for (let i = 0; i < 4; i++) {
      const Y = y + i * (h + 9);
      const picked = !!fusion && s.choice === i;
      p.rect(
        24,
        Y,
        382,
        h,
        picked ? '#254449' : C.panel,
        picked ? C.gold : C.line,
        12,
        picked ? 2 : 1,
      );
      p.dot(50, Y + h / 2, 15, picked ? C.gold : C.raised, picked ? C.gold : '#3e6290');
      p.label('ABCD'[i]!, 50, Y + h / 2, 15, picked ? C.dark : C.teal, 800, 'center', 20, true);
      const opt = q.options[i]!;
      let sz = 16;
      const count = () => {
        p.c.font = '500 ' + sz + 'px ' + FONT_SANS;
        return wrapTextLines(p.c, opt, 313).length;
      };
      while (sz > 12 && count() * (sz + 4) > h - 8) sz -= 0.5;
      p.para(opt, 76, Y + h / 2 - ((count() - 1) * (sz + 4)) / 2, 313, sz, C.ink, sz + 4, 4);
      if (!s.watched && !myLock)
        p.zone('选项 ' + 'ABCD'[i], 24, Y, 382, h, () => chooseOption(s, i));
    }
  } else {
    const rowH = Math.min(64, (space - 5 * 7) / 6);
    p.rect(24, y, 382, rowH, C.deep, C.line, 11);
    p.label(
      s.numericText || '输入数值',
      37,
      y + rowH / 2,
      18,
      s.numericText ? C.ink : C.muted,
      600,
      'left',
      230,
      true,
    );
    p.label(s.selectedUnit || '选择单位 ↓', 391, y + rowH / 2, 14, C.teal, 600, 'right', 145);
    q.unitChoices.forEach((unit, i) =>
      p.button(
        unit,
        24 + i * 97,
        y + rowH + 7,
        91,
        rowH,
        s.watched
          ? undefined
          : () => {
              s.selectedUnit = unit;
            },
        s.selectedUnit === unit ? C.teal : 'plain',
        15,
      ),
    );
    const keys = [
      '7',
      '8',
      '9',
      '⌫',
      '4',
      '5',
      '6',
      '清空',
      '1',
      '2',
      '3',
      '±',
      '0',
      '.',
      '×10ⁿ',
      '确定',
    ];
    keys.forEach((k, i) => {
      const r = 2 + Math.floor(i / 4),
        j = i % 4;
      const submit = i === 15;
      const ok =
        !s.watched &&
        (!submit ||
          (!!s.selectedUnit && !!s.numericText && Number.isFinite(Number(s.numericText))));
      p.button(
        k,
        24 + j * 97,
        y + r * (rowH + 7),
        91,
        rowH,
        ok
          ? () =>
              submit
                ? submitNumber(s)
                : appendNumericKey(s, k === '±' ? '-' : k === '×10ⁿ' ? 'e' : k)
          : undefined,
        submit ? C.gold : j === 3 ? 'plain' : 'dark',
        submit || k.length > 1 ? 15 : 19,
      );
    });
  }
  if (fusion) {
    const y = p.h - 77;
    const choices = s.choices?.() ?? fusion.picks.slice();
    if (!myLock && s.choice !== undefined) choices[s.mySeat ?? 0] = s.choice;
    partyChoices(p, y - 48, fusion, choices, s.mySeat);
    p.label('已提交  ' + submitted + ' / 4', 28, y + 24, 16, C.ink, 700, 'left', 119);
    const selected = s.choice !== undefined;
    const label = myLock
      ? '已锁定 · 等待队友'
      : s.watched
        ? '提交中…'
        : selected
          ? '同步提交 · ' + 'ABCD'[s.choice!]!
          : '先选一个答案';
    p.button(
      label,
      151,
      y,
      255,
      48,
      selected && !myLock && !s.watched && s.remainingSec > 0 ? () => submitFusion(s) : undefined,
      sync ? C.gold : C.teal,
      16,
    );
  } else if (s.targets && !s.watched) {
    const targets = s.targets();
    const w = 390 / targets.length;
    targets.forEach((t, i) =>
      p.button(t.label, 24 + w * i, p.h - 70, w - 8, 41, t.go, C.violet, 14),
    );
  } else if (s.relay || s.watched)
    p.button(s.watched ? '队友作答中' : '交给队友', 24, p.h - 70, 382, 41, s.relay, C.violet, 14);
}

export function renderFeedback(p: Paint, fb: QuizFeedbackUiState) {
  const q = fb.question;
  const col = fb.result.correct ? C.teal : C.red;
  const f = fb.fusion;
  const title = !f ? fb.title : f.multiplier === 12 ? '四人同步成功 · ×12' : '已合体 · ×6';
  const detail = !f ? '' : '  ·  每人下一张攻击牌生效';
  const { top: titleTop, contentTop: top } = quizBase(
    p,
    q,
    title,
    (fb.submitted ? '你的答案　' + fb.submitted : '') + detail,
    f,
  );
  p.tag(fb.result.correct ? '正确' : '待复习', 327, titleTop + 16, 73, col, 28);
  const promptLines = p.para(q.prompt, 29, top + 132, 371, 15.5, C.ink, 22, 5, 600);
  const y = top + 144 + promptLines;
  p.rect(24, y, 382, 94, C.panel, C.line);
  p.label('正确答案', 38, y + 21, 13, C.teal, 700);
  p.para(fb.result.expectedSummary, 38, y + 48, 350, 16, C.ink, 21, 2, 700);
  const gap = p.h - y - (f ? 243 : 195);
  if (f) partyChoices(p, p.h - 121, f, f.picks);
  p.rect(24, y + 108, 382, gap, C.paper);
  p.label(q.course ? '答案解析' : '物理解析', 39, y + 134, 15, '#175672', 800);
  const explanation = fb.result.explanation.replace(/^超时未作答。正确答案：.*?。/, '');
  let sz = 16;
  const measure = () => {
    p.c.font = '500 ' + sz + 'px ' + FONT_SANS;
    return wrapTextLines(p.c, explanation, 350).length;
  };
  while (sz > 12 && measure() * (sz + 6) > gap - 52) sz -= 0.5;
  p.para(
    explanation,
    39,
    y + 163,
    350,
    sz,
    C.dark,
    sz + 6,
    Math.max(2, Math.floor((gap - 48) / (sz + 6))),
  );
  p.button(
    fb.onContinue ? '继续' : '等待队友确认',
    24,
    p.h - 73,
    382,
    46,
    fb.onContinue,
    fb.result.correct ? C.teal : C.gold,
    16,
  );
}
