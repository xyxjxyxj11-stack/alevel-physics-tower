import type { TeamSession } from '../core/team.js';
import type { BladePose } from './fighters.js';
import type { Paint } from './paint.js';
import { ring } from './spell-art.js';
import { ease, glow, ray } from './strike-art.js';
import { reducedMotion, type Clip } from './vfx.js';
import { drawFusionWeapon, type FusionWeaponFrame } from './fusion-weapons.js';

type Power = 6 | 12;
const crew = ['#ff6843', '#49efff', '#ffbf39', '#ff73b9'] as const;
const ink = '#130f2a',
  steel = '#4f5277',
  shell = '#dad9ee',
  sun = '#fff6dc';
const tau = 2 * Math.PI;
const teal = '#63f9ff',
  gold = '#ffcf50';
const ignition = new WeakMap<TeamSession['save'], number>();

// The trial is shown in front of the arena. Start the merge on the first
// unobscured frame and only once per room, including runs spanning two fights.
export function fusionScene(
  p: Pick<Paint, 'time'>,
  t: TeamSession | null | undefined,
  clip?: Clip,
) {
  if (!t || t.players.length !== 4) return;
  const f = clip?.fusion ? clip.team?.fusion : t.fusion;
  if (f?.phase !== 'active' || f.multiplier === 1 || t.feedback?.fusion) return;
  const reduced = clip?.reduced ?? reducedMotion();
  const first = ignition.get(t.save);
  const skip = reduced || !!clip || f.used.some(Boolean);
  if (skip && first !== -1) ignition.set(t.save, -1);
  else if (first === undefined) ignition.set(t.save, p.time);
  const age = skip || first === -1 ? 1 : p.time - (first ?? p.time);
  // Only a fourth successful strike can open the suit back up. Do not
  // dissolve during its contact hold or after a cancelled/blocked input.
  const last = clip?.fusion && f.used.every((used, i) => used || i === clip.team?.active);
  const left = last && !reduced ? clip.life - clip.age : 1;
  const join = ease(age / 0.28) * ease(left / 0.22);
  const unfold = ease((age - 0.18) / 0.22) * ease((left - 0.065) / 0.135);
  return {
    power: f.multiplier,
    used: f.used,
    reduced,
    join,
    unfold,
    pulse: ease((age - 0.16) / 0.12) * (1 - ease((age - 0.28) / 0.3)),
  };
}
type Scene = NonNullable<ReturnType<typeof fusionScene>>;

// Coordinates use a 160-unit chassis, with the origin between the two feet.
// The same moving sockets drive the spell art, blade hilt and gauntlets.
export function fusionPose(
  wind: number,
  jab: number,
  hurt: number,
  brace: number,
  ranged: boolean,
  blade?: BladePose,
  weapon?: number,
) {
  const x = -5 * wind + 5 * jab - 6 * hurt;
  const y = 5 * wind + 4 * brace + 4 * hurt;
  const grip = blade?.grip ?? 0,
    draw = blade?.draw ?? 0,
    sweep = blade?.sweep ?? 0;
  const pose = {
    x,
    y,
    wind,
    jab,
    wristX: 54 - 18 * wind + (ranged ? 14 : 33) * jab - 6 * brace,
    wristY: -62 - 7 * wind - 19 * jab - 21 * brace,
    gloveX: -40 - 5 * wind + 12 * jab + 30 * brace + grip * (49 + draw * (22 + sweep * 15)),
    gloveY: -58 - 6 * wind - 7 * jab - 27 * brace - grip * (19 + draw * (18 - sweep * 25)),
  };
  if (weapon !== undefined) {
    // Differentiate the raised chop, short staff chamber, low sword draw
    // and braced spear thrust. The opposite arm counterbalances the load.
    pose.wristX =
      54 + [3, -11, -5, -8][weapon]! * wind + [14, 2, 13, 23][weapon]! * jab - 4 * brace;
    pose.wristY =
      -62 + [-24, 5, 17, -4][weapon]! * wind + [-14, 6, 17, 11][weapon]! * jab - 10 * brace;
    pose.gloveX += 17 * wind - 13 * jab;
    pose.gloveY -= 9 * wind + 7 * jab;
    pose.y += 4 * wind;
  }
  return pose;
}
type Pose = ReturnType<typeof fusionPose>;
const wristAngle = (pose: Pose) => -0.12 - 0.12 * pose.wind;
export function fusionJoints(pose: Pose, size: number) {
  const k = size / 160;
  const point = (x: number, y: number) => ({ x: (pose.x + x) * k, y: (pose.y + y) * k });
  return {
    fist: point(pose.wristX + 18, pose.wristY),
    grip: point(
      pose.wristX + 12 * Math.cos(wristAngle(pose)),
      pose.wristY + 12 * Math.sin(wristAngle(pose)),
    ),
    socket: point(7, -77),
    hilt: point(pose.gloveX + 8, pose.gloveY),
  };
}

