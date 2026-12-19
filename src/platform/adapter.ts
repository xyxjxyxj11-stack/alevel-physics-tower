import { layerAt } from '../core/expedition.js';
import { rollTurnCharges } from '../core/battle-engine.js';
import { RANKS, type Rank } from '../core/difficulty.js';
import { getCatalogForUnit } from '../core/catalog.js';
import { getDailyDateKey } from '../core/prng.js';
import {
  BASE_UNIT_ORDER,
  formatUnitMode,
  getUnitModeMeta,
  inferBaseUnitFromTopic,
  parseUnitMode,
  type LeaderboardEntry,
  type PhysicsBaseUnitId,
  type PhysicsUnitId,
  type Question,
  type RunState,
  type WrongQuestionRecord,
} from '../core/types.js';

declare const wx: any;

const KEY_LEADERBOARD = 'ial_tower_scores_v2';
const KEY_PROFILE = 'ial_tower_profile_v2';

function activeRunKey(unitId: PhysicsUnitId): string {
  if (unitId === 'U1') return 'wph11_tower_active_run_v2';
  if (unitId === 'U4') return 'wph14_tower_active_run_v2';
  if (unitId === 'U5') return 'wph15_tower_active_run_v2';
  return `wph_combo_${unitId.replace(/\+/g, '_').toLowerCase()}_active_run_v2`;
}

function wrongBookKeyForBase(unit: PhysicsBaseUnitId): string {
  return `wph1${unit.slice(1)}_tower_wrong_book_v2`;
}

// Only copy portable data. V1 saves remain playable under the archived URL.
// Resolve revised fixed questions by ID so old answers cannot reappear.
function readNotebook(unit: PhysicsBaseUnitId): WrongQuestionRecord[] {
  const key = wrongBookKeyForBase(unit);
  const current = storageGet<WrongQuestionRecord[] | null>(key, null);
  if (Array.isArray(current)) return current;
  const legacy = storageGet<WrongQuestionRecord[]>(key.replace(/v2$/, 'v1'), []);
  const bank = getCatalogForUnit(unit).questions;
  const migrated: WrongQuestionRecord[] = [];
  for (const item of Array.isArray(legacy) ? legacy : []) {
    if (!item?.question?.prompt) continue;
    const q = item.question;
    const updated = q.kind === 'mcq' ? bank.find((c) => c.id === q.id) : q;
    if (updated) migrated.push({ ...item, question: updated, mastered: false, correctedOn: undefined });
  }
  storageSet(key, migrated);
  return migrated;
}

export function normalizeUnitId(raw?: string | null): PhysicsUnitId | undefined {
  if (!raw || !raw.trim()) return undefined;
  const upper = raw.trim().toUpperCase();
  if (upper === 'ALL' || upper === 'IAL-ALL' || upper === 'FULL') return 'U1+U4+U5';
  if (upper === 'A2') return 'U4+U5';
  const parts = upper.split(/[+,\-\s_|/]+/).filter(Boolean);
  const found: PhysicsBaseUnitId[] = [];
  for (const p of parts) {
    if (p === 'U1' || p === 'WPH11' || p === '1' || p === '11') found.push('U1');
    else if (p === 'U4' || p === 'WPH14' || p === '4' || p === '14') found.push('U4');
    else if (p === 'U5' || p === 'WPH15' || p === '5' || p === '15') found.push('U5');
  }
  if (found.length === 0) return undefined;
  return formatUnitMode(found);
}

export function serializeUnitQueryParam(unitId: PhysicsUnitId): string {
  // Hyphens never get decoded as spaces in WeChat/URLs (unlike '+')
  return unitId.replace(/\+/g, '-');
}

export interface PlayerProfile {
  playerName: string;
  classCode: string;
  selectedUnit: PhysicsUnitId;
  muted: boolean;
  runsPlayed: number;
  victories: number;
}

export function isWeChatMiniGame(): boolean {
  return typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';
}

