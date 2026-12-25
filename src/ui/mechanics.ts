import {
  BASIC_CHARGE_CHANCE,
  MOMENTUM_CAP,
  canChargeCard,
  getCardDef,
  getCardStats,
  hasRelicEffect,
  ongoingDamage,
  remainingDecay,
  remainingMomentum,
  type GameCatalog,
} from '../core/battle-engine.js';
import { getCatalogForUnit } from '../core/catalog.js';
import { bossTactic, forecast } from '../core/difficulty.js';
import type {
  CardDef,
  CardInstance,
  EffectType,
  EnemyInstance,
  RelicEffectTag,
  RunState,
} from '../core/types.js';
import { C, type Paint, type Tap } from './paint.js';

// A single selected entry, with the related card effects highlighted in the index.
const rules = {
  动量: [
    `每层使每段攻击的基础伤害 +1，最多 ${MOMENTUM_CAP} 层。自己回合结束减 1 层。部分牌会用光动量。`,
    '先叠动量，再连续攻击。',
  ],
  衰变: [
    '敌人行动后，按层数扣血。随后层数减半，向下取整。考点护盾能减免这次伤害。',
    '敌人先出手，记得留盾。',
  ],
  电压: [
    '最多存 4 档。放电时，额外伤害等于电压档数的平方，然后清空电压。',
    '3 档放电额外 +9，4 档额外 +16。',
  ],
  相位: [
    '平衡位强化相位攻击，端点强化相位护盾。新回合自动切换，部分牌也会切换。',
    '平衡位攻击 +3　·　端点护盾 +3',
  ],
  易伤: ['也叫应力集中。目标受到的攻击伤害增加 50%。多次施加会延长时间。', '基础伤害 8 → 12'],
  虚弱: ['也叫阻尼或阻尼耗散。受影响的一方攻击伤害降低 25%。多次施加会延长时间。', '攻击 12 → 9'],
  湍流: [
    '敌人行动后，按层数扣血，再减 1 层。与衰变合并结算，受考点护盾减免。',
    '4 层，无考点护盾　·　4 → 3 → 2 → 1',
  ],
  弹性储能: [
    '下一次攻击的第一段伤害加上全部储能，随后清零。储能可以跨回合保留。',
    '基础伤害 6 ＋ 储能 4 → 10',
  ],
  护盾: [
    '也叫缓冲层。每点抵挡 1 点攻击伤害。通常在自己下回合开始时清空。',
    '敌方攻击 12，护盾 8 → 失去 4 点生命',
  ],
  减伤: [
    '也叫延时缓冲。生效时敌方攻击降低 25%，再由护盾抵挡。与虚弱相乘。',
    '攻击 16 → 虚弱后 12 → 减伤后 9',
  ],
  惯性: [
    '每层允许把最多 8 点剩余护盾带到下回合，持续到本场战斗结束。',
    '剩 13 盾，惯性 1 层 → 保留 8 盾',
  ],
  力量: [
    '敌方每层力量增加每段攻击的基础伤害，再计算难度和减伤。',
    '力量 +2，三段攻击共多 6 点基础伤害。',
  ],
  蓄力: [
    `闪电牌答对追加效果，答错保留基础效果。进阶、稀有和升级牌必亮，其他牌每回合各有 ${BASIC_CHARGE_CHANCE * 100}% 概率点亮。`,
    '回合开始能出牌，就至少有一张能蓄力。',
  ],
  考点护盾: [
    '每人每回合可对同一护盾免费答题一次。答对破一层，最后一层破碎时使目标易伤。',
    '先破盾，再用高伤害攻击。',
  ],
  能量: [
    '每回合开始回复能量，多余能量通常不保留。直接打出和蓄力的费用相同。',
    '单人 3 点　·　组队领队 3 点、队员 2 点',
  ],
  抽牌消耗: [
    '抽牌堆空时洗回弃牌。精简优先消耗未升级的初始牌。消耗牌和定律牌本场不再抽到。手牌上限 10 张。',
    '谐振飞轮每洗牌回 1 能量。试试交替打出两张抽 1 的牌。',
  ],
  终端速度: [
    '每层让你在后续每回合开始时多抽 1 张牌，并获得 3 点护盾。',
    '2 层 → 多抽 2 张、护盾 +6',
  ],
  首领应对: [
    '首领某些招式有化解条件。出牌满足条件后，本次重击减半，或少打一次。',
    '进阶和 A★ 档首领半血后攻击提高 15%。',
  ],
  答题接力: [
    '把题交给空闲队友，倒计时继续。每道题只能交接一次，成绩归答题者。',
    '答对加成仍作用在出牌者的卡上。',
  ],
  协作支援: [
    '答对增加 1 协作点，最多 3 点。每人每轮能支援一次。全队共享生命和护盾。',
    '1 点换 5 盾　·　2 点换 1 能量',
  ],
} as const;
export type Mechanic = keyof typeof rules;
export const topics = Object.keys(rules) as Mechanic[];

