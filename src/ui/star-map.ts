import { drawSprite } from '../assets/cc0-atlas.js';
import { getCatalogForUnit } from '../core/catalog.js';
import { enemyHealth, RULES, unopposed } from '../core/difficulty.js';
import {
  expectedBoss,
  guards,
  layerAt,
  layerUnit,
  shownLayer,
  STOPS,
  ZONES,
  type Warden,
} from '../core/expedition.js';
import { getAvailableNextNodes, rewardRelic } from '../core/run-engine.js';
import type { RunState, MapNode, MapNodeType, RelicDef } from '../core/types.js';
import { C, Paint, accent, unitIndex, type Tap } from './paint.js';
import { relicIllustration } from './instruments.js';
import { MAP_NODE_SPRITES } from './sprite-map.js';
import { wardenArt } from './wardens.js';

type Options = {
  enter: (n: MapNode) => void;
  book: Tap;
  relics: Tap;
  share: Tap;
};
const kinds: Record<MapNodeType, string> = {
  battle: '遭遇',
  event: '实验',
  shop: '商店',
  boss: '首领',
  rest: '营地',
  elite: '精英',
};
const tone: Record<MapNodeType, string> = {
  battle: C.blue,
  event: C.violet,
  shop: C.gold,
  boss: C.gold,
  rest: C.teal,
  elite: C.red,
};
const boons = ['动量 +2', '能量 +1', '护盾 +8'];

