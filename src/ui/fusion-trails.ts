import type { FusionWeaponFrame as Frame } from './fusion-weapons.js';
import type { Paint } from './paint.js';
import { ring, type Point } from './spell-art.js';
import { clamp, ease, glow, ray } from './strike-art.js';

const { PI, sin, cos } = Math;
const ivory = '#fff9d7',
  gold = '#ffe38a',
  jade = '#49efff';
const hues = ['#ff6843', jade, '#bc96ff', '#ff548e'];
type Brush = CanvasRenderingContext2D;

// A continuous strip with a sharp tail. Its leading edge follows the actual
// weapon head; no frame history (or previous pilot's pose) is needed.
function sweep(
  c: Brush,
  pivot: Point,
  radius: number,
  angle: number,
  span: number,
  width: number,
  tint: string,
  flatten = 1,
) {
  if (radius < 1 || Math.abs(span) < 0.012 || width <= 0) return;
  c.save();
  c.translate(pivot.x, pivot.y);
  c.scale(1, flatten);
  c.beginPath();
  c.arc(0, 0, radius, angle - span, angle, span < 0);
  const band = Math.min(width, radius * 0.8);
  for (let i = 0; i <= 10; i++) {
    const k = i / 10,
      a = angle - span * k;
    const r = radius - band * (0.24 + 0.76 * sin(k * PI * 0.93)) * (1 - k ** 3);
    c.lineTo(r * cos(a), r * sin(a));
  }
  c.closePath();
  c.fillStyle = tint;
  c.fill();
  c.restore();
}

function edge(
  c: Brush,
  pivot: Point,
  r: number,
  a: number,
  span: number,
  thick: number,
  tint: string,
) {
  sweep(c, pivot, r, a, span, thick, tint + '77');
  sweep(c, pivot, r, a, span * 0.94, thick * 0.45, tint);
  sweep(c, pivot, r, a, span * 0.84, 2.8, ivory);
}

// The three steel edges of the halberd leave parallel hot scores. Extend
// their tips down the cut, never rotate a generic impact sprite over it.
function cleave(p: Paint, f: Frame, u: number, radius: number) {
  const { c } = p;
  c.save();
  c.translate(f.target.x, f.target.y);
  c.rotate(0.92);
  const length = radius * (1.35 + u * 0.32);
  for (let i = -1; i <= 1; i++) {
    const side = i !== 0;
    const x = side ? -length * 0.52 : -length;
    const y = i * (radius * (0.22 + 0.19 * u));
    const d = side ? length * 0.94 : length * 1.93;
    ray(p, x, y, -i * 0.09, d, side ? 5 : 11, '#bc2543b0');
    ray(p, x, y, -i * 0.09, d, side ? 3 : 7, '#ff773c');
    ray(p, x + 1, y, -i * 0.09, d * 0.98, side ? 1.45 : 3.4, ivory);
    if (side && f.power === 12) {
      const start = radius * u * 0.47;
      ray(p, start, y, 0.55 * i, radius * 0.76, 4, gold);
      ray(p, start, y, 0.82 * i, radius * 0.45, 2, ivory);
    }
  }
  c.restore();
}

// The staff sweeps a flattened orbit then displaces the ground outwards.
// Two curved lips curl back towards the rod as the outer wave disperses.
function tide(p: Paint, f: Frame, u: number, radius: number) {
  const c = p.c;
  const y = f.base - 16,
    r = radius * (0.72 + 0.7 * u);
  const rise = radius * (0.55 + 0.29 * sin(PI * u));
  c.save();
  c.translate(f.target.x, y);
  ring(p, 0, 0, r, r * 0.14, 0, '#14e6ff9c', 6);
  ring(p, 0, 0, r, r * 0.14, 0, ivory, 1.7);
  if (f.power === 12) ring(p, 0, -2, r * 1.38, r * 0.2, 0, gold, 1.8, PI, PI * 2);
  for (let side = -1; side <= 1; side += 2) {
    c.save();
    c.scale(side, 1);
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(r * 0.63, -rise * 0.32, r * 0.76, -rise);
    c.quadraticCurveTo(r * 0.82, -rise * 0.58, r * 0.71, -rise * 0.41);
    c.quadraticCurveTo(r * 1.2, -rise * 0.93, r * 1.32, -rise * 0.53);
    c.quadraticCurveTo(r * 1.08, -rise * 0.73, r * 0.91, -rise * 0.13);
    c.lineTo(r * 0.76, 0);
    c.closePath();
    c.fillStyle = '#00a99fc2';
    c.fill();
    c.strokeStyle = jade;
    c.lineWidth = 2;
    c.stroke();
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(r * 0.6, -rise * 0.05, r * 0.82, -rise * 0.36);
    c.quadraticCurveTo(r * 0.65, -rise * 0.03, 0, 0);
    c.fillStyle = ivory;
    c.fill();
    ray(p, r * 0.29, -rise * 0.31, -1.16, rise, 3.2, gold);
    c.restore();
  }
  c.restore();
}

