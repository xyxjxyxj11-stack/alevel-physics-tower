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

const KEY_LEADERBOARD = 'wph11_tower_leaderboard_v1';
const KEY_PROFILE = 'wph11_tower_profile_v1';

function activeRunKey(unitId: PhysicsUnitId): string {
  if (unitId === 'U1') return 'wph11_tower_active_run_v1';
  if (unitId === 'U4') return 'wph14_tower_active_run_v1';
  if (unitId === 'U5') return 'wph15_tower_active_run_v1';
  return `wph_combo_${unitId.replace(/\+/g, '_').toLowerCase()}_active_run_v1`;
}

function wrongBookKeyForBase(baseUnit: PhysicsBaseUnitId): string {
  if (baseUnit === 'U4') return 'wph14_tower_wrong_book_v1';
  if (baseUnit === 'U5') return 'wph15_tower_wrong_book_v1';
  return 'wph11_tower_wrong_book_v1';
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

export function storageSet(key: string, value: unknown): void {
  try {
    const serialized = JSON.stringify(value);
    if (isWeChatMiniGame() && typeof wx.setStorageSync === 'function') {
      wx.setStorageSync(key, serialized);
      return;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, serialized);
    }
  } catch {
    // Ignore quota errors
  }
}

export function storageRemove(key: string): void {
  try {
    if (isWeChatMiniGame() && typeof wx.removeStorageSync === 'function') {
      wx.removeStorageSync(key);
      return;
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

export function loadActiveRun(unitId: PhysicsUnitId = 'U1'): RunState | null {
  const canonical = formatUnitMode(parseUnitMode(unitId));
  const run = storageGet<RunState | null>(activeRunKey(canonical), null);
  if (run && !run.unitId) {
    run.unitId = canonical;
  }
  return run;
}

export function saveActiveRun(run: RunState | null, unitIdFallback: PhysicsUnitId = 'U1'): void {
  const canonical = formatUnitMode(parseUnitMode(run?.unitId ?? unitIdFallback));
  if (!run || run.phase === 'victory' || run.phase === 'defeat') {
    storageRemove(activeRunKey(canonical));
    return;
  }
  storageSet(activeRunKey(canonical), run);
}

export function loadProfile(): PlayerProfile {
  const saved = storageGet<Partial<PlayerProfile>>(KEY_PROFILE, {});
  const selectedUnit = normalizeUnitId(saved.selectedUnit) ?? 'U1';
  const meta = getUnitModeMeta(selectedUnit);
  return {
    playerName: saved.playerName ?? 'IAL物理生',
    classCode: saved.classCode ?? meta.classPresets[0]!,
    selectedUnit,
    muted: Boolean(saved.muted),
    runsPlayed: saved.runsPlayed ?? 0,
    victories: saved.victories ?? 0,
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
  if (bases.length === 1) {
    return storageGet<WrongQuestionRecord[]>(wrongBookKeyForBase(bases[0]!), []);
  }
  const merged: WrongQuestionRecord[] = [];
  for (const b of bases) {
    merged.push(...storageGet<WrongQuestionRecord[]>(wrongBookKeyForBase(b), []));
  }
  merged.sort((a, b) => b.lastTimestamp - a.lastTimestamp);
  return merged;
}

export function recordWrongQuestionToStorage(
  question: Question,
  userAnswerSummary: string,
  _unitModeHint?: PhysicsUnitId,
): void {
  const baseUnit = inferBaseUnitFromTopic(question.topic);
  const key = wrongBookKeyForBase(baseUnit);
  const list = storageGet<WrongQuestionRecord[]>(key, []);
  const existing = list.find((item) => item.question.prompt === question.prompt);
  if (existing) {
    existing.wrongCount += 1;
    existing.mastered = false;
    existing.lastTimestamp = Date.now();
    existing.userAnswerSummary = userAnswerSummary;
  } else {
    list.unshift({
      question,
      wrongCount: 1,
      mastered: false,
      lastTimestamp: Date.now(),
      userAnswerSummary,
    });
  }
  if (list.length > 80) {
    list.length = 80;
  }
  storageSet(key, list);
}

export function markWrongQuestionMastered(prompt: string, unitMode?: PhysicsUnitId): void {
  const bases = unitMode ? parseUnitMode(unitMode) : [...BASE_UNIT_ORDER];
  for (const b of bases) {
    const key = wrongBookKeyForBase(b);
    const list = storageGet<WrongQuestionRecord[]>(key, []);
    const target = list.find((item) => item.question.prompt === prompt);
    if (target) {
      target.mastered = true;
      storageSet(key, list);
    }
  }
}

const PRESET_CLASSMATES: LeaderboardEntry[] = [
  {
    id: 'preset_u1_1',
    unitId: 'U1',
    playerName: 'Newton助教',
    score: 2180,
    floorReached: 15,
    accuracyPct: 92,
    seedString: 'WPH11-DEMO',
    dateKey: getDailyDateKey(),
    classCode: 'WPH11-A班',
    victory: true,
  },
  {
    id: 'preset_u1_2',
    unitId: 'U1',
    playerName: 'Stokes学长',
    score: 1840,
    floorReached: 15,
    accuracyPct: 83,
    seedString: 'WPH11-DEMO',
    dateKey: getDailyDateKey(),
    classCode: 'WPH11-A班',
    victory: true,
  },
  {
    id: 'preset_u4_1',
    unitId: 'U4',
    playerName: 'Faraday助教',
    score: 2240,
    floorReached: 15,
    accuracyPct: 94,
    seedString: 'WPH14-DEMO',
    dateKey: getDailyDateKey(),
    classCode: 'WPH14-A班',
    victory: true,
  },
  {
    id: 'preset_u5_1',
    unitId: 'U5',
    playerName: 'Boltzmann助教',
    score: 2290,
    floorReached: 15,
    accuracyPct: 95,
    seedString: 'WPH15-DEMO',
    dateKey: getDailyDateKey(),
    classCode: 'WPH15-A班',
    victory: true,
  },
  {
    id: 'preset_u45_1',
    unitId: 'U4+U5',
    playerName: 'Maxwell学霸',
    score: 2380,
    floorReached: 15,
    accuracyPct: 96,
    seedString: 'WPH14+15-DEMO',
    dateKey: getDailyDateKey(),
    classCode: 'A2物理-联考A班',
    victory: true,
  },
  {
    id: 'preset_all_1',
    unitId: 'U1+U4+U5',
    playerName: 'Feynman全科王',
    score: 2490,
    floorReached: 15,
    accuracyPct: 97,
    seedString: 'IAL-ALL-DEMO',
    dateKey: getDailyDateKey(),
    classCode: 'IAL物理-全科A班',
    victory: true,
  },
];

export function loadLeaderboard(unitId?: PhysicsUnitId): LeaderboardEntry[] {
  const saved = storageGet<LeaderboardEntry[]>(KEY_LEADERBOARD, []);
  const base = saved.length > 0 ? saved : [...PRESET_CLASSMATES];
  if (!unitId) return base;
  const filtered = base.filter((e) => (e.unitId ?? 'U1') === unitId);
  if (filtered.length > 0) return filtered;
  return PRESET_CLASSMATES.filter((e) => e.unitId === unitId);
}

export function submitScoreToLeaderboard(run: RunState, profile: PlayerProfile): LeaderboardEntry {
  const accuracyPct =
    run.stats.questionsAttempted > 0
      ? Math.round((run.stats.questionsCorrect / run.stats.questionsAttempted) * 100)
      : 0;
  const modeMeta = getUnitModeMeta(run.unitId);
  const entry: LeaderboardEntry = {
    id: `RUN_${Date.now()}`,
    unitId: modeMeta.id,
    playerName: profile.playerName,
    score: run.score,
    floorReached: run.floor,
    accuracyPct,
    seedString: run.seedString,
    dateKey: run.dailyDateKey ?? getDailyDateKey(),
    classCode: run.classCode ?? profile.classCode,
    victory: run.phase === 'victory',
  };

  const list = loadLeaderboard();
  list.push(entry);
  list.sort((a, b) => b.score - a.score);
  if (list.length > 100) list.length = 100;
  storageSet(KEY_LEADERBOARD, list);

  if (isWeChatMiniGame()) {
    try {
      const unitKey = modeMeta.code.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      wx.setUserCloudStorage?.({
        KVDataList: [
          {
            key: `${unitKey}_best_score`,
            value: JSON.stringify({
              wxgame: { score: run.score, update_time: Math.floor(Date.now() / 1000) },
              floor: run.floor,
              accuracyPct,
              classCode: entry.classCode,
            }),
          },
        ],
      });
      wx.getOpenDataContext?.()?.postMessage?.({
        type: 'UPDATE_SCORE',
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
): string | null {
  if (typeof window === 'undefined' || !window.location) return null;
  if (!window.location.protocol.startsWith('http')) return null;
  try {
    const url = new URL(window.location.href);
    if (unitId) url.searchParams.set('unit', serializeUnitQueryParam(unitId));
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
  classCode?: string;
} {
  if (typeof window === 'undefined' || !window.location?.search) return {};
  try {
    const sp = new URLSearchParams(window.location.search);
    const unitId = normalizeUnitId(sp.get('unit'));
    const seed = sp.get('seed')?.trim() || undefined;
    const classCode = sp.get('class')?.trim() || undefined;
    return { unitId, seed, classCode };
  } catch {
    return {};
  }
}

export async function shareChallengeText(
  text: string,
  opts?: { seedString?: string; classCode?: string; unitId?: PhysicsUnitId },
): Promise<string> {
  const shareUrl = buildShareUrl(opts?.seedString, opts?.classCode, opts?.unitId);
  const fullText = shareUrl ? `${text}\n微信点开直接同局应战：${shareUrl}` : text;

  if (isWeChatMiniGame() && typeof wx.shareAppMessage === 'function') {
    const query = [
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
