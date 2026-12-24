import { SeededRng } from './prng.js';
import type { MapNode, MapNodeType } from './types.js';

/**
 * Generates a 15-floor branching lab-notebook tower map:
 * - Floor 1: 3 starter normal battles
 * - Floors 2..13: 3 or 4 columns with non-crossing forward connections
 *   - Floor 7: Rest / Review Floor (all rest)
 *   - Floor 8: Guaranteed Elite or Battle
 *   - Shops, Events, Elites (floors 5..13, never consecutive on single-choice path), Rests
 * - Floor 14: Pre-Boss Rest / Review Floor (2 rest nodes)
 * - Floor 15: Final Boss ("能量不守恒机")
 */
export function generateTowerMap(rng: SeededRng): MapNode[] {
  const floors: MapNode[][] = [];

  for (let floor = 1; floor <= 15; floor++) {
    let cols: number[];
    if (floor === 15) {
      cols = [1]; // Center boss node
    } else if (floor === 14) {
      cols = [1, 2]; // Two pre-boss rest stations
    } else if (floor === 1 || floor === 7) {
      cols = [0, 1, 2];
    } else {
      const count = rng.int(3, 4);
      cols = count === 4 ? [0, 1, 2, 3] : rng.sample([0, 1, 2, 3], 3).sort((a, b) => a - b);
    }

    const row: MapNode[] = cols.map((col) => ({
      id: `F${floor}-C${col}`,
      floor,
      col,
      type: pickNodeType(floor, col, rng),
      nextIds: [],
      visited: false,
    }));

    // Guarantee at least one shop on floor 5 or 10, and at least one elite on floor 6 and floor 11
    if (floor === 5 || floor === 10) {
      if (!row.some((n) => n.type === 'shop')) {
        rng.pick(row).type = 'shop';
      }
    }
    if (floor === 6 || floor === 11) {
      if (!row.some((n) => n.type === 'elite')) {
        rng.pick(row).type = 'elite';
      }
    }

    floors.push(row);
  }

  // Connect adjacent floors without crossing edges
  for (let f = 0; f < floors.length - 1; f++) {
    const curr = floors[f]!;
    const next = floors[f + 1]!;

    if (next.length === 1) {
      for (const node of curr) {
        node.nextIds = [next[0]!.id];
      }
      continue;
    }

    let minNextIdx = 0;
    for (let i = 0; i < curr.length; i++) {
      const node = curr[i]!;
      const maxAllowedIdx =
        i === curr.length - 1
          ? next.length - 1
          : Math.min(next.length - 1, Math.ceil(((i + 1) * next.length) / curr.length));

      const startIdx = minNextIdx;
      const endIdx = Math.max(startIdx, maxAllowedIdx);

      // Primary connection
      const chosenPrimary = i === curr.length - 1 ? endIdx : rng.int(startIdx, endIdx);
      const targets = new Set<number>([startIdx, chosenPrimary]);

      // Optional extra branch for strategic choice
      if (chosenPrimary + 1 <= endIdx && rng.next() < 0.55) {
        targets.add(chosenPrimary + 1);
      }
      if (i === curr.length - 1) {
        for (let k = minNextIdx; k < next.length; k++) {
          targets.add(k);
        }
      }

      const sortedTargets = [...targets].sort((a, b) => a - b);
      node.nextIds = sortedTargets.map((idx) => next[idx]!.id);
      minNextIdx = sortedTargets[sortedTargets.length - 1]!;
    }

    // Ensure every node in `next` has at least one incoming parent
    for (let j = 0; j < next.length; j++) {
      const targetId = next[j]!.id;
      const hasParent = curr.some((n) => n.nextIds.includes(targetId));
      if (!hasParent) {
        // Attach to nearest column parent
        let bestParent = curr[0]!;
        let bestDist = Math.abs(bestParent.col - next[j]!.col);
        for (const candidate of curr) {
          const d = Math.abs(candidate.col - next[j]!.col);
          if (d < bestDist) {
            bestDist = d;
            bestParent = candidate;
          }
        }
        bestParent.nextIds.push(targetId);
      }
    }
  }

  // Prevent consecutive elites on direct parent->child links
  for (let f = 0; f < floors.length - 1; f++) {
    for (const node of floors[f]!) {
      if (node.type === 'elite') {
        for (const nextId of node.nextIds) {
          const child = floors[f + 1]!.find((n) => n.id === nextId);
          if (child && child.type === 'elite') {
            child.type = 'battle';
          }
        }
      }
    }
  }

  return floors.flat();
}

