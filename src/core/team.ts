import { linkCounters } from './circuits.js';
import { itinerary, layerUnit, localStation, totalLayers, CORE } from './expedition.js';
import { engineIds } from './expansion.js';
import {
  createBattleState,
  finishHand,
  getCardDef,
  playCard,
  resolveBattleQuiz,
  resolveEnemyTurn,
  startPlayerTurn,
  startTopicShieldQuiz,
} from './battle-engine.js';
import { getCatalogForUnit } from './catalog.js';
import { RANKS, RULES, type Rank } from './difficulty.js';
import { SeededRng } from './prng.js';
import {
  addCardToDeck,
  addRelicToRun,
  availableRelics,
  createNewRun,
  withRunRng,
} from './run-engine.js';
import {
  parseUnitMode,
  PHYSICS_UNITS,
  type EnemyDef,
  type PhysicsBaseUnitId,
  type PhysicsUnitId,
  type Question,
  type QuizSubmission,
  type QuizValidationResult,
  type RunState,
} from './types.js';

export type Seat = 0 | 1;
export const ROLES = ['先锋', '守望'] as const;
export const partner = (seat: Seat): Seat => (seat === 0 ? 1 : 0);
export const STAGES = ['观测平台', '分岔轨道', '精英哨站', '星际走廊', '天穹之巅'];
const FLOORS = [3, 6, 9, 12, 15];
export type TeamConfig = { seed: string; unitId: PhysicsUnitId; rank: Rank };
export type TeamAction =
  | { type: 'route'; index: number }
  | { type: 'play'; uid: string; charge: boolean }
  | { type: 'answer'; answer: QuizSubmission }
  | { type: 'aid'; resource: 'energy' | 'guard' }
  | { type: 'reward'; index: number }
  | { type: 'shield' | 'pass' | 'relay' | 'continue' };
export type TeamMove = { seat: Seat; action: TeamAction };
export type TeamSave = {
  version: 2 | 3;
  config: TeamConfig;
  moves: TeamMove[];
  // The prefix imported from v2.0.0 retains its shuffle order on every replay.
  legacyMoves?: number;
  // Only moves recorded before v2.1.0 can request a quiz without a lightning bolt.
  preLightningMoves?: number;
  // Do not add buffs to battles already played on releases through v2.1.2.
  preRelicMoves?: number;
};
export type TeamSession = {
  save: TeamSave;
  players: [RunState, RunState];
  stats: [TeamStats, TeamStats];
  stage: number;
  phase: 'route' | 'battle' | 'rewards' | 'victory' | 'defeat';
  leader: Seat;
  active: Seat;
  synergy: number;
  assisted: [boolean, boolean];
  relayed: boolean;
  answering: Seat | null;
  feedback: {
    seat: Seat;
    charged: boolean;
    question: Question;
    result: QuizValidationResult;
    answer: QuizSubmission;
  } | null;
  elite: boolean;
  eliteRelicId: string | null;
  bossRelicId?: string;
  rewards: [string[], string[]];
  message: string;
};
type TeamStats = { hits: number; attempts: number; correct: number; assists: number; cards: number };
const emptyStats = (): TeamStats => ({ hits: 0, attempts: 0, correct: 0, assists: 0, cards: 0 });
const bonus: Record<PhysicsBaseUnitId, [string, string]> = {
  U1: ['card_notch_stress', 'card_hooke_coil'],
  U4: ['u4_card_flux_cut', 'u4_card_rc_time_const'],
  U5: ['u5_card_beta_penetrate', 'u5_card_thermal_capacity'],
};

export const MAX_MOVES = 6000;
export const teamLength = (t: TeamSession) =>
  t.save.version === 2 ? 5 : totalLayers(t.save.config.unitId) * 3;
export const teamLayer = (t: TeamSession) => Math.floor(t.stage / 3);
export const teamFloor = (t: TeamSession) =>
  t.save.version === 2 ? FLOORS[t.stage]! : teamLayer(t) * 5 + 1 + (t.stage % 3) * 2;
