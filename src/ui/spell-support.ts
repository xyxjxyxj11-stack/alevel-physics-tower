import type { Paint } from './paint.js';
import { clamp, ease, glow, ray } from './strike-art.js';
import { ring, type Point } from './spell-art.js';
import type { Clip } from './vfx.js';
import type { SpellProfile } from './spell-profile.js';

const tau = Math.PI * 2;
function barrier(p: Paint, radius: number, u: number, spell: SpellProfile) {
  const { palette: pal, variant, topic } = spell;
  const c = p.c,
    open = ease(u * 3),
    r = radius * (0.54 + open * 0.46) * (0.98 + variant * 0.075);
  // Seven honeycomb plates grow out from the front of the force field.
  c.translate(r * 0.74, 0);
  c.scale(0.7, 1);
  const d = r * 0.25;
  if (spell.defId === 'card_hooke_coil' || spell.defId === 'u5_card_ductile_damper') {
    // The end plates compress and release a six-turn spring.
    const span = r * (0.58 + 0.14 * Math.cos(13 * u)) * open;
    for (const side of [-1, 1]) {
      p.rect(-d, side * span - 3, 2 * d, 6, pal[0], pal[1], 2);
    }
    for (let i = 0; i < 6; i++) {
      const y = span * ((i + 0.5) / 3 - 1);
      ring(p, 0, y, d * 1.11, d * 0.48, 0.32, pal[0], 3.8);
      ring(p, 0, y, d * 1.11, d * 0.48, 0.32, '#fff9db', 1.6, 0, 3.7);
    }
  } else if (topic === 'fluids') {
    // Streamlines curl around the dome. Buoyant bubbles rise between them.
    for (let i = 0; i < 3; i++) {
      const h = (0.58 + i * 0.095) * r * open;
      const offset = (i - 1) * d * 0.73;
      c.beginPath();
      c.moveTo(offset - d, h);
      c.bezierCurveTo(offset + d, h * 0.5, offset + d, -h * 0.55, offset - d, -h);
      c.strokeStyle = pal[1];
      c.lineWidth = 2;
      c.stroke();
      const t = (u * 1.39 + i / 3) % 1;
      p.dot(offset - d * 0.7, (0.5 - t) * h * 1.6, 3 + i, '#1aaaca66', '#d4ffff', 1.3);
    }
  } else if (
    topic === 'momentum' ||
    topic === 'u4_capacitance' ||
    spell.defId === 'u5_card_isothermal_compress'
  ) {
    // Stagger the impact absorbers; capacitor plates stay parallel.
    const flex = topic === 'u4_capacitance' ? 0 : Math.sin(u * 11) * 0.2;
    for (let i = -1; i <= 1; i++) {
      const x = i * d * (0.89 + flex);
      const h = (0.55 + i * 0.075) * r * open;
      p.rect(x - 5, -h, 10, 2 * h, pal[0] + '9a', pal[1], 4, 1.8);
      p.line(x - 1, -h * 0.8, x - 1, h * 0.8, '#ffffff', 1.1);
    }
  } else
    for (let i = 0; i < 7; i++) {
      const a = (i * tau) / 6 + variant * 0.46;
      const size = d * ease((u - (i === 6 ? 0 : 0.08)) * 4.5);
      const x = i === 6 ? 0 : Math.cos(a) * d * 1.85;
      const y = i === 6 ? 0 : Math.sin(a) * d * 1.85;
      c.beginPath();
      for (let k = 0; k < 6; k++) {
        const phi = ((k + 0.5) * tau) / 6 + variant * 0.46;
        c.lineTo(x + Math.cos(phi) * size, y + Math.sin(phi) * size);
      }
      c.closePath();
      c.fillStyle = pal[0] + (i === 6 ? 'a6' : '66');
      c.fill();
      c.strokeStyle = i === 6 ? '#ffffff' : pal[1];
      c.lineWidth = 1.7;
      c.stroke();
    }
  ring(p, -r * 0.68, 0, r * 1.32, r * 1.05, -0.12, '#e4ffff', 2.4, -open * 1.26, open * 1.26);
  ring(p, -r * 0.68, 0, r * 1.4, r * 1.13, -0.12, pal[1], 1.3, -open, open);
}

