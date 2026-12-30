import type { Paint } from './paint.js';
import type { Point } from './spell-art.js';
import { clamp, ease, glow } from './strike-art.js';

type Power = 6 | 12;
type Stage = {
  owner: number;
  power: Power;
  grip: Point;
  chest: Point;
  target: Point;
  size: number;
  top: number;
  base: number;
  age: number;
  at: number;
  end: number;
  reduced: boolean;
};
export type FusionWeaponFrame = Stage & {
  tip: Point;
  t: number;
  progress: number;
  wind: number;
  swing: number;
  angle: number;
  length: number;
};

// One clock for the servos, weapon tip and trails. The combat clock itself
// stops at contact. No animation here can drift ahead during that hold.
export function weaponMotion(age: number, at: number, end: number, reduced: boolean) {
  const progress = at > 0 ? clamp(age / at) : 0;
  const release = reduced ? 0 : ease((progress - 0.52) / 0.48);
  const wind = reduced ? 0 : ease(progress / 0.52) * (1 - release);
  const swing = release * (1 - ease((age - end - 0.04) / 0.26));
  return { progress, wind, swing };
}

// The staff reaches from the original stance. The other three close the
// distance with a shorter step on tall screens and a longer one on phones.
export function weaponStep(owner: number, gap: number, size: number) {
  if (owner === 1) return Math.min(10, Math.max(0, gap - size));
  const reach = owner === 0 ? 1.04 : owner === 2 ? 1.11 : 1.06;
  return Math.max(0, gap - reach * size);
}

const tau = Math.PI * 2;
const readyAngles = [-0.99, -1.09, -0.9, -1.04] as const;
const loadAngles = [-1.72, -0.15, 0.34, -0.02] as const;

// Every point lives in the 430-wide stage. The draw routine later converts
// back into the wrist's coordinate system so the glove closes over the shaft.
export function fusionWeaponFrame(stage: Stage): FusionWeaponFrame {
  const { owner, size, power, grip, target, top, base, age, at, end, reduced } = stage;
  const { progress, wind, swing } = weaponMotion(age, at, end, reduced);
  const dx = target.x - grip.x,
    dy = target.y - grip.y;
  const reach = Math.hypot(dx, dy);
  const readyLength = size * (owner === 1 ? 0.48 : power === 12 ? 0.79 : 0.74);
  const ready = Math.min(readyAngles[owner]!, -Math.acos(clamp((dx - 20) / readyLength)));
  let angle = ready + (loadAngles[owner]! - ready) * wind;
  if (owner === 3 && !reduced) angle += tau * ease(progress / 0.52);
  // The fire lance makes one complete revolution before the straight thrust.
  angle += (Math.atan2(dy, dx) - ready) * swing;
  const after = reduced || !at ? 0 : clamp((age - end) / 0.23);
  if (owner === 2) angle -= Math.sin(Math.PI * after) * 0.81;
  const shortened = owner === 1 ? 0.12 : owner === 3 ? 0.22 : 0.04;
  const readyReach = readyLength * (1 - shortened * wind);
  const right = Math.cos(angle),
    down = Math.sin(angle);
  // Foreshorten the blade as it turns edge-on. The moving point stays
  // below both title panels and above the player nameplates.
  let max = readyReach + (reach - readyReach) * swing;
  if (down < -0.001) max = Math.min(max, (grip.y - top - 67) / -down);
  if (down > 0.001) max = Math.min(max, (base - grip.y - 10) / down);
  if (right < -0.001) max = Math.min(max, (grip.x - 5) / -right);
  const length = Math.max(1, max);
  const tip = { x: grip.x + right * length, y: grip.y + down * length };
  return { ...stage, tip, length, angle, t: age - at, progress, wind, swing };
}

const ink = '#160d29',
  sun = '#fff5c9',
  gold = '#ffbe34',
  copper = '#b65324';
const red = '#e83439',
  moon = '#f9ffff',
  silver = '#93c8ee',
  blue = '#456eaa';

// Shapes run along +X, measured from the hand. Enamel insets and dark
// contours remain visible on the smallest stage without extra canvases.
function plate(p: Paint, fill: string, width: number, ...xy: number[]) {
  const c = p.c;
  c.beginPath();
  c.moveTo(xy[0]!, xy[1]!);
  for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i]!, xy[i + 1]!);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (width) {
    c.lineWidth = width;
    c.strokeStyle = ink;
    c.stroke();
  }
}