// Each spectral sword points towards the contact. Separate enamel, bevel,
// crossguard and pommel keep even the narrow phone silhouette readable.
function sword(p: Paint, x: number, y: number, angle: number, length: number) {
  const c = p.c;
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(length / 46, length / 46);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(-4, -12);
  c.lineTo(-3, -32);
  c.lineTo(3, -32);
  c.lineTo(4, -12);
  c.closePath();
  c.fillStyle = '#7945d1';
  c.fill();
  c.strokeStyle = '#eadcff';
  c.lineWidth = 1.45;
  c.stroke();
  ray(p, 0, -32, PI / 2, 31, 1.6, '#fffcff');
  p.line(0, -31, 0, -43, '#ba8bff', 3);
  p.line(-7, -34, 0, -31, gold, 2.5);
  p.line(0, -31, 7, -34, gold, 2.5);
  p.dot(0, -44, 2.1, ivory);
  c.restore();
}

function swordFan(p: Paint, f: Frame, u: number, radius: number) {
  const { target, power, reduced, t } = f;
  const reach = Math.min(radius * 1.59, target.y - f.top - 68);
  const phase = reduced ? 1 : ease((f.progress - 0.13) / 0.42);
  if (phase <= 0 || reach <= 0) return;
  const n = power === 12 ? 3 : 2;
  const height = Math.min(51, reach * 0.53);
  const rush = reduced ? 0.87 : ease((t + 0.115) / 0.19);
  const c = p.c;
  c.save();
  c.globalAlpha *= phase;
  for (let i = -n; i <= n; i++) {
    const a = (i / n) * (0.5 + 0.66 * phase + 0.16 * u);
    const gap = reach * (0.5 - 0.28 * rush + 0.15 * u) + (i % 2 ? 6 : 0);
    sword(p, target.x + sin(a) * gap, target.y - cos(a) * gap, a, height * (i % 2 ? 0.84 : 1));
  }
  c.restore();
}

// A petal consists of two curved facets with a narrow, incandescent vein.
// At ×12 a second tier opens outside the ordinary spear's central flame.
function blossom(p: Paint, f: Frame, u: number, radius: number) {
  const { c } = p,
    bright = f.power === 12;
  c.save();
  c.translate(f.target.x, f.target.y + 6);
  for (let layer = bright ? 1 : 0; layer >= 0; layer--) {
    const n = layer ? 3 : 2;
    for (let j = 2 * n; j >= 0; j--) {
      const k = Math.ceil(j / 2) * (j % 2 ? 1 : -1);
      const h = radius * (layer ? 1.03 : 0.65) * (1 + 0.26 * sin(u * PI) - Math.abs(k) * 0.05);
      const w = h * (layer ? 0.29 : 0.32);
      const a = k * (layer ? 0.45 : 0.38) * (0.83 + u * 0.38);
      c.save();
      c.rotate(a);
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(-w, -h * 0.24, -w, -h * 0.49, 0, -h);
      c.bezierCurveTo(w * 0.21, -h * 0.62, w * 1.6, -h * 0.53, 0, 0);
      c.fillStyle = layer ? '#be1549df' : '#ff552deb';
      c.fill();
      c.lineWidth = layer ? 2 : 1.6;
      c.strokeStyle = layer ? '#ff82aa' : '#ffbe64';
      c.stroke();
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(w * 0.8, -h * 0.41, 0, -h * 0.85);
      c.quadraticCurveTo(w * 0.15, -h * 0.43, 0, 0);
      c.fillStyle = layer ? '#ff7934' : '#ffef95';
      c.fill();
      c.restore();
    }
  }
  c.restore();
}

// Long, curved tongues flank the short red silk tassels. Their base stays
// pinned to the spearhead throughout the thrust and the contact hold.
function blaze(p: Paint, f: Frame, width: number) {
  const c = p.c;
  c.save();
  c.translate(f.tip.x, f.tip.y);
  c.rotate(f.angle);
  for (let side = -1; side <= 1; side += 2) {
    const d = f.length * (side > 0 ? 0.82 : 1.04);
    const bend = width * side * (0.94 + 0.11 * sin(f.age * 29 + side));
    c.beginPath();
    c.moveTo(3, 0);
    c.quadraticCurveTo(-d * 0.13, bend * 0.73, -d * 0.56, bend * 1.13);
    c.lineTo(-d * 0.46, bend * 0.77);
    c.quadraticCurveTo(-d * 0.87, bend * 0.93, -d, bend * 0.3);
    c.quadraticCurveTo(-d * 0.83, bend * 0.62, -d * 0.53, bend * 0.34);
    c.quadraticCurveTo(-d * 0.3, bend * 0.16, 3, 0);
    c.fillStyle = '#f53640d6';
    c.fill();
    c.strokeStyle = side > 0 ? '#ff92a7' : gold;
    c.lineWidth = 1.5;
    c.stroke();
    if (f.power === 12) {
      c.beginPath();
      c.moveTo(1, 0);
      c.quadraticCurveTo(-d * 0.32, bend * 0.74, -d * 0.82, bend * 0.64);
      c.quadraticCurveTo(-d * 0.45, bend * 0.5, 1, 0);
      c.fillStyle = '#ffdc54';
      c.fill();
    }
  }
  c.restore();
}