function fan(p: Paint, size: number, u: number, spell: SpellProfile, drawn: number) {
  const { palette: pal, variant } = spell;
  const c = p.c,
    open = ease(u * 2.8),
    settle = ease((u - 0.62) / 0.38);
  const w = size * 0.16;
  const n = Math.min(4, drawn);
  const x = (0.43 + variant * 0.088 * open) * size;
  const y = -(0.15 + open * (0.32 + 0.075 * variant) - 0.47 * settle) * size;
  const brake = spell.defId === 'mx_brake';
  const loop = spell.defId === 'card_work_energy_loop';
  const closed = spell.defId === 'card_momentum_conservation';
  if (brake || loop || closed) {
    // The two masses share a closed track. The rotor slows as it recharges.
    c.save();
    c.translate(x, y);
    c.rotate(brake ? -0.13 : loop ? 0.27 : -0.32);
    const radius = w * (brake ? 1.03 : 1.72);
    const height = w * (brake ? 1.03 : loop ? 0.96 : 0.49);
    const a = brake ? 5 * (2 - u) * u : u * 7;
    ring(p, 0, 0, radius, height, 0, pal[0], 3);
    ring(p, 0, 0, radius, height, 0, pal[1], 1.5);
    if (brake) p.rect(radius - 4, -8, 8, 16, '#147771', pal[1], 3);
    for (let j = 0; j < 2; j++) {
      const angle = a + j * Math.PI;
      if (closed)
        p.dot(
          radius * Math.cos(angle),
          height * Math.sin(angle),
          4.6,
          j ? '#1084cf' : pal[0],
          '#fff3af',
          1.6,
        );
      else ring(p, 0, 0, radius, height, 0, '#ffffff', 3, angle - 0.93, angle);
    }
    c.restore();
  }
  for (let k = 0; k < n; k++) {
    const i = k - (n - 1) * 0.5;
    c.save();
    c.translate(x + i * 0.195 * open * size, y + 0.06 * i * i * size);
    c.rotate(i * 0.36 * open - 0.4 * settle + variant * 0.19);
    glow(p, 0, 0, w * 1.4, pal[0], 0.62);
    p.rect(-w * 0.5, -w * 0.74, w, w * 1.48, '#10224a', pal[1], 3, 1.6);
    p.line(-w * 0.27, w * 0.45, w * 0.27, w * 0.45, pal[1], 1.1);
    const d = w * 0.29;
    if (spell.defId === 'card_vector_resolve') {
      p.line(-d, -d, -d, d, pal[1], 1.7);
      p.line(-d, d, d, d, pal[1], 1.7);
      p.line(-d, d, d, -d, '#ffffff', 1.7);
      p.dot(d, -d, 1.6, '#ffffff');
    } else if (spell.defId === 'card_precision_experiment') {
      p.dot(0, 0, d * 0.75, '#ffffff00', pal[1], 1.3);
      p.line(-d, 0, d, 0, '#ffffff', 1.2);
      p.line(0, -d, 0, d, '#ffffff', 1.2);
    } else if (brake) {
      p.line(2, -d, -3, 0, pal[1], 2.4);
      p.line(-3, 0, 3, 0, pal[1], 2.4);
      p.line(3, 0, -2, d, pal[1], 2.4);
    } else if (closed || loop) {
      p.dot(0, 0, d * 0.88, closed ? pal[0] : '#ffaf21', '#ffffff', 1.4);
    } else if (spell.topic === 'quantities_vectors') {
      for (let j = -1; j <= 1; j++) p.line(j * d, -d, j * d, j ? 0 : d, pal[1], 1.7);
      p.line(-d, -d, d, -d, '#ffffff', 1.7);
    } else {
      c.rotate(Math.PI * 0.25);
      p.rect(-w * 0.23, -w * 0.23, w * 0.4, w * 0.4, pal[0], '#ffffff', 1.4);
    }
    c.restore();
  }
}

function induction(p: Paint, r: number, u: number, spell: SpellProfile) {
  const { palette: pal, variant } = spell;
  const c = p.c;
  const width = r * (0.65 + 0.42 * ease(u * 4));
  for (let j = 0; j < 2; j++) {
    const tilt = (j ? 0.38 : -0.38) + variant * 0.3;
    const phi = (j ? 1 : -1) * u * (4.8 + variant) + variant * 2;
    c.save();
    c.rotate(tilt);
    ring(p, 0, 0, width, width * 0.34, 0, pal[0] + 'b8', 3);
    for (let i = 0; i < 3; i++) {
      const a = phi + (i * tau) / 3;
      ring(p, 0, 0, width, width * 0.34, 0, '#f1fffd', 1.5, a - 0.87, a);
      p.dot(Math.cos(a) * width, Math.sin(a) * width * 0.34, 3.6, '#ffffff', pal[1], 1.5);
    }
    c.restore();
  }
  for (let i = 0; i < 5; i++) {
    const q = (u + i * 0.2) % 1;
    const x = (i % 2 ? -1 : 1) * (0.56 + (i % 3) * 0.19) * width;
    ray(p, x, (0.69 - q * 1.5) * r, -Math.PI / 2, 7 + 12 * Math.sin(q * Math.PI), 2.1, pal[1]);
  }
}

