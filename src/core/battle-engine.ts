import {
  resetCircuit,
  drawCards,
  exhaust,
  purge,
  onPlay,
  afterPlay,
  shift,
  discharge,
} from './circuits.js';
import { routeIndex, combatDepth, routeStudy, currentUnit, questionFloor } from './expedition.js';
import { inferBaseUnitFromTopic } from './types.js';
export { drawCards } from './circuits.js';
import { noteImpact } from './impacts.js';
import { validateQuizSubmission } from './generators.js';
import { enemyHealth, forecast, questionTime } from './difficulty.js';
import { SeededRng } from './prng.js';
import { drawQuestion } from './question-engine.js';
import type {
  BattleState,
  CardDef,
  CardEffect,
  CardInstance,
  EnemyDef,
  EnemyInstance,
  LabEventDef,
  McqQuestion,
  Question,
  QuizSubmission,
  QuizValidationResult,
  RelicDef,
  RelicEffectTag,
  RunState,
} from './types.js';

export interface GameCatalog {
  cards: CardDef[];
  relics: RelicDef[];
  enemies: EnemyDef[];
  events: LabEventDef[];
  questions: McqQuestion[];
}

export type WrongQuestionRecorder = (question: Question, userSummary: string) => void;

const LEGACY_RELIC_TAG_MAP: Record<string, RelicEffectTag> = {
  relic_vernier_caliper: 'first_attack_plus3',
  relic_photogate: 'turn1_draw2_energy1',
  relic_ticker_timer: 'quiz_time_plus5_block3',
  relic_air_track: 'momentum_no_decay_start2',
  relic_spring_dynamometer: 'start_block6_store4',
  relic_micrometer: 'stress_80_shatter_plus8',
  relic_stokes_viscometer: 'start_enemy_damping2',
  relic_newton_cradle: 'first_quiz_energy1_draw1',
  relic_plummet_line: 'maxhp12_rest36',
  relic_joule_calorimeter: 'win_heal5_gold12',
};

export function getCardDef(catalog: GameCatalog, defId: string): CardDef {
  const found = catalog.cards.find((c) => c.id === defId);
  if (!found) throw new Error(`CardDef not found: ${defId}`);
  return found;
}

export function getCardStats(def: CardDef, upgraded: boolean) {
  return upgraded ? def.upgraded : def.base;
}

export function hasFixedCharge(card: CardInstance, def: CardDef): boolean {
  return card.upgraded || def.rarity === 'uncommon' || def.rarity === 'rare';
}

/** Describes the bolt on the card. Energy and action ownership are checked separately. */
export function canChargeCard(battle: BattleState, card: CardInstance, def: CardDef): boolean {
  return def.canCharge && (hasFixedCharge(card, def) || !!battle.litCardUids?.includes(card.uid));
}

export const BASIC_CHARGE_CHANCE = 0.5;
export const MOMENTUM_CAP = 25;

export const remainingMomentum = (stacks: number, keep: boolean) =>
  Math.max(0, stacks - (keep ? 0 : 1));
export const remainingDecay = (stacks: number) => Math.floor(stacks / 2);

/** Called after the enemy acts. The preview also accounts for a scheduled shield recharge. */
export function ongoingDamage(enemy: EnemyInstance, preview = false): number {
  const shield = enemy.topicShield;
  const active =
    shield && (!shield.shattered || (preview && enemy.nextMove.intent === 'recharge_shield'));
  const reduction = active ? shield.damageReductionRatio : 0;
  return Math.round((enemy.statuses.turbulence + enemy.statuses.decay) * (1 - reduction));
}

export function rollTurnCharges(run: RunState, battle: BattleState, catalog: GameCatalog): void {
  // A separate stream keeps the question, shuffle and reward sequences intact. Roll by
  // copy only once, so redrawing the same card or opening the save cannot reroll it.
  const rng = new SeededRng(`${run.seedString}:lightning:${run.floor}:${battle.turn}`);
  const lit: string[] = [];
  battle.litCardUids = lit;
  const affordable: string[] = [];
  let ready = false;
  for (const pile of [battle.hand, battle.drawPile, battle.discardPile]) {
    for (const card of pile) {
      const def = getCardDef(catalog, card.defId);
      if (!def.canCharge) continue;
      if (
        !hasFixedCharge(card, def) &&
        (rng.next() < BASIC_CHARGE_CHANCE || card.uid === battle.pendingQuiz?.cardUid)
      )
        lit.push(card.uid);
      if (pile === battle.hand && getCardStats(def, card.upgraded).cost <= battle.energy) {
        if (canChargeCard(battle, card, def)) ready = true;
        else affordable.push(card.uid);
      }
    }
  }
  // Guarantee an option at the start of a playable turn, without capping the number of bolts.
  if (!ready && affordable.length) lit.push(rng.pick(affordable));
}

export function hasRelic(run: RunState, relicId: string): boolean {
  return run.relicIds.includes(relicId);
}