export function storageGet<T>(key: string, fallback: T): T {
  try {
    if (isWeChatMiniGame() && typeof wx.getStorageSync === 'function') {
      const raw = wx.getStorageSync(key);
      if (!raw) return fallback;
      return typeof raw === 'string' ? (JSON.parse(raw) as T) : (raw as T);
    }
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    }
  } catch {
    // Fallback on corrupted or restricted storage
  }
  return fallback;
}

export function storageSet(key: string, value: unknown): boolean {
  try {
    const serialized = JSON.stringify(value);
    if (isWeChatMiniGame() && typeof wx.setStorageSync === 'function') {
      wx.setStorageSync(key, serialized);
      return true;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, serialized);
      return true;
    }
  } catch {
    // Quota and permission errors must be visible to an explicit save.
  }
  return false;
}

export function storageRemove(key: string): boolean {
  try {
    if (isWeChatMiniGame() && typeof wx.removeStorageSync === 'function') {
      wx.removeStorageSync(key);
      return true;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
      return true;
    }
  } catch {
    // Storage may be unavailable.
  }
  return false;
}

export function loadActiveRun(unitId: PhysicsUnitId = 'U1'): RunState | null {
  const canonical = formatUnitMode(parseUnitMode(unitId));
  const oldKey = activeRunKey(canonical);
  // Never expose a new card id or an extended map to the pinned v2 application.
  const current = storageGet<RunState | null | undefined>(oldKey.replace(/v2$/, 'v3'), undefined);
  const run = current === undefined ? storageGet<RunState | null>(oldKey, null) : current;
  if (run && !run.unitId) {
    run.unitId = canonical;
  }
  if (run?.battle && !Array.isArray(run.battle.litCardUids)) {
    rollTurnCharges(run, run.battle, getCatalogForUnit(canonical));
  }
  return run;
}

export function saveActiveRun(run: RunState | null, unitIdFallback: PhysicsUnitId = 'U1'): boolean {
  if (run?.practice) return true;
  const canonical = formatUnitMode(parseUnitMode(run?.unitId ?? unitIdFallback));
  const key = activeRunKey(canonical).replace(/v2$/, 'v3');
  // A null marker prevents old v2 records from reviving after a loss or victory.
  return storageSet(key, !run || run.phase === 'victory' || run.phase === 'defeat' ? null : run);
}

export function loadProfile(): PlayerProfile {
  const saved = storageGet<Partial<PlayerProfile>>(
    KEY_PROFILE,
    storageGet('wph11_tower_profile_v1', {}),
  );
  const selectedUnit =
    normalizeUnitId(typeof saved?.selectedUnit === 'string' ? saved.selectedUnit : undefined) ?? 'U1';
  const meta = getUnitModeMeta(selectedUnit);
  return {
    playerName: typeof saved?.playerName === 'string' ? saved.playerName : 'IAL物理生',
    classCode: typeof saved?.classCode === 'string' ? saved.classCode : meta.classPresets[0]!,
    selectedUnit,
    muted: Boolean(saved?.muted),
    runsPlayed: Number(saved?.runsPlayed) || 0,
    victories: Number(saved?.victories) || 0,
  };
}

export function saveProfile(profile: PlayerProfile): void {
  storageSet(KEY_PROFILE, profile);
}

/**
 * Loads wrong questions aggregated across all base units included in `unitMode`.
 * Wrong questions live in their atomic base unit bucket (U1/U4/U5), so mistakes
 * made during U4+U5 or U1+U4+U5 automatically sync with single-unit review too!
 */
export function loadWrongBook(unitMode: PhysicsUnitId = 'U1'): WrongQuestionRecord[] {
  const bases = parseUnitMode(unitMode);
  return bases
    .flatMap(readNotebook)
    .sort((a, b) => Number(a.mastered) - Number(b.mastered) || b.lastTimestamp - a.lastTimestamp);
}

function sameQuestion(a: Question, b: Question): boolean {
  // One entry per skill for parameterized questions, per ID for fixed items.
  return a.generatorId ? a.generatorId === b.generatorId : a.id === b.id;
}

