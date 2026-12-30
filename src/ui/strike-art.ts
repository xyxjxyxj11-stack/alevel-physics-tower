import { Paint } from './paint.js';
import type { Beat } from './vfx.js';
export const clamp = (n: number) => Math.max(0, Math.min(1, n));
export function ease(t: number) {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}
const tau = Math.PI * 2;
export const palettes = [
  ['#ff712c', '#ffdb63'],
  ['#23a3ff', '#65faff'],
  ['#a15aff', '#ff9afa'],
  ['#f33150', '#ff9c77'],
  ['#278cff', '#87edff'],
  ['#24ae92', '#acffb8'],
] as const;
export type Palette = readonly [string, string];

export function glow(p: Paint, x: number, y: number, r: number, ink: string, a: number) {
  if (r <= 0 || a <= 0) return;
  const c = p.c,
    g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, ink);
  g.addColorStop(0.35, ink + 'aa');
  g.addColorStop(1, ink + '00');
  c.save();
  c.globalAlpha *= clamp(a);
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = g;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
  c.restore();
}

export function ray(
  p: Paint,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  ink: string,
) {
  const c = p.c;
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(length * 0.25, width);
  c.lineTo(length, 0);
  c.lineTo(length * 0.3, -width);
  c.closePath();
  c.fillStyle = ink;
  c.fill();
  c.restore();
}

// Converging motes in the wind-up, ballistic debris after contact.
// Arithmetic sequences give both peers identical motion without random calls.
export function focus(p: Paint, x: number, y: number, t: number, pal: Palette) {
  glow(p, x, y, t * 62, pal[0], 0.9 * t);
  const c = p.c;
  c.save();
  c.translate(x, y);
  c.globalAlpha *= clamp(t * 2);
  for (let i = 0; i < 11; i++) {
    const angle = i * 2.4 + t * 0.55,
      d = (1 - t) * (34 + 9 * (i % 4)) + 6;
    ray(
      p,
      Math.cos(angle) * d,
      Math.sin(angle) * d,
      angle,
      15 * t,
      1.6,
      i % 2 ? pal[1] : '#ffffff',
    );
  }
  p.dot(0, 0, 3 + t * 6, '#ffffff', pal[1], 2);
  c.restore();
}

export function wake(
  p: Paint,
  x: number,
  y: number,
  distance: number,
  progress: number,
  pal: Palette,
) {
  const c = p.c;
  c.save();
  c.translate(x, y);
  c.globalAlpha *= clamp(progress);
  for (let i = 0; i < 7; i++) {
    const h = (i - 3) * 10;
    ray(
      p,
      0,
      h * 0.45,
      Math.PI - h * 0.002,
      distance * (0.49 + ((i * 7) % 5) * 0.12),
      i === 3 ? 6 : 1.75,
      i % 2 ? pal[0] : pal[1],
    );
  }
  c.restore();
}

export function beam(
  p: Paint,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  unit: number,
  phase: number,
  strength: number,
  arc = 0,
) {
  if (strength <= 0.001) return;
  const c = p.c,
    pal = palettes[unit]!,
    dx = toX - fromX,
    dy = toY - fromY,
    len = Math.hypot(dx, dy);
  c.save();
  c.translate(fromX, fromY);
  c.rotate(Math.atan2(dy, dx));
  c.globalAlpha *= clamp(strength * 2);
  c.lineJoin = 'round';
  const bolt = (j: number) => {
    c.beginPath();
    c.moveTo(0, 0);
    for (let i = 1; i < 20; i++) {
      const k = i / 20,
        a = Math.sin(k * Math.PI);
      const wave =
        unit === 2
          ? Math.sin(k * 4 * Math.PI - phase * 22 + j * Math.PI) * 18
          : Math.sin(i * 34.7 + j + Math.floor(phase * 21)) * Math.sin(i * 3.93 + 4.8 * j) * 19;
      c.lineTo(k * len, a * (wave * strength - arc));
    }
    c.lineTo(len, 0);
  };
  for (let j = 0; j < 2; j++) {
    bolt(j);
    for (const [w, color] of [
      [18, pal[0] + '4d'],
      [7, pal[0]],
      [3, pal[1]],
      [1.4, '#ffffff'],
    ] as const) {
      c.strokeStyle = color;
      c.lineWidth = w * strength;
      c.stroke();
    }
  }
  glow(p, 0, 0, 45 * strength, pal[0], 0.8);
  p.dot(0, 0, 6 * strength, '#ffffff', pal[1], 2);
  c.restore();
}

export function dust(p: Paint, x: number, y: number, direction: number, t: number) {
  if (t < 0 || t > 0.29) return;
  const c = p.c;
  c.save();
  c.globalAlpha *= clamp(1 - t / 0.29);
  for (let i = 0; i < 9; i++) {
    const dx = direction * ((i % 3) * 7 + t * (85 + i * 25));
    const dy = Math.max(0, t * (67 + ((i * 7) % 6) * 25) - 365 * t * t);
    const r = (i % 3) * 2 + 2 + t * 8;
    p.dot(x + dx, y - dy, r, '#ffe1b166');
  }
  c.restore();
}