export const teamBoss = (t: TeamSession) => (t.save.version === 2 ? t.stage === 4 : t.stage % 3 === 2);
export function makeTeam({ unitId, seed, rank }: TeamConfig, version: 2 | 3 = 3): TeamSession {
  if (
    typeof unitId !== 'string' ||
    !Object.prototype.hasOwnProperty.call(PHYSICS_UNITS, unitId) ||
    !RANKS.includes(rank) ||
    typeof seed !== 'string' ||
    !seed.length ||
    seed.length > 80
  )
    throw Error('无效的组队信息');
  const units = parseUnitMode(unitId);
  const create = (seat: Seat) => {
    const primary = units[seat ? units.length - 1 : 0]!;
    const run = createNewRun(
      { classic: version === 2, unitId: primary, rank, seedString: seed + '-P' + seat, startedAtMs: 0 },
      getCatalogForUnit(primary),
    );
    run.unitId = unitId;
    if (version === 3) run.itinerary = itinerary(seed, unitId);
    run.mapNodes = [];
    run.hp = run.maxHp = 80;
    run.gold = 0;
    addCardToDeck(run, bonus[primary][seat]);
    // In full IAL both teammates also get one card from the middle unit.
    if (units.length === 3) addCardToDeck(run, bonus.U4[seat]);
    return run;
  };
  return {
    save: {
      version,
      config: { unitId, seed, rank },
      moves: [],
      legacyMoves: 0,
      preLightningMoves: 0,
      preRelicMoves: 0,
    },
    players: [create(0), create(1)],
    stats: [emptyStats(), emptyStats()],
    stage: 0,
    phase: 'route',
    leader: 0,
    active: 0,
    synergy: 1,
    assisted: [false, false],
    relayed: false,
    answering: null,
    feedback: null,
    elite: false,
    eliteRelicId: null,
    rewards: [[], []],
    message: '双人接力 · 共用生命与护盾，各自构筑牌组',
  };
}

export function routeOptions(t: TeamSession) {
  const { seed, unitId } = t.save.config;
  const rng = new SeededRng(seed + '-path-' + t.stage);
  const classic = t.save.version === 2;
  const floor = localStation(teamFloor(t));
  const catalog = getCatalogForUnit(classic ? unitId : layerUnit(unitId, teamLayer(t)), classic);
  const pick = (tier: EnemyDef['tier']) => {
    const pool = catalog.enemies.filter(
      (e) => e.tier === tier && floor >= e.minFloor && floor <= e.maxFloor,
    );
    return rng.pick(pool.length ? pool : catalog.enemies.filter((e) => e.tier === tier));
  };
  if (!classic) {
    if (teamBoss(t))
      return [catalog.enemies.find((e) => e.id === t.players[0].itinerary![teamLayer(t)])!];
    if (t.stage % 3 === 1) return t.stage % 9 === 4 ? [pick('elite')] : [pick('normal'), pick('elite')];
    const normal = catalog.enemies.filter(
      (e) => e.tier === 'normal' && floor >= e.minFloor && floor <= e.maxFloor,
    );
    return rng.sample(normal, 2);
  }
  if (t.stage === 4) return [pick('boss')];
  if (t.stage === 2) return [pick('elite')];
  if (t.stage === 0)
    return rng.sample(
      catalog.enemies.filter((e) => e.tier === 'normal' && floor >= e.minFloor && floor <= e.maxFloor),
      2,
    );
  return [pick('normal'), pick('elite')];
}

function enter(t: TeamSession, def: EnemyDef) {
  const catalog = getCatalogForUnit(t.save.config.unitId);
  t.elite = def.tier === 'elite';
  t.eliteRelicId = null;
  if (t.save.version === 3) delete t.bossRelicId;
  const enemy = { ...def, maxHp: Math.round(def.maxHp * (def.tier === 'boss' ? 1.13 : 1.18)) };
  for (const p of t.players) {
    p.phase = 'battle';
    p.floor = teamFloor(t);
    p.battle = withRunRng(p, (rng) => createBattleState(p, [enemy], catalog, rng, true));
    p.battle.cooperative = true;
    // Preserve a first-turn energy bonus after assigning the asymmetric base energies.
    const bonusEnergy = p.battle.energy - p.battle.maxEnergy;
    p.battle.maxEnergy = p === t.players[t.leader] ? 3 : 2;
    p.battle.energy = p.battle.maxEnergy + bonusEnergy;
  }
  t.phase = 'battle';
  t.active = t.leader;
  t.assisted = [false, false];
  t.relayed = false;
  const a = t.players[t.active].battle!,
    b = t.players[partner(t.active)].battle!;
  a.playerBuffer += b.playerBuffer + 3;
  // Only one enemy list exists for the entire party.
  b.enemies = a.enemies;
  t.players[1].usedQuestionIds = t.players[0].usedQuestionIds;
  t.message = `${ROLES[t.active]}先手 · 两人行动后敌人反击`;
}