export function getRelicByEffect(
  run: RunState,
  catalog: GameCatalog | undefined,
  tag: RelicEffectTag,
): RelicDef | undefined {
  for (const id of run.relicIds) {
    const def = catalog?.relics.find((r) => r.id === id);
    if (def?.effectTag === tag) return def;
    if (!def?.effectTag && LEGACY_RELIC_TAG_MAP[id] === tag) {
      return (
        def ?? {
          id,
          name: id,
          topic: 'quantities_vectors',
          rarity: 'common',
          price: 0,
          description: '',
          physicsNote: '',
          effectTag: tag,
        }
      );
    }
  }
  return undefined;
}

export function hasRelicEffect(
  run: RunState,
  catalog: GameCatalog | undefined,
  tag: RelicEffectTag,
): boolean {
  return Boolean(getRelicByEffect(run, catalog, tag));
}

export function createBattleState(
  run: RunState,
  enemyDefs: EnemyDef[],
  catalog: GameCatalog,
  rng: SeededRng,
  cooperative = false,
): BattleState {
  const enemies: EnemyInstance[] = enemyDefs.map((def, idx) => {
    const firstMove = def.moves[0]!;
    const maxHp = enemyHealth(run, def, cooperative);
    const lateBoss = run.itinerary && def.tier === 'boss' && combatDepth(run) >= 3;
    const layers =
      (def.topicShield?.chargesRequired ?? 0) +
      (run.rank === 'star' && def.tier === 'boss' ? 1 : 0) +
      (lateBoss ? 1 : 0);
    return {
      uid: `E${idx + 1}_${def.id}`,
      defId: def.id,
      name: def.name,
      tier: def.tier,
      topic: def.topic,
      hp: maxHp,
      maxHp,
      buffer: 0,
      statuses: {
        strength: 0,
        dampingTurns: hasRelicEffect(run, catalog, 'start_enemy_damping2') ? 2 : 0,
        stressTurns: hasRelicEffect(run, catalog, 'scatter') ? 1 : 0,
        turbulence: 0,
        decay: 0,
      },
      moveIndex: 0,
      nextMove: firstMove,
      topicShield: def.topicShield
        ? {
            topic: def.topicShield.topic,
            chargesRemaining: layers,
            maxCharges: layers,
            damageReductionRatio: def.topicShield.damageReductionRatio,
            shatterDamageBonus: def.topicShield.shatterDamageBonus,
            shattered: false,
            cooldownThisTurn: false,
          }
        : undefined,
    };
  });

  const battle: BattleState = {
    turn: 0,
    energy: 3,
    maxEnergy: 3,
    playerBuffer: hasRelicEffect(run, catalog, 'start_block6_store4') ? 6 : 0,
    playerStatuses: {
      momentum: hasRelicEffect(run, catalog, 'momentum_no_decay_start2') ? 2 : 0,
      cushionTurns: 0,
      terminalVelocity: 0,
      elasticStore: hasRelicEffect(run, catalog, 'start_block6_store4') ? 4 : 0,
      inertia: 0,
      weakenedTurns: 0,
      voltage:
        (hasRelicEffect(run, catalog, 'hall_probe') ? 1 : 0) +
        (hasRelicEffect(run, catalog, 'starter_charge') ? 3 : 0),
      phase: 'centre',
    },
    drawPile: rng.shuffle(run.deck.map((c) => ({ ...c }))),
    hand: [],
    discardPile: [],
    exhaustPile: [],
    enemies,
    pendingQuiz: null,
    firstAttackUsedThisTurn: false,
    quizAnsweredThisTurn: 0,
    chargesUsed: 0,
    playsThisTurn: 0,
    damageThisTurn: 0,
    discharged: false,
    quizStreak: 0,
    quizWins: 0,
    battleLog: ['实验遭遇开始！观察敌人意图，灵活运用蓄力答题或直接出牌。'],
    victory: false,
    defeat: false,
  };

  if (run.itinerary) {
    const stance = run.mapNodes.find(
      (node) =>
        node.visited && node.lane !== undefined && routeIndex(run, node.floor) === routeIndex(run),
    )?.lane;
    if (stance === 0) battle.playerStatuses.momentum += 2;
    if (stance === 2) battle.playerBuffer += 8;
    startPlayerTurn(run, battle, catalog, rng, true);
    if (stance === 1) battle.energy++;
  } else startPlayerTurn(run, battle, catalog, rng, true);
  return battle;
}

function logBattle(battle: BattleState, msg: string): void {
  battle.battleLog.push(msg);
  if (battle.battleLog.length > 24) {
    battle.battleLog.shift();
  }
}