function motion(p: Paint, f: Frame, r: number) {
  const { c } = p;
  const { grip, angle, length, progress, t, owner, power } = f;
  const force = ease((progress - 0.44) / 0.44);
  const span = 0.18 + 1.53 * force;
  const bright = power === 12;
  c.save();
  c.globalAlpha *= ease(progress * 4) * (1 - ease((t - 0.02) / 0.175));
  if (owner === 0) {
    edge(c, grip, length, angle, span, 0.44 * r, '#ff6434');
    for (let i = -1; i <= 1; i += 2) {
      sweep(
        c,
        grip,
        length + i * 9,
        angle - 0.06,
        span * 0.83,
        bright ? 6 : 3,
        i < 0 ? gold : ivory,
      );
    }
  } else if (owner === 1) {
    const ringAngle = angle * 0.6;
    const arc = Math.PI * (0.2 + force);
    sweep(c, grip, length, ringAngle, arc, 0.55 * r, '#13d4e588', 0.31);
    sweep(c, grip, length, ringAngle, arc, 5, jade, 0.31);
    sweep(c, grip, length * 0.86, ringAngle, arc * 0.78, 3, gold, 0.31);
    if (force > 0.05) edge(c, grip, length, angle, span * 0.65, 0.3 * r, '#38dfd5');
  } else if (owner === 2) {
    edge(c, grip, length, angle, span * 1.25, r * 0.52, '#ab78ff');
    if (bright) sweep(c, grip, length + 8, angle - 0.16, span, 4, gold);
  } else {
    const spin = (1 - force) * ease(progress * 5);
    if (spin > 0.01) {
      edge(c, grip, length, angle, 2.7 * spin, 0.27 * r, '#ff4888');
      sweep(c, grip, length - 7, angle, 2.25 * spin, 4, gold);
    }
    if (force > 0.03) blaze(p, f, r * (0.13 + 0.45 * force));
  }
  c.restore();
}

export function drawFusionTrails(p: Paint, f: Frame, layer: 'behind' | 'front') {
  const { c } = p;
  const { owner, power, target, t, reduced } = f;
  const front = layer === 'front';
  if (t < 0 && (front || reduced || f.progress <= 0.03)) return;
  if (t >= (reduced ? 0.24 : 0.34)) return;
  const tint = hues[owner]!;
  const r = (power === 12 ? 73 : 55) * (0.7 + 0.3 * clamp(f.size / 155));
  const u = reduced ? 0.3 : ease(t / 0.34);
  const top = f.top + 64;
  const floor = f.base - 8;
  if (floor <= top) return;
  c.save();
  // Respect the camera's logical coordinates. Keep the top readout, HP
  // bars and the pilot's helmet clear even on a two-target phone layout.
  const left = front ? f.chest.x + f.size * 0.215 : 3;
  c.beginPath();
  c.rect(left, top, 427 - left, floor - top);
  c.clip();
  c.lineCap = c.lineJoin = 'round';
  c.globalAlpha *= reduced ? 0.83 : 1 - ease((t - 0.079) / 0.261);
  if (!front) {
    if (!reduced && t < 0.195) motion(p, f, r);
    if (owner === 2) swordFan(p, f, u, r);
    if (t >= 0) {
      if (!reduced) glow(p, target.x, target.y, r * 1.3, tint, 0.65 * (1 - u));
      if (owner === 1) tide(p, f, u, r);
      if (owner === 3) blossom(p, f, u, r);
    }
  } else {
    if (owner === 0) cleave(p, f, u, r);
    if (owner === 1) {
      const d = r * (0.35 + u * 0.6);
      ring(p, target.x, target.y, d, d * 0.46, -0.09, gold, 2.5, -0.5, 3.7);
    }
    if (owner === 2) {
      const center = { x: target.x - r * 0.72, y: target.y + r * 0.48 };
      edge(c, center, r * (0.92 + 0.3 * u), -1.92, -2.38, r * 0.35, '#d3a0ff');
      if (power === 12) sweep(c, center, r * (1.06 + 0.34 * u), -2, -2, 5, gold);
    }
    if (owner === 3) {
      ray(p, target.x - 16, target.y, 0, r * (0.89 + 0.51 * u), 6.4, '#ff9e22');
      ray(p, target.x - 9, target.y, 0, r * 0.88, 2.8, ivory);
    }
    if (!reduced) glow(p, target.x, target.y, 32, tint, 0.7 * (1 - u));
    p.dot(target.x, target.y, reduced ? 3 : 6 - u * 4, ivory, gold, 1.3);
  }
  c.restore();
}