function finishFight(t: TeamSession) {
  const run = t.players[t.active];
  if (run.battle?.defeat) {
    t.phase = 'defeat';
    return;
  }
  if (!run.battle?.victory) return;
  if (t.stage === teamLength(t) - 1) {
    if (t.save.version === 3)
      for (const player of t.players) {
        player.stats.bossesDefeated = (player.stats.bossesDefeated ?? 0) + 1;
      }
    t.phase = 'victory';
    return;
  }
  t.phase = 'rewards';
  t.active = t.leader;
  const { seed, unitId } = t.save.config;
  const unit = layerUnit(unitId, teamLayer(t)),
    classic = t.save.version === 2;
  const pool = getCatalogForUnit(classic ? unitId : unit, classic).cards.filter(
    (c) => c.rarity !== 'starter',
  );
  for (const seat of [0, 1] as const) {
    const rng = new SeededRng(seed + '-loot-' + t.stage + '-' + seat);
    const first = rng.pick(pool.filter((c) => c.rarity === (t.elite ? 'rare' : 'uncommon')));
    t.rewards[seat] = [
      first.id,
      ...rng
        .sample(
          pool.filter((c) => c.id !== first.id && c.rarity !== 'rare'),
          2,
        )
        .map((c) => c.id),
    ];
    if (!classic && t.stage % 9 === 0) t.rewards[seat] = engineIds(unit);
    t.players[seat].battle = null;
  }
  if (!classic && teamBoss(t)) {
    const cat = getCatalogForUnit(unitId);
    const shared = teamRelics(t, cat);
    const reward =
      shared.find((r) => r.id === CORE[0]) ??
      (shared.length ? new SeededRng(seed + '-shared-' + t.stage).pick(shared) : undefined);
    t.bossRelicId = reward?.id ?? 'elite_medal_' + teamFloor(t);
    for (const player of t.players) {
      addRelicToRun(player, t.bossRelicId, cat);
      player.hp = Math.min(player.maxHp, player.hp + 18);
      player.stats.bossesDefeated = (player.stats.bossesDefeated ?? 0) + 1;
    }
    t.synergy = 3;
    t.message = '攻克首领 · 生命 +18 · 协作点回满';
    return;
  }
  if (t.elite) t.synergy = Math.min(3, t.synergy + 1);
  t.message = t.elite ? '击败精英 · 稀有卡保底，协作点 +1' : '突破成功 · 双方各选一项补给';
}

function teamRelics(t: TeamSession, cat: ReturnType<typeof getCatalogForUnit>) {
  const other = new Set(availableRelics(t.players[1], cat).map((r) => r.id));
  return availableRelics(t.players[0], cat).filter(
    (r) => other.has(r.id) && r.effectTag !== 'species' && r.effectTag !== 'survey',
  );
}
function awardEliteRelic(t: TeamSession) {
  if (
    !t.elite ||
    t.phase !== 'rewards' ||
    t.eliteRelicId ||
    t.save.moves.length < (t.save.preRelicMoves ?? 0)
  )
    return;
  const { seed, unitId } = t.save.config;
  const cat = getCatalogForUnit(unitId, t.save.version === 2);
  const choices = teamRelics(t, cat);
  if (!choices.length && t.save.version === 2) return;
  const id = choices.length
    ? new SeededRng(seed + '-team-relic-' + t.stage).pick(choices).id
    : 'elite_medal_' + teamFloor(t);
  for (const player of t.players) addRelicToRun(player, id, cat);
  t.eliteRelicId = id;
}