export function startPlayerTurn(
  run: RunState,
  battle: BattleState,
  catalog: GameCatalog,
  rng: SeededRng,
  isFirstTurn = false,
): void {
  battle.turn += 1;
  resetCircuit(run, battle);
  battle.firstAttackUsedThisTurn = false;
  battle.quizAnsweredThisTurn = 0;
  battle.chargesUsed = battle.playsThisTurn = battle.damageThisTurn = 0;
  battle.discharged = false;

  if (!isFirstTurn) {
    const retainCap = battle.playerStatuses.inertia * 8;
    battle.playerBuffer = retainCap > 0 ? Math.min(battle.playerBuffer, retainCap) : 0;
  }

  if (!isFirstTurn) {
    battle.playerStatuses.phase = battle.playerStatuses.phase === 'centre' ? 'edge' : 'centre';
  }
  if (isFirstTurn && hasRelicEffect(run, catalog, 'starter_charge')) battle.playerBuffer += 3;
  if (battle.playerStatuses.phase === 'edge' && hasRelicEffect(run, catalog, 'absorb'))
    battle.playerBuffer += 4;
  if (run.hp * 2 <= run.maxHp && hasRelicEffect(run, catalog, 'cooling')) battle.playerBuffer += 3;
  battle.energy = battle.maxEnergy;
  let drawCount = 5 + battle.playerStatuses.terminalVelocity;
  if (battle.turn % 2 === 0 && hasRelicEffect(run, catalog, 'orbit')) drawCount += 2;

  const turn1Relic = isFirstTurn
    ? getRelicByEffect(run, catalog, 'turn1_draw2_energy1')
    : undefined;
  if (turn1Relic) {
    battle.energy += 1;
    drawCount += 2;
    logBattle(battle, `【${turn1Relic.name}】触发：首回合 +1 能量，多抽 2 张牌！`);
  }

  if (battle.playerStatuses.terminalVelocity > 0) {
    const bonusBuf = battle.playerStatuses.terminalVelocity * 3;
    battle.playerBuffer += bonusBuf;
  }

  if (battle.playerStatuses.cushionTurns > 0) {
    battle.playerBuffer += 4;
  }

  for (const enemy of battle.enemies) {
    if (enemy.hp > 0 && enemy.topicShield) {
      enemy.topicShield.cooldownThisTurn = false;
    }
  }

  drawCards(battle, drawCount, rng);
  rollTurnCharges(run, battle, catalog);
}

function findTargetEnemy(battle: BattleState, targetEnemyUid?: string): EnemyInstance | undefined {
  if (targetEnemyUid) {
    const exact = battle.enemies.find((e) => e.uid === targetEnemyUid && e.hp > 0);
    if (exact) return exact;
  }
  return battle.enemies.find((e) => e.hp > 0);
}

// A seat owns its board even when enemies are shared. Keep this synchronous
// action's multiplier off the board so saves and replay snapshots stay clean.
type FusionStrike = { factor: 6 | 12; spent: boolean };
const fusionStrikes = new WeakMap<BattleState, FusionStrike>();

export function withFusionStrike<T>(
  battle: BattleState,
  factor: 1 | 6 | 12,
  callback: () => T,
): { result: T; spent: boolean } {
  // Only the outer call owns the charge if the same action is wrapped twice.
  if ((factor !== 6 && factor !== 12) || fusionStrikes.has(battle))
    return { result: callback(), spent: false };
  const strike: FusionStrike = { factor, spent: false };
  fusionStrikes.set(battle, strike);
  try {
    const result = callback();
    return { result, spent: strike.spent };
  } finally {
    fusionStrikes.delete(battle);
  }
}

// Capture once per card, including both parts of a charge. Secondary hits
// still get fusion even when they skip normal attack bonuses such as momentum.
function cardStrike(run: RunState, battle: BattleState, def: CardDef, catalog: GameCatalog) {
  const attack = def.category === 'attack';
  const active = attack ? fusionStrikes.get(battle) : undefined;
  const fusion = active?.spent ? undefined : active;
  return (target: EnemyInstance, damage: number, useAttackBonuses = attack) =>
    applyDamageToEnemy(run, battle, target, damage, useAttackBonuses, catalog, fusion);
}

function applyDamageToEnemy(
  run: RunState,
  battle: BattleState,
  enemy: EnemyInstance,
  rawDamage: number,
  useAttackBonuses: boolean,
  catalog: GameCatalog,
  fusion?: FusionStrike,
): number {
  let dmg = rawDamage;

  if (useAttackBonuses) {
    dmg += battle.playerStatuses.momentum;
    if (battle.playerStatuses.elasticStore > 0) {
      dmg += battle.playerStatuses.elasticStore;
      battle.playerStatuses.elasticStore = 0;
    }
    if (!battle.firstAttackUsedThisTurn && hasRelicEffect(run, catalog, 'first_attack_plus3')) {
      dmg += 3;
    }
    if (!battle.firstAttackUsedThisTurn) {
      if (hasRelicEffect(run, catalog, 'hall_probe')) dmg += 2;
      if (hasRelicEffect(run, catalog, 'geiger')) enemy.statuses.decay += 2;
      if (battle.playerStatuses.voltage && hasRelicEffect(run, catalog, 'tracks'))
        enemy.statuses.turbulence += 2;
    }
    battle.firstAttackUsedThisTurn = true;

    if (battle.playerStatuses.weakenedTurns > 0) {
      dmg *= 0.75;
    }
    if (enemy.statuses.stressTurns > 0) {
      dmg *= hasRelicEffect(run, catalog, 'stress_80_shatter_plus8') ? 1.8 : 1.5;
    }
  }

  if (fusion) dmg *= fusion.factor;
  if (enemy.topicShield && !enemy.topicShield.shattered) {
    dmg *= 1 - enemy.topicShield.damageReductionRatio;
  }

  const finalDmg = Math.max(0, Math.round(dmg));
  // A positive hit spends the charge even if ordinary block absorbs all of it.
  if (fusion && finalDmg > 0) fusion.spent = true;
  const absorbed = Math.min(enemy.buffer, finalDmg);
  enemy.buffer -= absorbed;
  const hpLoss = finalDmg - absorbed;
  noteImpact(battle, 'strike', enemy.uid, Math.min(hpLoss, enemy.hp), absorbed);
  battle.damageThisTurn += Math.min(hpLoss, enemy.hp);
  enemy.hp = Math.max(0, enemy.hp - hpLoss);

  if (enemy.hp === 0) {
    run.stats.enemiesDefeated += 1;
    if (enemy.tier === 'elite') {
      run.stats.elitesDefeated += 1;
    }
    logBattle(battle, `${enemy.name} 被击溃！`);
  }

  return finalDmg;
}