const effects: Partial<Record<EffectType, Mechanic>> = {
  purge: '抽牌消耗',
  per_exhaust: '抽牌消耗',
  rebound: '抽牌消耗',
  combo_hit: '抽牌消耗',
  gain_momentum: '动量',
  multiply_momentum: '动量',
  spend_momentum: '动量',
  decay: '衰变',
  apply_turbulence: '湍流',
  apply_stress: '易伤',
  apply_damping: '虚弱',
  voltage: '电压',
  discharge: '电压',
  flux_guard: '电压',
  phase_guard: '相位',
  phase_strike: '相位',
  shift_phase: '相位',
  gain_cushion_turns: '减伤',
  gain_elastic_store: '弹性储能',
  gain_terminal_velocity: '终端速度',
  buffer: '护盾',
  damage_from_buffer: '护盾',
  draw: '抽牌消耗',
  energy: '能量',
};

export function relatedMechanics(card: CardInstance, def: CardDef) {
  const stats = getCardStats(def, card.upgraded);
  const all = [...stats.baseEffects, ...(stats.chargeBonusEffects ?? [])];
  const found = new Set<Mechanic>();
  if (def.grantsInertia) found.add('惯性');
  for (const e of all) if (effects[e.type]) found.add(effects[e.type]!);
  if (def.exhaustOnPlay || def.category === 'power') found.add('抽牌消耗');
  const priority: Mechanic[] = [
    '衰变',
    '湍流',
    '动量',
    '惯性',
    '终端速度',
    '电压',
    '相位',
    '易伤',
    '虚弱',
    '减伤',
    '弹性储能',
  ];
  return [...new Set([...priority.filter((k) => found.has(k)), ...found, '蓄力' as const])];
}

export interface GuideContext {
  run?: RunState;
  enemy?: EnemyInstance;
  card?: CardInstance;
  def?: CardDef;
  topic?: Mechanic;
}

export function guideState(ctx: GuideContext = {}) {
  const { run, enemy, card, def } = ctx;
  const related = card && def ? relatedMechanics(card, def) : [];
  const first =
    ctx.topic ??
    related[0] ??
    (enemy?.statuses.decay
      ? '衰变'
      : enemy?.statuses.turbulence
        ? '湍流'
        : run?.battle?.playerStatuses.momentum
          ? '动量'
          : enemy?.topicShield && !enemy.topicShield.shattered
            ? '考点护盾'
            : run?.battle
              ? '蓄力'
              : '动量');
  return { ...ctx, related, selected: first, example: undefined as number | undefined };
}
export type Guide = ReturnType<typeof guideState>;

