import { circuitHint } from '../core/practice.js';
import { drawDuel } from './duel.js';
import {
  canChargeCard,
  getCardDef,
  getCardStats,
  hasFixedCharge,
  hasRelicEffect,
} from '../core/battle-engine.js';
import { getCatalogForUnit } from '../core/catalog.js';
import { bossTactic, forecast } from '../core/difficulty.js';
import { ROLES, nextSeat, type Seat, type TeamSession } from '../core/team.js';
import type { Mechanic } from './mechanics.js';
import {
  inferBaseUnitFromTopic,
  parseUnitMode,
  type EnemyInstance,
  type RunState,
} from '../core/types.js';
import { shortCardText, shortBonusText } from './card-text.js';
import { C, Paint, color, kind, unitIndex, type Tap } from './paint.js';
import type { VfxManager } from './vfx.js';

export interface Arena {
  run: RunState;
  team?: TeamSession | null;
  vfx: VfxManager;
  canAct: boolean;
  helper?: Seat;
  recipient?: Seat;
  canPass: boolean;
  selectedHandCardUid: string | null;
  selectedEnemyUid: string | null;
  handPage: number;
  select: (uid: string) => void;
  target: (uid: string) => void;
  cast: (uid: string, charge: boolean) => void;
  shield: (uid: string) => void;
  pass: Tap;
  aid: (resource: 'energy' | 'guard', to?: Seat) => void;
  details: Tap;
  explain: (enemy: EnemyInstance, topic?: Mechanic) => void;
  next: Tap;
}
export function drawArena(p: Paint, a: Arena) {
  const r = a.run,
    b = r.battle!,
    cat = getCatalogForUnit(r.unitId),
    ps = b.playerStatuses,
    t = a.team;
  const { h, top } = p;
  const active = b.enemies.filter((e) => e.hp > 0);
  const foe = active.find((e) => e.uid === a.selectedEnemyUid) ?? active[0] ?? b.enemies[0]!;
  const clip = a.vfx.clip;
  const victim =
    clip && !clip.incoming
      ? clip.run.battle!.enemies.find((e) => e.uid === clip.beats[0]?.enemy)
      : undefined;
  const region = unitIndex(inferBaseUnitFromTopic((victim ?? foe).topic));
  const targetShield = foe.topicShield && !foe.topicShield.shattered ? foe.topicShield : null;
  const phaseBonus = hasRelicEffect(r, cat, 'tuning') ? 6 : 3;
  const buttonY = h - 65;
  const tileH = Math.min(145, Math.max(88, Math.round((h - top - 600) * 0.2) + 88));
  const cardsY = buttonY - tileH - 11;
  const detailH = 109;
  const detailY = cardsY - detailH - 9;
  const energyY = detailY - 45;
  const aidY = energyY - (t ? 46 : 0);
  const stateY = aidY - 62;
  const sceneTop = top + 48,
    sceneH = stateY - sceneTop;
  const base = sceneTop + sceneH * 0.84;
  const units = parseUnitMode(r.unitId);
  const visual = a.vfx.enemies(active.length ? active : [foe]);
  const buffer = a.vfx.buffer(b.playerBuffer);
  drawDuel(p, a.vfx.clip, units, t, visual, buffer, region, sceneTop, sceneH);
  p.rect(10, sceneTop + 7, 116, 52, '#071327da', '#6e91b066', 10);
  p.label(
    t?.live
      ? '准备 ' + t.live.ready.filter(Boolean).length + ' / ' + t.players.length
      : t
        ? ROLES[t.active] + '行动'
        : '第 ' + b.turn + ' 回合',
    20,
    sceneTop + 23,
    13,
    C.ink,
    700,
    'left',
    96,
  );
  const chain = b.circuit;
  const combo = chain && (r.practice || chain.energyGained || b.playsThisTurn >= 3);
  const both = visual.length > 1;
  p.label(
    '护盾 ' + buffer + (both && chain?.energyGained ? '　⚡+' + chain.energyGained : ''),
    20,
    sceneTop + 44,
    15,
    C.blue,
    800,
    'left',
    96,
  );
  if (combo && !both && chain) {
    p.rect(133, sceneTop + 7, 97, 52, '#0d1a2dee', '#eabb5866', 10);
    p.label('连出 ' + b.playsThisTurn + ' 张', 181, sceneTop + 23, 13, C.ink, 700, 'center', 86);
    p.label('回能 +' + chain.energyGained, 181, sceneTop + 44, 15, C.gold, 800, 'center', 86);
    p.zone('查看回能', 133, sceneTop + 7, 97, 52, () => a.explain(foe, '能量'));
  }
  for (let i = 0; i < visual.length; i++) {
    const e = visual[i]!,
      n = visual.length;
    const X = n === 2 ? 215 + i * 142 : 324;
    // Forecast the same move as the hand panel, even during a counterattack.
    const next = active.find((v) => v.uid === e.uid) ?? e;
    const intent = forecast(r, b, next);
    const selected = n > 1 && e.uid === foe.uid;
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
        (next.nextMove.buffer ? '  盾+' + next.nextMove.buffer : '') +
        (next.nextMove.gainStrength ? '  力+' + next.nextMove.gainStrength : '') +
        (intent.backlash ? '  ' + intent.backlash.label : '') +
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
    const trace = clip?.beats.find((h) => h.enemy === e.uid && h.lost && h.kind !== 'retaliation');
    const age = trace && clip ? clip.age - trace.at : -1;
    if (trace && age >= 0 && age < 0.32 && !clip?.reduced) {
      const lag = trace.lost * Math.min(1, (0.32 - age) / 0.215);
      p.bar(X - w / 2 + 7, base + 16, w - 14, 5, e.hp + lag, e.maxHp, '#ffdf96');
      if (e.hp > 0)
        p.rect(
          X - w / 2 + 7,
          base + 16,
          Math.max(5, ((w - 14) * e.hp) / e.maxHp),
          5,
          C.red,
          '',
          2.5,
        );
    } else p.bar(X - w / 2 + 7, base + 16, w - 14, 5, e.hp, e.maxHp, C.red);
    if (a.canAct && active.some((v) => v.uid === e.uid))
      p.zone('目标 ' + name, bx, sceneTop, bw, sceneH, () => a.target(e.uid));
  }
  if (t?.live) {
    const l = t.live;
    const step = 232 / t.players.length,
      y = base + 2;
    t.players.forEach((player, i) => {
      const ready = l.ready[i],
        busy = l.pending[i] || l.feedback[i] || l.responders.includes(i as Seat);
      const text = ROLES[i] + (busy ? ' ?' : ready ? ' ✓' : ' ' + (player.battle?.energy ?? 0));
      const x = 10 + i * step,
        tone = busy ? C.gold : ready ? C.teal : i === t.active ? C.paper : C.soft;
      p.rect(x, y, step - 3, 22, '#071931f2', i === t.active ? C.blue : '#375273', 6);
      p.label(text, x + (step - 3) / 2, y + 11, 12, tone, 700, 'center', step - 8);
    });
  }
  const total = active.reduce((n, e) => n + forecast(r, b, e).total, 0);
  const tactic = bossTactic(foe, b);
  const hint = r.practice
    ? circuitHint(r)
    : tactic
      ? (tactic.met ? '✓ 已化解 · ' : '') + tactic.hint
      : foe.nextMove.name +
        (a.selectedHandCardUid ? '　预计失血 ' + Math.max(0, total - b.playerBuffer) : '');
  const tags: [Mechanic, string][] = [];
  if (units.includes('U1') || ps.momentum) tags.push(['动量', '动量 ' + ps.momentum]);
  if (foe.statuses.decay) tags.push(['衰变', '衰变 ' + foe.statuses.decay]);
  if (foe.statuses.turbulence) tags.push(['湍流', '湍流 ' + foe.statuses.turbulence]);
  if (units.includes('U4')) tags.push(['电压', '电压 ' + ps.voltage + '/4']);
  if (units.includes('U5'))
    tags.push(['相位', ps.phase === 'centre' ? '平衡位 +' + phaseBonus : '端点 +' + phaseBonus]);
  if (ps.elasticStore) tags.push(['弹性储能', '储能 ' + ps.elasticStore]);
  if (foe.statuses.stressTurns) tags.push(['易伤', '易伤 ' + foe.statuses.stressTurns]);
  if (ps.weakenedTurns) tags.push(['虚弱', '虚弱 ' + ps.weakenedTurns]);
  if (ps.cushionTurns) tags.push(['减伤', '减伤 ' + ps.cushionTurns]);
  const width = targetShield ? 261 : 391;
  const limit = targetShield ? 3 : 5;
  p.zone('战况详情', 12, stateY + 31, width + 7, 28, a.details);
  let tx = 14;
  for (const [id, label] of tags.slice(0, limit)) {
    const w = Math.min(
      label.length > 5 ? 84 : 65,
      Math.floor(width / Math.min(tags.length, limit)) - 3,
    );
    p.tag(label, tx, stateY + 2, w, id === '衰变' || id === '湍流' ? C.violet : C.teal, 26);
    p.zone('查看' + id, tx, stateY, w, 31, () => a.explain(foe, id));
    tx += w + 4;
  }
  p.label(
    hint,
    17,
    stateY + 44,
    13.5,
    r.practice ? C.gold : tactic?.met ? C.teal : C.soft,
    500,
    'left',
    width,
  );
  if (targetShield) {
    const cool = t?.live ? t.live.attempted[t.active] : targetShield.cooldownThisTurn;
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
    const assist = a.helper !== undefined;
    p.rect(12, aidY, 406, 44, '#122843', C.line, 10);
    p.label('协作 ' + t.synergy + '/3', 23, aidY + 14, 13, C.gold, 700);
    p.label(
      t.live
        ? t.assisted[t.active]
          ? '已支援'
          : '全队共享'
        : ROLES[a.helper ?? nextSeat(t)] + '支援',
      23,
      aidY + 31,
      11,
      C.soft,
      500,
    );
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
      t.live
        ? a.recipient === undefined
          ? '队友已准备'
          : ROLES[a.recipient] + ' +1 能 · 2 点'
        : '送能量 · 2 点',
      269,
      aidY + 3,
      145,
      36,
      assist && t.synergy >= 2 && (!t.live || a.recipient !== undefined)
        ? () => a.aid('energy', a.recipient)
        : undefined,
      'plain',
      13,
    );
  }
  p.label('能量', 16, energyY + 23, 14, C.ink, 700);
  for (let i = 0; i < Math.max(b.maxEnergy, Math.min(5, b.energy)); i++)
    p.dot(
      61 + i * 17,
      energyY + 23,
      6.4,
      i < b.energy ? C.gold : '#172947',
      i < b.energy ? '#ffedb8' : '#536b88',
    );
  p.label(String(b.energy), 175, energyY + 23, 17, C.gold, 700, 'right', 34, true);
  p.button('机制', 190, energyY + 4, 78, 36, () => a.explain(foe), 'plain', 14);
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
    const lit = canChargeCard(b, chosen, d);
    const dy = detailY + (lit ? 0 : 11);
    p.cardArt(d, 24, dy + 12, 49);
    p.label(
      d.name.replace(/（.*?）/g, '') + (chosen.upgraded ? ' +' : ''),
      85,
      dy + 22,
      17,
      tone,
      750,
      'left',
      246,
    );
    p.tag(kind[d.category] + ' ' + s.cost, 342, dy + 10, 63, tone);
    const description = shortCardText(d, s, phaseBonus, ps.voltage);
    p.para(description, 85, dy + 48, 313, 14, C.ink, 18, 2, 550);
    if (lit) {
      p.tag(hasFixedCharge(chosen, d) ? '固定蓄力' : '随机点亮', 24, detailY + 77, 70, C.gold, 22);
      p.label(
        '追加　' + shortBonusText(s, phaseBonus),
        102,
        detailY + 88,
        13.5,
        C.teal,
        600,
        'left',
        302,
      );
    }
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
      lit ? '答题蓄力' : '未点亮',
      150,
      buttonY,
      132,
      48,
      ok && lit ? () => a.cast(chosen.uid, true) : undefined,
      C.gold,
    );
  } else {
    p.rect(13, detailY, 404, detailH, C.panel, C.line, 14);
    const title =
      chain?.lastPulse && a.canAct
        ? chain.lastPulse + ' +' + chain.pulseAmount + ' 能量　·　洗牌 ' + chain.shuffles + ' 次'
        : !a.canAct
          ? '等待队友'
          : !b.hand.length
            ? '手牌已用完'
            : '本轮预估';
    p.label(title, 29, detailY + 21, 15, chain?.lastPulse ? C.gold : C.ink, 700, 'left', 260);
    p.label('战况详情  ›', 400, detailY + 21, 13, C.teal, 600, 'right', 100);
    const loss = Math.max(0, total - b.playerBuffer);
    const forecastRows = [
      ['敌方攻击', total, C.red],
      ['我方护盾', b.playerBuffer, C.blue],
      ['预计失血', loss, loss ? C.red : C.teal],
    ] as const;
    forecastRows.forEach(([label, value, ink], i) => {
      const x = 82 + 133 * i;
      if (i) p.line(x - 66, detailY + 45, x - 66, detailY + 91, C.line);
      p.label(label, x, detailY + 51, 13, C.soft, 500, 'center', 115);
      p.label(String(value), x, detailY + 80, 23, ink, 750, 'center', 110, true);
    });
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
    p.cardArt(d, X + (76 - side) / 2, Y + 7, side);
    p.dot(X + 10, Y + 11, 11, stats.cost > b.energy ? '#7e8b9a' : tone, C.deep, 1.5);
    p.label(String(stats.cost), X + 10, Y + 12, 13, C.dark, 800, 'center', 18, true);
    const lit = canChargeCard(b, card, d);
    if (lit) p.lightning(X + 66, Y + 11);
    if (card.upgraded) {
      p.dot(X + 66, Y + 31, 8, C.deep, C.gold, 1.2);
      p.label('+', X + 66, Y + 31, 15, C.gold, 800, 'center', 14, true);
    }
    const name = d.name.replace(/（.*?）/g, '');
    const first = Math.ceil(name.length / 2);
    const cy = Y + side + 14;
    if (name.length > 5) {
      p.label(name.slice(0, first), X + 38, cy, 12.5, C.ink, 650, 'center', 68);
      p.label(name.slice(first), X + 38, cy + 16, 12.5, C.ink, 650, 'center', 68);
    } else p.label(name, X + 38, cy + 7, 13, C.ink, 650, 'center', 68);
    if (sum >= 117) p.label(kind[d.category], X + 38, Y + sum - 13, 11.5, tone, 650, 'center', 60);
    const status = stats.cost > b.energy ? '能量不足' : lit ? '可蓄力' : '直接打出';
    p.zone('手牌 ' + d.name + ' · ' + status, X, Y, 76, sum, () => a.select(card.uid));
  }
  p.button(
    t?.live
      ? t.live.ready[t.active]
        ? '取消准备'
        : '我准备好了'
      : t
        ? nextSeat(t) !== t.leader
          ? '交给队友'
          : '全队结束'
        : '结束回合',
    290,
    buttonY,
    127,
    48,
    a.canPass ? a.pass : undefined,
    t?.live ? (t.live.ready[t.active] ? 'dark' : C.teal) : 'plain',
    15,
  );
}