function executeCardEffects(
  run: RunState,
  battle: BattleState,
  effects: readonly CardEffect[],
  targetEnemyUid: string | undefined,
  rng: SeededRng,
  strike: ReturnType<typeof cardStrike>,
  catalog: GameCatalog,
): void {
  for (const ef of effects) {
    const ps = battle.playerStatuses;
    switch (ef.type) {
      case 'purge':
        purge(battle, ef.value, catalog, rng);
        break;
      case 'combo_hit':
      case 'per_exhaust': {
        const target = findTargetEnemy(battle, targetEnemyUid);
        const n = ef.type === 'combo_hit' ? battle.playsThisTurn : battle.exhaustPile.length;
        if (target && n) strike(target, n * ef.value, false);
        break;
      }
      case 'rebound':
        if (battle.circuit) battle.circuit.rebound += ef.value;
        break;
      case 'voltage':
        ps.voltage = Math.min(4, ps.voltage + ef.value);
        break;
      case 'flux_guard':
        battle.playerBuffer += ef.value + ps.voltage;
        break;
      case 'phase_guard':
        battle.playerBuffer +=
          ef.value + (ps.phase === 'edge' ? (hasRelicEffect(run, catalog, 'tuning') ? 6 : 3) : 0);
        break;
      case 'shift_phase':
        shift(battle, rng);
        ps.phase = ps.phase === 'edge' ? 'centre' : 'edge';
        if (hasRelicEffect(run, catalog, 'split_light')) ps.elasticStore += 3;
        break;
      case 'phase_strike':
      case 'discharge': {
        const target = findTargetEnemy(battle, targetEnemyUid);
        const release = ef.type === 'discharge';
        const extra = release
          ? ps.voltage ** 2
          : ps.phase === 'centre'
            ? hasRelicEffect(run, catalog, 'tuning')
              ? 6
              : 3
            : 0;
        if (target) strike(target, ef.value + extra, true);
        if (release && ps.voltage) {
          ps.voltage = hasRelicEffect(run, catalog, 'recapture') ? 1 : 0;
          discharge(battle);
          battle.discharged = true;
          if (hasRelicEffect(run, catalog, 'trace')) drawCards(battle, 1, rng);
          if (hasRelicEffect(run, catalog, 'inductor')) battle.playerBuffer += 5;
        }
        logBattle(
          battle,
          release ? `放电 · 电压平方追加 ${extra}` : `简谐冲击 · 相位追加 ${extra}`,
        );
        break;
      }
      case 'spend_momentum': {
        const target = findTargetEnemy(battle, targetEnemyUid);
        if (target && ps.momentum) strike(target, ps.momentum * ef.value, false);
        ps.momentum = 0;
        break;
      }
      case 'decay': {
        const target = findTargetEnemy(battle, targetEnemyUid);
        if (target) target.statuses.decay += ef.value;
        break;
      }
      case 'damage': {
        const target = findTargetEnemy(battle, targetEnemyUid);
        if (target) {
          const dealt = strike(target, ef.value);
          logBattle(battle, `对 ${target.name} 造成 ${dealt} 点伤害。`);
        }
        break;
      }
      case 'damage_all': {
        for (const enemy of battle.enemies) {
          if (enemy.hp > 0) {
            strike(enemy, ef.value);
          }
        }
        logBattle(battle, `全场冲击造成基准 ${ef.value} 点伤害。`);
        break;
      }
      case 'damage_from_buffer': {
        const target = findTargetEnemy(battle, targetEnemyUid);
        if (target) {
          const raw = battle.playerBuffer * ef.value;
          const dealt = strike(target, raw, true);
          logBattle(battle, `借缓冲势能对 ${target.name} 倾泻 ${dealt} 点伤害！`);
        }
        break;
      }
      case 'buffer': {
        battle.playerBuffer += ef.value;
        break;
      }
      case 'draw': {
        drawCards(battle, ef.value, rng);
        break;
      }
      case 'energy': {
        battle.energy += ef.value;
        break;
      }
      case 'gain_momentum': {
        ps.momentum = Math.min(MOMENTUM_CAP, ps.momentum + ef.value);
        break;
      }
      case 'multiply_momentum': {
        battle.playerStatuses.momentum = Math.min(
          MOMENTUM_CAP,
          battle.playerStatuses.momentum * ef.value,
        );
        break;
      }
      case 'gain_cushion_turns': {
        battle.playerStatuses.cushionTurns += ef.value;
        break;
      }
      case 'gain_terminal_velocity': {
        battle.playerStatuses.terminalVelocity += ef.value;
        break;
      }
      case 'gain_elastic_store': {
        battle.playerStatuses.elasticStore += ef.value;
        break;
      }
      case 'apply_damping': {
        const target = findTargetEnemy(battle, targetEnemyUid);
        if (target) {
          target.statuses.dampingTurns += ef.value;
        }
        break;
      }
      case 'apply_stress': {
        const target = findTargetEnemy(battle, targetEnemyUid);
        if (target) {
          target.statuses.stressTurns += ef.value;
        }
        break;
      }
      case 'apply_turbulence': {
        const target = findTargetEnemy(battle, targetEnemyUid);
        if (target) {
          target.statuses.turbulence += ef.value;
        }
        break;
      }
      case 'heal': {
        run.hp = Math.min(run.maxHp, run.hp + ef.value);
        break;
      }
    }
  }

  checkBattleVictory(run, battle, catalog);
}

