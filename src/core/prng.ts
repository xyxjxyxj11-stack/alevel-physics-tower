/**
 * Pure 32-bit deterministic PRNG (Mulberry32 + FNV-1a string seed hash).
 * Serializable via `state` (unsigned 32-bit integer) so mid-run saves and
 * replays with the same seed produce 100% identical sequences.
 */
export function hashSeedString(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 0x9e3779b9;
}

export function getDailyDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailySeedString(dateKey: string, unitCode = 'WPH11'): string {
  return `${unitCode}-DAILY-${dateKey}`;
}

export class SeededRng {
  public state: number;

  constructor(seedOrState: string | number) {
    if (typeof seedOrState === 'string') {
      this.state = hashSeedString(seedOrState);
    } else {
      this.state = (seedOrState >>> 0) || 0x6d2b79f5;
    }
  }

  /** Returns a float in [0, 1) */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    this.state = this.state >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Inclusive integer range [min, max] */
  int(min: number, max: number): number {
    if (max <= min) return min;
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Pick one element deterministically from a non-empty array */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('Cannot pick from empty array');
    }
    return items[this.int(0, items.length - 1)]!;
  }

  /** Return a deterministically shuffled shallow copy (Fisher-Yates) */
  shuffle<T>(items: readonly T[]): T[] {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }
    return arr;
  }

  /** Sample up to count unique elements without replacement */
  sample<T>(items: readonly T[], count: number): T[] {
    return this.shuffle(items).slice(0, Math.min(count, items.length));
  }

  /** Fork a child RNG deterministically without losing determinism */
  fork(salt: string): SeededRng {
    const base = this.int(1, 0x7fffffff);
    return new SeededRng(hashSeedString(`${base}:${salt}`));
  }
}
