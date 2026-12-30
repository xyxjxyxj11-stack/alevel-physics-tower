import type { Paint } from './paint.js';
import type { SpellProfile } from './spell-profile.js';
import { clamp, ease, glow, ray, type Palette } from './strike-art.js';

export type Point = { x: number; y: number };
const tau = Math.PI * 2;

export function ring(
  p: Paint,
  x: number,
  y: number,
  rx: number,
  ry: number,
  angle: number,
  tint: string,
  width: number,
  from = 0,
  to = tau,
) {
  const c = p.c;
  c.beginPath();
  c.ellipse(x, y, rx, ry, angle, from, to);
  c.strokeStyle = tint;
  c.lineWidth = width;
  c.stroke();
}

// One fractal trunk (32 segments), five tapered forks at most and two
// surface arcs. A single pair of scratch buffers is reused by every cast.
const xs = new Float32Array(33),
  ys = new Float32Array(33);
export function lightning(
  p: Paint,
  from: Point,
  to: Point,
  t: number,
  voltage: number,
  arch = 0,
  variant = 0,
) {
  if (t <= -0.118 || t >= 0.24) return;
  const c = p.c,
    dx = to.x - from.x,
    dy = to.y - from.y;
  const charge = clamp(voltage / 4),
    reach = ease((t + 0.118) / 0.118);
  const len = Math.hypot(dx, dy) * reach;
  // Interpolate the shape, not the brightness. No rapid on/off or scene flash.
  const tick = t * 17,
    seed = Math.floor(tick),
    blend = ease(tick - seed);
  const noise = (i: number) => {
    const phase = i * i * 0.41 + i * 17.12 + seed * 21.6 + variant * 4.7;
    return Math.sin(phase) * (1 - blend) + Math.sin(phase + 21.6) * blend;
  };
  const stroke = (width: number, tint: string) => {
    c.lineWidth = width;
    c.strokeStyle = tint;
    c.stroke();
  };
  c.save();
  c.translate(from.x, from.y);
  c.rotate(Math.atan2(dy, dx));
  c.globalAlpha *= ease(reach * 3) * (1 - ease((t - 0.11) / 0.13));
  c.lineCap = c.lineJoin = 'round';
  xs[0] = ys[0] = ys[32] = 0;
  xs[32] = len;
  let spread = Math.min(36, len * 0.19) * (0.76 + 0.31 * charge);
  for (let half = 16; half >= 1; half /= 2) {
    for (let i = half; i < 32; i += 2 * half) {
      xs[i] = (xs[i - half]! + xs[i + half]!) / 2 + spread * noise(i + 41) * 0.47;
      ys[i] =
        (ys[i - half]! + ys[i + half]!) / 2 + spread * (0.79 * noise(i) - (half === 16 ? 0.32 : 0));
    }
    spread *= 0.64;
  }
  for (let i = 1; i < 32; i++) ys[i] = ys[i]! - arch * reach * Math.sin((Math.PI * i) / 32);

  c.save();
  c.globalAlpha *= 1 - ease((t - 0.074) / 0.112);
  // Main channel thins near the middle. Each branch gets its own thinner tip.
  const width = 0.93 + 0.36 * charge;
  c.beginPath();
  c.moveTo(0, 0);
  for (let i = 1; i <= 32; i++) c.lineTo(xs[i]!, ys[i]!);
  stroke(19 * width, '#174BFA44');
  stroke(10 * width, '#2368ff85');
  stroke(5 * width, '#168fff');
  stroke(3 * width, '#64faff');
  stroke(1.45 * width, '#ffffff');
  for (let i = 0; i < 32; i += 8) {
    const k = (i === 0 || i === 24 ? 2.4 : 1.4) + 0.48 * noise(i);
    c.beginPath();
    c.moveTo(xs[i]!, ys[i]!);
    for (let j = 1; j <= 8; j++) c.lineTo(xs[i + j]!, ys[i + j]!);
    stroke(k * width, '#faffff');
  }
  if (len > 32)
    for (let j = 0; j < (charge >= 0.75 ? 5 : 4); j++) {
      const i = 5 + 5 * j + Math.round(variant * 2);
      const size = Math.min(1, len / 95) * (26 + 13 * noise(i + 35) + 8 * charge);
      const side = j % 2 ? -1 : 1;
      c.save();
      c.translate(xs[i]!, ys[i]!);
      c.rotate(side * (0.77 + 0.43 * noise(i + 72)));
      c.globalAlpha *= 0.82 + 0.18 * noise(i);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(size * 0.27, size * (0.12 + 0.16 * noise(i + 45)));
      c.lineTo(size * 0.46, -size * 0.07);
      c.lineTo(size * 0.66, size * 0.06);
      stroke(4, '#156fff91');
      stroke(1.7, '#39eaff');
      stroke(0.74, '#ffffff');
      c.beginPath();
      c.moveTo(size * 0.66, size * 0.06);
      c.lineTo(size * 0.76, -size * 0.09);
      c.lineTo(size, -size * 0.15);
      c.moveTo(size * 0.46, -size * 0.07);
      c.lineTo(size * 0.48, -size * 0.21);
      c.lineTo(size * 0.72, -size * 0.36);
      stroke(0.85, '#b7ffff');
      c.restore();
    }
  glow(p, 0, 0, 33, '#159dff', 0.9);
  p.dot(0, 0, 4, '#ffffff', '#8fffff', 2);
  c.restore();
  glow(p, len, 0, 40, '#3ecaff', 0.86);
  p.dot(len, 0, 3.5, '#ffffff');
  if (t >= 0)
    for (const side of [-1, 1]) {
      const sweep = 0.83 + 2.65 * ease(t / 0.138);
      c.beginPath();
      c.moveTo(len, 0);
      for (let k = 1; k <= 12; k++) {
        const theta = (sweep * k) / 12;
        const r = 31 + 3 * charge + 7 * noise(k + 14 * side);
        c.lineTo(len + 23 - r * Math.cos(theta), side * r * Math.sin(theta));
      }
      stroke(5, '#196dffa0');
      stroke(2.3, '#62fbff');
      stroke(0.91, '#ffffff');
    }
  c.restore();
}