export function checkBattleVictory(run: RunState, battle: BattleState, catalog: GameCatalog): void {
  if (!battle.victory && battle.enemies.every((e) => e.hp <= 0)) {
    battle.victory = true;
    battle.pendingQuiz = null;
    if (hasRelicEffect(run, catalog, 'win_heal5_gold12')) {
      run.hp = Math.min(run.maxHp, run.hp + 5);
    }
    if (run.hp * 2 <= run.maxHp && hasRelicEffect(run, catalog, 'cryo'))
      run.hp = Math.min(run.maxHp, run.hp + 9);
    if (battle.enemies.some((e) => e.tier === 'elite') && hasRelicEffect(run, catalog, 'survey')) {
      run.hp = Math.min(run.maxHp, run.hp + 6);
      run.gold += 30;
    }
    if (hasRelicEffect(run, catalog, 'species')) run.gold += Math.min(20, 5 * battle.quizWins);
    logBattle(battle, '实验胜利！全部干扰源已清除。');
  }
}

export function playCard(
  run: RunState,
  cardUid: string,
  useCharge: boolean,
  targetEnemyUid: string | undefined,
  catalog: GameCatalog,
  rng: SeededRng,
  // Only used for the validated recorded prefix of a pre-v2.1 co-op replay.
  replayOldCharge = false,
): { startedQuiz: boolean; error?: string } {
  const battle = run.battle;
  if (!battle || battle.victory || battle.defeat) {
    return { startedQuiz: false, error: '战斗已结束' };
  }
  if (battle.pendingQuiz) {
    return { startedQuiz: false, error: '请先完成当前题目' };
  }

  const handIdx = battle.hand.findIndex((c) => c.uid === cardUid);
  if (handIdx === -1) {
    return { startedQuiz: false, error: '手牌中未找到该卡牌' };
  }

  const cardInst = battle.hand[handIdx]!;
  const def = getCardDef(catalog, cardInst.defId);
  const stats = getCardStats(def, cardInst.upgraded);

  if (battle.energy < stats.cost) {
    return { startedQuiz: false, error: '能量不足' };
  }

  if (useCharge) {
    if (!replayOldCharge && !canChargeCard(battle, cardInst, def)) {
      return { startedQuiz: false, error: '本回合这张牌没有闪电，可直接打出' };
    }
    battle.chargesUsed++;
    const question = drawQuestion({
      unitId: currentUnit(run),
      study: routeStudy(run),
      floor: questionFloor(run),
      // A card retained from the last chapter draws from the new chapter's syllabus.
      topic:
        !run.itinerary || inferBaseUnitFromTopic(def.topic) === currentUnit(run)
          ? def.topic
          : undefined,
      purpose: 'charge_card',
      usedQuestionIds: run.usedQuestionIds,
      handcraftedBank: catalog.questions,
      rng,
    });
    battle.pendingQuiz = {
      purpose: 'charge_card',
      question,
      timeLimitSec:
        questionTime(run, question) +
        (hasRelicEffect(run, catalog, 'quiz_time_plus5_block3') ? 5 : 0),
      cardUid,
      targetEnemyUid,
    };
    return { startedQuiz: true };
  }

  // Direct play without quiz
  consumeCardFromHand(battle, handIdx, stats.cost, run, catalog);
  onPlay(run, battle, def, stats.cost, rng);
  if (!run.itinerary) putPlayedCard(battle, cardInst, def, rng);
  if (def.grantsInertia || def.id === 'card_inertia_law' || def.id === 'card_inertia_keep') {
    battle.playerStatuses.inertia += 1;
  }
  logBattle(battle, `打出【${def.name}${cardInst.upgraded ? '+' : ''}】。`);
  executeCardEffects(
    run,
    battle,
    stats.baseEffects,
    targetEnemyUid,
    rng,
    cardStrike(run, battle, def, catalog),
    catalog,
  );

  if (run.itinerary) putPlayedCard(battle, cardInst, def, rng);
  afterPlay(battle, def);
  return { startedQuiz: false };
}

