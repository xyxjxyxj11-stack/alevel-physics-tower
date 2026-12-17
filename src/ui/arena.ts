import { drawSprite } from '../assets/cc0-atlas.js';
import { getCardDef, getCardStats, hasRelicEffect } from '../core/battle-engine.js';
import { getCatalogForUnit } from '../core/catalog.js';
import { bossTactic, forecast } from '../core/difficulty.js';
import { ROLES, partner, type TeamSession } from '../core/team.js';
import { inferBaseUnitFromTopic, parseUnitMode, type RunState } from '../core/types.js';
import { C, Paint, color, emblem, kind, unitIndex, type Tap } from './paint.js';
import { getEnemySprite } from './sprite-map.js';
import type { VfxManager } from './vfx.js';

export interface Arena {
  run: RunState;
  team?: TeamSession | null;
  vfx: VfxManager;
  canAct: boolean;
  canAid: boolean;
  selectedHandCardUid: string | null;
  selectedEnemyUid: string | null;
  handPage: number;
  select: (uid: string) => void;
  target: (uid: string) => void;
  cast: (uid: string, charge: boolean) => void;
  shield: (uid: string) => void;
  pass: Tap;
  aid: (resource: 'energy' | 'guard') => void;
  details: Tap;
  next: Tap;
}
export function drawArena(p: Paint, a: Arena) {
  const r = a.run,
    b = r.battle!,
    cat = getCatalogForUnit(r.unitId),
    ps = b.playerStatuses,
    t = a.team;
  const { h, top, time, c } = p;
  const active = b.enemies.filter((e) => e.hp > 0);
  const foe = active.find((e) => e.uid === a.selectedEnemyUid) ?? active[0] ?? b.enemies[0]!;
  const region = unitIndex(inferBaseUnitFromTopic(foe.topic));
  const targetShield = foe.topicShield && !foe.topicShield.shattered ? foe.topicShield : null;
  const ally = t?.active ?? 0;
  const phaseBonus = hasRelicEffect(r, cat, 'tuning') ? 6 : 3;
  const buttonY = h - 65;
  const tileH = Math.min(145, Math.max(88, Math.round((h - top - 600) * 0.2) + 88));
  const cardsY = buttonY - tileH - 11;
  const detailH = Math.min(161, Math.max(116, Math.round((h - top - 640) * 0.19) + 116));
  const detailY = cardsY - detailH - 9;
  const energyY = detailY - 45;
  const aidY = energyY - (t ? 46 : 0);
  const stateY = aidY - 62;
  const sceneTop = top + 48,
    sceneH = stateY - sceneTop;
  p.stage(region, sceneTop, sceneH);
  const base = sceneTop + sceneH * 0.84;
  const heroAnim = a.vfx.getEntityAnim('hero', r.hp);
  function shadow(x: number, y: number, w: number) {
    c.save();
    c.translate(x, y);
    c.scale(1, 0.2);
    p.dot(0, 0, w, '#02091d94');
    c.restore();
  }
  // A pair of distinct silhouettes in co-op, active player in front.
  function hero(id: number, x: number, size: number, front = true) {
    const y = base + size * 0.05;
    shadow(x, y - 4, size * 0.36);
    const lift = Math.sin(time * 2.8 + id) * 1.5;
    if (front && b.playerBuffer) {
      p.dot(x, y - size * 0.42, size * 0.51, '#3bceff20', '#77e7ff99', heroAnim.shieldPulse ? 3 : 1.5);
    }
    p.tile(id, x - size / 2 + (front ? heroAnim.lungeX : 0), y - size * 0.93 + lift, size, true);
  }
  const size = Math.min(134, sceneH * 0.55);
  const units = parseUnitMode(r.unitId);
  const heroId = t ? unitIndex(units[ally ? units.length - 1 : 0]!) : region;
  if (t) {
    const mateId = unitIndex(units[ally ? 0 : units.length - 1]!);
    hero(mateId === heroId ? (heroId + 1) % 3 : mateId, 42, size * 0.63, false);
  }
  hero(heroId, t ? 100 : 82, size);
  p.rect(10, sceneTop + 7, 116, 52, '#071327da', '#6e91b066', 10);
  p.label(
    t ? ROLES[t.active] + '行动' : '第 ' + b.turn + ' 回合',
    20,
    sceneTop + 23,
    13,
    C.ink,
    700,
    'left',
    96,
  );
  p.label('护盾 ' + b.playerBuffer, 20, sceneTop + 44, 15, C.blue, 800, 'left', 96);
  const visual = active.length ? active : [foe];
  for (let i = 0; i < visual.length; i++) {
    const e = visual[i]!,
      n = visual.length;
    const X = n === 2 ? 215 + i * 142 : 324;
    const anim = a.vfx.getEntityAnim(e.uid, e.hp);
    const intent = forecast(r, b, e);
    const Y = base;
    const sz = Math.min(sceneH * 0.57, e.tier === 'boss' ? 162 : e.tier === 'elite' ? 116 : 86);
    const boss = e.tier === 'boss';
    const selected = n > 1 && e === foe;
    shadow(X, Y - 3, sz * 0.34);
    const offset = Math.sin(time * 2.3 + i) * 2;
    if (e.topicShield && !e.topicShield.shattered)
      p.dot(X, Y - sz * 0.46, sz * 0.52, '#d8abff1a', '#dfbdffbd', 2);
    if (boss) p.tile(region + 3, X - sz / 2 + anim.lungeX, Y - sz * 0.94 + offset, sz, true);
    else drawSprite(c, getEnemySprite(e.defId), X - sz / 2 + anim.lungeX, Y - sz + offset, sz, sz, true);
    const bw = n === 2 ? 131 : 174;
    const bx = X - bw / 2,
      by = sceneTop + 7;
    p.rect(bx, by, bw, 52, '#061327e6', selected ? C.gold : '#829ac766', 11, selected ? 2 : 1);
    const name = e.name.replace('终幕Boss·', '').replace('精英·', '');
    p.label(name, bx + 9, by + 14, 13.5, selected ? C.gold : C.ink, 700, 'left', bw - 18);
    const value = intent.hits > 1 ? intent.damage + '×' + intent.hits : String(intent.total);
    const effect = intent.hits ? '攻 ' + value : '强化';
    p.label(
      effect +
        (e.nextMove.buffer ? '  盾+' + e.nextMove.buffer : '') +
        (e.nextMove.gainStrength ? '  力+' + e.nextMove.gainStrength : '') +
        (intent.enraged ? '  强化' : ''),
      bx + 9,
      by + 35,
      14,
      intent.countered ? C.teal : intent.total ? C.red : C.blue,
      700,
      'left',
      bw - 18,
    );
    const w = n === 2 ? 106 : 144;
    p.rect(X - w / 2, base - 5, w, 31, '#061027e6', '', 8);
    p.label(
      e.hp + '/' + e.maxHp + (e.buffer ? '  盾' + e.buffer : ''),
      X,
      base + 6,
      12.5,
      C.ink,
      700,
      'center',
      w - 8,
      true,
    );
    p.bar(X - w / 2 + 7, base + 16, w - 14, 5, e.hp, e.maxHp, C.red);
    if (a.canAct) p.zone('目标 ' + name, bx, sceneTop, bw, sceneH, () => a.target(e.uid));
  }
  const total = active.reduce((n, e) => n + forecast(r, b, e).total, 0);
  const tactic = bossTactic(foe, b);
  const hint = tactic
    ? (tactic.met ? '✓ 已化解 · ' : '') + tactic.hint
    : foe.nextMove.name +
      '　' +
      (total > b.playerBuffer ? '预计失去 ' + (total - b.playerBuffer) + ' 生命' : '已挡住本轮攻击');
  const tags: string[] = [];
  if (units.includes('U1')) tags.push('动量 ' + ps.momentum);
  if (units.includes('U4')) tags.push('电压 ' + ps.voltage + '/4');
  if (units.includes('U5'))
    tags.push(ps.phase === 'centre' ? '平衡位 · 攻+' + phaseBonus : '端点 · 盾+' + phaseBonus);
  if (ps.elasticStore) tags.push('储能 ' + ps.elasticStore);
  if (foe.statuses.stressTurns) tags.push('易伤 ' + foe.statuses.stressTurns);
  if (ps.weakenedTurns) tags.push('虚弱');
  const width = targetShield ? 261 : 391;
  p.label(tags.join('　'), 17, stateY + 16, 13.5, C.teal, 650, 'left', width);
  p.label(hint, 17, stateY + 40, 13.5, tactic?.met ? C.teal : C.soft, 500, 'left', width);
  p.zone('战况详情', 12, stateY, width + 7, 59, a.details);
  if (targetShield) {
    const cool = targetShield.cooldownThisTurn;
    p.button(
      (cool ? '已尝试' : '破盾答题') + ' · ' + targetShield.chargesRemaining,
      286,
      stateY + 4,
      130,
      46,
      a.canAct && !cool ? () => a.shield(foe.uid) : undefined,
      C.violet,
      14,
    );
  }
  if (t) {
    const assist = a.canAid && !t.assisted[partner(t.active)];
    p.rect(12, aidY, 406, 44, '#122843', C.line, 10);
    p.label('协作 ' + t.synergy + '/3', 23, aidY + 14, 13, C.gold, 700);
    p.label(ROLES[partner(t.active)] + '支援', 23, aidY + 31, 11, C.soft, 500);
    p.button(
      '送 5 盾 · 1 点',
      123,
      aidY + 3,
      138,
      36,
      assist && t.synergy >= 1 ? () => a.aid('guard') : undefined,
      'plain',
      13,
    );
    p.button(
      '送能量 · 2 点',
      269,
      aidY + 3,
      145,
      36,
      assist && t.synergy >= 2 ? () => a.aid('energy') : undefined,
      'plain',
      13,
    );
  }
  p.label('能量', 16, energyY + 23, 14, C.ink, 700);
  for (let i = 0; i < Math.max(b.maxEnergy, Math.min(6, b.energy)); i++)
    p.dot(
      61 + i * 17,
      energyY + 23,
      6.4,
      i < b.energy ? C.gold : '#172947',
      i < b.energy ? '#ffedb8' : '#536b88',
    );
  p.label(String(b.energy), 165, energyY + 23, 17, C.gold, 700, 'right', 24, true);
  p.label('蓄力不限次', 181, energyY + 23, 13.5, C.teal, 700);
  const pages = Math.ceil(b.hand.length / 5);
  if (pages > 1)
    p.button(
      '手牌 ' + (a.handPage + 1) + '/' + pages + '　›',
      282,
      energyY + 4,
      134,
      36,
      a.next,
      'plain',
      14,
    );
  else
    p.label(
      '抽 ' + b.drawPile.length + '  弃 ' + b.discardPile.length + '  耗 ' + b.exhaustPile.length,
      414,
      energyY + 23,
      13,
      C.soft,
      500,
      'right',
      136,
    );
  const hand = b.hand.slice(a.handPage * 5, a.handPage * 5 + 5);
  const chosen = hand.find((i) => i.uid === a.selectedHandCardUid);
  if (chosen) {
    const d = getCardDef(cat, chosen.defId),
      s = getCardStats(d, chosen.upgraded);
    const tone = color[d.category];
    const ok = a.canAct && s.cost <= b.energy;
    p.rect(13, detailY, 404, detailH, C.panel, tone + '88', 14);
    p.tile(emblem[d.topic], 24, detailY + 12, 49);
    p.label(d.name + (chosen.upgraded ? ' +' : ''), 85, detailY + 23, 17, tone, 750, 'left', 246);
    p.tag(kind[d.category] + ' ' + s.cost, 342, detailY + 10, 63, tone);
    p.para(s.description, 85, detailY + 49, 313, 14, C.ink, 19, 2, 550);
    const bonus = s.chargeHint?.replace(/^(蓄力答对|答对追加)[：: ]*/, '') ?? '无需答题，直接使用';
    p.label((s.chargeHint ? '答对追加　' : '') + bonus, 25, detailY + 88, 13.5, C.teal, 600, 'left', 380);
    const preview = s.baseEffects.find((v) => v.type === 'discharge');
    const note = preview
      ? '电压 ' + ps.voltage + ' 档，放电基础伤害 ' + (preview.value + ps.voltage ** 2)
      : d.physicsNote;
    if (detailH > 128) p.para(note, 25, detailY + 113, 380, 12.5, C.soft, 17, detailH > 146 ? 2 : 1);
    p.zone('查看卡牌与状态', 13, detailY, 404, detailH, a.details);
    p.button(
      s.cost > b.energy ? '能量不足' : '直接打出',
      13,
      buttonY,
      129,
      48,
      ok ? () => a.cast(chosen.uid, false) : undefined,
      C.teal,
    );
    p.button(
      d.canCharge ? '答题蓄力' : '无需蓄力',
      150,
      buttonY,
      132,
      48,
      ok && d.canCharge ? () => a.cast(chosen.uid, true) : undefined,
      C.gold,
    );
  } else {
    p.rect(13, detailY, 404, detailH, C.panel, C.line, 14);
    const title = !a.canAct
      ? '等待队友行动'
      : !b.hand.length
        ? '手牌已用完'
        : b.energy
          ? '点选下方手牌'
          : '能量耗尽，可使用零费牌';
    p.label(title, 29, detailY + 26, 17, C.ink, 700);
    p.label('战况详情  ›', 400, detailY + 26, 13, C.teal, 600, 'right', 100);
    p.para(
      t
        ? t.message
        : active.length > 1
          ? '点击敌人切换目标。蓄力答错仍保留基础效果。'
          : b.chargesUsed > 0
            ? '本回合已蓄力 ' + b.chargesUsed + ' 次，每次答对都能强化出牌。'
            : '每次蓄力答对都有加成，答错仍有基础效果。',
      29,
      detailY + 53,
      370,
      14,
      C.soft,
      19,
      2,
    );
    p.label(
      t ? '每轮两人各行动一次，随后敌人反击。' : '精英与首领的考点护盾可免费答题削弱。',
      29,
      detailY + detailH - 21,
      13,
      C.gold,
      600,
      'left',
      370,
    );
    p.zone('战况详情', 13, detailY, 404, detailH, a.details);
    p.button('直接打出', 13, buttonY, 129, 48, undefined);
    p.button('答题蓄力', 150, buttonY, 132, 48, undefined);
  }
  for (let i = 0; i < hand.length; i++) {
    const card = hand[i]!,
      d = getCardDef(cat, card.defId),
      stats = getCardStats(d, card.upgraded);
    const tone = color[d.category],
      selected = chosen === card;
    const X = 13 + i * 82,
      Y = cardsY - (selected ? 5 : 0);
    const sum = tileH,
      side = Math.min(58, sum - 49);
    p.rect(
      X,
      Y,
      76,
      sum,
      selected ? '#263e59' : '#101f35',
      selected ? C.gold : tone + '99',
      10,
      selected ? 2.5 : 1.2,
    );
    p.tile(emblem[d.topic], X + (76 - side) / 2, Y + 7, side);
    p.dot(X + 10, Y + 11, 11, stats.cost > b.energy ? '#7e8b9a' : tone, C.deep, 1.5);
    p.label(String(stats.cost), X + 10, Y + 12, 13, C.dark, 800, 'center', 18, true);
    if (card.upgraded) p.label('+', X + 64, Y + 14, 18, C.gold, 800, 'center', 20);
    const name = d.name.replace(/（.*?）/g, '');
    const first = Math.ceil(name.length / 2);
    const cy = Y + side + 14;
    if (name.length > 5) {
      p.label(name.slice(0, first), X + 38, cy, 12.5, C.ink, 650, 'center', 68);
      p.label(name.slice(first), X + 38, cy + 16, 12.5, C.ink, 650, 'center', 68);
    } else p.label(name, X + 38, cy + 7, 13, C.ink, 650, 'center', 68);
    if (sum >= 117) p.label(kind[d.category], X + 38, Y + sum - 13, 11.5, tone, 650, 'center', 60);
    p.zone('手牌 ' + d.name, X, Y, 76, sum, () => a.select(card.uid));
  }
  p.button(
    t ? (t.active === t.leader ? '交给队友' : '全队结束') : '结束回合',
    290,
    buttonY,
    127,
    48,
    a.canAct ? a.pass : undefined,
    'plain',
    15,
  );
}