export function recordWrongQuestionToStorage(
  question: Question,
  userAnswerSummary: string,
  _unitModeHint?: PhysicsUnitId,
): void {
  const unit = inferBaseUnitFromTopic(question.topic);
  const list = readNotebook(unit);
  const prior = list.find((item) => sameQuestion(item.question, question));
  const item: WrongQuestionRecord = {
    question,
    userAnswerSummary,
    lastTimestamp: Date.now(),
    wrongCount: (prior?.wrongCount ?? 0) + 1,
    mastered: false,
  };
  storageSet(wrongBookKeyForBase(unit), [item, ...list.filter((v) => v !== prior)].slice(0, 80));
}

export function recordReviewSuccess(question: Question, today = getDailyDateKey()): boolean {
  const unit = inferBaseUnitFromTopic(question.topic);
  const list = readNotebook(unit);
  const target = list.find((r) => sameQuestion(r.question, question));
  if (!target) return false;
  target.correctedOn ??= today;
  target.mastered = target.mastered || target.correctedOn < today;
  storageSet(wrongBookKeyForBase(unit), list);
  return target.mastered;
}

export function loadLeaderboard(unitId?: PhysicsUnitId): LeaderboardEntry[] {
  const saved = storageGet<LeaderboardEntry[]>(KEY_LEADERBOARD, []);
  return Array.isArray(saved)
    ? saved.filter(
        (e) =>
          e &&
          typeof e.dateKey === 'string' &&
          typeof e.id === 'string' &&
          !e.id.startsWith('preset_') &&
          (!e.rank || RANKS.includes(e.rank)) &&
          (!unitId || e.unitId === unitId),
      )
    : [];
}

export function inCurrentWeek(dateKey: string, now = new Date()): boolean {
  const monday = new Date(now);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return dateKey >= getDailyDateKey(monday) && dateKey <= getDailyDateKey(now);
}

export function submitScoreToLeaderboard(run: RunState, profile: PlayerProfile): LeaderboardEntry {
  const accuracyPct =
    run.stats.questionsAttempted > 0
      ? Math.round((run.stats.questionsCorrect / run.stats.questionsAttempted) * 100)
      : 0;
  const modeMeta = getUnitModeMeta(run.unitId);
  const entry: LeaderboardEntry = {
    id: `RUN_${Date.now()}`,
    rank: run.rank,
    daily: run.isDailyChallenge,
    unitId: modeMeta.id,
    playerName: profile.playerName,
    score: run.score,
    floorReached: run.floor,
    ...(run.itinerary ? { layerReached: layerAt(run.floor) + 1 } : {}),
    accuracyPct,
    seedString: run.seedString,
    dateKey: run.dailyDateKey ?? getDailyDateKey(),
    classCode: run.classCode ?? profile.classCode,
    victory: run.phase === 'victory',
  };

  const list = loadLeaderboard();
  list.push(entry);
  // Keep recent results across units. An old personal best must not evict a new daily run.
  list.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.id.localeCompare(a.id));
  if (list.length > 500) list.length = 500;
  list.sort((a, b) => b.score - a.score);
  storageSet(KEY_LEADERBOARD, list);

  // Separate the WeChat score namespace from v1. No class, name or answers
  // belong in the optional friends' score payload.
  if (
    isWeChatMiniGame() &&
    !list.some((e) => e !== entry && e.unitId === entry.unitId && e.score >= entry.score)
  ) {
    try {
      const unitKey = 'v2_' + entry.unitId!.replace(/\+/g, '').toLowerCase();
      wx.setUserCloudStorage?.({
        KVDataList: [
          {
            key: `${unitKey}_best_score`,
            value: JSON.stringify({
              wxgame: { score: run.score, update_time: Math.floor(Date.now() / 1000) },
              floor: entry.layerReached ?? entry.floorReached,
              accuracyPct,
            }),
          },
        ],
      });
      wx.getOpenDataContext?.()?.postMessage?.({
        type: 'UPDATE_SCORE',
        key: `${unitKey}_best_score`,
        score: run.score,
        floor: run.floor,
        accuracyPct,
      });
    } catch {
      // Ignore if openDataContext not enabled in dev simulator
    }
  }

  return entry;
}