export function portrait(p: Paint, b: Warden, region: number, x: number, y: number, size: number) {
  const c = p.c;
  c.save();
  c.translate(x, y);
  wardenArt(p, b, region, size);
  c.restore();
}
export function routeMap(p: Paint, r: RunState, o: Options) {
  const i = shownLayer(r),
    unit = layerUnit(r.unitId, i),
    region = unitIndex(unit),
    boss = expectedBoss(r)!;
  const ink = accent[region]!,
    y = p.top + 54,
    header = y + 43;
  const path = r.mapNodes.filter((n) => layerAt(n.floor) === i);
  const final = path.find((n) => n.type === 'boss')!;
  const next = getAvailableNextNodes(r);
  const open = next.includes(final),
    cat = getCatalogForUnit(r.unitId);
  const start = r.floor === i * STOPS;
  const level = unit + '  ·  第 ' + ((i % 3) + 1) + ' 层';
  const title = ZONES[unit][i % 3]!;
  p.label(title, 16, y + 16, 23, C.ink, 800, 'left', 159);
  p.label(
    (r.isDailyChallenge ? '每日' : RULES[r.rank].name) +
      '  ·  ' +
      (i + 1) +
      ' / ' +
      r.itinerary!.length +
      ' 层',
    171,
    y + 17,
    13.5,
    ink,
    700,
    'left',
    130,
  );
  p.button('首领图鉴', 314, y - 3, 99, 38, o.book, 'dark', 14);
  const banner = Math.min(151, Math.max(98, (p.h - y) * 0.182));
  p.stage(region, header, banner);
  const c = p.c;
  const g = c.createLinearGradient(0, 0, 430, 0);
  g.addColorStop(0, '#061227f9');
  g.addColorStop(0.55, '#081632e1');
  g.addColorStop(0.83, '#0816322a');
  g.addColorStop(1, '#081632a8');
  c.fillStyle = g;
  c.fillRect(0, header, 430, banner);
  p.line(0, header, 430, header, ink + '50');
  p.line(0, header + banner, 430, header + banner, ink + '50');
  p.label('关底首领   /   ' + level, 18, header + banner * 0.19, 13, boss.hue, 700, 'left', 240);
  p.label(boss.name, 17, header + banner * 0.45, 23, C.paper, 800, 'left', 260);
  if (open) {
    p.button(
      '挑战首领　›',
      17,
      header + banner * 0.57,
      211,
      Math.min(46, banner * 0.38),
      () => o.enter(final),
      C.gold,
      17,
    );
    p.zone('前往 ' + final.id + ' 首领', 0, header, 430, banner, () => o.enter(final));
  } else {
    p.label(boss.tell, 18, header + banner * 0.75, 14, C.ink, 600, 'left', 272);
    p.zone('查看守关首领', 0, header, 430, banner, o.book);
  }
  portrait(p, boss, region, 350, header + banner * 0.97, Math.min(140, banner * 0.96));
  const lower = p.h - 111,
    upper = header + banner;
  const rowStep = (lower - upper - 35) / 4;
  const rowH = Math.min(61, Math.max(40, rowStep - 13)),
    rowW = 110;
  const point = (n: MapNode) => ({
    x: 215 + (n.col - 1) * 132,
    y: upper + rowStep * (4.5 - (((n.floor - 1) % 5) + 1)),
  });
  const byId = new Map(path.map((n) => [n.id, n]));
  for (const n of path) {
    if (n === final) continue;
    const a = point(n);
    for (const id of n.nextIds) {
      const dest = byId.get(id)!;
      const b = dest === final ? { x: 215, y: upper } : point(dest);
      const done = n.visited && dest.visited,
        active = n.id === r.currentNodeId;
      c.save();
      if (!done && !active) c.setLineDash([3, 5]);
      p.line(
        a.x,
        a.y,
        b.x,
        b.y,
        done ? C.teal : active ? C.gold : '#435f84',
        done || active ? 2.5 : 1.6,
      );
      c.restore();
    }
  }
  for (const n of path) {
    if (n === final) continue;
    const { x, y: Y } = point(n),
      active = next.includes(n),
      hasBoon = n.lane !== undefined;
    const w = hasBoon ? 119 : rowW,
      hl = active ? C.gold : n.visited ? C.teal : tone[n.type];
    const X = x - w / 2,
      T = Y - rowH / 2;
    c.save();
    if (!active && !n.visited) c.globalAlpha = n.floor <= r.floor ? 0.33 : 0.8;
    if (active) p.rect(X - 4, T - 4, w + 8, rowH + 8, '#ffcb721c', '', 15);
    p.rect(
      X,
      T,
      w,
      rowH,
      active ? '#3e3026' : n.visited ? '#0b383c' : '#122440',
      active ? C.gold : n.visited ? '#44988a' : '#345070',
      11,
      active ? 2 : 1,
    );
    const glyph = Math.min(32, rowH - 10);
    if (n.visited) p.label('✓', X + 21, Y, 20, C.teal, 800, 'center', 27);
    else drawSprite(c, MAP_NODE_SPRITES[n.type], X + 7, Y - glyph / 2, glyph, glyph);
    const tx = X + 43;
    p.label(kinds[n.type], tx, Y - (hasBoon ? 9 : 0), hasBoon ? 14 : 16, hl, 750, 'left', 49);
    if (active) p.label('›', X + w - 12, Y, 20, hl, 800, 'center', 12);
    if (hasBoon) p.label(boons[n.lane!]!, tx, Y + 10, 12.5, C.paper, 650, 'left', 62);
    if (active) p.zone('前往 ' + n.id + ' ' + kinds[n.type], X, T - 3, w, rowH + 6, () => o.enter(n));
    c.restore();
  }
  const stance = path.find((n) => n.lane !== undefined && n.visited)?.lane;
  const note = start
    ? '选一条路线，本层每场开战获得对应加成'
    : open
      ? boss.tell
      : '本层开战   ' + boons[stance!] + '　·　下一站 ' + ((r.floor % STOPS) + 1) + '/5';
  p.center(note, lower - 12, 14, open ? C.gold : C.soft, 600);
  p.line(16, lower + 6, 414, lower + 6, C.line);
  p.button('遗物 ' + r.relicIds.length, 16, lower + 14, 88, 38, o.relics, 'plain', 14);
  r.relicIds.slice(-7).forEach((id, j) => {
    const x = 114 + 43 * j;
    relicIcon(p, id, x, lower + 14, 36);
    p.zone('查看遗物 ' + (rewardRelic(cat, id)?.name ?? id), x, lower + 12, 40, 42, o.relics);
  });
  p.label('种子  ' + r.seedString, 17, p.h - 30, 12, C.muted, 550, 'left', 286);
  p.button('邀战', 330, p.h - 51, 84, 37, o.share, 'dark', 14);
}
export function relicIcon(p: Paint, id: string, x: number, y: number, size: number) {
  const color = id.startsWith('loop_') ? C.gold : C.blue;
  p.rect(x, y, size, size, C.deep, color + '60', 9);
  relicIllustration(p.c, id, x + 4, y + 4, size - 8);
  if (id.startsWith('loop_')) p.dot(x + size - 5, y + 5, 2.6, C.gold);
}
export function fieldGuide(
  p: Paint,
  r: RunState,
  i: number,
  change: (step: number) => void,
  close: Tap,
  partyLayer?: number,
) {
  const u = layerUnit(r.unitId, i),
    region = unitIndex(u),
    current = partyLayer ?? shownLayer(r);
  const total = r.itinerary!.length,
    cat = getCatalogForUnit(u);
  const y = p.top + 10;
  p.c.fillStyle = '#061328fb';
  p.c.fillRect(0, 0, 430, p.h);
  p.button('‹ 返回', 16, y, 77, 40, close, 'dark', 14);
  p.label('首领图鉴', 109, y + 20, 21, C.ink, 800);
  p.label(i + 1 + ' / ' + total, 410, y + 20, 14, C.soft, 650, 'right', 100);
  p.center(u + ' 第 ' + ((i % 3) + 1) + ' 层　·　' + ZONES[u][i % 3], y + 83, 22, accent[region]!, 800);
  p.center('三位首领中遇到一位', y + 115, 14, C.soft, 550);
  const step = Math.min(202, (p.h - y - 229) / 3);
  for (const [k, m] of guards(u, i % 3).entries()) {
    const T = y + 142 + k * step,
      H = step - 12;
    const mark = i <= current && r.itinerary![i] === m.id;
    const def = cat.enemies.find((e) => e.id === m.id)!;
    const hp = enemyHealth({ ...r, floor: (i + 1) * STOPS }, def, partyLayer !== undefined);
    p.rect(15, T, 400, H, mark ? '#263044' : C.panel, mark ? C.gold : C.line, 15, mark ? 2 : 1);
    portrait(p, m, region, 77, T + H / 2 + 51, 106);
    p.label(m.name, 140, T + H * 0.2, 17, m.hue, 750, 'left', 198);
    if (mark) p.tag(i === current ? '本层' : '已胜', 344, T + H * 0.2 - 12, 57, C.gold);
    p.label('生命 ' + hp + '　·　' + m.signature, 140, T + H * 0.38, 13.5, C.ink, 650, 'left', 262);
    p.para(m.tell, 140, T + H * 0.56, 250, 14, C.soft, 18, 2, 550);
    const effect = unopposed(r.rank, m.counter, i);
    if (effect) p.label('未反制　' + effect.label, 140, T + H * 0.86, 13, C.red, 600, 'left', 250);
  }
  p.button('‹ 上一层', 16, p.h - 71, 193, 48, i > 0 ? () => change(-1) : undefined, 'plain', 15);
  p.button('下一层 ›', 221, p.h - 71, 193, 48, i + 1 < total ? () => change(1) : undefined, C.teal, 15);
}
export function bossSpoils(p: Paint, r: RunState, choose: (id: string) => void) {
  const y = p.top + 61,
    w = r.reward!,
    cat = getCatalogForUnit(r.unitId);
  const i = layerAt(r.floor),
    foe = expectedBoss(r, i)!;
  const next = layerUnit(r.unitId, i + 1);
  p.label('击败 ' + foe.name, 17, y + 13, 22, C.gold, 800, 'left', 292);
  p.label('第 ' + ((i % 3) + 1) + ' 层通过', 412, y + 13, 14, C.teal, 700, 'right', 104);
  const banner = Math.min(160, (p.h - y) * 0.19);
  p.stage(unitIndex(next), y + 43, banner);
  p.c.fillStyle = '#07132b66';
  p.c.fillRect(0, y + 43, 430, banner);
  p.center(
    '下一层　' + next + ' · ' + ZONES[next][(i + 1) % 3],
    y + 43 + banner * 0.45,
    22,
    C.paper,
    800,
  );
  p.center(
    '经费 +' +
      w.goldEarned +
      (r.hp === r.maxHp
        ? '　·　生命已满'
        : '　·　回复 ' + Math.min(w.recovery!, r.maxHp - r.hp) + ' 生命'),
    y + 43 + banner * 0.73,
    14,
    C.teal,
    700,
  );
  const first = y + banner + 103;
  p.label('选一件遗物，带到下一层', 18, first - 31, 17, C.ink, 700);
  const step = Math.min(154, (p.h - first - 15) / 3);
  w.bossRelics!.forEach((id, j) => {
    const relic = rewardRelic(cat, id)!;
    const T = first + j * step,
      H = step - 11;
    p.rect(16, T, 398, H, C.panel, j === 0 ? '#bb8c54' : C.line, 14);
    relicIcon(p, id, 30, T + H / 2 - 25, 50);
    p.label(relic.name, 95, T + H * 0.29, 18, C.gold, 800, 'left', 248);
    p.para(relic.description, 95, T + H * 0.58, 266, 14, C.ink, 19, 2, 550);
    p.label('›', 389, T + H * 0.48, 26, C.teal, 700, 'center', 28);
    p.zone('选择遗物 ' + relic.name, 16, T, 398, H, () => choose(id));
  });
}
export function inventory(
  p: Paint,
  relics: RelicDef[],
  page: number,
  flip: (step: number) => void,
  close: Tap,
) {
  p.c.fillStyle = '#061328fc';
  p.c.fillRect(0, 0, 430, p.h);
  p.button('‹ 返回', 16, p.top + 5, 78, 40, close, 'dark', 14);
  p.label('本局遗物 · ' + relics.length, 111, p.top + 26, 21, C.gold, 750);
  const count = 5,
    first = p.top + 69,
    step = Math.min(140, (p.h - first - 83) / count);
  relics.slice(page * count, page * count + count).forEach((d, j) => {
    const y = first + j * step,
      H = step - 8;
    p.rect(16, y, 398, H, C.panel, C.line, 12);
    relicIcon(p, d.id, 29, y + H / 2 - 23, 46);
    p.label(d.name, 90, y + H * 0.29, 16, C.gold, 700, 'left', 297);
    p.para(d.description, 90, y + H * 0.58, 300, 14, C.ink, 18, 2, 550);
  });
  if (relics.length > count) {
    p.button('上一页', 16, p.h - 66, 119, 43, page ? () => flip(-1) : undefined, 'plain', 14);
    p.center(page + 1 + ' / ' + Math.ceil(relics.length / count), p.h - 44, 15, C.soft);
    p.button(
      '下一页',
      295,
      p.h - 66,
      119,
      43,
      (page + 1) * count < relics.length ? () => flip(1) : undefined,
      'plain',
      14,
    );
  }
}
