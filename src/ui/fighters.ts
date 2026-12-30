import { wardens } from '../core/expedition.js';
import { wardenArt } from './wardens.js';
import { drawSprite } from '../assets/cc0-atlas.js';
import type { EnemyInstance } from '../core/types.js';
import { Paint } from './paint.js';
import { getEnemySprite } from './sprite-map.js';

type Ctx = CanvasRenderingContext2D;

// Joint coordinates are in the 320 px team atlas. The same pivots work at
// phone, tablet and co-op scale. Draw each moving part in its own local frame.
function pivot(c: Ctx, x: number, y: number, angle: number, draw: () => void) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.translate(-x, -y);
  draw();
  c.restore();
}
function part(c: Ctx, path: number[], draw: () => void) {
  c.save();
  c.beginPath();
  c.moveTo(path[0]!, path[1]!);
  for (let i = 2; i < path.length; i += 2) c.lineTo(path[i]!, path[i + 1]!);
  c.closePath();
  c.clip();
  draw();
  c.restore();
}
function piston(c: Ctx, x: number, y: number, u: number, v: number, thick: number, color: string) {
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(u, v);
  for (const [w, ink] of [
    [thick, '#120e20'],
    [thick * 0.74, '#464254'],
    [thick * 0.37, color],
    [thick * 0.11, '#fff9e4'],
  ] as const) {
    c.lineWidth = w;
    c.strokeStyle = ink;
    c.stroke();
  }
}

// Both the sprite and the effects use this forward transform, so an arc
// starts at the knuckles even while the elbow is still unfolding.
function pose(
  id: number,
  wind: number,
  punch: number,
  hurt: number,
  brace: number,
  ranged: boolean,
) {
  const red = id === 0;
  const wrist = red ? 248 : 229,
    cap = red ? 259 : 234,
    ankle = red ? 208 : 193;
  const stance = wind + brace * 0.8;
  const lean = -0.155 * wind + 0.267 * punch - 0.31 * hurt + 0.09 * brace;
  const socketY = 169,
    armAngle =
      -(ranged ? 1.58 : red ? 1.7 : 1.75) * punch - 0.73 * brace + 0.18 * wind + 0.22 * hurt;
  const reach = ranged ? 4 : red ? 60 : 67;
  return { wrist, cap, ankle, stance, lean, socketY, armAngle, reach };
}
export function fistPoint(id: number, size: number, wind: number, punch: number, ranged: boolean) {
  const { wrist, ankle, stance, lean, socketY, armAngle, reach } = pose(
    id,
    wind,
    punch,
    0,
    0,
    ranged,
  );
  const u = (id === 0 ? 24 : 16) + 4 * punch,
    v = 47 + reach * punch;
  const x = wrist - ankle + u * Math.cos(armAngle) - v * Math.sin(armAngle);
  const y = socketY - 219 + u * Math.sin(armAngle) + v * Math.cos(armAngle);
  return {
    x:
      ((ankle - 160 - 6 * wind + 6 * punch + x * Math.cos(lean) - y * Math.sin(lean)) * size) / 320,
    y: ((219 - 282 + 12 * stance + x * Math.sin(lean) + y * Math.cos(lean)) * size) / 320,
  };
}

export type BladePose = { grip: number; draw: number; sweep: number };

// The visible glove and the hilt are driven by the same coordinates in the
// pilot atlas. Fingers close on the chest socket, pull up, then sweep through.
function bladeJoints(id: number, { grip, draw, sweep }: BladePose) {
  const sx = id === 0 ? 222 : 210,
    sy = 184;
  return {
    sx,
    sy,
    gx: 158 + grip * (sx - 158 + draw * (40 + 24 * sweep)),
    gy: 219 + grip * (sy - 219 + draw * (-50 + 49 * sweep)),
  };
}
export function bladePoints(
  id: number,
  size: number,
  wind: number,
  punch: number,
  blade: BladePose,
) {
  const { ankle, lean, stance } = pose(id, wind, punch, 0, 0, true);
  const { sx, sy, gx, gy } = bladeJoints(id, blade);
  const point = (x: number, y: number) => ({
    x:
      ((ankle -
        160 -
        6 * wind +
        6 * punch +
        (x - ankle) * Math.cos(lean) -
        (y - 219) * Math.sin(lean)) *
        size) /
      320,
    y:
      ((219 - 282 + 12 * stance + (x - ankle) * Math.sin(lean) + (y - 219) * Math.cos(lean)) *
        size) /
      320,
  });
  return { socket: point(sx, sy), hilt: point(gx, gy) };
}

