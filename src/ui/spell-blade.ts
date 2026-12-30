import type { Paint } from './paint.js';
import type { BladePose } from './fighters.js';
import { clamp, ease, glow, ray, type Palette } from './strike-art.js';
import { ring, type Point } from './spell-art.js';

const tau = 2 * Math.PI;
export function bladePose(age: number, at: number, end: number): BladePose {
  const u = age / at;
  return {
    grip: ease(u / 0.29) * (1 - ease((age - end - 0.145) / 0.17)),
    draw: ease((u - 0.31) / 0.36),
    sweep: ease((u - 0.69) / 0.31),
  };
}

// Iris of the chest reactor. Its light contracts toward the pilot's hand
// during ignition and follows the extended hilt for the extraction.
export function reactor(
  p: Paint,
  socket: Point,
  hilt: Point,
  pose: BladePose,
  age: number,
  pal: Palette,
  size: number,
) {
  const c = p.c,
    { grip, draw, sweep } = pose;
  const light = grip * (1 - sweep);
  if (light <= 0.002) return;
  const r = size * (0.12 - 0.044 * draw);
  c.save();
  c.translate(socket.x, socket.y);
  c.globalAlpha *= light;
  glow(p, 0, 0, r * 4.5, pal[0], 0.9);
  for (let i = 0; i < 10; i++) {
    const a = (i * tau) / 10 + age * 2;
    const d = r * (1.1 + (1 - grip) * 3);
    ray(
      p,
      Math.cos(a) * d,
      Math.sin(a) * d,
      a,
      r * (1.29 + (i % 3) * 0.51),
      1.5,
      i % 2 ? pal[1] : '#ffffff',
    );
  }
  p.dot(0, 0, r * 0.94, '#081432', pal[1], 1.8);
  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6 + age * 7;
    ring(p, 0, 0, r * 0.72, r * 0.72, 0, pal[0], 3.1, a, a + 0.72);
  }
  p.dot(0, 0, r * 0.42, '#ffffff', pal[1], 2.5);
  if (draw > 0) {
    const x = hilt.x - socket.x,
      y = hilt.y - socket.y;
    p.line(0, 0, x, y, pal[0], 7);
    p.line(0, 0, x, y, '#ffffff', 2.4);
  }
  c.restore();
}

// A single tapered ribbon along the actual sweep. The tip casts a thin edge
// past the enemy, so the point of contact is legible on either side of a boss.
export function blade(
  p: Paint,
  hilt: Point,
  target: Point,
  pose: BladePose,
  t: number,
  size: number,
  pal: Palette,
  variant: number,
) {
  const { draw, sweep } = pose;
  if (draw < 0.01 || t > 0.17) return;
  const c = p.c;
  const dx = target.x - hilt.x,
    dy = target.y - hilt.y;
  const angle = Math.atan2(dy, dx);
  const len = Math.min(size * 0.87, Math.hypot(dx, dy) + 33) * draw;
  const width = Math.max(4, size * (0.066 + variant * 0.014)) * draw;
  c.save();
  c.translate(hilt.x, hilt.y);
  c.globalAlpha *= (1 - ease((t - 0.045) / 0.125)) * clamp(draw * 3);
  c.rotate(-1.16 - 0.19 * draw + (angle + 1.35) * sweep);
  if (sweep > 0.018) {
    const tail = -(1.26 + variant * 0.35) * sweep;
    const r = len * 1.06;
    const rim = c.createLinearGradient(0, -r, 0, 0);
    rim.addColorStop(0, pal[0] + '00');
    rim.addColorStop(0.6, pal[0] + '59');
    rim.addColorStop(1, pal[1] + 'c2');
    c.beginPath();
    c.arc(0, 0, r, tail, 0);
    c.lineTo(r * 0.19, 0);
    c.quadraticCurveTo(r * 0.82, -r * sweep * 0.26, Math.cos(tail) * r, Math.sin(tail) * r);
    c.fillStyle = rim;
    c.fill();
    for (let i = 0; i < 3; i++)
      ring(
        p,
        0,
        0,
        r - 6 * i,
        r - 6 * i,
        0,
        i === 0 ? '#ffffff' : pal[1],
        i === 0 ? 2.4 : 1,
        tail * (1 - i * 0.24),
        0,
      );
  }
  // Counterweight, brass split guard and a diamond-cut, double-edged blade.
  p.line(-12, 0, 14, 0, '#111328', 6);
  p.line(-12, 0, 14, 0, '#f9cb87', 2.4);
  p.dot(-12, 0, 3.5, pal[0], '#fff1b1', 1.1);
  c.beginPath();
  c.moveTo(9, 0);
  c.lineTo(len * 0.28, -width);
  c.lineTo(len * (0.76 + 0.14 * variant), -width * 0.54);
  c.lineTo(len, 0);
  c.lineTo(len * 0.5, width * 0.84);
  c.lineTo(len * 0.23, width * 0.84);
  c.closePath();
  c.strokeStyle = pal[0] + '85';
  c.lineWidth = 8;
  c.stroke();
  c.fillStyle = pal[0];
  c.fill();
  c.strokeStyle = '#f4fcff';
  c.lineWidth = 1.65;
  c.stroke();
  ray(p, 8, 0, 0, len - 8, width * 0.57, '#ffffff');
  for (const side of [-1, 1])
    ray(p, 9, 0, side * (1.11 + 0.35 * variant), 17 * draw, 3.4, '#ffde80');
  p.dot(10, 0, 4.2, '#162041', '#ffe7b1', 1.6);
  p.dot(10, 0, 2.1, '#eaffff');
  glow(p, len * 0.72, 0, 32, pal[1], 0.58);
  c.restore();
}

export function cut(
  p: Paint,
  hilt: Point,
  target: Point,
  t: number,
  pal: Palette,
  alternate: boolean,
) {
  if (t < -0.072 || t > 0.24) return;
  const c = p.c,
    u = ease((t + 0.072) / 0.072);
  const dx = target.x - hilt.x,
    dy = target.y - hilt.y;
  const reach = Math.hypot(dx, dy);
  c.save();
  c.translate(hilt.x, hilt.y);
  c.rotate(Math.atan2(dy, dx));
  c.globalAlpha *= u * (1 - ease((t - 0.055) / 0.185));
  const speed = (reach + 74) * u;
  for (let i = -1; i <= 1; i++) {
    const y = i * 8;
    ray(p, 0, y, i * 0.012, speed, i ? 1.6 : 7, i ? pal[1] : pal[0]);
  }
  ray(p, 0, 0, 0, speed, 3, '#ffffff');
  if (t >= 0) {
    c.translate(reach, 0);
    c.rotate((alternate ? 1 : -1) * 0.62);
    const d = 84 + 260 * t;
    ray(p, -d, 0, 0, 2 * d, 4.5, pal[1]);
    ray(p, -d, 0, 0, 2 * d, 1.5, '#ffffff');
    glow(p, 0, 0, 58, pal[0], 0.82);
  }
  c.restore();
}