function shaft(p: Paint, start: number, stop: number, r: number, lacquer: string) {
  p.rect(start, -r, stop - start, r * 2, lacquer, ink, 2, 2.8);
  p.line(start + 2, -r * 0.55, stop - 2, -r * 0.55, sun, 1.6);
  p.line(start + 2, r * 0.53, stop - 2, r * 0.53, '#4819349e', r * 0.63);
}
function band(p: Paint, x: number, r: number, w: number) {
  p.rect(x - w / 2, -r, w, 2 * r, gold, ink, 1.5, 1.8);
  p.line(x - w * 0.27, -r * 0.55, x + w * 0.27, -r * 0.55, sun, 2.3);
  p.line(x - w * 0.27, r * 0.6, x + w * 0.27, r * 0.6, copper, 2.2);
}

// Three separate points. The two broad hooked edges are cut away towards
// the centre so the fork is legible even with the whole stage scaled down.
function halberd(p: Paint, d: number, up: boolean) {
  const c = p.c;
  shaft(p, -40, d - 40, 4.4, '#394668');
  band(p, -38, 6, 7);
  band(p, 18, 6, 5);
  c.save();
  c.translate(d, 0);
  band(p, -53, 7, 6);
  band(p, -46, 8, 5);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(1, side);
    if (up) {
      plate(p, '#ff7c2a', 2, -46, 6, -58, 23, -39, 19, -27, 11);
      plate(p, sun, 0, -45, 11, -54, 20, -35, 15);
    }
    plate(p, blue, 2.6, -46, 2, -34, 10, -18, 15, -9, 27, -30, 22, -41, 16, -50, 6);
    plate(p, silver, 0, -45, 5, -34, 12, -19, 16, -12, 24, -33, 17);
    plate(p, moon, 0, -42, 9, -20, 18, -12, 25, -28, 20);
    plate(p, red, 1.5, -46, 1, -32, 4, -23, 12, -38, 9);
    c.restore();
  }
  plate(p, silver, 2.6, -47, 0, -36, -8, -17, -6, 0, 0, -19, 7, -36, 8);
  plate(p, moon, 0, -41, 0, -34, -6, -17, -5, -2, 0);
  plate(p, blue, 0, -33, 1, -5, 0, -19, 6);
  p.line(-30, 0, -14, 0, '#fc7442', 2);
  p.dot(-41, 0, 7, gold, ink, 2);
  p.dot(-41, 0, 3.5, red);
  c.restore();
}

// The golden collars keep their physical width as the lacquered rod
// telescopes through them. The near end also emerges behind the gauntlet.
function staff(p: Paint, d: number, up: boolean, swing: number) {
  const c = p.c;
  const r = (up ? 7.6 : 6.4) + 1.8 * swing;
  const tail = 49 + 10 * swing;
  shaft(p, -tail, d, r, red);
  for (const sign of [-1, 1]) {
    c.save();
    c.translate(sign === 1 ? d : -tail, 0);
    c.scale(-sign, 1);
    const cap = Math.min(24, sign === 1 ? Math.max(8, d * 0.34) : 18);
    band(p, cap / 2, r + 2.8, cap);
    if (up) {
      p.rect(3, -r + 1, cap - 6, 2 * r - 2, '#075a75', ink, 2, 1.5);
      plate(p, '#6effeb', 0, 3, 0, cap / 2, -r * 0.8, cap - 3, 0, cap / 2, r * 0.8);
      p.dot(cap / 2, 0, 2.3, moon);
    } else p.line(cap / 2, -r + 1, cap / 2, r - 1, '#a14e22', 2.5);
    band(p, cap + 4, r + 1, 4);
    if (sign === -1 || d > 54) band(p, cap + 11, r, 3.5);
    c.restore();
  }
  if (d > 61) {
    const n = Math.max(2, Math.floor((d - 40) / 16));
    for (let i = 0; i < n; i++) {
      const x = 14 + ((d - 52) * i) / n;
      plate(p, gold, 0, x, -r + 2, x + 4, -r + 2, x + 9, r - 2, x + 6, r - 2);
    }
  }
}