function endTurn(t: TeamSession) {
  const p = t.players[t.active],
    mate = t.players[partner(t.active)];
  const b = p.battle!,
    next = mate.battle!;
  const cat = getCatalogForUnit(p.unitId);
  finishHand(p, b, cat);
  if (t.active === t.leader) {
    next.playerBuffer = b.playerBuffer;
    linkCounters(b, next);
    next.damageThisTurn = b.damageThisTurn;
    next.discharged = b.discharged;
    next.quizAnsweredThisTurn += b.quizAnsweredThisTurn;
    next.playerStatuses.cushionTurns = Math.max(
      next.playerStatuses.cushionTurns,
      b.playerStatuses.cushionTurns,
    );
    // Each player can independently attempt one shield layer.
    for (const e of b.enemies) if (e.topicShield) e.topicShield.cooldownThisTurn = false;
    t.message = `交棒成功 · 已留给队友 ${b.playerBuffer} 点护盾`;
  } else {
    withRunRng(p, (rng) => resolveEnemyTurn(p, b, cat, rng));
    mate.hp = p.hp;
    if (b.defeat) p.stats.finishedAtMs = 0;
    if (b.defeat || b.victory) {
      finishFight(t);
      return;
    }
    next.playerBuffer = 0;
    next.playerStatuses.weakenedTurns = b.playerStatuses.weakenedTurns;
    next.playerStatuses.cushionTurns = b.playerStatuses.cushionTurns;
    withRunRng(mate, (rng) => startPlayerTurn(mate, next, cat, rng));
    next.playerBuffer += b.playerBuffer;
    t.assisted = [false, false];
    t.relayed = false;
    t.message = `第 ${b.turn} 轮 · 可由待机队友发起支援`;
  }
  t.active = partner(t.active);
}

export function teamActor(t: TeamSession): Seat {
  return t.feedback?.seat ?? t.answering ?? t.active;
}
export function teamScore(t: TeamSession): number {
  const [a, b] = t.stats;
  return Math.round(
    (t.stage * 250 +
      (t.phase === 'victory' ? 650 : 0) +
      t.players[0].hp * 3 +
      Math.min(30, a.correct + b.correct) * 18 +
      Math.min(10, a.assists + b.assists) * 15) *
      RULES[t.save.config.rank].score,
  );
}

