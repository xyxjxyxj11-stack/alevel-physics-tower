// QR byte mode for short invitation URLs. Equal-length RS blocks, versions
// below 7 (one alignment mark). No request to a QR service or CDN.
type Format = { version: number; level: number; blocks: number; words: number; parity: number };
const formats: Format[] = [
  { version: 4, level: 0, blocks: 2, words: 32, parity: 18 },
  { version: 5, level: 0, blocks: 2, words: 43, parity: 24 },
  { version: 6, level: 0, blocks: 4, words: 27, parity: 16 },
  { version: 6, level: 1, blocks: 2, words: 68, parity: 18 },
];
function multiply(a: number, b: number) {
  let p = 0;
  for (; b; b >>= 1) {
    if (b & 1) p ^= a;
    a <<= 1;
    if (a & 256) a ^= 0x11d;
  }
  return p;
}
function parity(bytes: number[], n: number) {
  let poly = [1],
    alpha = 1;
  for (let k = 0; k < n; k++) {
    const next = [...poly, 0];
    poly.forEach((v, i) => {
      next[i + 1] = next[i + 1]! ^ multiply(v, alpha);
    });
    poly = next;
    alpha = multiply(alpha, 2);
  }
  const data = bytes.concat(Array<number>(n).fill(0));
  for (let k = 0; k < bytes.length; k++) {
    const v = data[k]!;
    poly.forEach((c, i) => {
      data[i + k] = data[i + k]! ^ multiply(c, v);
    });
  }
  return data.slice(bytes.length);
}
function interleave(input: Uint8Array, { blocks, words, parity: n }: Format) {
  // Mode, byte count and a four-bit terminator, all packed high bit first.
  const data = [0x40 | (input.length >>> 4)];
  let half = input.length & 15;
  for (const c of input) {
    data.push((half << 4) | (c >>> 4));
    half = c & 15;
  }
  data.push(half << 4);
  for (let i = 0; data.length < blocks * words; i++) data.push(i % 2 ? 0x11 : 0xec);
  const groups = Array.from({ length: blocks }, (_, i) => {
    const part = data.slice(i * words, (i + 1) * words);
    return part.concat(parity(part, n));
  });
  const result: number[] = [];
  for (let i = 0; i < words + n; i++) for (const part of groups) result.push(part[i]!);
  return result;
}

const masks: ((x: number, y: number) => number)[] = [
  (x, y) => (x + y) % 2,
  (_, y) => y % 2,
  (x) => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2,
  (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

function penalty(rows: number[][]) {
  let points = 0,
    dark = 0;
  const line = (bits: number[]) => {
    let same = 0,
      prev = -1,
      tail = 0;
    for (const bit of bits) {
      same = bit === prev ? same + 1 : 1;
      prev = bit;
      if (same >= 5) points += same === 5 ? 3 : 1;
      tail = ((tail << 1) | bit) & 2047;
      if (tail === 0x5d0 || tail === 0x05d) points += 40;
    }
  };
  rows.forEach((row, y) => {
    line(row);
    line(rows.map((r) => r[y]!));
    row.forEach((bit, x) => {
      dark += bit;
      if (x && y && bit === row[x - 1] && bit === rows[y - 1]![x] && bit === rows[y - 1]![x - 1])
        points += 3;
    });
  });
  return points + 10 * Math.floor(Math.abs((20 * dark) / rows.length ** 2 - 10));
}

export function inviteGrid(url: string) {
  const bytes = new TextEncoder().encode(url);
  const fmt = formats.find((f) => f.blocks * f.words >= bytes.length + 2);
  if (!fmt) return null; // Longer custom paths still support sharing and the room code.
  const n = 17 + 4 * fmt.version;
  const code = interleave(bytes, fmt);
  const base = Array.from({ length: n }, () => Array<number>(n).fill(-1));
  const put = (x: number, y: number, b: number) => {
    if (base[y] && x >= 0 && x < n) base[y]![x] = b;
  };
  for (let i = 0; i < n; i++) {
    put(6, i, 1 - (i % 2));
    put(i, 6, 1 - (i % 2));
  }
  const marker = (cx: number, cy: number, r: number) => {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const d = Math.max(Math.abs(x), Math.abs(y));
        put(cx + x, cy + y, Number(d === r - 1 || d <= r - 3 || d === 0));
      }
  };
  marker(3, 3, 4);
  marker(n - 4, 3, 4);
  marker(3, n - 4, 4);
  // 5x5 alignment pattern
  for (let y = -2; y <= 2; y++)
    for (let x = -2; x <= 2; x++)
      put(n - 7 + x, n - 7 + y, Number(Math.max(Math.abs(x), Math.abs(y)) !== 1));
  put(8, n - 8, 1);
  let best: number[][] | null = null,
    score = Infinity;
  masks.forEach((mask, m) => {
    const info = (fmt.level << 3) | m;
    let rem = info << 10;
    for (let k = 14; k >= 10; k--) if (rem & (1 << k)) rem ^= 0x537 << (k - 10);
    const format = ((info << 10) | rem) ^ 0x5412;
    for (let j = 0; j < 15; j++) {
      const b = (format >>> j) & 1;
      if (j < 8) {
        put(8, j < 6 ? j : j + 1, b);
        put(n - 1 - j, 8, b);
      } else {
        put(j === 8 ? 7 : 14 - j, 8, b);
        put(8, n - 15 + j, b);
      }
    }
    const rows = base.map((r) => r.slice());
    let bit = 0,
      up = true;
    for (let right = n - 1; right > 0; right -= 2) {
      if (right === 6) right--;
      for (let i = 0; i < n; i++) {
        const y = up ? n - i - 1 : i;
        for (let x = right; x >= right - 1; x--) {
          if (rows[y]![x] !== -1) continue;
          const value = ((code[bit >> 3] ?? 0) >>> (7 - (bit & 7))) & 1;
          rows[y]![x] = value ^ Number(mask(x, y) === 0);
          bit++;
        }
      }
      up = !up;
    }
    const cost = penalty(rows);
    if (cost < score) {
      score = cost;
      best = rows;
    }
  });
  return best as number[][] | null;
}

export function paintInvite(canvas: HTMLCanvasElement, url: string) {
  const grid = inviteGrid(url);
  const pen = canvas.getContext('2d');
  if (!grid || !pen) return false;
  const scale = 10;
  canvas.width = canvas.height = (grid.length + 8) * scale;
  canvas.style.width = (grid.length + 8) * 5 + 'px';
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = '#08152b';
  grid.forEach((row, y) =>
    row.forEach((b, x) => {
      if (b) pen.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
    }),
  );
  return true;
}