export function robot(
  p: Paint,
  id: number,
  size: number,
  wind: number,
  punch: number,
  hurt: number,
  brace: number,
  ranged = false,
  blade?: BladePose,
) {
  const c = p.c,
    tile = () => p.pilot(id, 0, 0, 320);
  c.save();
  c.scale(size / 320, size / 320);
  c.translate(-160, -282);
  if (wind + punch + hurt + brace + (blade?.grip ?? 0) < 0.002) {
    tile();
    c.restore();
    return;
  }
  const red = id === 0,
    accent = red ? '#ff9c1c' : id === 1 ? '#41f8ff' : id === 3 ? '#ff85bd' : '#ffcb4a';
  const { wrist, cap, ankle, stance, lean, socketY, armAngle, reach } = pose(
    id,
    wind,
    punch,
    hurt,
    brace,
    ranged,
  );
  // Plant the lead foot, then kick the back leg away from the direction of travel.
  pivot(c, ankle + 28, 225, -0.42 * stance - 0.18 * punch + 0.24 * hurt, () => {
    part(c, [ankle, 224, wrist, 220, cap, 239, 293, 251, 296, 300, ankle, 300], tile);
  });
  pivot(c, ankle - 29, 222, 0.34 * stance + 0.87 * punch - 0.29 * hurt, () => {
    part(
      c,
      [red ? 163 : 152, 240, ankle - 8, 224, ankle - 3, 242, ankle - 11, 283, 116, 283, 116, 246],
      tile,
    );
  });
  // Lean from the hips. The helmet is counter-rotated to keep its gaze level.
  c.translate(-6 * wind + 6 * punch, 12 * stance + 4 * hurt);
  pivot(c, ankle, 219, lean, () => {
    // Far arm and telescoping brass cuff. Its original pixels leave the idle pose.
    pivot(c, wrist, socketY, armAngle, () => {
      if (punch > 0.01)
        piston(c, wrist - 5, socketY - 3, wrist + 16, socketY + 32 + reach * punch, 36, accent);
      c.translate(4 * punch, reach * punch);
      part(c, [wrist - 3, 177, cap - 3, 161, 310, 163, 310, 238, cap, 238, wrist - 3, 220], tile);
    });
    // Scarf tails trail the shoulder instead of turning with the punch.
    const cut = red ? 127 : 101;
    pivot(c, cut, 148, -0.2 * wind + 0.24 * punch + 0.19 * hurt, () => {
      part(c, [0, 85, cut + 2, 85, cut + 2, 152, cut - 25, red ? 169 : 199, 0, 210], tile);
    });
    const chin = red ? 137 : 146;
    const near = [127, 196, 147, 178, 172, 178, 187, 215, 185, 233, 160, 247, 131, 232];
    const raised = blade ? blade.grip : brace * 0.94 + punch * 0.42;
    if (raised > 0.02) piston(c, 148, 190, 171, 223, 42, '#686782');
    part(
      c,
      [
        0,
        214,
        cut - 25,
        red ? 164 : 194,
        cut - 1,
        150,
        cut - 1,
        124,
        chin,
        124,
        179,
        127,
        235,
        144,
        272,
        144,
        cap,
        165,
        wrist,
        178,
        wrist,
        223,
        cap,
        237,
        ankle + 3,
        237,
        ankle - 5,
        231,
        ...(raised > 0.02
          ? [179, 235, 185, 217, 171, 181, 148, 181, 130, 198, 131, 228]
          : [174, 242]),
        117,
        236,
        95,
        220,
      ],
      tile,
    );
    pivot(c, 196, 138, 0.09 * wind - 0.148 * punch - 0.09 * hurt, () => {
      part(c, [cut - 1, 0, 295, 0, 295, 146, 237, 147, 179, 131, chin, 130, cut - 1, 128], tile);
    });
    // The near glove guards the visor when a shield takes the blow.
    if (raised > 0.02 && blade) {
      const { gx, gy } = bladeJoints(id, blade);
      piston(c, 155, 185, gx, gy, 34, accent);
      c.save();
      c.translate(gx, gy);
      c.rotate(-raised * (1.48 + 0.54 * blade.draw - 0.62 * blade.sweep));
      c.translate(-158, -219);
      part(c, [126, 203, 143, 192, 175, 191, 187, 216, 185, 233, 160, 247, 131, 232], tile);
      c.restore();
    } else if (raised > 0.02) pivot(c, 163, 170, -raised, () => part(c, near, tile));
  });
  c.restore();
}

