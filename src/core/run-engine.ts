import { fieldAssignment } from './field-assignment.js';
import { createBattleState, type GameCatalog, hasRelicEffect } from './battle-engine.js';
import { validateQuizSubmission } from './generators.js';
import { RULES, type Rank } from './difficulty.js';
import {
  currentUnit,
  itinerary,
  routeUnit,
  routeStudy,
  tourItinerary,
  STOPS,
  CORE,
  localStation,
  questionFloor,
} from './expedition.js';
import { ACT_SIZE, physicsOnly, canonicalStudy, inAct, studyFor, themeFor } from './courses.js';
import { engineIds, expansionIds } from './expansion.js';
import { generateItineraryMap, generateTowerMap } from './map-gen.js';
import { getDailyDateKey, getDailySeedString, SeededRng } from './prng.js';
import { getCatalogForUnit } from './catalog.js';
import { drawQuestion, makeReviewQuestion, questionCourse } from './question-engine.js';
import {
  inferBaseUnitFromTopic,
  getUnitModeMeta,
  type CardInstance,
  type EnemyDef,
  type EventChoiceOutcome,
  type MapNode,
  type PhysicsUnitId,
  type Question,
  type QuizSubmission,
  type QuizValidationResult,
  type RelicDef,
  type RunState,
  type ShopState,
  type WrongQuestionRecord,
} from './types.js';

export interface CreateRunOptions {
  classic?: boolean;
  legacy3?: boolean;
  study?: string[];
  rank?: Rank;
  unitId?: PhysicsUnitId;
  seedString?: string;
  isDailyChallenge?: boolean;
  dailyDateKey?: string;
  classCode?: string;
  startedAtMs?: number;
}

export function withRunRng<T>(run: RunState, fn: (rng: SeededRng) => T): T {
  const rng = new SeededRng(run.rngState);
  const out = fn(rng);
  run.rngState = rng.state;
  return out;
}

export function addCardToDeck(run: RunState, defId: string, upgraded = false): CardInstance {
  const inst: CardInstance = {
    uid: `C${run.nextCardUid++}`,
    defId,
    upgraded,
  };
  run.deck.push(inst);
  return inst;
}