// Hard-edged enamel facets keep the crew atlas's dark contours at phone scale.
// No offscreen textures, filters, paths or particles survive a frame.
function facet(p: Paint, color: string, edge: number, ...v: number[]) {
  const c = p.c;
  c.beginPath();
  c.moveTo(v[0]!, v[1]!);
  for (let i = 2; i < v.length; i += 2) c.lineTo(v[i]!, v[i + 1]!);
  c.closePath();
  c.fillStyle = color;
  c.fill();
  if (edge) {
    c.lineWidth = edge;
    c.strokeStyle = ink;
    c.stroke();
  }
}
function star(p: Paint, x: number, y: number, r: number, col: string) {
  const d = r * 0.26;
  facet(
    p,
    col,
    0,
    x,
    y - r,
    x + d,
    y - d,
    x + r,
    y,
    x + d,
    y + d,
    x,
    y + r,
    x - d,
    y + d,
    x - r,
    y,
    x - d,
    y - d,
  );
}

function helm(p: Paint, light: string) {
  // Forward-looking, slit-eyed helmet. The brass ear and the twin pink
  // vanes echo Navigator and Starfire even in the small trial portrait.
  facet(p, steel, 3, -24, -9, -14, -20, 0, -23, 17, -19, 27, -9, 28, 9, 18, 20, -7, 19, -24, 8);
  facet(
    p,
    light === gold ? '#ffc35c' : shell,
    0,
    -22,
    -9,
    -12,
    -19,
    1,
    -21,
    16,
    -18,
    25,
    -8,
    9,
    -5,
    -8,
    8,
    -19,
    3,
  );
  facet(p, sun, 0, -16, -12, -10, -18, 0, -20, 15, -17, 21, -11, 0, -15);
  facet(p, '#0c1431', 2.5, -10, -4, 4, -10, 23, -10, 27, -5, 26, 7, 20, 13, 0, 11, -9, 6);
  facet(p, '#294768', 0, -8, -4, 4, -9, 23, -9, 25, -6, 8, -6, -7, 2);
  p.rect(2, -5, 6, 12, light, '', 3);
  p.rect(17, -5, 5, 11, light, '', 2.5);
  p.line(5, -2, 5, 2, sun, 2);
  p.line(19, -2, 19, 1, sun, 1.7);
  facet(p, shell, 2, -9, 8, 7, 12, 23, 12, 18, 19, 6, 21, -5, 17);
  facet(p, steel, 0, 1, 13, 18, 14, 15, 17, 7, 18);
  facet(p, '#ef5297', 2.5, -24, 0, -34, -28, -17, -15, -12, -5);
  facet(p, '#ffa2cf', 0, -31, -23, -19, -14, -15, -6);
  p.dot(-19, 1, 9, '#ab5838', ink, 2.5);
  p.dot(-19, 1, 6, '#231f3f', gold, 2.5);
  p.dot(-19, 1, 3, light);
  facet(p, gold, 2, -12, -22, 7, -14, 26, -24, 12, -9, 8, -5, 3, -10);
  facet(p, sun, 0, -8, -20, 7, -13, 21, -20, 8, -10);
  facet(p, '#eb4767', 1.8, 3, -14, 7, -22, 12, -15, 8, -8);
  p.dot(7, -15, 2, sun);
  if (light === gold) {
    facet(p, '#f6a62a', 2, -13, -24, 0, -21, 5, -33, 11, -21, 25, -27, 10, -13, 5, -11);
    facet(p, '#ffdf77', 0, -8, -22, 3, -18, 5, -30, 9, -18, 20, -24, 5, -13);
    star(p, 5, -21, 6, sun);
  }
}

