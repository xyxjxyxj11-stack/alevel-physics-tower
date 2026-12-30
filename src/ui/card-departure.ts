import type { CardDef } from '../core/types.js';
import { drawHandFace, handCardRect } from './arena.js';
import type { Paint } from './paint.js';
import { clamp, ease, glow } from './strike-art.js';
import { roundRectPath, type Rect } from './theme.js';

export type Departure = {
  def: CardDef;
  upgraded: boolean;
  selected: boolean;
  lit: boolean;
  affordable: boolean;
  slot: number;
  spare: boolean;
  burn: boolean;
  seed: number;
  reduced: boolean;
  age: number;
  life: number;
};

type Context = CanvasRenderingContext2D;
const BURN = 0.43;

// A contour belongs to the current draw only. Reuse the same three small
// buffers for every card, at any display scale, without reading back pixels.
const N = 112;
const xs = new Float32Array(N);
const ys = new Float32Array(N);
const heat = new Float32Array(N);
function edge(r: Rect, i: number, t: number, seed: number) {
  // Sample each edge in order. A few sheltered fibres outlast their neighbours.
  // The last patch sits above centre as heat rises from the lower corners.
  const u = i < 24 ? i / 24 : i < 56 ? 1 : i < 80 ? (80 - i) / 24 : 0;
  const v = i < 24 ? 0 : i < 56 ? (i - 24) / 32 : i < 80 ? 1 : (112 - i) / 32;
  const a = (i * Math.PI * 2) / N;
  const start = 0.07 + (1 - v) * 0.25 + 0.06 * Math.sin(a * 4 + seed);
  const f = clamp((t - start) / (1 - start));
  const grain =
    0.065 * Math.sin(a * 6 + seed + t * 2) +
    0.052 * Math.sin(a * 15 - seed + t * 5) +
    0.03 * Math.sin(a * 39 + seed * 11);
  const erosion = f + 4 * f * (1 - f) * grain;
  const x = (u - 0.5) * (r.w + 4);
  const y = (v - 0.5) * (r.h + 4);
  xs[i] = x + (r.w * 0.11 * Math.sin(seed) - x) * erosion;
  ys[i] = y + (-r.h * 0.17 - y) * erosion;
  heat[i] = clamp(f * 12);
}

function trace(c: Context, hotOnly: boolean) {
  c.beginPath();
  for (let i = 0; i <= N; i++) {
    const k = i % N;
    if (!i || (hotOnly && !heat[k])) c.moveTo(xs[k]!, ys[k]!);
    else c.lineTo(xs[k]!, ys[k]!);
  }
  if (!hotOnly) c.closePath();
}
function stroke(c: Context, width: number, color: string) {
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}

function tongues(p: Paint, t: number, seed: number) {
  const c = p.c;
  // Short asymmetric tips flicker from the advancing edge, never from the
  // corners of the old bounding box once that part of the card is gone.
  for (let i = seed % 5; i < N; i += 5) {
    const x = xs[i]!,
      y = ys[i]!;
    const pulse = Math.sin(seed + i * 2.21 - t * 29);
    const h =
      (13 + 8 * pulse + 5 * Math.cos(i + t * 24)) * heat[i]! * (1 - ease((t - 0.68) / 0.32));
    if (h < 2) continue;
    const dx = h * (0.28 * Math.sin(t * 19 + i) + 0.012 * x);
    const w = (0.22 + 0.06 * Math.cos(i)) * h;
    const curl = w * Math.sin(i + t * 14);
    if (h > 12) glow(p, x, y - h * 0.26, h * 0.97, '#ff430e', 0.45);
    c.beginPath();
    c.moveTo(x - w, y);
    c.bezierCurveTo(x - w + dx, y - h * 0.39, x - curl, y - h * 0.53, x + dx, y - h);
    c.bezierCurveTo(x + dx - curl, y - h * 0.55, x + 1.5 * w + dx, y - h * 0.44, x + w, y);
    c.quadraticCurveTo(x, y + w, x - w, y);
    const fire = c.createLinearGradient(x, y, x, y - h);
    fire.addColorStop(0, '#ffcc51');
    fire.addColorStop(0.27, '#ff7113f2');
    fire.addColorStop(1, '#ef34067a');
    c.fillStyle = fire;
    c.fill();
    c.beginPath();
    c.moveTo(x - w * 0.52, y);
    c.quadraticCurveTo(x + w * 0.68, y - h * 0.33, x + dx * 0.45, y - h * 0.6);
    c.quadraticCurveTo(x + w, y - h * 0.22, x + 0.55 * w, y);
    c.quadraticCurveTo(x, y + 0.59 * w, x - w * 0.52, y);
    c.fillStyle = '#ffef9f';
    c.fill();
  }
}

