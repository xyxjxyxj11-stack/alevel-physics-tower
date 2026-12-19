import type { Warden } from '../core/expedition.js';
import type { Paint } from './paint.js';

// Jointed, layered metalwork. The same model is drawn on the scouting card and in combat.
// Origin at the opponent's feet. Motion parameters come from the combat impact timeline.
export function wardenArt(
  p: Paint,
  model: Warden,
  region: number,
  size: number,
  wind = 0,
  strike = 0,
  spin = 0,
) {
  const c = p.c,
    glow = model.hue,
    border = '#081124',
    lit = '#fff6dd',
    face = '#141b38';
  const [shade, metal, rim] =
    region === 0
      ? ['#612c40', '#b75132', '#ffb15c']
      : region === 1
        ? ['#322670', '#5052ab', '#989fff']
        : ['#313355', '#665290', '#efa7b5'];
  const steel = '#425372',
    frost = '#a6c7da',
    shape = model.shape;
  c.save();
  c.scale(size / 96, size / 96);
  c.translate(0, -46);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  function poly(ink: string, pts: number[], edge = border, width = 2) {
    c.beginPath();
    c.moveTo(pts[0]!, pts[1]!);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!);
    c.closePath();
    c.fillStyle = ink;
    c.fill();
    if (edge) {
      c.lineWidth = width;
      c.strokeStyle = edge;
      c.stroke();
    }
  }
  function mirror(fn: (side: number) => void) {
    for (const s of [-1, 1]) {
      c.save();
      c.scale(s, 1);
      fn(s);
      c.restore();
    }
  }
  function joint(x: number, y: number, r = 5) {
    p.dot(x, y, r + 1, border);
    p.dot(x, y, r, steel);
    p.dot(x, y, r * 0.66, face);
    p.dot(x - 0.5, y - 0.5, r * 0.36, glow);
  }
  function ray(x: number, y: number, X: number, Y: number, n = 3) {
    p.line(x, y, X, Y, glow + '41', n + 4);
    p.line(x, y, X, Y, glow, n);
    p.line(x, y, X, Y, lit, n * 0.32);
  }
  function cut(x: number, y: number, n: number, ink: string) {
    poly(ink, [x, y - n, x + n * 0.62, y, x, y + n, x - n * 0.62, y], '');
  }
  function engine(x: number, y: number, r: number) {
    p.dot(x, y, r + 3, border);
    p.dot(x, y, r + 1, steel);
    p.dot(x, y, r - 1, face);
    p.dot(x, y, r * 0.72, glow + '6f');
    p.dot(x - 1, y, r * 0.52, glow);
    p.dot(x - 2, y - 1, r * 0.28, lit);
  }
  const a = c.createRadialGradient(0, 0, 1, 0, 0, 48);
  a.addColorStop(0, glow + '63');
  a.addColorStop(0.62, glow + '20');
  a.addColorStop(1, glow + '00');
  p.dot(0, 0, 46, '#00000000');
  c.fillStyle = a;
  c.fill();
  if (shape === 'classic') {
    p.tile(region + 3, -48, -44, 96, true);
    c.restore();
    return;
  }
  if (shape === 'drill' || shape === 'forge' || shape === 'beetle') {
    mirror(() => {
      poly(shade, [5, 6, 17, 5, 25, 20, 21, 32, 14, 37, 7, 30]);
      joint(18, 21);
      poly(steel, [12, 25, 23, 22, 27, 33, 33, 38, 33, 42, 9, 42, 8, 37, 14, 33]);
      poly(metal, [13, 28, 23, 25, 25, 34, 17, 35, 11, 32]);
      p.line(14, 28, 21, 26, rim, 2);
      p.line(10, 39, 29, 39, frost, 1.5);
    });
  } else {
    // Floating vanes and exhaust flares taper away beneath the body.
    mirror(() => {
      poly(steel, [4, 11, 15, 6, 16, 21, 10, 29, 6, 23]);
      cut(10, 29, 9 + wind * 6, glow);
      cut(10, 27, 5, lit);
    });
  }
  if (shape === 'ray' || shape === 'wings') {
    const rayForm = shape === 'ray';
    if (rayForm) {
      c.save();
      c.rotate(0.24 * wind - 0.35 * strike);
      poly(shade, [0, 10, 5, 14, 3, 31, 19, 40, 12, 39, -3, 34, -6, 15]);
      p.line(0, 17, -1, 31, glow, 2);
      c.restore();
    }
    mirror(() => {
      c.save();
      c.translate(9, -4);
      c.rotate(0.19 * wind - 0.38 * strike);
      if (rayForm) {
        poly(metal, [-6, -13, 8, -18, 22, -15, 43, 5, 30, 4, 20, 17, 15, 25, 2, 11]);
        poly(shade, [4, -6, 21, -8, 38, 3, 24, 2, 12, 18, 5, 12], '');
        poly(rim, [3, -10, 8, -17, 21, -14, 32, -4, 17, -9], '');
        ray(8, 5, 23, -3, 2);
        ray(10, 10, 26, 1, 1.3);
      } else {
        for (let i = 2; i >= 0; i--) {
          const y = i * 12;
          poly(i === 0 ? metal : shade, [
            0,
            -8 + y * 0.44,
            13,
            -21 + y,
            39 - i * 3,
            -36 + y * 1.65,
            34 - i * 3,
            -15 + y * 1.48,
            20,
            -5 + y * 1.25,
            3,
            10 + y * 0.4,
          ]);
          poly(
            i === 0 ? rim : steel,
            [7, -6 + y * 0.56, 35 - i * 3, -31 + y * 1.65, 26, -15 + y * 1.38],
            '',
          );
          ray(11, -5 + y * 0.7, 30 - i * 3, -16 + y * 1.42, 1.65);
        }
      }
      joint(9, -4);
      c.restore();
    });
  } else if (shape === 'mantis') {
    mirror((s) => {
      const thrust = s === -1 ? strike : wind;
      c.save();
      c.translate(9, -3);
      c.rotate(-0.6 * wind + 0.28 * thrust);
      poly(metal, [0, -9, 12, -20, 25, -12, 30, 6, 19, 11, 12, 2, 6, 7]);
      joint(24, -6, 6);
      c.translate(25, -4);
      c.rotate(-0.32 - 0.65 * thrust);
      poly(steel, [0, 0, 9, -1, 13, 12, 8, 29, -7, 44, 0, 25, -4, 12]);
      poly(frost, [8, 5, 11, 11, 6, 28, -4, 39, 4, 24], '');
      ray(4, 7, 4, 20, 2);
      c.restore();
      poly(rim, [4, -15, 15, -41, 16, -24, 10, -14]);
    });
  } else if (shape === 'beetle') {
    mirror(() => {
      poly(metal, [5, -14, 9, -32, 20, -37, 35, -29, 41, -15, 37, 11, 25, 24, 10, 20]);
      poly(shade, [18, -27, 29, -25, 38, -17, 35, 9, 24, 19, 18, 14], '');
      poly(rim, [11, -31, 19, -35, 31, -28, 18, -28, 12, -17], '');
      joint(30, -5, 8);
      for (let i = 0; i < 3; i++) p.line(24 + i * 4, 9, 26 + i * 4, 4, glow, 1.7);
    });
  } else if (shape === 'crown' || shape === 'eye') {
    c.save();
    c.rotate(spin * 0.8);
    p.dot(0, 0, 33, face + '66', glow + 'bf', 1.8);
    p.dot(0, 0, 29, '#00000000', rim, 1);
    const teeth = shape === 'eye' ? 6 : 9;
    for (let j = 0; j < teeth; j++) {
      c.rotate((Math.PI * 2) / teeth);
      if (shape === 'eye') {
        poly(metal, [-6, -24, -9, -32, 0, -43, 9, -32, 6, -24, 0, -27]);
        cut(0, -34, 5, glow);
      } else {
        poly(shade, [-10, -17, -10, -31, -3, -27, 0, -45, 5, -26, 11, -33, 9, -18, 0, -13]);
        cut(0, -28, 8, rim);
        cut(0, -25, 4, glow);
      }
    }
    c.restore();
    if (shape === 'eye') {
      c.save();
      c.rotate(-0.28 + strike * 0.37);
      c.beginPath();
      c.ellipse(0, 1, 48, 12, 0, 0, Math.PI * 2);
      c.lineWidth = 1.5;
      c.strokeStyle = glow;
      c.stroke();
      p.dot(47, 2, 3, lit, glow, 2);
      c.restore();
    }
  } else {
    mirror((s) => {
      const forge = shape === 'forge';
      poly(steel, [7, -12, 9, -33, 13, -36, 21, -34, 21, 1]);
      p.line(12, -30, 19, -29, frost, 2);
      ray(16, -35, 16, -40 - (s + 1) * 2, 2);
      c.save();
      c.translate(13, -6);
      c.rotate(-wind * 0.48 + strike * 0.22);
      poly(metal, [0, -9, 14, -16, 22, -8, 20, 9, 11, 16, 0, 9]);
      poly(rim, [2, -7, 13, -13, 19, -8, 12, -9], '');
      joint(14, 0, 6);
      c.translate(15, 11);
      c.rotate(s < 0 ? strike * 0.9 : 0);
      if (forge) {
        poly(steel, [-9, -4, 8, -5, 14, 1, 15, 16, 8, 23, -10, 21, -14, 9]);
        poly(metal, [-7, 0, 9, 0, 11, 11, 7, 14, -9, 13]);
        for (let i = -1; i <= 1; i++) ray(i * 5, 3, i * 5, 9, 2);
      } else {
        c.rotate(s < 0 ? -0.6 + strike * 0.55 : -0.3);
        poly(frost, [-10, 1, 9, 1, 12, 7, 6, 15, 0, 32, -9, 12, -13, 8]);
        for (let j = 0; j < 3; j++) {
          const v = 10 - j * 2.7;
          poly(steel, [-v, 6 + j * 6, v, -1 + j * 7, v - 2, 6 + j * 6, -v + 2, 10 + j * 6], border, 1);
          p.line(-v + 3, 7 + j * 6, v - 2, 2 + j * 7, glow, 1.6);
        }
      }
      c.restore();
    });
  }
  // Armored central chassis: layered bevels, lit seams and a unit-specific reactor.
  const eye = shape === 'eye';
  poly(shade, [-20, -7, -14, -18, 10, -22, 21, -11, 21, 8, 11, 20, -7, 23, -19, 14]);
  poly(steel, [-16, -8, -7, -18, 9, -16, 16, -7, 15, 5, 6, 18, -7, 15, -14, 7]);
  poly(face, [-12, 2, 12, 1, 7, 17, -6, 17]);
  for (let i = 0; i < 3; i++) p.line(-6 + i, 9 + 3 * i, 6 - i, 9 + 3 * i, glow, 1.4);
  if (!eye) {
    poly(metal, [-22, -9, -16, -22, -6, -26, 12, -23, 20, -14, 15, -2, -6, 6, -17, 3]);
    poly(rim, [-18, -12, -13, -21, -4, -24, 12, -21, -4, -19], '');
    poly(face, [-22, -11, -9, -8, 12, -13, 7, -4, -5, 1, -18, -1]);
    ray(-19, -7, -10, -5, 2.8);
    ray(-6, -5, 5, -8, 2.6);
    if (region === 0) {
      joint(15, -6, 5);
      p.line(-11, 4, 1, 4, rim, 2);
    }
    if (region === 1) {
      cut(-3, -18, 7, face);
      cut(-3, -18, 5, glow);
      joint(15, -6, 3);
    }
    if (region === 2) {
      poly(steel, [-10, -21, -4, -33, 1, -21, -4, -14]);
      cut(-4, -23, 5, glow);
    }
    if (shape === 'forge' || shape === 'beetle') engine(-2, 11, 6);
  } else {
    engine(-3, -1, 16);
    cut(-6, -1, 9, face);
    cut(-6, -3, 4, lit);
  }
  if (strike + wind > 0) {
    p.dot(-8, 0, 6 + strike * 7 + wind * 4, glow + '60', glow, 1);
    p.dot(-8, 0, 3 + strike * 4, lit);
  }
  c.restore();
}