export function availableRelics(run: RunState, catalog: GameCatalog) {
  const seen = new Set(
    catalog.relics.filter((r) => run.relicIds.includes(r.id)).map((r) => r.effectTag ?? r.id),
  );
  return catalog.relics.filter((r) => {
    const key = r.effectTag ?? r.id;
    if (r.rarity === 'starter' || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// A long expedition may exhaust an entire unit's unique equipment.
const medalPrefix = 'elite_medal_';
export function rewardRelic(catalog: GameCatalog, id: string | null): RelicDef | undefined {
  if (!id) return;
  if (/^elite_medal_\d+$/.test(id))
    return {
      id,
      name: '精英勋章',
      topic: 'quantities_vectors',
      rarity: 'elite',
      price: 0,
      description: '生命上限 +4，回复 4 点生命。',
      physicsNote: '已集齐本局可用遗物。',
    };
  return catalog.relics.find((r) => r.id === id);
}
export function addRelicToRun(
  run: RunState,
  relicId: string,
  catalog = getCatalogForUnit(run.unitId),
): boolean {
  const def = rewardRelic(catalog, relicId);
  if (
    !def ||
    run.relicIds.includes(relicId) ||
    (def.effectTag && hasRelicEffect(run, catalog, def.effectTag))
  )
    return false;
  run.relicIds.push(relicId);
  const gain = def.effectTag === 'maxhp12_rest36' ? 12 : relicId.startsWith(medalPrefix) ? 4 : 0;
  if (gain) {
    run.maxHp += gain;
    run.hp = Math.min(run.maxHp, run.hp + gain);
  }
  return true;
}

export function createNewRun(opts: CreateRunOptions, _catalog: GameCatalog): RunState {
  const study =
    opts.classic || opts.legacy3
      ? undefined
      : canonicalStudy(opts.study ?? studyFor(opts.unitId ?? 'U1'));
  const unitMeta = getUnitModeMeta(study ? themeFor(study) : (opts.unitId ?? 'U1'));
  const unitId: PhysicsUnitId = unitMeta.id;
  const isDaily = Boolean(opts.isDailyChallenge);
  const dateKey = opts.dailyDateKey ?? getDailyDateKey();
  const seedString = isDaily
    ? getDailySeedString(dateKey, unitMeta.code)
    : opts.seedString?.trim() || `${unitMeta.code}-${Math.floor(Date.now() % 1000000)}`;

  const rng = new SeededRng(seedString);
  const route = opts.classic
    ? undefined
    : study
      ? tourItinerary(seedString, unitId)
      : itinerary(seedString, unitId);
  const mapNodes = route ? generateItineraryMap(rng, route, !!study) : generateTowerMap(rng);

  const run: RunState = {
    rank: isDaily ? 'standard' : (opts.rank ?? 'standard'),
    unitId,
    seedString,
    rngState: rng.state,
    isDailyChallenge: isDaily,
    dailyDateKey: isDaily ? dateKey : undefined,
    classCode: opts.classCode?.trim().toUpperCase() || undefined,
    phase: 'map',
    floor: 0,
    currentNodeId: null,
    mapNodes,
    ...(route ? { itinerary: route } : {}),
    ...(study ? { study } : {}),
    hp: 80,
    maxHp: 80,
    gold: 95,
    deck: [],
    relicIds: [unitMeta.starterRelicId],
    nextCardUid: 1,
    usedQuestionIds: [],
    battle: null,
    reward: null,
    shop: null,
    activeEvent: null,
    restCompleted: false,
    stats: {
      questionsAttempted: 0,
      questionsCorrect: 0,
      chargeAttempts: 0,
      chargeCorrect: 0,
      shieldsShattered: 0,
      elitesDefeated: 0,
      enemiesDefeated: 0,
      startedAtMs: opts.startedAtMs ?? Date.now(),
    },
    score: 0,
  };

  for (const defId of unitMeta.starterDeckIds) {
    addCardToDeck(run, defId, false);
  }

  return run;
}

export function getAvailableNextNodes(run: RunState): MapNode[] {
  if (!run.currentNodeId) {
    return run.mapNodes.filter((n) => n.floor === 1);
  }
  const curr = run.mapNodes.find((n) => n.id === run.currentNodeId);
  if (!curr) return [];
  return run.mapNodes.filter((n) => curr.nextIds.includes(n.id));
}

export function enterMapNode(run: RunState, nodeId: string, catalog: GameCatalog): void {
  if (run.phase !== 'map') {
    throw new Error(`Cannot enter map node during phase: ${run.phase}`);
  }
  const allowed = getAvailableNextNodes(run);
  const target = allowed.find((n) => n.id === nodeId);
  if (!target) {
    throw new Error(`Node ${nodeId} is not reachable`);
  }

  if (!run.itinerary) catalog = getCatalogForUnit(run.unitId, true);
  target.visited = true;
  run.currentNodeId = target.id;
  run.floor = target.floor;
  const chapter = run.itinerary
    ? getCatalogForUnit(currentUnit(run))
    : getCatalogForUnit(run.unitId, true);
  const local = questionFloor(run);

  withRunRng(run, (rng) => {
    switch (target.type) {
      case 'battle': {
        const pool = chapter.enemies.filter(
          (e) => e.tier === 'normal' && local >= e.minFloor && local <= e.maxFloor,
        );
        const usablePool =
          pool.length > 0 ? pool : chapter.enemies.filter((e) => e.tier === 'normal');
        const spawnTwo = run.study
          ? target.ambush
          : run.floor >= 4 && rng.next() < (run.itinerary ? 0.24 : 0.35);
        const defs: EnemyDef[] = spawnTwo
          ? [rng.pick(usablePool), rng.pick(usablePool)].map((d) => ({
              ...d,
              maxHp: Math.round(d.maxHp * 0.68),
            }))
          : [rng.pick(usablePool)];
        run.battle = createBattleState(run, defs, catalog, rng);
        run.phase = 'battle';
        break;
      }

      case 'elite': {
        const elites = chapter.enemies.filter((e) => e.tier === 'elite');
        const picked = rng.pick(elites);
        run.battle = createBattleState(run, [picked], catalog, rng);
        run.phase = 'battle';
        break;
      }

      case 'boss': {
        const bosses = chapter.enemies.filter(
          (e) => e.tier === 'boss' && (!target.bossId || e.id === target.bossId),
        );
        if (bosses.length === 0) throw new Error('Boss definition missing');
        const boss = bosses.length === 1 ? bosses[0]! : rng.pick(bosses);
        run.battle = createBattleState(run, [boss], catalog, rng);
        run.phase = 'battle';
        break;
      }

      case 'rest': {
        run.restCompleted = false;
        run.phase = 'rest';
        break;
      }

      case 'shop': {
        run.shop = buildShopState(run, catalog, rng);
        run.phase = 'shop';
        break;
      }

      case 'event': {
        if (target.treasure) {
          const available = availableRelics(run, catalog);
          const core = available.filter((d) => CORE.some((id) => id === d.id));
          const special =
            run.floor === 10 && core.length
              ? (core.find((d) => d.id === 'loop_burn_energy') ?? rng.pick(core))
              : undefined;
          const offers = special ? [special] : [];
          const choices = [
            ...offers,
            ...rng.sample(
              available.filter((d) => !offers.includes(d)),
              3 - offers.length,
            ),
          ].map((d) => d.id);
          run.reward = {
            goldEarned: 30,
            goldClaimed: false,
            cardPicked: false,
            cardChoices: [],
            relicDroppedId: null,
            relicClaimed: false,
            bossRelics: choices.length ? choices : [medalPrefix + run.floor],
            treasure: true,
          };
          run.phase = 'reward';
          break;
        }
        const scope = routeStudy(run);
        const ev =
          scope && run.study && !physicsOnly(run.study)
            ? fieldAssignment(scope, run.usedQuestionIds, rng)
            : rng.pick(chapter.events);
        run.activeEvent = { def: ev, outcomeText: null, pendingOptionIndex: null };
        run.phase = 'event';
        break;
      }
    }
  });
}

function buildShopState(run: RunState, catalog: GameCatalog, rng: SeededRng): ShopState {
  const nonStarters = catalog.cards.filter((c) => c.rarity !== 'starter');
  let sampledCards = rng.sample(nonStarters, 5);
  if (run.itinerary) {
    const ids = engineIds(routeUnit(run));
    const missing = ids.filter((id) => !run.deck.some((c) => c.defId === id));
    const kit = missing
      .slice(0, run.floor === 3 ? 3 : 1)
      .map((id) => nonStarters.find((c) => c.id === id)!);
    const pool = nonStarters.filter((c) => !kit.includes(c));
    sampledCards = [...kit, ...rng.sample(pool, 5 - kit.length)];
  }
  const cards = sampledCards.map((def, i) => {
    const priceBase = def.rarity === 'rare' ? 115 : def.rarity === 'uncommon' ? 75 : 48;
    return {
      uid: `SHOPC_${run.floor}_${i}`,
      card: {
        uid: `C${run.nextCardUid++}`,
        defId: def.id,
        upgraded: false,
      },
      price:
        run.itinerary && run.floor === 3 && expansionIds.has(def.id)
          ? 39
          : priceBase + rng.int(-6, 8),
      sold: false,
    };
  });

  const pool = availableRelics(run, catalog);
  const circuits = pool.filter((r) => r.id.startsWith('loop_'));
  // First shop lets a student assemble a draw / exhaust / shuffle deck
  // with a guaranteed purchase. Other relics and later shops stay random.
  const starter =
    run.study && run.floor === 3 ? circuits.find((d) => d.id === 'loop_dynamo') : undefined;
  const stock = starter ? [starter] : run.itinerary && circuits.length ? [rng.pick(circuits)] : [];
  const relics = [
    ...stock,
    ...rng.sample(
      pool.filter((r) => !stock.includes(r)),
      2 - stock.length,
    ),
  ].map((r) => ({
    relicId: r.id,
    price: r === starter ? 55 : r.price,
    sold: false,
  }));

  return {
    cards,
    relics,
    removeServicePrice: 60,
    removeUsed: false,
  };
}

export function proceedAfterBattleVictory(run: RunState, catalog: GameCatalog): void {
  if (!run.battle || !run.battle.victory) {
    throw new Error('Battle is not in victory state');
  }
  const currentNode = run.mapNodes.find((n) => n.id === run.currentNodeId);
  const isBoss =
    currentNode?.type === 'boss' ||
    run.battle.enemies.some((e) => e.tier === 'boss') ||
    (!run.itinerary && run.floor >= 15);
  if (!run.itinerary) catalog = getCatalogForUnit(run.unitId, true);
  const isElite =
    currentNode?.type === 'elite' || run.battle.enemies.some((e) => e.tier === 'elite');

  run.battle = null;

  if (isBoss && run.itinerary) {
    run.stats.bossesDefeated = (run.stats.bossesDefeated ?? 0) + 1;
    if (run.floor < run.itinerary.length * (run.study ? ACT_SIZE : STOPS)) {
      withRunRng(run, (rng) => {
        const pool = availableRelics(run, catalog);
        const focus = pool.filter(
          (x) => x.id === CORE[0] && run.floor === (run.study ? ACT_SIZE : STOPS),
        );
        const novel = pool.filter((x) => x.id.startsWith('loop_') && !focus.includes(x));
        if (novel.length) focus.push(rng.pick(novel));
        const choices = [
          ...focus,
          ...rng.sample(
            pool.filter((x) => !focus.includes(x)),
            3 - focus.length,
          ),
        ].map((x) => x.id);
        if (!choices.length) choices.push(medalPrefix + run.floor);
        run.reward = {
          goldEarned: 50,
          goldClaimed: false,
          cardPicked: false,
          cardChoices: [],
          relicDroppedId: null,
          relicClaimed: false,
          bossRelics: choices,
          recovery: Math.round(
            run.maxHp * (run.study || localStation(run.floor) === 15 ? 0.35 : 0.18),
          ),
        };
        run.phase = 'reward';
      });
      return;
    }
  }
  if (isBoss) {
    run.phase = 'victory';
    run.stats.finishedAtMs = Date.now();
    run.score = computeRunScore(run);
    return;
  }

  withRunRng(run, (rng) => {
    let goldEarned = isElite ? rng.int(50, 65) : rng.int(22, 34) + (currentNode?.ambush ? 22 : 0);
    if (hasRelicEffect(run, catalog, 'win_heal5_gold12')) {
      goldEarned += 12;
    }

    const rewardCards = rollRewardCards(run, catalog, rng, isElite);
    let relicDroppedId: string | null = null;
    if (isElite) {
      const unowned = availableRelics(run, catalog);
      relicDroppedId = unowned.length ? rng.pick(unowned).id : medalPrefix + run.floor;
    }

    run.reward = {
      goldEarned,
      goldClaimed: false,
      cardChoices: rewardCards,
      cardPicked: false,
      relicDroppedId,
      relicClaimed: false,
    };
    run.phase = 'reward';
    claimRewardRelic(run, catalog);
  });
}

function rollRewardCards(
  run: RunState,
  catalog: GameCatalog,
  rng: SeededRng,
  isElite: boolean,
): CardInstance[] {
  if (run.itinerary) {
    const unit = routeUnit(run);
    if ((run.study ? inAct(run.floor) : localStation(run.floor)) === 1) {
      return engineIds(unit).map((defId) => ({
        uid: 'C' + run.nextCardUid++,
        defId,
        upgraded: false,
      }));
    }
    catalog = getCatalogForUnit(unit);
  }
  const commons = catalog.cards.filter((c) => c.rarity === 'common');
  const uncommons = catalog.cards.filter((c) => c.rarity === 'uncommon');
  const rares = catalog.cards.filter((c) => c.rarity === 'rare');

  const chosenIds = new Set<string>();
  const result: CardInstance[] = [];

  for (let i = 0; i < 3; i++) {
    const roll = rng.next();
    let bucket = commons;
    if (isElite) {
      bucket = roll < 0.28 ? rares : roll < 0.72 ? uncommons : commons;
    } else {
      bucket =
        roll < 0.1 + Math.min(15, run.floor) * 0.01 ? rares : roll < 0.48 ? uncommons : commons;
    }
    const available = bucket.filter((c) => !chosenIds.has(c.id));
    const fallback = catalog.cards.filter((c) => c.rarity !== 'starter' && !chosenIds.has(c.id));
    const fresh = available.filter((c) => expansionIds.has(c.id));
    const picked = rng.pick(
      run.itinerary && !i && fresh.length ? fresh : available.length > 0 ? available : fallback,
    );
    chosenIds.add(picked.id);
    result.push({
      uid: `C${run.nextCardUid++}`,
      defId: picked.id,
      upgraded: run.floor >= 10 && rng.next() < 0.2,
    });
  }

  return result;
}

export function claimRewardGold(run: RunState): void {
  if (!run.reward || run.reward.goldClaimed) return;
  run.gold += run.reward.goldEarned;
  run.reward.goldClaimed = true;
}

export function claimRewardRelic(run: RunState, catalog?: GameCatalog): void {
  if (!run.reward || !run.reward.relicDroppedId || run.reward.relicClaimed) return;
  addRelicToRun(run, run.reward.relicDroppedId, catalog);
  run.reward.relicClaimed = true;
}

export function pickRewardCard(run: RunState, cardUid: string): void {
  if (!run.reward || run.reward.cardPicked) return;
  const chosen = run.reward.cardChoices.find((c) => c.uid === cardUid);
  if (!chosen) return;
  run.deck.push({ ...chosen });
  run.reward.cardPicked = true;
}

export function finishRewardPhase(
  run: RunState,
  catalog?: GameCatalog,
  chosenRelic?: string,
): void {
  if (run.phase !== 'reward' || !run.reward) return;
  const choices = run.reward.bossRelics;
  if (choices) {
    const pick = chosenRelic ?? choices[0];
    if (!pick || !choices.includes(pick) || !addRelicToRun(run, pick, catalog)) return;
    run.hp = Math.min(run.maxHp, run.hp + (run.reward.recovery ?? 0));
  }
  if (!run.reward.goldClaimed) {
    claimRewardGold(run);
  }
  if (run.reward && run.reward.relicDroppedId && !run.reward.relicClaimed) {
    claimRewardRelic(run, catalog);
  }
  run.reward = null;
  run.phase = 'map';
  run.score = computeRunScore(run);
}

export function restHeal(run: RunState, catalog?: GameCatalog): number {
  if (run.phase !== 'rest' || run.restCompleted) return 0;
  const hasRestRelic = hasRelicEffect(
    run,
    catalog ?? getCatalogForUnit(run.unitId),
    'maxhp12_rest36',
  );
  const ratio = hasRestRelic ? 0.36 : 0.3;
  const amount = Math.max(12, Math.round(run.maxHp * ratio));
  const before = run.hp;
  run.hp = Math.min(run.maxHp, run.hp + amount);
  run.restCompleted = true;
  return run.hp - before;
}

export function drawRestReviewQuestion(
  run: RunState,
  wrongNotebook: readonly WrongQuestionRecord[],
  catalog: GameCatalog,
): { question: Question; fromNotebook: boolean } {
  const unmastered = run.isDailyChallenge
    ? []
    : wrongNotebook.filter(
        (w) =>
          !w.mastered &&
          (run.study
            ? routeStudy(run)!.includes(questionCourse(w.question))
            : !run.itinerary || inferBaseUnitFromTopic(w.question.topic) === currentUnit(run)),
      );
  if (unmastered.length > 0) {
    return withRunRng(run, (rng) => ({
      question: makeReviewQuestion(rng.pick(unmastered).question, rng),
      fromNotebook: true,
    }));
  }
  return withRunRng(run, (rng) => ({
    question: drawQuestion({
      unitId: currentUnit(run),
      study: routeStudy(run),
      floor: questionFloor(run),
      purpose: 'rest_upgrade',
      usedQuestionIds: run.usedQuestionIds,
      handcraftedBank: catalog.questions,
      rng,
    }),
    fromNotebook: false,
  }));
}

export function submitRestReviewAndUpgrade(
  run: RunState,
  question: Question,
  submission: QuizSubmission,
  upgradeCardUid?: string,
): QuizValidationResult {
  const res = validateQuizSubmission(question, submission);
  run.stats.questionsAttempted += 1;
  if (res.correct) {
    run.stats.questionsCorrect += 1;
    if (upgradeCardUid) {
      const target = run.deck.find((c) => c.uid === upgradeCardUid && !c.upgraded);
      if (target) target.upgraded = true;
    } else {
      const firstUpgradable = run.deck.find((c) => !c.upgraded);
      if (firstUpgradable) firstUpgradable.upgraded = true;
    }
  }
  run.restCompleted = true;
  return res;
}

export function leaveRestPhase(run: RunState): void {
  if (run.phase !== 'rest' || run.upgradePending) return;
  run.phase = 'map';
}

export function buyShopCard(run: RunState, shopItemUid: string): boolean {
  if (run.phase !== 'shop' || !run.shop) return false;
  const item = run.shop.cards.find((c) => c.uid === shopItemUid && !c.sold);
  if (!item || run.gold < item.price) return false;
  run.gold -= item.price;
  item.sold = true;
  run.deck.push({ ...item.card });
  return true;
}

export function buyShopRelic(run: RunState, relicId: string, catalog?: GameCatalog): boolean {
  if (run.phase !== 'shop' || !run.shop) return false;
  const item = run.shop.relics.find((r) => r.relicId === relicId && !r.sold);
  if (!item || run.gold < item.price) return false;
  if (!addRelicToRun(run, item.relicId, catalog)) return false;
  run.gold -= item.price;
  item.sold = true;
  return true;
}

export function removeCardAtShop(run: RunState, cardUid: string): boolean {
  if (run.phase !== 'shop' || !run.shop || run.shop.removeUsed) return false;
  if (run.deck.length <= 5 || run.gold < run.shop.removeServicePrice) return false;
  const idx = run.deck.findIndex((c) => c.uid === cardUid);
  if (idx === -1) return false;
  run.gold -= run.shop.removeServicePrice;
  run.deck.splice(idx, 1);
  run.shop.removeUsed = true;
  return true;
}

export function leaveShopPhase(run: RunState): void {
  if (run.phase !== 'shop') return;
  run.shop = null;
  run.phase = 'map';
}

export function applyEventOutcome(
  run: RunState,
  outcome: EventChoiceOutcome,
  catalog: GameCatalog,
): string {
  if (!run.itinerary) catalog = getCatalogForUnit(run.unitId, true);
  const before = { hp: run.hp, maxHp: run.maxHp, gold: run.gold };
  const rewards: string[] = [];
  // A higher cap does not by itself restore health. The choice lists healing separately.
  run.maxHp = Math.max(20, run.maxHp + (outcome.maxHpDelta ?? 0));
  run.hp = Math.max(1, Math.min(run.maxHp, run.hp + (outcome.hpDelta ?? 0)));
  run.gold = Math.max(0, run.gold + (outcome.goldDelta ?? 0));
  if (outcome.upgradeRandomCard) {
    withRunRng(run, (rng) => {
      const candidates = run.deck.filter((c) => !c.upgraded);
      if (candidates.length) {
        const chosen = rng.pick(candidates);
        chosen.upgraded = true;
        rewards.push('升级 ' + catalog.cards.find((c) => c.id === chosen.defId)!.name);
      } else rewards.push('卡牌均已升级');
    });
  }
  if (outcome.gainRandomCard) {
    withRunRng(run, (rng) => {
      const pool = catalog.cards.filter((c) => c.rarity === 'uncommon' || c.rarity === 'rare');
      const picked = rng.pick(pool);
      addCardToDeck(run, picked.id, false);
      rewards.push('获得 ' + picked.name);
    });
  }
  if (outcome.gainRelic) {
    withRunRng(run, (rng) => {
      const unowned = availableRelics(run, catalog);
      if (unowned.length) {
        const relic = rng.pick(unowned);
        addRelicToRun(run, relic.id, catalog);
        rewards.push('获得 ' + relic.name);
      } else rewards.push('遗物已集齐');
    });
  }
  for (const [label, value] of [
    ['上限', run.maxHp - before.maxHp],
    ['生命', run.hp - before.hp],
    ['经费', run.gold - before.gold],
  ] as const) {
    if (value) rewards.push(label + (value > 0 ? '+' : '') + value);
  }
  if (!rewards.length) rewards.push('资源无变化');
  return outcome.resultText + '\n' + rewards.join(' · ');
}

export function leaveEventPhase(run: RunState): void {
  if (run.phase !== 'event') return;
  run.activeEvent = null;
  run.phase = 'map';
}

export function computeRunScore(run: RunState): number {
  const floorScore = run.floor * 60;
  const bossBonus = (run.phase === 'victory' ? 500 : 0) + (run.stats.bossesDefeated ?? 0) * 150;
  const eliteBonus = run.stats.elitesDefeated * 90;
  const hpBonus = Math.max(0, run.hp) * 5;
  const accuracyRatio =
    run.stats.questionsAttempted > 0
      ? run.stats.questionsCorrect / run.stats.questionsAttempted
      : 0;
  const quizCorrectBonus = Math.min(run.floor * 2, run.stats.questionsCorrect) * 28;
  const accuracyTierBonus = run.stats.questionsAttempted >= 3 ? Math.round(accuracyRatio * 300) : 0;
  const shieldBonus = Math.min(run.stats.shieldsShattered, run.stats.elitesDefeated + 2) * 60;

  return Math.round(
    RULES[run.rank].score *
      (floorScore +
        bossBonus +
        eliteBonus +
        hpBonus +
        quizCorrectBonus +
        accuracyTierBonus +
        shieldBonus),
  );
}