export function teamStep(t: TeamSession, seat: Seat, action: TeamAction): boolean {
  if (
    (seat !== 0 && seat !== 1) ||
    !action ||
    typeof action !== 'object' ||
    t.save.moves.length >= MAX_MOVES ||
    t.phase === 'victory' ||
    t.phase === 'defeat'
  )
    return false;
  const p = t.players[t.active],
    mate = t.players[partner(t.active)],
    b = p.battle;
  const cat = getCatalogForUnit(p.unitId);
  const stats = t.stats[seat];
  if (action.type === 'aid') {
    if (
      t.phase !== 'battle' ||
      seat === t.active ||
      !b ||
      t.feedback ||
      b.pendingQuiz ||
      t.assisted[seat]
    )
      return false;
    if (action.resource !== 'energy' && action.resource !== 'guard') return false;
    const cost = action.resource === 'energy' ? 2 : 1;
    if (t.synergy < cost) return false;
    t.synergy -= cost;
    stats.assists++;
    t.assisted[seat] = true;
    if (cost === 2) b.energy++;
    else b.playerBuffer += 5;
    t.message = ROLES[seat] + (cost === 2 ? '支援 · 能量 +1' : '支援 · 护盾 +5');
  } else if (seat !== teamActor(t)) return false;
  else if (t.feedback) {
    if (action.type !== 'continue') return false;
    t.feedback = null;
    finishFight(t);
  } else if (t.phase === 'route') {
    if (action.type !== 'route' || !Number.isInteger(action.index)) return false;
    const def = routeOptions(t)[action.index];
    if (!def) return false;
    enter(t, def);
  } else if (t.phase === 'rewards') {
    if (action.type !== 'reward' || !Number.isInteger(action.index)) return false;
    if (action.index === 3) {
      p.hp = mate.hp = Math.min(p.maxHp, p.hp + 6);
    } else {
      const chosen = t.rewards[seat][action.index];
      if (!chosen) return false;
      addCardToDeck(p, chosen, t.elite && getCardDef(cat, chosen).rarity !== 'rare');
    }
    if (t.active === t.leader) t.active = partner(t.active);
    else {
      t.stage++;
      t.leader = partner(t.leader);
      t.active = t.leader;
      t.phase = 'route';
      t.message = ROLES[t.active] + '领队 · 由你选择下一站';
    }
  } else if (b) {
    const before = b.enemies[0]!.hp;
    if (b.pendingQuiz) {
      if (action.type === 'relay' && !t.relayed && t.answering === t.active) {
        t.relayed = true;
        stats.assists++;
        t.answering = partner(t.active);
        t.message = ROLES[seat] + '发起答题接力';
      } else {
        if (action.type !== 'answer') return false;
        const question = b.pendingQuiz.question,
          charged = b.pendingQuiz.purpose === 'charge_card',
          answer = action.answer;
        if (
          !answer ||
          answer.kind !== question.kind ||
          (typeof answer.timedOut !== 'undefined' && typeof answer.timedOut !== 'boolean')
        )
          return false;
        if (
          !answer.timedOut &&
          (answer.kind === 'mcq'
            ? ![0, 1, 2, 3].includes(answer.selectedIndex ?? -1)
            : !['string', 'number'].includes(typeof answer.numericInput) ||
              String(answer.numericInput).length > 32 ||
              question.kind !== 'numeric' ||
              !question.unitChoices.includes(answer.selectedUnit ?? ''))
        )
          return false;
        const legacy = t.save.moves.length < (t.save.legacyMoves ?? 0);
        const result = withRunRng(p, (rng) => resolveBattleQuiz(p, answer, cat, rng, undefined, legacy));
        stats.attempts++;
        if (result.correct) {
          stats.correct++;
          t.synergy = Math.min(3, t.synergy + 1);
        }
        t.answering = null;
        t.feedback = { seat, charged, question, result, answer };
        t.message = result.correct
          ? ROLES[seat] + '已答对 ' + stats.correct + ' 题 · 协作点 ' + t.synergy + '/3'
          : '已记入错题本，后续出牌仍可答题';
      }
    } else if (action.type === 'pass') {
      endTurn(t);
    } else if (action.type === 'play' || action.type === 'shield') {
      if (
        action.type === 'play' &&
        (typeof action.uid !== 'string' || typeof action.charge !== 'boolean')
      )
        return false;
      const target = b.enemies[0]!.uid;
      const result = withRunRng(p, (rng) =>
        action.type === 'play'
          ? playCard(
              p,
              action.uid,
              action.charge,
              target,
              cat,
              rng,
              t.save.moves.length < (t.save.preLightningMoves ?? 0),
            )
          : startTopicShieldQuiz(p, target, cat, rng),
      );
      if (result.error) return false;
      if (action.type === 'play') stats.cards++;
      if (result.startedQuiz) t.answering = t.active;
      else finishFight(t);
    } else return false;
    stats.hits += Math.max(0, before - b.enemies[0]!.hp);
    mate.hp = p.hp;
  } else return false;
  t.save.moves.push({ seat, action });
  awardEliteRelic(t);
  return true;
}

export function resumeTeam(save: TeamSave): TeamSession {
  if (
    (save?.version !== 2 && save?.version !== 3) ||
    !Array.isArray(save.moves) ||
    save.moves.length > MAX_MOVES
  )
    throw Error('队伍记录不兼容');
  const t = makeTeam(save.config, save.version);
  const legacy = save.legacyMoves ?? save.moves.length;
  if (!Number.isInteger(legacy) || legacy < 0 || legacy > save.moves.length)
    throw Error('无效的回放范围');
  const preLightning = save.preLightningMoves ?? save.moves.length;
  if (!Number.isInteger(preLightning) || preLightning < legacy || preLightning > save.moves.length)
    throw Error('无效的蓄力回放范围');
  const preRelic = save.preRelicMoves ?? save.moves.length;
  if (!Number.isInteger(preRelic) || preRelic < 0 || preRelic > save.moves.length)
    throw Error('无效的遗物回放范围');
  t.save.preRelicMoves = preRelic;
  t.save.legacyMoves = legacy;
  t.save.preLightningMoves = preLightning;
  for (const { seat, action } of save.moves) {
    if (!teamStep(t, seat, action)) throw Error('组队记录无法还原');
  }
  return t;
}