// A compressed wave at the leading edge of the dash. A second, slower ring
// detaches on contact and rolls past the target.
export function shock(
  p: Paint,
  at: Point,
  t: number,
  power: number,
  pal: Palette,
  variant: number,
) {
  if (t < -0.058 || t >= 0.33) return;
  const c = p.c;
  c.save();
  c.translate(at.x, at.y);
  c.rotate(variant * 0.26);
  for (let i = 0; i < 2; i++) {
    const u = clamp((t + (i ? -0.005 : 0.058)) / (i ? 0.32 : 0.276));
    if (!u || u >= 1) continue;
    const phase = 1 - (1 - u) ** 2,
      r = (21 + 62 * phase) * power;
    const x = -20 + phase * (i ? 52 : 96) * (1 + variant * 0.16);
    c.save();
    c.globalAlpha *= Math.sin(Math.PI * Math.sqrt(u)) * (i ? 0.65 : 1);
    ring(p, x, 0, r * 0.35, r, -0.19, pal[0] + '9e', 7 * (1 - u) + 0.5);
    ring(p, x, 0, r * 0.35, r, -0.19, '#fffac9', 3.5 * (1 - u) + 0.4, -1.82, 1.87);
    for (let j = -2; j <= 2; j++) {
      const y = j * r * 0.31;
      ray(
        p,
        x + r * (0.33 - 0.044 * j * j) + y * 0.2,
        y,
        Math.PI + j * 0.115,
        23 + 34 * (1 - u),
        1.2,
        pal[1],
      );
    }
    c.restore();
  }
  c.restore();
}

export function nova(
  p: Paint,
  from: Point,
  to: Point,
  t: number,
  power: number,
  pal: Palette,
  arch: number,
  spell: SpellProfile,
) {
  if (t < -0.131 || t >= 0.249) return;
  const c = p.c,
    u = ease((t + 0.131) / 0.131);
  const scatter = spell.defId === 'u4_card_alpha_scatter';
  const bend =
    arch + (spell.topic === 'u5_gravity' || spell.defId === 'card_projectile_volley' ? 36 : 0);
  const x = from.x + u * (to.x - from.x),
    y = from.y + u * (to.y - from.y) - Math.sin(Math.PI * u) * bend;
  const splash = 1 - (1 - clamp(t / 0.249)) ** 2;
  const r = (17 + 46 * splash) * power;
  c.save();
  c.globalAlpha *= ease(u * 4) * (1 - ease((t - 0.056) / 0.193));
  c.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    c.beginPath();
    c.moveTo(from.x, from.y);
    c.quadraticCurveTo(
      (from.x + x) / 2,
      (from.y + y) / 2 + side * (scatter ? 4 : 16 + 22 * power + spell.variant * 14) - bend * u,
      x,
      y,
    );
    c.lineWidth = 6;
    c.strokeStyle = pal[0] + '82';
    c.stroke();
    c.lineWidth = 1.5;
    c.strokeStyle = pal[1];
    c.stroke();
  }
  glow(p, x, y, r * 1.87, pal[0], 0.83);
  for (let i = 0; i < 3; i++) {
    const tilt = i * (Math.PI / 3) + t * 2 + spell.variant,
      v = i * 2.4 + t * (21 + 9 * spell.variant) + spell.variant * 2;
    if (scatter && t >= 0) {
      const a = [-2.5, -0.33, 0.1][i]!,
        d = 36 + 52 * splash;
      ray(p, x, y, a, d, 1.6, pal[1]);
      p.dot(x + Math.cos(a) * d, y + Math.sin(a) * d, 3.2, '#ffffff', pal[0], 1.5);
      continue;
    }
    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    ring(p, 0, 0, r * 1.24, r * 0.38, 0, i % 2 ? '#fdf6ff' : pal[1], 1.6);
    p.dot(Math.cos(v) * r * 1.24, Math.sin(v) * r * 0.38, 3, '#fff9fb', pal[0], 1.6);
    c.restore();
  }
  p.dot(x, y, 6, '#ffffff', pal[1], 3);
  c.restore();
}
