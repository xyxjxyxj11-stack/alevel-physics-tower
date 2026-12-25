import { SUBJECTS, COURSE_IDS, canonicalStudy, courseInfo, studyLabel } from '../core/courses.js';
import { C, Paint, type Tap } from './paint.js';

type Subject = (typeof SUBJECTS)[number];
export type CourseChoice = { tab: Subject; selected: string[] };
function symbol(p: Paint, id: string, cx: number, cy: number, color: string) {
  const c = p.c;
  c.save();
  c.translate(cx, cy);
  c.strokeStyle = color;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.lineWidth = 1.7;
  const path = (...pairs: number[]) => {
    c.beginPath();
    c.moveTo(pairs[0]!, pairs[1]!);
    for (let i = 2; i < pairs.length; i += 2) c.lineTo(pairs[i]!, pairs[i + 1]!);
    c.stroke();
  };
  switch (id) {
    case 'fm':
      p.label('Σ', -2, 0, 23, color, 800, 'center', 20);
      path(7, -3, 11, -3);
      path(9, -5, 9, -1);
      break;
    case 'physics':
      for (let k = 0; k < 3; k++) {
        c.beginPath();
        c.ellipse(0, 0, 11, 4, (k * Math.PI) / 3, 0, Math.PI * 2);
        c.stroke();
      }
      p.dot(0, 0, 1.8, color);
      break;
    case 'math':
      path(-10, 2, -7, 1, -3, 8, 2, -8, 10, -8);
      path(4, -1, 10, 6);
      path(4, 6, 10, -1);
      break;
    case 'chem':
      path(-5, -10, 5, -10);
      path(-3, -10, -3, -2, -10, 8, 10, 8, 3, -2, 3, -10);
      path(-5, 2, 5, 2);
      p.dot(1, 5, 1.1, color);
      break;
    case 'bio':
      c.beginPath();
      c.moveTo(-8, -10);
      c.bezierCurveTo(-8, 0, 8, 0, 8, 10);
      c.moveTo(8, -10);
      c.bezierCurveTo(8, 0, -8, 0, -8, 10);
      c.stroke();
      for (const i of [-8, -5, 5, 8]) path(-Math.abs(i) * 0.8, i, Math.abs(i) * 0.8, i);
      break;
    case 'econ':
      path(-9, 1, -4, -4, 1, 0, 10, -9);
      path(5, -9, 10, -9, 10, -4);
      for (let i = 0; i < 4; i++) {
        const x = -9 + 6 * i;
        path(x, 9, x, 6 - 2 * i);
      }
      break;
    case 'acc':
      path(-9, -9, 9, -9, 9, 9, -9, 9, -9, -9);
      path(-9, -3, 9, -3);
      path(-4, -3, -4, 9);
      path(0, 1, 5, 1);
      path(0, 5, 5, 5);
  }
  c.restore();
}
export function subjectShelf(
  p: Paint,
  y: number,
  selected: string[],
  open: (tab?: Subject) => void,
) {
  p.label(studyLabel(selected, true), 18, y - 18, 17, C.ink, 750, 'left', 250);
  p.button('选单元 / 混选  ›', 272, y - 36, 141, 34, () => open(), 'plain', 13);
  const order = ['math', 'fm', 'physics', 'chem', 'bio', 'econ', 'acc'];
  order.forEach((id, i) => {
    const s = SUBJECTS.find((v) => v.id === id)!;
    const tight = i > 2,
      step = tight ? 101 : 134,
      width = step - 7;
    const x = 17 + step * (tight ? i - 3 : i),
      top = y + 5 + (tight ? 46 : 0);
    const picked = s.units.filter((u) => selected.includes(u.id)),
      active = picked.length > 0,
      ink = active ? s.color : C.soft;
    p.rect(
      x,
      top,
      width,
      40,
      active ? '#203653' : '#101f38',
      active ? s.color : '#2c4362',
      10,
      active ? 1.6 : 1,
    );
    symbol(p, s.id, x + (tight ? 17 : 20), top + 20, s.color);
    p.label(
      s.name,
      x + (tight ? 33 : 36),
      top + 20,
      id === 'fm' ? 14 : 15,
      active ? C.ink : ink,
      700,
    );
    const suffix = !active ? '›' : picked.length === 1 ? picked[0]!.code : '×' + picked.length;
    p.label(
      suffix,
      x + width - (tight || id === 'fm' ? 6 : 11),
      top + 20,
      active ? (id === 'fm' || tight ? 11.5 : 13) : 17,
      ink,
      700,
      'right',
      id === 'fm' ? 25 : tight ? 21 : 34,
    );
    p.zone('选科 ' + s.name, x, top, width, 40, () => open(s));
  });
}
export function pickerState(ids: string[], tab?: Subject): CourseChoice {
  const start =
    tab ?? SUBJECTS.find((s) => s.id === courseInfo.get(ids[0]!)?.subject) ?? SUBJECTS[0]!;
  return {
    tab: start,
    selected: !tab || tab.units.some((u) => ids.includes(u.id)) ? [...ids] : [],
  };
}
export function subjectPicker(
  p: Paint,
  state: CourseChoice,
  close: Tap,
  confirm: (ids: string[]) => void,
) {
  const top = p.top + 3,
    s = state.tab,
    chosen = state.selected,
    tint = s.color;
  p.c.fillStyle = C.bg;
  p.c.fillRect(0, 0, 430, p.h);
  p.button('‹ 返回', 16, top, 75, 40, close, 'dark', 14);
  p.label('选择单元', 109, top + 20, 21, C.ink, 800);
  p.button(
    '清空',
    344,
    top,
    70,
    40,
    () => {
      state.selected = [];
    },
    'dark',
    14,
  );
  SUBJECTS.forEach((sub, i) => {
    const x = 16 + i * 57;
    p.button(
      sub.id === 'fm' ? '进阶' : sub.name,
      x,
      top + 58,
      54,
      42,
      () => {
        state.tab = sub;
      },
      s.id === sub.id ? tint : 'dark',
      14,
    );
    if (chosen.some((id) => courseInfo.get(id)?.subject === sub.id))
      p.dot(x + 46, top + 7 + 58, 2.5, s.id === sub.id ? C.dark : sub.color);
  });
  const apply = (set: string[]) => {
    state.selected = [
      ...new Set([...chosen.filter((id) => courseInfo.get(id)?.subject !== s.id), ...set]),
    ];
  };
  (s.id === 'fm' ? ['进阶纯数', '应用', '本学科', '全科'] : ['AS', 'A2', '本学科', '全科']).forEach(
    (label, i) => {
      p.button(
        label,
        16 + i * 101,
        top + 114,
        95,
        36,
        () =>
          i === 3
            ? (state.selected = [...COURSE_IDS])
            : apply(
                s.units
                  .filter(
                    (u) =>
                      i === 2 ||
                      (s.id === 'fm' ? u.code.startsWith('FP') === (i === 0) : u.stage === label),
                  )
                  .map((u) => u.id),
              ),
        'plain',
        14,
      );
    },
  );
  const footer = p.h - 145,
    first = top + 170;
  const step = Math.min(89, (footer - first - 8) / Math.ceil(s.units.length / 2)),
    height = step - 8;
  s.units.forEach((u, i) => {
    const x = 16 + (i % 2) * 203,
      y = first + Math.floor(i / 2) * step,
      yes = chosen.includes(u.id);
    p.rect(x, y, 195, height, yes ? '#213958' : C.panel, yes ? tint : C.line, 12, yes ? 1.8 : 1);
    p.label(u.code, x + 14, y + height * 0.32, 18, tint, 800, 'left', 46, true);
    p.label(u.stage, x + 59, y + height * 0.32, 11, C.soft, 650, 'left', 33, true);
    p.dot(x + 173, y + height * 0.32, 9, yes ? tint : C.deep, yes ? tint : C.muted, 1.2);
    if (yes) p.label('✓', x + 173, y + height * 0.32, 12, C.dark, 900, 'center', 14);
    p.label(u.name, x + 14, y + height * 0.72, 13.5, C.ink, 600, 'left', 170);
    p.zone('单元 ' + u.id, x, y, 195, height, () => {
      state.selected = yes ? chosen.filter((q) => q !== u.id) : [...chosen, u.id];
    });
  });
  if (s.id === 'fm') {
    const y = first + 2 * step;
    p.rect(219, y, 195, height, '#12233f', C.line, 12);
    p.label('数学选修　›', 232, y + height * 0.32, 15, C.blue, 700);
    p.label('M1 · M2 · S1 · S2 · D1', 232, y + height * 0.72, 12.5, C.soft, 500);
    p.zone('数学选修', 219, y, 195, height, () => {
      state.tab = SUBJECTS[0]!;
    });
  }
  p.line(17, footer, 413, footer, C.line);
  const sorted = chosen.length ? canonicalStudy(chosen) : [];
  p.center(
    chosen.length ? studyLabel(sorted) : '点选单元，可切换学科继续选',
    footer + 24,
    15,
    C.ink,
    650,
  );
  p.center(
    ['', '三关专练', '前两关分练 · 第三关混合', '每关一个单元'][chosen.length] ?? '三关混合练习',
    footer + 47,
    13,
    C.soft,
  );
  p.button(
    '确认选科' + (chosen.length ? '　·　' + chosen.length + ' 个单元' : ''),
    16,
    p.h - 72,
    398,
    52,
    chosen.length ? () => confirm(sorted) : undefined,
    C.gold,
    17,
  );
}