function consumeCardFromHand(
  battle: BattleState,
  handIdx: number,
  cost: number,
  run: RunState,
  catalog: GameCatalog,
): void {
  battle.playsThisTurn++;
  if (battle.playsThisTurn === 3 && hasRelicEffect(run, catalog, 'pressure'))
    battle.playerBuffer += 3;
  battle.energy -= cost;
  battle.hand.splice(handIdx, 1);
}

function putPlayedCard(battle: BattleState, removed: CardInstance, def: CardDef, rng: SeededRng) {
  if (def.exhaustOnPlay || def.category === 'power') {
    exhaust(battle, removed, rng);
  } else {
    battle.discardPile.push(removed);
  }
}

export function startTopicShieldQuiz(
  run: RunState,
  targetEnemyUid: string,
  catalog: GameCatalog,
  rng: SeededRng,
): { startedQuiz: boolean; error?: string } {
  const battle = run.battle;
  if (!battle || battle.victory || battle.defeat) {
    return { startedQuiz: false, error: '战斗已结束' };
  }
  if (battle.pendingQuiz) {
    return { startedQuiz: false, error: '已有进行中的答题' };
  }

  const enemy = battle.enemies.find((e) => e.uid === targetEnemyUid && e.hp > 0);
  if (!enemy || !enemy.topicShield || enemy.topicShield.shattered) {
    return { startedQuiz: false, error: '该目标没有未击破的考点护盾' };
  }
  if (enemy.topicShield.cooldownThisTurn) {
    return { startedQuiz: false, error: '本回合已尝试破解该护盾，下回合可再次尝试' };
  }

  const question = drawQuestion({
    unitId: currentUnit(run),
    study: routeStudy(run),
    floor: questionFloor(run),
    topic: enemy.topicShield.topic,
    purpose: 'topic_shield',
    usedQuestionIds: run.usedQuestionIds,
    handcraftedBank: catalog.questions,
    rng,
  });

  battle.pendingQuiz = {
    purpose: 'topic_shield',
    question,
    timeLimitSec:
      questionTime(run, question, true) +
      (hasRelicEffect(run, catalog, 'quiz_time_plus5_block3') ? 5 : 0),
    targetEnemyUid: enemy.uid,
  };
  return { startedQuiz: true };
}