export function explainRule(g: Guide) {
  const { run: r, enemy: e, selected: key } = g;
  const b = r?.battle,
    ps = b?.playerStatuses;
  const catalog: GameCatalog | undefined = r ? getCatalogForUnit(r.unitId) : undefined;
  const has = (tag: RelicEffectTag) => !!r && hasRelicEffect(r, catalog, tag);
  let [rule, example]: [string, string] = [...rules[key]];
  let live = '';
  const keep = has('momentum_no_decay_start2');
  const phase = has('tuning') ? 6 : 3;
  if (key === '动量' && keep)
    rule = rule.replace('自己回合结束减 1 层。', '气垫导轨使回合末动量不减少。');
  if (key === '易伤' && has('stress_80_shatter_plus8')) {
    rule = rule.replace('50%', '80%（螺旋测微器）');
    example = '基础伤害 10 → 18';
  }
  if (key === '电压' && has('recapture')) rule = rule.replace('清空电压', '保留 1 档电压');
  if (key === '相位') example = `平衡位攻击 +${phase}　·　端点护盾 +${phase}`;
  if (r && b && ps && catalog) {
    switch (key) {
      case '动量':
        live = `当前 ${ps.momentum} 层　·　回合末剩 ${remainingMomentum(ps.momentum, keep)} 层`;
        break;
      case '衰变':
      case '湍流':
        if (e) {
          const s = e.statuses;
          const next = key === '衰变' ? remainingDecay(s.decay) : Math.max(0, s.turbulence - 1);
          live = `${key} ${key === '衰变' ? s.decay : s.turbulence} → ${next} 层　·　预计扣 ${ongoingDamage(e, true)} 血${s.decay && s.turbulence ? '（合计）' : ''}`;
        }
        break;
      case '电压':
        live = `当前 ${ps.voltage}/4 档　·　放电额外 +${ps.voltage ** 2}`;
        break;
      case '相位':
        live = ps.phase === 'centre' ? '当前在平衡位' : '当前在端点';
        break;
      case '易伤':
        live = `目标易伤剩余 ${e?.statuses.stressTurns ?? 0} 回合`;
        break;
      case '虚弱':
        live = `我方 ${ps.weakenedTurns} 回合　·　目标 ${e?.statuses.dampingTurns ?? 0} 回合`;
        break;
      case '弹性储能':
        live = `当前储能 ${ps.elasticStore}`;
        break;
      case '护盾': {
        const dmg = b.enemies.reduce((v, t) => v + (t.hp ? forecast(r, b, t).total : 0), 0);
        live = `护盾 ${b.playerBuffer}　·　预计失去 ${Math.max(0, dmg - b.playerBuffer)} 点生命`;
        break;
      }
      case '减伤':
        live = `剩余 ${ps.cushionTurns} 回合`;
        break;
      case '惯性':
        live = `当前 ${ps.inertia} 层　·　最多保留 ${8 * ps.inertia} 盾`;
        break;
      case '力量':
        live = `敌方力量 +${e?.statuses.strength ?? 0}`;
        break;
      case '蓄力':
        live = `本手闪电牌 ${b.hand.filter((c) => canChargeCard(b, c, getCardDef(catalog, c.defId))).length} 张`;
        break;
      case '考点护盾': {
        const s = e?.topicShield;
        live =
          s && !s.shattered
            ? `剩 ${s.chargesRemaining} 层　·　减伤 ${Math.round(s.damageReductionRatio * 100)}%`
            : '目标无考点护盾';
        break;
      }
      case '能量':
        live =
          `当前能量 ${b.energy}` +
          (b.circuit
            ? '　·　洗牌 ' + b.circuit.shuffles + ' 次　·　回路回能 +' + b.circuit.energyGained
            : '');
        break;
      case '抽牌消耗':
        live = `抽牌堆 ${b.drawPile.length}　·　弃牌堆 ${b.discardPile.length}　·　消耗 ${b.exhaustPile.length}`;
        break;
      case '终端速度':
        live = `当前 ${ps.terminalVelocity} 层`;
        break;
      case '首领应对':
        live = (e && bossTactic(e, b)?.hint) || '当前招式没有特殊条件';
        break;
    }
  }
  return { rule, example, live };
}

export function decaySequence(stacks: number): number[] {
  const values: number[] = [];
  while (stacks >= 1 && values.length < 8) {
    values.push(stacks);
    stacks = remainingDecay(stacks);
  }
  return values;
}