const previews = new WeakMap<CanvasRenderingContext2D, { start: number; last: number }>();
/** Centred in a square of side size. This is an emblem, never a tap target. */
export function drawFusionPreview(
  p: Paint,
  x: number,
  y: number,
  size: number,
  reduced = reducedMotion(),
) {
  if (!(size > 0)) return;
  const { c, time } = p;
  let clock = previews.get(c);
  if (!clock || time < clock.last || time - clock.last > 1) {
    clock = { start: time, last: time };
    previews.set(c, clock);
  }
  clock.last = time;
  const u = reduced ? 1 : ease((time - clock.start) / 0.45);
  c.save();
  c.translate(x, y);
  c.scale(size / 100, size / 100);
  c.lineJoin = c.lineCap = 'round';
  p.dot(0, 0, 40, '#081935', '#50638b', 2);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 - Math.PI + (1 - u) * 0.35;
    const radius = 45 - u * 6;
    ring(p, 0, 0, radius, radius, 0, crew[i]!, 5, a + 0.11, a + 1.45);
    star(p, Math.cos(a) * radius, Math.sin(a) * radius, 4, sun);
  }
  c.translate(0, 3);
  c.scale(0.76 + u * 0.32, 0.76 + u * 0.32);
  helm(p, teal);
  c.restore();
}

// The four charge indicators are repeated on the central astrolabe. A spent
// sector loses its enamel and its white alignment tick together.
function core(p: Paint, scene: Scene, light: string) {
  p.dot(7, -77, 19, ink, '#905143', 2.8);
  p.dot(7, -77, 16, '#101c42', gold, 1.6);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 - Math.PI;
    ring(p, 7, -77, 12.5, 12.5, 0, scene.used[i] ? steel : crew[i]!, 4.5, a + 0.1, a + 1.42);
    if (!scene.used[i]) ring(p, 7, -77, 13.2, 13.2, 0, sun, 1.1, a + 0.19, a + 0.58);
  }
  p.dot(7, -77, 7, light);
  star(p, 7, -77, 10, sun);
}

function treads(p: Paint, side: number, wind: number, jab: number, light: string) {
  const c = p.c;
  const x = side === 1 ? 30 : -29 - jab * 10;
  c.save();
  c.translate(x, 0);
  const link = -side * 16 - wind * 5 + jab * 6;
  c.lineCap = 'round';
  p.line(link, -51, 0, -27, ink, 24);
  p.line(link, -51, 0, -27, steel, 17);
  p.line(link, -51, 0, -27, '#afb4d5', 6);
  facet(p, steel, 3, -15, -28, -5, -40, 10, -39, 17, -29, 12, -10, -13, -8);
  facet(
    p,
    light === gold ? '#ffbf47' : shell,
    0,
    -13,
    -28,
    -5,
    -38,
    9,
    -38,
    14,
    -30,
    7,
    -16,
    -7,
    -16,
  );
  facet(p, sun, 0, -3, -37, 9, -37, 13, -31, -9, -29);
  facet(p, ink, 0, -10, -25, 11, -28, 9, -22, -8, -20);
  p.line(-5, -23, 7, -25, light, 2.4);
  facet(p, '#797996', 3, -16, -13, 7, -16, 20, -10, 22, -3, 17, 0, -15, 0, -19, -5);
  facet(p, shell, 0, -7, -12, 8, -14, 17, -10, 18, -7, -8, -6);
  p.line(-13, -3, 17, -3, ink, 2);
  p.dot(-9, -11, 4, gold, ink, 2);
  c.restore();
}

