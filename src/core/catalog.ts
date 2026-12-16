import u1CardsJson from '../data/cards.json';
import u1EnemiesJson from '../data/enemies.json';
import u1EventsJson from '../data/events.json';
import u1QuestionsJson from '../data/questions.json';
import u1RelicsJson from '../data/relics.json';
import u4CardsJson from '../data/u4/cards.json';
import u4EnemiesJson from '../data/u4/enemies.json';
import u4EventsJson from '../data/u4/events.json';
import u4QuestionsJson from '../data/u4/questions.json';
import u4RelicsJson from '../data/u4/relics.json';
import u5CardsJson from '../data/u5/cards.json';
import u5EnemiesJson from '../data/u5/enemies.json';
import u5EventsJson from '../data/u5/events.json';
import u5QuestionsJson from '../data/u5/questions.json';
import u5RelicsJson from '../data/u5/relics.json';
import type { GameCatalog } from './battle-engine.js';
import {
  formatUnitMode,
  parseUnitMode,
  type CardDef,
  type EnemyDef,
  type LabEventDef,
  type McqQuestion,
  type PhysicsBaseUnitId,
  type PhysicsUnitId,
  type RelicDef,
} from './types.js';

export const BASE_UNIT_CATALOGS: Record<PhysicsBaseUnitId, GameCatalog> = {
  U1: {
    cards: u1CardsJson as CardDef[],
    relics: u1RelicsJson as RelicDef[],
    enemies: u1EnemiesJson as EnemyDef[],
    events: u1EventsJson as LabEventDef[],
    questions: u1QuestionsJson as McqQuestion[],
  },
  U4: {
    cards: u4CardsJson as CardDef[],
    relics: u4RelicsJson as RelicDef[],
    enemies: u4EnemiesJson as EnemyDef[],
    events: u4EventsJson as LabEventDef[],
    questions: u4QuestionsJson as McqQuestion[],
  },
  U5: {
    cards: u5CardsJson as CardDef[],
    relics: u5RelicsJson as RelicDef[],
    enemies: u5EnemiesJson as EnemyDef[],
    events: u5EventsJson as LabEventDef[],
    questions: u5QuestionsJson as McqQuestion[],
  },
};

const MERGED_CACHE = new Map<PhysicsUnitId, GameCatalog>();

export function getCatalogForUnit(mode: PhysicsUnitId = 'U1'): GameCatalog {
  const units = parseUnitMode(mode);
  const canonical = formatUnitMode(units);
  const cached = MERGED_CACHE.get(canonical);
  if (cached) return cached;

  if (units.length === 1) {
    const single = BASE_UNIT_CATALOGS[units[0]!];
    MERGED_CACHE.set(canonical, single);
    return single;
  }

  const merged: GameCatalog = {
    cards: units.flatMap((u) => BASE_UNIT_CATALOGS[u].cards),
    relics: units.flatMap((u) => BASE_UNIT_CATALOGS[u].relics),
    enemies: units.flatMap((u) => BASE_UNIT_CATALOGS[u].enemies),
    events: units.flatMap((u) => BASE_UNIT_CATALOGS[u].events),
    questions: units.flatMap((u) => BASE_UNIT_CATALOGS[u].questions),
  };
  MERGED_CACHE.set(canonical, merged);
  return merged;
}

export const DEFAULT_CATALOG: GameCatalog = getCatalogForUnit('U1');