function pickNodeType(floor: number, _col: number, rng: SeededRng): MapNodeType {
  if (floor === 1) return 'battle';
  if (floor === 7 || floor === 14) return 'rest';
  if (floor === 15) return 'boss';
  if (floor === 2) {
    return rng.next() < 0.7 ? 'battle' : 'event';
  }

  const roll = rng.next();
  if (floor >= 5 && floor <= 13) {
    if (roll < 0.44) return 'battle';
    if (roll < 0.62) return 'event';
    if (roll < 0.78) return 'elite';
    if (roll < 0.9) return 'rest';
    return 'shop';
  }

  // Floors 3..4
  if (roll < 0.56) return 'battle';
  if (roll < 0.82) return 'event';
  return 'shop';
}

// Three expeditions per chapter. Every trail reaches a camp and the same summit.
// The shop has an incoming link from every lane, so a build can be planned in advance.
// Fixed landmarks leave the player a chance to plan, interleaved with
// seeded forks. Elite encounters are voluntary and separated by a safe step.
function tourPath(rng: SeededRng, act: number): MapNodeType[][] {
  const fight = (): MapNodeType[] => ['battle'];
  const fork = (...nodes: MapNodeType[]) => rng.shuffle(nodes);
  const risk = (): MapNodeType[] => fork('elite', 'battle', 'event');
  const path: MapNodeType[][] = [
    ['battle', 'battle', 'battle'],
    fork('event', 'battle', 'battle'),
    ['shop'],
    fork('battle', 'event', 'battle'),
    risk(),
    fight(),
    ['rest'],
    act > 0 ? risk() : fork('event', 'battle', 'battle'),
    fight(),
    ['event'],
    fight(),
    fork('battle', 'event', 'battle'),
    risk(),
    ['shop'],
    fork('battle', 'event', 'battle'),
    act > 1 ? risk() : fight(),
    fork('battle', 'event', 'battle'),
    fork('battle', 'elite', 'battle'),
    ['rest'],
    ['boss'],
  ];
  return path;
}
export function generateItineraryMap(rng: SeededRng, bosses: string[], tour = false): MapNode[] {
  const rows: MapNode[][] = [];
  for (const [layer, bossId] of bosses.entries()) {
    // These original two shuffles per act are part of the seed sequence
    // for both the short legacy maps and the 60-floor maps.
    const risks: MapNodeType[] = rng.shuffle<MapNodeType>(['event', 'battle', 'elite']);
    const alternatives = rng.shuffle<MapNodeType>(['battle', 'event']);
    const path: MapNodeType[][] = tour
      ? tourPath(rng, layer)
      : [
          ['battle', 'battle', 'battle'],
          risks,
          [alternatives[0]!, 'shop', alternatives[1]!],
          ['rest'],
          ['boss'],
        ];
    for (const types of path) {
      const floor = rows.length + 1;
      const row = types.map((type, i) => {
        const col = types.length === 1 ? 1 : i;
        return {
          id: 'F' + floor + '-C' + col,
          floor,
          col,
          type,
          visited: false,
          nextIds: [] as string[],
          ...(type === 'boss' ? { bossId } : {}),
          ...(floor === 1 + layer * path.length ? { lane: i } : {}),
          ...(tour && floor === 10 + layer * path.length ? { treasure: true } : {}),
          ...(tour &&
          floor !== 1 + layer * path.length &&
          type === 'battle' &&
          types.indexOf(type) !== i
            ? { ambush: true }
            : {}),
        };
      });
      const before = rows.at(-1);
      if (before)
        for (const node of before) {
          node.nextIds = row
            .filter(
              (child) =>
                before.length === 1 || row.length === 1 || Math.abs(child.col - node.col) <= 1,
            )
            .map((child) => child.id);
        }
      rows.push(row);
    }
  }
  return rows.flat();
}