function fin(p: Paint, side: number, blazing: boolean, wind: number, time: number) {
  const c = p.c;
  c.save();
  c.scale(side, 1);
  c.translate(18, -86);
  // Fold in on the backswing to stay within the left edge at full scale.
  c.rotate(-wind * 0.09 + Math.sin(time * 2.5) * 0.025);
  if (blazing) {
    facet(p, '#d77932', 2, -7, -6, 37, -69, 39, -45, 65, -62, 54, -28, 13, 2);
    facet(p, gold, 0, 0, -15, 35, -64, 36, -39, 62, -58, 51, -26, 11, -10);
    facet(p, sun, 0, 0, -15, 34, -61, 30, -48, 8, -21);
    facet(p, '#fff198', 0, 15, -17, 61, -56, 51, -36);
    facet(p, gold, 1.8, 33, -9, 66, -32, 55, -6, 23, 9);
    facet(p, sun, 0, 36, -8, 63, -29, 56, -15);
  }
  facet(p, '#ac356b', 3, 0, -18, 35, -54, 34, -35, 50, -44, 42, -16, 19, -3);
  facet(p, '#ff74b9', 0, 2, -18, 33, -50, 27, -27, 48, -41, 34, -12);
  facet(p, '#ffd1ec', 0, 6, -18, 32, -48, 18, -22);
  facet(p, steel, 2, 1, -18, 24, -36, 17, -16, 40, -27, 26, -8, 4, 0);
  facet(p, shell, 0, 3, -18, 22, -33, 14, -12, 33, -23, 25, -12);
  c.restore();
}

function arm(p: Paint, pose: Pose, near: boolean, light: string, weapon?: FusionWeaponFrame) {
  const c = p.c;
  const side = near ? -1 : 1;
  const x = near ? pose.gloveX : pose.wristX;
  const y = near ? pose.gloveY : pose.wristY;
  const sx = near ? -30 : 38;
  const accent = near ? teal : crew[0];
  // The off hand draws the blade from the chest. Pass the elbow below
  // the reactor so the arm bends as it reaches across the torso.
  const bend = near ? ease((x + 28) / 25) : 0;
  const ex = ((sx + x) / 2) * (1 - bend) + (-17 + (x + 16) * 0.25) * bend;
  const ey = ((-87 + y) / 2) * (1 - bend) - 58 * bend;
  c.beginPath();
  c.moveTo(sx, -87);
  c.lineTo(ex, ey);
  c.lineTo(x, y);
  for (const [width, color] of [
    [23, ink],
    [16, steel],
    [6, shell],
    [2, accent],
  ] as const) {
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }
  if (bend > 0.1) p.dot(ex, ey, 8 * bend, steel, ink, 2);
  c.save();
  c.translate(sx, -87);
  c.scale(side, 1);
  facet(p, steel, 3, -17, -4, -11, -15, 6, -20, 20, -15, 26, -3, 19, 7, 3, 11, -12, 6);
  facet(
    p,
    light === gold ? '#f9b230' : shell,
    0,
    -15,
    -5,
    -10,
    -13,
    6,
    -18,
    18,
    -13,
    22,
    -5,
    4,
    -1,
    -9,
    3,
  );
  facet(p, sun, 0, -10, -7, -7, -13, 6, -17, 15, -14);
  facet(p, ink, 0, -7, 4, 23, -6, 19, 2, 3, 8);
  p.line(2, 3, 17, -2, accent, 3);
  p.dot(15, -9, 2.1, steel, ink, 1);
  c.restore();
  c.save();
  c.translate(x, y);
  c.rotate(near ? -0.22 - 0.3 * pose.jab : wristAngle(pose));
  facet(p, '#292b50', 3, -18, -9, -11, -17, 9, -17, 18, -7, 18, 9, 10, 17, -8, 15, -18, 7);
  facet(
    p,
    near ? '#1a7faf' : '#cc3433',
    2,
    -20,
    -8,
    -12,
    -18,
    4,
    -18,
    9,
    -11,
    8,
    12,
    -11,
    14,
    -20,
    6,
  );
  facet(p, accent, 0, -18, -7, -11, -16, 2, -16, 7, -11, -11, -6, -14, 7, -17, 4);
  facet(p, sun, 0, -15, -10, -11, -15, 0, -15);
  if (weapon) {
    c.save();
    c.translate(12, 0);
    c.rotate(-wristAngle(pose));
    drawFusionWeapon(p, weapon);
    c.restore();
  }
  for (let i = 0; i < 3; i++) p.rect(7, -11 + 8 * i, 11, 8, '#878aa8', ink, 3, 1.7);
  p.dot(-5, -1, 8, ink, gold, 1.7);
  star(p, -5, -1, 7, light);
  c.restore();
}