// Cloud-scroll guard and a violet channel cut through the broad straight blade.
function sword(p: Paint, d: number, up: boolean) {
  const c = p.c;
  shaft(p, -23, 22, 4, '#5e3495');
  p.dot(-22, 0, 6, gold, ink, 1.8);
  p.dot(-22, 0, 3, '#9e52ff');
  const w = up ? 14.5 : 12;
  const shoulder = 24 + (d - 24) * 0.22;
  const tip = 24 + (d - 24) * 0.72;
  plate(p, '#907afe', 2.8, 17, 0, shoulder, -w, tip, -w * 0.67, d, 0, tip, w * 0.67, shoulder, w);
  plate(p, moon, 0, 19, 0, shoulder, -w + 1, tip, -w * 0.67 + 1, d - 2, 0);
  plate(p, '#e6c7ff', 0, tip, w * 0.55, d - 3, 0, tip, w * 0.67 - 1, shoulder, w - 1, 33, 8);
  plate(p, '#583593', 1.5, 21, 0, shoulder, -5, tip, -3, d - 6, 0, tip, 3, shoulder, 5);
  p.line(29, 0, tip, 0, '#ffe2ff', 2);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(1, side);
    if (up) {
      plate(p, '#d18af8', 2, 21, 7, 37, 20, 46, 19, 33, 27, 17, 18);
      p.line(26, 15, 34, 22, moon, 1.7);
    }
    plate(p, gold, 2, 13, 0, 17, 15, 11, 20, 7, 16, 10, 11, 18, 11, 26, 19, 29, 13, 22, 2);
    p.dot(15, 15, 5.2, gold, ink, 1.6);
    p.dot(14, 15, 2.1, copper);
    p.line(17, 6, 22, 12, sun, 1.8);
    c.restore();
  }
  plate(p, gold, 2, 8, 0, 21, -10, 33, 0, 21, 10);
  p.dot(21, 0, 5, '#9948d7', ink, 1.5);
  p.dot(20, -1, 2.3, moon);
}

// A leaf-shaped spear point, two silk streamers and a burning lotus socket.
// Both silk and flame follow the same pose clock as the locked tip.
function fireLance(p: Paint, d: number, up: boolean, time: number, swing: number) {
  const c = p.c;
  shaft(p, -44, d - 26, 3.7, '#ab1736');
  band(p, -40, 5.6, 6);
  band(p, 17, 5.8, 5);
  c.save();
  c.translate(d, 0);
  glow(p, -15, 0, up ? 34 : 25, '#ff590e', up ? 0.72 : 0.55);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(1, side);
    const flutter = Math.sin(time * 18 + side) * 3;
    plate(
      p,
      '#a3113c',
      1.8,
      -27,
      1,
      -43,
      4,
      -53,
      13 + flutter,
      -69,
      14 + flutter,
      -55,
      21 + flutter,
      -38,
      11,
      -31,
      10,
    );
    plate(
      p,
      '#ff4266',
      0,
      -31,
      4,
      -45,
      7,
      -54,
      14 + flutter,
      -65,
      15 + flutter,
      -55,
      18 + flutter,
      -44,
      12,
    );
    p.line(-38, 7, -52, 15 + flutter, '#ffac7c', 1.7);
    const flame = (up ? 21 : 16) + flutter + 4 * swing;
    plate(p, '#ff501e', 1.6, -1, 0, -8, 11, -20, flame, -17, 10, -36, 13, -29, 5, -20, 2);
    plate(p, '#ffdc4c', 0, -2, 1, -11, 9, -18, flame - 4, -15, 7, -32, 11, -20, 3);
    if (up) plate(p, '#ff6491', 1.4, -30, 2, -35, 12, -24, 9, -19, 4);
    c.restore();
  }
  plate(p, '#ffac32', 2.4, -32, 0, -22, -8, -10, -5, 0, 0, -12, 6, -21, 8);
  plate(p, moon, 0, -29, 0, -22, -6, -11, -4, -2, 0);
  plate(p, sun, 0, -26, 0, -6, 0, -19, 5);
  p.line(-23, 0, -11, 0, '#d23e21', 1.8);
  band(p, -32, 7, 6);
  p.dot(-32, 0, 3.4, '#ff4278', ink, 1.3);
  c.restore();
}

/** Called at the wrist pivot, before the overlapping steel fingers. */
export function drawFusionWeapon(p: Paint, f: FusionWeaponFrame) {
  const c = p.c;
  const k = f.size / 160;
  const d = f.length / k;
  // Foreshortened spinning shafts keep the blade head and guard in proportion.
  c.save();
  c.rotate(f.angle);
  c.lineJoin = c.lineCap = 'round';
  const up = f.power === 12;
  if (f.owner === 1) staff(p, d, up, f.swing);
  else {
    const stretch = Math.min(1, d / (f.owner === 0 ? 80 : 74));
    c.scale(stretch, Math.max(0.64, stretch));
    if (f.owner === 0) halberd(p, d / stretch, up);
    if (f.owner === 2) sword(p, d / stretch, up);
    if (f.owner === 3)
      fireLance(p, d / stretch, up, f.reduced ? 0 : f.at ? f.age : p.time, f.swing);
  }
  c.restore();
}