export function resolveBattleQuiz(
  run: RunState,
  submission: QuizSubmission,
  catalog: GameCatalog,
  rng: SeededRng,
  recordWrong?: WrongQuestionRecorder,
  legacyDraw = false,
): QuizValidationResult {
  const battle = run.battle;
  if (!battle || !battle.pendingQuiz) {
    throw new Error('No pending battle quiz');
  }

  const pending = battle.pendingQuiz;
  battle.pendingQuiz = null;

  const result = validateQuizSubmission(pending.question, submission);
  run.stats.questionsAttempted += 1;
  if (!result.correct) battle.quizStreak = 0;
  if (result.correct) {
    run.stats.questionsCorrect += 1;
  } else if (recordWrong) {
    const userSummary = formatSubmissionSummary(pending.question, submission);
    recordWrong(pending.question, userSummary);
  }

  const applyCorrectQuizRelics = () => {
    battle.quizWins++;
    battle.quizStreak++;
    if (hasRelicEffect(run, catalog, 'sync'))
      battle.playerStatuses.voltage = Math.min(4, battle.playerStatuses.voltage + 1);
    if (battle.quizWins === 1 && hasRelicEffect(run, catalog, 'flash'))
      run.hp = Math.min(run.maxHp, run.hp + 4);
    if (battle.quizStreak % 2 === 0 && hasRelicEffect(run, catalog, 'cycles')) {
      battle.energy += 1;
      drawCards(battle, 1, rng);
    }
    if (hasRelicEffect(run, catalog, 'quiz_time_plus5_block3')) {
      battle.playerBuffer += 3;
    }
    const quizEnergyRelic =
      battle.quizWins === 1
        ? getRelicByEffect(run, catalog, 'first_quiz_energy1_draw1')
        : undefined;
    if (quizEnergyRelic) {
      battle.energy += 1;
      drawCards(battle, 1, rng);
      logBattle(battle, `【${quizEnergyRelic.name}】触发：回复 1 点能量并抽 1 张牌！`);
    }
    battle.quizAnsweredThisTurn += 1;
  };

  if (pending.purpose === 'charge_card' && pending.cardUid) {
    run.stats.chargeAttempts += 1;
    const handIdx = battle.hand.findIndex((c) => c.uid === pending.cardUid);
    if (handIdx !== -1) {
      const cardInst = battle.hand[handIdx]!;
      const def = getCardDef(catalog, cardInst.defId);
      const stats = getCardStats(def, cardInst.upgraded);
      consumeCardFromHand(battle, handIdx, stats.cost, run, catalog);
      // Hold the resolving card out of its own draw, including draws from relics.
      // Previously recorded co-op actions need the exact old shuffle order.
      onPlay(run, battle, def, stats.cost, rng);
      if (legacyDraw) putPlayedCard(battle, cardInst, def, rng);

      if (def.grantsInertia || def.id === 'card_inertia_law' || def.id === 'card_inertia_keep') {
        battle.playerStatuses.inertia += 1;
      }

      // Base effects always resolve even if wrong (§3.2)
      const strike = cardStrike(run, battle, def, catalog);
      executeCardEffects(
        run,
        battle,
        stats.baseEffects,
        pending.targetEnemyUid,
        rng,
        strike,
        catalog,
      );

      if (result.correct) {
        run.stats.chargeCorrect += 1;
        applyCorrectQuizRelics();
        logBattle(battle, `蓄力答对！【${def.name}${cardInst.upgraded ? '+' : ''}】触发强化效果！`);
        if (!battle.victory) {
          const bonusEffects =
            stats.chargeBonusEffects && stats.chargeBonusEffects.length > 0
              ? stats.chargeBonusEffects
              : stats.baseEffects;
          executeCardEffects(
            run,
            battle,
            bonusEffects,
            pending.targetEnemyUid,
            rng,
            strike,
            catalog,
          );
        }
      } else {
        logBattle(battle, `蓄力未命中，【${def.name}】按基础效果结算（无额外惩罚）。`);
      }
      if (!legacyDraw) putPlayedCard(battle, cardInst, def, rng);
      afterPlay(battle, def);
    }
  } else if (pending.purpose === 'topic_shield' && pending.targetEnemyUid) {
    const enemy = battle.enemies.find((e) => e.uid === pending.targetEnemyUid && e.hp > 0);
    if (enemy && enemy.topicShield && !enemy.topicShield.shattered) {
      if (result.correct) {
        applyCorrectQuizRelics();
        enemy.topicShield.chargesRemaining -= 1;
        if (enemy.topicShield.chargesRemaining <= 0) {
          enemy.topicShield.shattered = true;
          run.stats.shieldsShattered += 1;
          const bonusDmg =
            enemy.topicShield.shatterDamageBonus +
            (hasRelicEffect(run, catalog, 'stress_80_shatter_plus8') ? 8 : 0);
          enemy.statuses.stressTurns += 2;
          noteImpact(battle, 'break', enemy.uid, Math.min(enemy.hp, bonusDmg));
          battle.damageThisTurn += Math.min(enemy.hp, bonusDmg);
          enemy.hp = Math.max(0, enemy.hp - bonusDmg);
          logBattle(
            battle,
            `考点护盾彻底击破！${enemy.name} 承受 ${bonusDmg} 点共振伤害并陷入 2 回合应力集中！`,
          );
          if (enemy.hp === 0) {
            run.stats.enemiesDefeated += 1;
            if (enemy.tier === 'elite') run.stats.elitesDefeated += 1;
          }
          checkBattleVictory(run, battle, catalog);
        } else {
          noteImpact(battle, 'crack', enemy.uid, Math.min(enemy.hp, 8));
          battle.damageThisTurn += Math.min(enemy.hp, 8);
          enemy.hp = Math.max(0, enemy.hp - 8);
          if (enemy.hp === 0) {
            run.stats.enemiesDefeated++;
            if (enemy.tier === 'elite') run.stats.elitesDefeated++;
          }
          enemy.topicShield.cooldownThisTurn = true;
          logBattle(
            battle,
            `护盾裂解一层！剩余护盾层数：${enemy.topicShield.chargesRemaining}，造成 8 点共振伤害。`,
          );
          checkBattleVictory(run, battle, catalog);
        }
      } else {
        enemy.topicShield.cooldownThisTurn = true;
        logBattle(battle, '破盾题未答对，护盾保持完整（已收入错题本，下回合可继续破盾）。');
      }
    }
  }

  return result;
}

export function formatSubmissionSummary(question: Question, submission: QuizSubmission): string {
  if (submission.timedOut) return '超时未答';
  if (question.kind === 'mcq') {
    const idx = submission.selectedIndex;
    if (idx === undefined || idx < 0 || idx > 3) return '未选择';
    return `${String.fromCharCode(65 + idx)}. ${question.options[idx]}`;
  }
  return `${submission.numericInput ?? '(空)'} ${submission.selectedUnit ?? '(未选单位)'}`;
}