function orbit(p: Paint, blazing: boolean, time: number, wind: number) {
  const c = p.c;
  c.save();
  c.translate(0, -80);
  const light = blazing ? gold : teal;
  glow(p, 0, 0, 96, light, (blazing ? 0.47 : 0.23) + wind * 0.17);
  ring(p, 0, 0, 75, 75, 0, light + '69', 1.1);
  if (blazing) {
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6 + time * 0.34;
      ring(p, 0, 0, 79, 79, 0, '#ffdf8dcc', 2.6, a, a + 0.32);
      star(p, 78 * Math.cos(a), 78 * Math.sin(a), i % 3 ? 3.1 : 6, sun);
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = time * 0.65 + (i * Math.PI) / 2,
      x = Math.cos(a) * 75,
      y = Math.sin(a) * 75;
    ring(p, 0, 0, 75, 75, 0, crew[i]!, 2.8, a - 0.53, a);
    p.dot(x, y, 3.1, sun, crew[i]!, 1.8);
  }
  c.restore();
}

export function fusionRobot(
  p: Paint,
  scene: Scene,
  pose: Pose,
  size: number,
  owner: number,
  boosted: boolean,
  weapon?: FusionWeaponFrame,
) {
  const c = p.c,
    time = scene.reduced ? 0 : p.time;
  const blazing = scene.power === 12,
    light = blazing ? gold : teal;
  const { wind, jab } = pose;
  const scale = (size / 160) * (0.68 + 0.32 * scene.unfold);
  c.save();
  c.scale(scale, scale);
  c.lineJoin = c.lineCap = 'round';
  orbit(p, blazing, time, wind);
  treads(p, 1, wind, jab, light);
  treads(p, -1, wind, jab, light);
  c.translate(pose.x, pose.y);
  fin(p, 1, blazing, wind, time);
  fin(p, -1, blazing, wind, time);
  // A pair of swept, hinged red scarf tails retain the original silhouette.
  c.save();
  c.translate(-15, -101);
  c.rotate(0.06 * Math.sin(time * 3) + wind * 0.27 - jab * 0.16);
  facet(p, '#bc3039', 2.7, 6, 1, -30, -10, -63, -3, -47, 1, -66, 12, -42, 9, -50, 18, -13, 12);
  facet(p, '#ff6740', 0, 0, 1, -30, -8, -53, -4, -37, -2, -59, 9, -36, 3);
  c.restore();
  arm(p, pose, false, light, weapon);
  facet(p, steel, 3, -28, -91, -15, -102, 24, -99, 36, -84, 25, -58, 18, -45, -19, -46, -31, -63);
  facet(p, ink, 0, -20, -60, 24, -61, 18, -48, -19, -48);
  p.line(-14, -52, 15, -52, '#9996b8', 4);
  p.rect(-2, -57, 13, 11, gold, ink, 2, 2);
  facet(
    p,
    blazing ? '#ffb832' : shell,
    2,
    -30,
    -88,
    -15,
    -99,
    27,
    -96,
    34,
    -86,
    27,
    -67,
    2,
    -57,
    -22,
    -68,
  );
  facet(p, sun, 0, -28, -86, -14, -98, 23, -95, 10, -90, -10, -87);
  facet(p, steel, 0, -24, -80, -2, -68, 25, -74, 6, -58, -18, -68);
  core(p, scene, light);
  // Navigator's little tilted gyroscope is the crown of the combined suit.
  ring(p, 6, -145, 26, 7, -0.21, ink, 5);
  ring(p, 6, -145, 26, 7, -0.21, gold, 2.4);
  const a = time * 1.8;
  p.dot(6 + 25 * Math.cos(a), -145 + 7 * Math.sin(a) - 5 * Math.cos(a), 3.5, sun, gold, 1.6);
  c.save();
  c.translate(7, -119);
  helm(p, light);
  c.restore();
  facet(p, '#cd3843', 2.5, -17, -105, 8, -98, 29, -100, 23, -91, 4, -94, -17, -97);
  p.line(-11, -102, 3, -98, '#ff9b55', 2.4);
  arm(p, pose, true, light);
  if (boosted) {
    const strength = 0.42 + 0.55 * Math.max(wind, jab);
    const ownerInk = crew[owner]!;
    glow(p, 7, -77, 36, ownerInk, strength);
    ring(p, 7, -77, 20, 20, 0, ownerInk, 2.8);
    star(p, 7, -77, 13, sun);
  }
  c.restore();
}