export function monster(
  p: Paint,
  e: EnemyInstance,
  region: number,
  size: number,
  wind: number,
  attack: number,
  cycle: number,
) {
  const c = p.c;
  if (e.practiceTarget) {
    // Calibrated training drone. The rings turn separately from the sprung brackets.
    c.save();
    c.scale(size / 100, size / 100);
    c.translate(0, -48);
    const glow = ['#ffc260', '#72e7ff', '#e6a3ff'][region]!;
    const ink = '#09132b';
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      c.translate(32 + wind * 4, 1);
      c.rotate(0.1 + wind * 0.3 - attack * 0.45);
      p.rect(0, -12, 13, 28, ink, '#7094b5', 5);
      p.rect(3, -7, 7, 10, glow, '', 3);
      p.line(6, 18, 6, 25 + wind * 4, glow, 4);
      c.restore();
    }
    p.dot(0, 0, 38, ink, '#a3c7e4', 2);
    p.dot(0, 0, 32, '#243452', '#648db0', 3);
    c.save();
    c.rotate(cycle * 0.15);
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      c.arc(0, 0, 32, 0, 0.72);
      c.strokeStyle = glow;
      c.lineWidth = 3;
      c.stroke();
      p.dot(29, 13, 1.5, '#ecf3ff');
      c.rotate(Math.PI / 3);
    }
    c.restore();
    p.dot(0, 0, 23, '#dc5455', ink, 3);
    p.dot(0, 0, 16, '#ffefcc');
    p.dot(0, 0, 9, '#de4745');
    p.dot(-2, -3, 3, '#ffb58b');
    c.restore();
    return;
  }
  if (e.tier !== 'boss') {
    const key = getEnemySprite(e.defId);
    const tile = () => drawSprite(c, key, -16, -32, 32, 32, true);
    c.save();
    c.scale(size / 32, size / 32);
    // Restore a raised arm on the skeleton and golems as a swinging claw.
    if ((key === 'en_friction' || key === 'en_plastic') && wind + attack > 0) {
      pivot(c, -4, -19, 1.05 * wind - 1.2 * attack, () =>
        part(c, [-16, -32, -6, -32, -5, -16, -16, -16], tile),
      );
      part(c, [-6, -32, 16, -32, 16, 0, -16, 0, -16, -16, -5, -16], tile);
    } else tile();
    c.restore();
    return;
  }
  const gate = wardens.get(e.defId);
  if (gate && gate.shape !== 'classic')
    return wardenArt(p, gate, region, size, wind, attack, cycle);
  c.save();
  c.scale(size / 320, size / 320);
  c.translate(-160, -300);
  const tile = () => p.tile(region + 3, 0, 0, 320, true);
  if (region === 0 && wind + attack < 0.001) {
    tile();
  } else if (region === 0) {
    // Heavy piston fist retracts beside the boiler, then fires on a straight rail.
    const thrust = attack * 101 - wind * 24;
    if (attack > 0.01) piston(c, 104, 162, 65 - thrust, 211 - attack * 28, 48, '#ec8633');
    c.save();
    c.translate(-thrust, -35 * attack - 41 * wind);
    pivot(c, 76, 182, wind * 0.57 - attack * 0.36, () =>
      part(c, [0, 142, 74, 142, 113, 186, 124, 225, 76, 254, 0, 254], tile),
    );
    c.restore();
    part(
      c,
      [0, 0, 320, 0, 320, 320, 0, 320, 0, 249, 75, 249, 119, 223, 109, 186, 72, 140, 0, 142],
      tile,
    );
  } else if (region === 1) {
    // Four rotating poles around a stationary core.
    pivot(c, 159, 157, cycle, () => part(c, [0, 0, 320, 0, 320, 310, 0, 310], tile));
    if (attack + wind > 0) {
      p.dot(148, 156, 19 + wind * 9 + attack * 11, '#53edff51', '#a9ffff', 3);
      p.dot(148, 156, 9 + attack * 9, '#f2ffff');
    }
  } else {
    pivot(c, 160, 156, Math.sin(cycle) * 0.28, tile);
    c.translate(153, 156);
    c.rotate(-0.23);
    c.strokeStyle = '#ffda85';
    c.lineWidth = 2.5;
    for (let i = 0; i < 2; i++) {
      c.beginPath();
      c.ellipse(
        0,
        0,
        107 + wind * 29,
        23 + wind * 11,
        0,
        cycle * 4 + Math.PI * i,
        cycle * 4 + Math.PI * i + 1.3,
      );
      c.stroke();
    }
  }
  c.restore();
}