export function burst(
  p: Paint,
  x: number,
  y: number,
  h: Beat,
  t: number,
  pal: Palette,
  dir: number,
  compact = false,
  variant = 0,
) {
  if (t < 0 || t > 0.46) return;
  const c = p.c;
  const power = h.power,
    impact = 1 - clamp((t - 0.045) / 0.115);
  const shatter = h.kind === 'break' || h.kind === 'crack';
  const clash = h.blocked > 0;
  c.save();
  c.translate(x, y);
  c.scale(dir, 1);
  glow(p, 0, 0, 73 * power, pal[0], impact);
  if (impact > 0) {
    c.save();
    const radius = power * impact * (compact ? 0.72 : 1);
    c.scale(radius, radius);
    c.rotate(-0.31 + h.index * 0.31 + variant * 0.45);
    // Broad rim with a compact white star. Keep the target silhouette visible.
    c.beginPath();
    for (let i = 0; i < 20; i++) {
      const angle = (tau * i) / 20,
        d = i % 2 ? 8 + (i % 3) * 2 : i % 4 === 0 ? 36 + (i % 3) * 9 : 23 + (i % 3) * 5;
      c.lineTo(Math.cos(angle) * d, Math.sin(angle) * d);
    }
    c.closePath();
    c.strokeStyle = pal[0];
    c.lineWidth = 4;
    c.stroke();
    c.fillStyle = pal[1];
    c.fill();
    for (let i = 0; i < 7; i++) ray(p, 0, 0, (i * tau) / 7, i % 2 ? 25 : 36, 5.2, '#ffffff');
    p.dot(0, 0, 9, '#ffffff');
    c.restore();
  }
  const age = clamp(t / 0.29);
  if (age < 1) {
    c.save();
    c.globalAlpha *= (1 - age) ** 1.55;
    const r = (14 + 66 * (1 - (1 - age) ** 2)) * power;
    c.beginPath();
    c.ellipse(0, 0, r * (clash ? 0.45 : 0.79), r, -0.32, 0, tau);
    c.lineWidth = (clash ? 5 : 3) * (1 - age) + 0.6;
    c.strokeStyle = clash ? '#c0ffff' : pal[1];
    c.stroke();
    if (h.kind !== 'ongoing' && !clash) {
      c.rotate(-0.34 + h.index * 0.5);
      c.beginPath();
      c.moveTo(-r * 0.55, -r);
      c.quadraticCurveTo(r * 0.82, 0, -r * 0.55, r);
      c.quadraticCurveTo(r * 0.43, 0, -r * 0.55, -r);
      c.fillStyle = '#fff9de';
      c.fill();
    }
    c.restore();
  }
  const count = Math.ceil(7 + power * 10);
  for (let i = 0; i < count; i++) {
    const life = 0.2 + 0.035 * (i % 7);
    if (t >= life) continue;
    const a = i * 2.4 + h.index + 0.1 + variant * 2.4,
      d = 58 + ((i * 37) % 97);
    const v = 1 - (1 - t / life) ** 2;
    const dx = Math.cos(a) * d * power * 0.76 + 16,
      dy = Math.sin(a) * d * power * 0.61 - 16;
    const sx = dx * v,
      sy = dy * v + 330 * t * t;
    c.save();
    c.globalAlpha *= clamp((1 - t / life) * 2);
    if (shatter && i % 2 === 0) {
      c.translate(sx, sy);
      c.rotate(a + 10 * t);
      c.beginPath();
      c.moveTo(-4, -6);
      c.lineTo(4, -9);
      c.lineTo(7, 4);
      c.lineTo(-3, 11);
      c.closePath();
      c.fillStyle = '#cdbbffae';
      c.fill();
      c.strokeStyle = '#fff9ff';
      c.lineWidth = 1;
      c.stroke();
    } else {
      ray(
        p,
        sx,
        sy,
        Math.atan2(dy, dx),
        4 + 19 * (1 - v),
        i % 3 ? 1.25 : 2.5,
        i % 3 ? pal[1] : '#ffffff',
      );
    }
    c.restore();
  }
  c.restore();
}

export function shield(p: Paint, x: number, y: number, r: number, tint: string, pulse = 0) {
  const c = p.c;
  c.save();
  c.translate(x, y);
  const light = c.createRadialGradient(0, 0, r * 0.48, 0, 0, r);
  light.addColorStop(0, tint + '06');
  light.addColorStop(1, tint + (pulse > 0.15 ? '99' : '44'));
  c.beginPath();
  c.arc(0, 0, r, 0, tau);
  c.fillStyle = light;
  c.fill();
  c.lineWidth = 1.5 + 2 * pulse;
  c.strokeStyle = tint + 'cc';
  c.stroke();
  for (let i = 0; i < 6; i++) {
    c.beginPath();
    c.arc(0, 0, r + 2, (i * tau) / 6 - 0.28, (i * tau) / 6 + 0.28);
    c.strokeStyle = '#e6fbff';
    c.lineWidth = 1 + 2 * pulse;
    c.stroke();
  }
  c.restore();
}

export function amount(
  p: Paint,
  x: number,
  y: number,
  text: string,
  ink: string,
  size: number,
  t: number,
  reduced: boolean,
) {
  if (t < 0 || t > 0.445) return;
  const c = p.c;
  c.save();
  const pop = reduced ? 1 : 1 + 0.24 * Math.sin(clamp(t / 0.14) * Math.PI);
  c.translate(x, y - (reduced ? 0 : 19 * (1 - (1 - clamp(t / 0.23)) ** 2) + t * 18));
  c.globalAlpha *= clamp((0.445 - t) / 0.135);
  c.scale(pop, pop);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.font = '900 ' + size + 'px system-ui, sans-serif';
  c.strokeStyle = '#070d20';
  c.lineWidth = 4.8;
  c.strokeText(text, 0, 0);
  c.fillStyle = ink;
  c.fillText(text, 0, 0);
  c.restore();
}