export function fusionImpact(
  p: Paint,
  x: number,
  y: number,
  owner: number,
  power: Power,
  age: number,
  reduced: boolean,
) {
  if (age < 0 || age >= 0.29) return;
  const { c } = p;
  const u = reduced ? 0.5 : ease(age / 0.29);
  const radius = (power === 12 ? 71 : 55) * (0.69 + 0.78 * u);
  const light = power === 12 ? gold : teal;
  c.save();
  c.translate(x, y);
  c.globalAlpha *= 1 - ease((age - 0.08) / 0.21);
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) * Math.PI) / 2 + (reduced ? 0 : 0.7 * u);
    ring(
      p,
      0,
      0,
      radius,
      radius,
      0,
      i === owner ? sun : crew[i]!,
      i === owner ? 4 : 2,
      a - 0.42,
      a + 0.42,
    );
    const sx = Math.cos(a) * radius,
      sy = Math.sin(a) * radius;
    star(p, sx, sy, i === owner ? 10 : 6, light);
    if (!reduced && power === 12) ray(p, sx, sy, a, 28 * (1 - u), 2.7, sun);
  }
  c.restore();
}

// Each robot starts at its usual stage position. The three smaller suits
// launch first and all four trails meet at the new chest socket.
export function mergePilots(
  p: Paint,
  x: number,
  base: number,
  size: number,
  height: number,
  lead: number,
  u: number,
) {
  const c = p.c;
  c.save();
  c.globalAlpha *= 1 - ease((u - 0.72) / 0.28);
  for (let i = 0, k = 0; i < 4; i++) {
    const hero = i === lead;
    const s = size * (hero ? 1 : 0.42);
    const startX = hero ? 134 : 20 + 35 * k;
    const startY = base - (hero ? 0 : 4 + (2 - k) * size * 0.105) - s * 0.39;
    if (!hero) k++;
    const dy = Math.sin(u * Math.PI) * height * (0.11 + 0.055 * (3 - i));
    const fx = startX + (x - startX) * u,
      fy = startY + (base - height * 0.48 - startY) * u - dy;
    const scale = s * (1 - 0.61 * u);
    p.line(startX, startY, fx, fy, crew[i]! + '6e', 6);
    p.line(startX, startY, fx, fy, crew[i]!, 2);
    p.pilot(i, fx - scale / 2, fy - scale / 2, scale);
  }
  c.restore();
}
