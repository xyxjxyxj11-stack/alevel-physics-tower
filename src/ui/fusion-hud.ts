import { FUSION_ENCOUNTERS, FUSION_STREAK, type FusionState } from '../core/fusion.js';
import { ROLES, type TeamSession } from '../core/team.js';
import { FUSION_WEAPONS } from './fusion-names.js';
import { C, type Paint } from './paint.js';

// Fresh rooms and spent strikes leave the usual battle HUD untouched.
export function visibleFusion(t?: TeamSession | null) {
  const f = t?.fusion;
  if (!t?.live || t.players.length !== 4 || !f || f.phase === 'spent') return;
  if (f.phase === 'building' && !f.streaks.some(Boolean)) return;
  return f;
}

export function fusionReadout(f: FusionState, seat: number, remainingMs?: number) {
  if (f.phase === 'building') {
    // Let the five marks on each nameplate be the first clue.
    if (!f.streaks.some((n) => n >= FUSION_STREAK)) return;
    const lit = f.streaks.filter((n, i) => n >= FUSION_STREAK && f.roundCorrect[i]).length;
    const status = '本轮亮星 ' + lit + '/4';
    return {
      title: '近' + FUSION_ENCOUNTERS + '战 · ' + FUSION_STREAK + '连对',
      status,
      compact: status,
      hint:
        f.streaks[seat]! >= FUSION_STREAK && !f.roundCorrect[seat]
          ? '本轮独立答对 1 道新题即可亮星'
          : undefined,
      tone: C.teal,
    };
  }
  if (f.phase === 'armed')
    return { title: '四星点亮', status: '等待合体', compact: '四星点亮 · 待合体', tone: C.gold };
  if (f.phase === 'trial') {
    // The four answers remain sealed until everyone has locked in.
    const done = f.locked.filter(Boolean).length;
    const clock =
      remainingMs === undefined ? '' : ' · ' + Math.max(0, Math.ceil(remainingMs / 1000)) + ' 秒';
    return {
      title: '合体试炼',
      status: '已交 ' + done + '/4' + clock,
      compact: '试炼 ' + done + '/4' + clock,
      tone: C.gold,
    };
  }
  if (f.phase === 'active') {
    const left = f.used.filter((used) => !used).length;
    const title = '合体 ×' + f.multiplier;
    return {
      title,
      status: (f.used[seat] ? '我已用' : '我可用') + ' · 剩 ' + left + ' 人',
      compact: title + ' · 剩 ' + left + ' 人',
      weapon: f.used[seat] ? undefined : FUSION_WEAPONS[seat],
      hint: f.used[seat] ? undefined : '下一张攻击牌伤害 ×' + f.multiplier,
      tone: f.multiplier === 12 ? C.gold : C.teal,
    };
  }
}

// Two targets leave 32 × 31 per seat instead of 55 × 22. In that case
// the arena draws the role on the first line and status goes below it.
export function drawFusionSeat(
  p: Paint,
  f: FusionState,
  i: number,
  x: number,
  y: number,
  text: string,
  ink: string,
  stacked = false,
) {
  const cy = y + (stacked ? 22 : 11);
  if (f.phase === 'trial') {
    // The trial locks everyone's turn, including people already done.
    const done = f.locked[i];
    p.label(
      (stacked ? '' : ROLES[i] + ' ') + (done ? '已交' : '待交'),
      x + (stacked ? 16 : 27.5),
      cy,
      12,
      done ? C.teal : C.gold,
      700,
      'center',
      stacked ? 28 : 48,
    );
    return;
  }
  if (f.phase === 'building' && f.streaks[i]! < FUSION_STREAK) {
    if (stacked) p.label(text, x + 8, cy, 12, ink, 700, 'center', 12);
    else p.label(text, x + 27.5, y + 9, 12, ink, 700, 'center', 50);
    for (let j = 0; j < FUSION_STREAK; j++) {
      const color = j < f.streaks[i]! ? C.teal : C.line;
      if (stacked) p.rect(x + 15 + j * 3, cy - 3, 2, 6, color, '', 1);
      else p.rect(x + 6 + j * 9, y + 17, 7, 2.5, color, '', 1.2);
    }
    return;
  }
  p.label(text, x + (stacked ? 9 : 21), cy, 12, ink, 700, 'center', stacked ? 13 : 36);
  const cx = x + (stacked ? 23 : 46);
  if (f.phase === 'active' && f.used[i]) {
    p.dot(cx, cy, 3.8, C.deep, C.muted);
    p.line(cx - 3.5, cy + 3.5, cx + 3.5, cy - 3.5, C.muted, 1.4);
  } else {
    const tone = f.phase === 'active' && f.multiplier === 6 ? C.teal : C.gold;
    const c = p.c;
    const hollow = f.phase === 'building' && !f.roundCorrect[i];
    if (!hollow) p.dot(cx, cy, 7, tone + '22');
    c.beginPath();
    c.moveTo(cx, cy - 7);
    for (const side of [1, -1]) {
      c.lineTo(cx + side * 1.7, cy - side * 2);
      c.lineTo(cx + side * 5.5, cy);
      c.lineTo(cx + side * 1.7, cy + side * 2);
      c.lineTo(cx, cy + side * 7);
    }
    if (hollow) {
      c.closePath();
      c.strokeStyle = tone;
      c.lineWidth = 1.2;
      c.stroke();
    } else {
      c.fillStyle = tone;
      c.fill();
    }
  }
}