function snare(p: Paint, hand: Point, foe: Point, u: number, r: number, spell: SpellProfile) {
  const { palette: pal, variant } = spell;
  const c = p.c;
  const arrive = ease(u * 3.15);
  const arch = foe.x > 340 ? r * 1.16 : r * 0.37;
  const x = hand.x + (foe.x - hand.x) * arrive;
  const y = hand.y + (foe.y - hand.y) * arrive - Math.sin(Math.PI * arrive) * arch;
  c.save();
  c.globalAlpha *= 1 - ease((u - 0.31) / 0.38);
  for (let i = -1; i <= 1; i += 2) {
    c.beginPath();
    c.moveTo(hand.x, hand.y);
    c.quadraticCurveTo(
      (hand.x + x) / 2,
      (hand.y + y) / 2 + i * (16 + 18 * arrive) - arch * 1.65 * arrive,
      x,
      y,
    );
    c.strokeStyle = pal[0] + 'b3';
    c.lineWidth = 5;
    c.stroke();
    c.strokeStyle = pal[1];
    c.lineWidth = 1.5;
    c.stroke();
  }
  c.restore();
  glow(p, x, y, 32, pal[0], 0.94);
  const d = r * ease((u - 0.23) / 0.15) * (1.28 - 0.39 * ease((u - 0.32) / 0.38));
  if (d < 0.5) return;
  for (let i = -1; i <= 1; i++) {
    const a = u * (6 + variant * 2) + i * 2.1 + variant * 2;
    ring(p, x, y + d * 0.42 * i, d, d * 0.35, -0.18, pal[0] + '96', 4);
    ring(p, x, y + d * 0.42 * i, d, d * 0.35, -0.18, pal[1], 1.9, a, a + 3.8);
    p.dot(
      x + d * Math.cos(a),
      y + d * (0.42 * i + 0.35 * Math.sin(a) - 0.18 * Math.cos(a)),
      2.3,
      '#ffffff',
    );
  }
}

// No particle queue or retained canvas. A card may both shield the pilot and
// snare a selected enemy without producing a fictitious damage event.
export function support(p: Paint, clip: Clip, hero: Point, hand: Point, size: number, foe?: Point) {
  const spell = clip.spell;
  if (!spell) return;
  const c = p.c,
    u = clamp(clip.age / clip.life);
  const kind = spell.style;
  const pal = spell.palette;
  c.save();
  if (clip.reduced) {
    // Static location and silhouette, opacity only. No flash or travel.
    c.globalAlpha *= 0.76 * (1 - ease((u - 0.62) / 0.38));
    const mark = kind === 'field' && foe ? foe : hero;
    c.translate(mark.x, mark.y);
    if (kind === 'draw' && clip.drawn) fan(p, size, 0.45, spell, clip.drawn);
    else if (kind === 'shield') barrier(p, size * 0.55, 0.5, spell);
    else {
      c.rotate(spell.variant * 0.39);
      ring(p, 0, 0, size * 0.45, size * 0.21, -0.21, pal[1], 2);
      ring(p, 0, 0, size * 0.45, size * 0.21, 0.21, pal[1], 2);
    }
    c.restore();
    return;
  }
  c.globalAlpha *= ease(clip.age / 0.058) * (1 - ease((u - 0.56) / 0.44));
  if (spell.field && foe) snare(p, hand, foe, u, size * 0.42, spell);
  c.translate(hero.x, hero.y);
  const r = size * (spell.charged ? 0.62 : 0.54);
  glow(p, 0, 0, r, pal[0], kind === 'field' ? 0.23 : 0.53);
  if (spell.charged || spell.upgraded) {
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6 + u * 2;
      ring(p, 0, 0, r, r, 0, spell.upgraded ? '#ffe59c' : pal[1], 2, a, a + 0.49);
    }
  }
  if (spell.voltage) {
    // Tiny discharges on a charging coil stop at the pilot's own shield.
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      const v = r * (0.74 + 0.08 * Math.sin(14 * u));
      c.beginPath();
      c.moveTo(0.55 * r, -0.65 * r);
      c.lineTo(v, -0.39 * r);
      c.lineTo(v - 7, -0.33 * r);
      c.lineTo(v + 9, -0.08 * r);
      c.lineTo(v - 3, -0.14 * r);
      c.lineTo(v + 4, 0.15 * r);
      c.strokeStyle = '#1cb7ff';
      c.lineWidth = 4;
      c.stroke();
      c.strokeStyle = '#ddffff';
      c.lineWidth = 1.6;
      c.stroke();
      c.restore();
    }
  }
  if (kind === 'shield') barrier(p, r, u, spell);
  else if (kind === 'draw' && clip.drawn) fan(p, size, u, spell, clip.drawn);
  else if (kind !== 'field') induction(p, r, u, spell);
  c.restore();
}