export function missionBanner(p: Paint, course: string, top: number, h: number) {
  const m = courseInfo.get(course)!,
    s = SUBJECTS.find((item) => item.id === m.subject)!;
  const c = p.c,
    ink = s.color;
  p.rect(18, top, 394, h, C.panel, ink + '88', 15);
  c.save();
  c.beginPath();
  c.rect(23, top + 5, 384, h - 10);
  c.clip();
  const mid = top + h / 2;
  for (let i = 0; i < 5; i++) {
    c.beginPath();
    c.ellipse(334, mid, 40 + i * 16, 24 + i * 10, -0.48, 0, Math.PI * 2);
    c.strokeStyle = ink + (i === 1 ? '80' : '30');
    c.lineWidth = 1.3;
    c.stroke();
  }
  p.dot(334, mid, 41, C.deep, ink, 2);
  p.dot(301, mid + 38, 4, ink);
  p.dot(393, mid - 39, 3, C.gold);
  c.translate(334, mid);
  c.scale(2.3, 2.3);
  symbol(p, m.subject, 0, 0, ink);
  c.restore();
  p.label('IAL   /   ' + m.stage, 40, mid - 35, 12, ink, 700, 'left', 205, true);
  p.label(s.name + ' ' + m.code, 38, mid, 27, C.paper, 800, 'left', 208);
  p.label(m.name, 40, mid + 34, 15, C.soft, 600, 'left', 216);
}