/** Only the example counter changes here. The live battle is read-only. */
export function drawGuide(p: Paint, g: Guide, close: Tap) {
  const top = Math.max(12, p.top),
    h = Math.min(650, p.h - top - 12),
    y = top + (p.h - top - h) / 2;
  const { selected: key } = g;
  const { rule, example, live } = explainRule(g);
  p.c.fillStyle = '#02091dea';
  p.c.fillRect(0, 0, 430, p.h);
  p.rect(10, y, 410, h, C.bg, C.line, 19);
  p.label('机制说明', 28, y + 33, 21, C.ink, 750);
  const context = g.def?.name || g.enemy?.name || '';
  p.label(context, 130, y + 34, 13, C.soft, 500, 'left', 190);
  p.button('返回', 332, y + 12, 72, 42, close, 'plain', 14);
  const step = Math.min(53, Math.floor((h - 358) / 5));
  const grid = y + h - step * 5 - 10;
  const row = y + 68,
    cardH = grid - row - 16;
  p.rect(24, row, 382, cardH, C.panel, C.line, 16);
  const demo = key === '动量' || key === '衰变';
  p.label(key, 41, row + 31, 22, C.gold, 800);
  if (live) p.label(live, 390, row + 31, 13, C.teal, 650, 'right', key.length > 2 ? 232 : 274);
  const baseY = row + cardH;
  p.para(rule, 42, row + 71, 344, 15.5, C.ink, 23, 4, 550);
  if (demo) {
    const momentum = key === '动量';
    const stacks =
      g.example ??
      (momentum ? g.run?.battle?.playerStatuses.momentum || 3 : g.enemy?.statuses.decay || 9);
    const cap = momentum ? MOMENTUM_CAP : 99;
    const decrement =
      stacks > 1
        ? () => {
            g.example = stacks - 1;
          }
        : undefined;
    const increment =
      stacks < cap
        ? () => {
            g.example = stacks + 1;
          }
        : undefined;
    p.rect(37, baseY - 144, 356, 128, C.deep, '', 12);
    p.label(momentum ? '单段示例' : '无考点护盾示例', 51, baseY - 114, 13, C.soft, 600);
    p.button('−', 225, baseY - 134, 43, 40, decrement, 'plain', 20);
    p.label(stacks + ' 层', 302, baseY - 113, 15, C.gold, 700, 'center', 59);
    p.button('+', 337, baseY - 134, 43, 40, increment, 'plain', 20);
    if (momentum) {
      p.label(
        '基础 6   +   动量 ' + stacks + '   =   ' + (6 + stacks),
        215,
        baseY - 55,
        20,
        C.teal,
        700,
        'center',
        316,
      );
    } else {
      const values = decaySequence(stacks),
        w = Math.min(80, 326 / values.length);
      values.forEach((v, i) => {
        const X = 215 + (i - (values.length - 1) / 2) * w;
        p.label('第' + (i + 1) + '轮', X, baseY - 72, 12, C.soft, 500, 'center', w - 6);
        p.label('−' + v, X, baseY - 46, 18, C.red, 750, 'center', w - 6, true);
        if (i !== values.length - 1)
          p.label('›', X + w / 2, baseY - 46, 16, C.muted, 600, 'center', 10);
      });
    }
  } else {
    p.rect(37, baseY - 103, 356, 85, C.deep, '', 12);
    p.para(example, 53, baseY - (example.length > 20 ? 71 : 60), 324, 15, C.teal, 21, 3, 600);
  }
  topics.forEach((entry, i) => {
    const x = 25 + (i % 4) * 97,
      Y = grid + Math.floor(i / 4) * step;
    p.button(
      entry,
      x,
      Y,
      89,
      step - 7,
      () => {
        g.selected = entry;
        g.example = undefined;
      },
      entry === key ? C.teal : 'plain',
      14,
    );
    if (entry !== key && g.related.includes(entry)) p.dot(x + 79, Y + 9, 3, C.gold);
  });
}