function embers(p: Paint, r: Rect, age: number, seed: number) {
  const c = p.c;
  for (let i = 0; i < 32; i++) {
    const k = (seed + i * 47) % N;
    const birth = 0.068 + ((seed + i * 37) % 101) * 0.00285;
    const t = (age - birth) / (0.17 + (i % 4) * 0.018);
    if (t < 0 || t >= 1) continue;
    // Re-evaluate the edge at launch. The particles stay on the same path
    // after a skipped frame and do not follow the shrinking paper back in.
    edge(r, k, birth / BURN, seed);
    if (!heat[k]) continue;
    const ash = i % 3 === 0;
    const vx = 17 * Math.sin(k) + xs[k]! * 0.32;
    const x = xs[k]! + t * vx + (ash ? 5 : 1.6) * Math.sin(8 * t);
    const y = ys[k]! - (36 + (k % 31)) * t + (ash ? 42 : 14) * t * t;
    c.save();
    c.globalAlpha *= 1 - ease((t - 0.36) / 0.64);
    if (ash) {
      c.translate(x, y);
      c.rotate(t * 7 + i);
      c.fillStyle = t < 0.25 ? '#ffb376' : '#b1a79e';
      c.fillRect(-2.5, -1, 5, 2);
      c.fillStyle = '#3e3941';
      c.fillRect(-2, 0, 3.5, 1.8);
    } else {
      if (i % 2) glow(p, x, y, 5, '#ff4c0c', 0.68);
      p.line(x, y, x - vx * 0.12, y + 6 - t * 4, '#ff781997', 1.3);
      p.dot(x, y, 1.13 - 0.65 * t, i % 2 ? '#ffdf78' : '#fff5ca');
    }
    c.restore();
  }
}

function face(p: Paint, r: Rect, d: Departure) {
  drawHandFace(p, r, d.def, d.upgraded, d.selected, d.lit, d.affordable);
}

function burn(p: Paint, r: Rect, d: Departure) {
  const c = p.c;
  const t = clamp(d.age / BURN);
  c.translate(0, -12 * ease(t));
  c.lineJoin = 'round';
  c.lineCap = 'round';
  if (t < 1) {
    for (let i = 0; i < N; i++) edge(r, i, t, d.seed);
    c.save();
    c.globalAlpha *= 1 - ease((t - 0.82) / 0.18);
    c.save();
    trace(c, false);
    c.clip();
    face(p, r, d);
    trace(c, true);
    stroke(c, 18, '#100b1252');
    stroke(c, 12, '#170c10f5');
    stroke(c, 6, '#641a10');
    c.restore();
    trace(c, true);
    stroke(c, 5.4, '#ff340879');
    stroke(c, 2.5, '#ff6619');
    stroke(c, 1.1, '#ffec92');
    tongues(p, t, d.seed);
    c.restore();
  }
  embers(p, r, d.age, d.seed);
}

function release(p: Paint, r: Rect, d: Departure) {
  const c = p.c;
  const t = d.age / d.life;
  const lift = 1 - (1 - t) ** 2;
  const lean = (2 - d.slot) / 2;
  const scale = 1 + 0.045 * Math.sin(t * Math.PI * 2) - 0.39 * t * t;
  c.globalAlpha *= 1 - ease((t - 0.23) / 0.77);
  c.translate(lean * 33 * t * t, -(22 + 0.085 * r.h) * lift);
  c.rotate(lean * 0.13 * lift);
  c.scale(scale, scale);
  const y = r.h / 2;
  for (const x of [-29, -24, 28]) {
    p.line(x, y - 2, x, y + lift * (x === -24 ? 17 : 32), '#a0eff79c', 1.5);
  }
  face(p, r, d);
  roundRectPath(c, r.x, r.y, r.w, r.h, 10);
  c.clip();
  const band = y - (r.h + 40) * ease(t * 1.5);
  const light = c.createLinearGradient(-13, band, 0, band + 38);
  light.addColorStop(0, '#c3f6ff00');
  light.addColorStop(0.67, '#c3f6ff59');
  light.addColorStop(1, '#c3f6ff00');
  c.fillStyle = light;
  c.fillRect(r.x, r.y, r.w, r.h);
}

export function drawDeparture(p: Paint, d: Departure) {
  const c = p.c;
  const hidden = d.slot < 0;
  const r = handCardRect(p, hidden ? 4 : d.slot, d.selected);
  c.save();
  if (hidden) {
    // Cards purged from a pile or another page use miniatures. Prefer the
    // empty end of the row, then the gutters between the three forecasts.
    if (d.spare) c.translate(r.x + r.w - 19 + (d.slot + 1) * 39, r.y + 0.5 * r.h);
    else c.translate(d.slot === -1 ? 281 : d.slot === -2 ? 148 : 403, r.y - 0.25 * r.h);
    c.scale(0.43, 0.43);
    c.globalAlpha *= d.reduced ? 1 : ease(d.age / 0.065);
  } else c.translate(r.x + r.w / 2, r.y + r.h / 2);
  r.x = -r.w / 2;
  r.y = -r.h / 2;
  if (d.reduced) {
    c.globalAlpha *= 1 - d.age / d.life;
    face(p, r, d);
    if (d.burn) {
      roundRectPath(c, r.x, r.y, r.w, r.h, 10);
      stroke(c, 3.5, '#ff8531');
      stroke(c, 1.1, '#ffe4a0');
    }
  } else if (d.burn) burn(p, r, d);
  else release(p, r, d);
  c.restore();
}