export function buildShareUrl(
  seedString?: string,
  classCode?: string,
  unitId?: PhysicsUnitId,
  rank?: Rank,
): string | null {
  if (typeof window === 'undefined' || !window.location) return null;
  if (!window.location.protocol.startsWith('http')) return null;
  try {
    const url = new URL(window.location.href);
    url.hash = '';
    url.search = '';
    if (unitId) url.searchParams.set('unit', serializeUnitQueryParam(unitId));
    if (rank) url.searchParams.set('rank', rank);
    if (seedString) url.searchParams.set('seed', seedString);
    if (classCode) url.searchParams.set('class', classCode);
    return url.toString();
  } catch {
    return null;
  }
}

export function readUrlChallengeParams(): {
  unitId?: PhysicsUnitId;
  seed?: string;
  rank?: Rank;
  classCode?: string;
} {
  if (isWeChatMiniGame() && wx.getLaunchOptionsSync) {
    const info = wx.getLaunchOptionsSync()?.query ?? {};
    return {
      unitId: normalizeUnitId(info.unit),
      seed: info.seed,
      classCode: info.class,
      rank: RANKS.find((r) => r === info.rank),
    };
  }
  if (typeof window === 'undefined' || !window.location?.search) return {};
  try {
    const sp = new URLSearchParams(window.location.search);
    const unitId = normalizeUnitId(sp.get('unit'));
    const seed = sp.get('seed')?.trim() || undefined;
    const classCode = sp.get('class')?.trim() || undefined;
    return { unitId, seed, classCode, rank: RANKS.find((r) => r === sp.get('rank')) };
  } catch {
    return {};
  }
}

export async function shareChallengeText(
  text: string,
  opts?: { seedString?: string; classCode?: string; unitId?: PhysicsUnitId; rank?: Rank },
): Promise<string> {
  const shareUrl = buildShareUrl(opts?.seedString, opts?.classCode, opts?.unitId, opts?.rank);
  const fullText = shareUrl ? `${text}\n微信点开直接同局应战：${shareUrl}` : text;

  if (isWeChatMiniGame() && typeof wx.shareAppMessage === 'function') {
    const query = [
      opts?.rank ? `rank=${opts.rank}` : '',
      opts?.unitId ? `unit=${encodeURIComponent(serializeUnitQueryParam(opts.unitId))}` : '',
      opts?.seedString ? `seed=${encodeURIComponent(opts.seedString)}` : '',
      opts?.classCode ? `class=${encodeURIComponent(opts.classCode)}` : '',
    ]
      .filter(Boolean)
      .join('&');
    wx.shareAppMessage({ title: text, query });
    return '已唤起微信群/好友分享卡片！';
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(fullText);
      return shareUrl
        ? '挑战口令+直达链接已复制，直接粘贴到微信群即可开玩！'
        : '战绩与同局种子已复制到剪贴板，可直接粘贴到微信群挑战！';
    } catch {
      // Fallback
    }
  }
  return `挑战口令：${fullText}`;
}

export function vibrateTap(): void {
  try {
    if (isWeChatMiniGame() && typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type: 'light' });
    } else if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
  } catch {
    // Ignore
  }
}

export function getSafeTopInsetPx(canvasCssHeight: number): number {
  if (isWeChatMiniGame() && typeof wx.getMenuButtonBoundingClientRect === 'function') {
    try {
      const rect = wx.getMenuButtonBoundingClientRect();
      if (rect && typeof rect.bottom === 'number') {
        return Math.min(88, Math.max(12, rect.bottom + 6));
      }
    } catch {
      // Fallback
    }
  }
  return canvasCssHeight > 740 ? 12 : 6;
}