export function endPlayerTurn(run: RunState, catalog: GameCatalog, rng: SeededRng): void {
  const battle = run.battle;
  if (!battle || battle.victory || battle.defeat || battle.pendingQuiz) return;

  finishHand(run, battle, catalog);
  resolveEnemyTurn(run, battle, catalog, rng);
}

export function finishHand(run: RunState, battle: BattleState, catalog: GameCatalog): void {
  // Discard remaining hand
  while (battle.hand.length > 0) {
    const c = battle.hand.pop()!;
    battle.discardPile.push(c);
  }

  // Resolve boss counters against the value shown before end-of-turn decay.
  if (battle.circuit) battle.circuit.momentumAtEnd = battle.playerStatuses.momentum;
  // Decay player momentum unless holding momentum-retention relic
  battle.playerStatuses.momentum = remainingMomentum(
    battle.playerStatuses.momentum,
    hasRelicEffect(run, catalog, 'momentum_no_decay_start2'),
  );
  if (battle.playerStatuses.weakenedTurns > 0) {
    battle.playerStatuses.weakenedTurns -= 1;
  }
}

export function resolveEnemyTurn(
  run: RunState,
  battle: BattleState,
  catalog: GameCatalog,
  rng: SeededRng,
  observers: BattleState[] = [battle],
): void {
  const notify = (
    kind: 'retaliation' | 'brace' | 'ongoing',
    enemy: string,
    lost = 0,
    blocked = 0,
  ) => {
    for (const board of observers) noteImpact(board, kind, enemy, lost, blocked);
  };
  // Enemy actions
  for (const enemy of battle.enemies) {
    if (enemy.hp <= 0) continue;
    enemy.buffer = 0;

    const move = enemy.nextMove;
    const { hits, damage: dmg, backlash } = forecast(run, battle, enemy);
    if (hits > 0 && move.damage) {
      for (let h = 0; h < hits; h++) {
        const blocked = Math.min(battle.playerBuffer, dmg);
        battle.playerBuffer -= blocked;
        const hpLoss = dmg - blocked;
        if (run.hp > 0) notify('retaliation', enemy.uid, Math.min(run.hp, hpLoss), blocked);
        run.hp = Math.max(0, run.hp - hpLoss);
      }
      logBattle(battle, `${enemy.name} 施放【${move.name}】！`);
    } else {
      notify('brace', enemy.uid);
      logBattle(battle, `${enemy.name} 施放【${move.name}】。`);
    }

    if (backlash) {
      enemy.buffer += backlash.guard;
      enemy.statuses.strength += backlash.strength;
      battle.playerStatuses.weakenedTurns += backlash.weaken;
      logBattle(battle, enemy.name + ' · ' + backlash.label);
    }
    if (move.buffer) {
      enemy.buffer += move.buffer;
    }
    if (move.gainStrength) {
      enemy.statuses.strength += move.gainStrength;
    }
    if (move.applyPlayerDamping) {
      battle.playerStatuses.weakenedTurns += move.applyPlayerDamping;
    }
    if (move.intent === 'recharge_shield' && enemy.topicShield && enemy.topicShield.shattered) {
      enemy.topicShield.shattered = false;
      enemy.topicShield.chargesRemaining = 1;
      logBattle(battle, `${enemy.name} 重新校准了 1 层考点护盾！`);
    }

    // End-of-enemy-turn turbulence DoT
    if (enemy.statuses.turbulence > 0 || enemy.statuses.decay > 0) {
      const tick = ongoingDamage(enemy);
      if (tick) notify('ongoing', enemy.uid, Math.min(enemy.hp, tick));
      enemy.hp = Math.max(0, enemy.hp - tick);
      enemy.statuses.decay = remainingDecay(enemy.statuses.decay);
      enemy.statuses.turbulence = Math.max(0, enemy.statuses.turbulence - 1);
      if (enemy.hp === 0) {
        run.stats.enemiesDefeated += 1;
        if (enemy.tier === 'elite') run.stats.elitesDefeated += 1;
      }
    }
    if (enemy.statuses.dampingTurns > 0) enemy.statuses.dampingTurns -= 1;
    if (enemy.statuses.stressTurns > 0) enemy.statuses.stressTurns -= 1;

    // Advance move pattern
    const enemyDef = catalog.enemies.find((d) => d.id === enemy.defId);
    if (enemyDef && enemyDef.moves.length > 0) {
      enemy.moveIndex = (enemy.moveIndex + 1) % enemyDef.moves.length;
      enemy.nextMove = enemyDef.moves[enemy.moveIndex]!;
    }

    if (run.hp <= 0) {
      battle.defeat = true;
      run.phase = 'defeat';
      run.stats.finishedAtMs = Date.now();
      logBattle(battle, '实验体生命值耗尽，本次爬塔终止。');
      return;
    }
  }

  if (battle.playerStatuses.cushionTurns > 0) {
    battle.playerStatuses.cushionTurns -= 1;
  }

  checkBattleVictory(run, battle, catalog);
  if (!battle.victory && !battle.defeat) {
    startPlayerTurn(run, battle, catalog, rng, false);
  }
}
