import { drawSprite } from '../assets/cc0-atlas.js';
import { getRelicSprite } from './sprite-map.js';
import { roundRectPath } from './theme.js';
import { expansionIds } from '../core/expansion.js';

// Enamel illustrations use a 64-unit grid with silhouettes legible in a five-card hand.
type Ctx = CanvasRenderingContext2D;
const night = '#07132c',
  ivory = '#fff6d3',
  amber = '#ffb946',
  aqua = '#55f3e1',
  blue = '#6eafff',
  berry = '#de8fff',
  coral = '#ff7055';
function instrument(c: Ctx, id: string, x: number, y: number, s: number, tone: string, relic = false) {
  c.save();
  c.translate(x, y);
  c.scale(s / 64, s / 64);
  const unit = id.startsWith('mx_') ? amber : id.startsWith('em_') ? aqua : berry;
  const glow = relic ? tone : unit;
  const cold = '#51699c',
    ice = '#c5eaff';
  const arc = Math.PI * 2;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (!relic) {
    roundRectPath(c, 0, 0, 64, 64, 9);
    c.clip();
    c.fillStyle = '#070e28';
    c.fillRect(0, 0, 64, 64);
  }
  c.translate(32, 32);
  const shade = c.createRadialGradient(0, 0, 1, 0, 0, 38);
  shade.addColorStop(0, glow + '64');
  shade.addColorStop(0.62, glow + '24');
  shade.addColorStop(1, glow + '00');
  c.fillStyle = shade;
  c.fillRect(-32, -32, 64, 64);
  if (!relic) {
    c.fillStyle = glow + '66';
    for (let i = 0; i < 10; i++)
      c.fillRect(((17 * i + 7) % 56) - 28, ((7 * i + 21) % 54) - 27, (i % 2) + 1, 1.5);
  }
  function path(points: number[]) {
    c.beginPath();
    c.moveTo(points[0]!, points[1]!);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  }
  function stroke(col: string, width: number) {
    c.strokeStyle = col;
    c.lineWidth = width;
    c.stroke();
  }
  function line(col: string, n: number, ...pts: number[]) {
    path(pts);
    stroke(col, n);
  }
  function plate(col: string, ...pts: number[]) {
    path(pts);
    c.closePath();
    c.fillStyle = col;
    c.fill();
    stroke(night, 2);
  }
  function disk(x: number, y: number, r: number, col: string, edge = night, width = 2) {
    c.beginPath();
    c.arc(x, y, r, 0, arc);
    c.fillStyle = col;
    c.fill();
    if (edge) stroke(edge, width);
  }
  function beam(col: string, ...pts: number[]) {
    line(col + '41', 10, ...pts);
    line(col, 5, ...pts);
    line(ivory, 1.6, ...pts);
  }
  function at(x: number, y: number, theta: number, fn: () => void, scale = 1) {
    c.save();
    c.translate(x, y);
    c.rotate(theta);
    c.scale(scale, scale);
    fn();
    c.restore();
  }
  function repeat(n: number, fn: (i: number) => void) {
    for (let i = 0; i < n; i++) at(0, 0, (i * arc) / n, () => fn(i));
  }
  function core(x = 0, y = 0, r = 8, col = glow) {
    disk(x, y, r + 2, cold);
    disk(x, y, r, night, col, 1.4);
    disk(x, y, r * 0.65, col, '');
    disk(x - r * 0.18, y - r * 0.18, r * 0.32, ivory, '');
  }
  function loop(a: number, b: number, col: string, degrees = 0) {
    c.save();
    c.rotate(degrees);
    c.scale(1, b / a);
    c.beginPath();
    c.arc(0, 0, a, 0, arc);
    stroke(col + '52', 7);
    stroke(col, 2.6);
    c.restore();
  }
  function gear(r: number, col: string, spokes = 7) {
    repeat(spokes, () => {
      plate(col, -5, -r + 2, -4, -r - 6, 4, -r - 6, 5, -r + 2, 0, -r + 5);
    });
    disk(0, 0, r, col);
    disk(0, 0, r - 3, cold, ivory, 1.2);
    disk(0, 0, r - 7, night);
    repeat(spokes, () => line(col, 2.5, 0, 0, 0, -r + 5));
    core(0, 0, 6, col);
  }
  function bolt(col = amber) {
    plate(col, 0, -23, 14, -23, 5, -6, 15, -6, -10, 24, -5, 6, -15, 6);
    line(ivory, 2, 4, -20, -8, 2, 2, 0, -3, 11);
  }
  function shield(col: string) {
    plate(col, -21, -15, 0, -23, 21, -15, 18, 7, 11, 17, 0, 24, -11, 17, -18, 7);
    plate(cold, -16, -12, 0, -17, 16, -12, 13, 7, 0, 19, -13, 7);
    line(ivory, 2, -16, 0, -17, -12, -1, -18, 15, -12);
    plate(night, 0, -14, 12, -9, 10, 4, 0, 15);
  }
  function split() {
    for (const sign of [-1, 1]) {
      c.save();
      c.scale(sign, 1);
      plate(cold, 3, -18, 17, -11, 24, -2, 14, 16, 6, 10, 12, -4);
      line(ice, 2, 8, -13, 19, -4, 16, 5);
      line(glow, 3, 6, 15, 12, 22);
      c.restore();
    }
    beam(tone, 0, 1, 0, -20, -5, -13, 0, -21, 5, -13);
  }
  function star(col: string, r: number) {
    repeat(4, () => {
      plate(col, -5, 0, 0, -r, 5, 0, 0, 4);
    });
    disk(0, 0, 4, ivory, '');
  }
  function coil(col: string, n = 4) {
    line(cold, 9, -26, 0, 26, 0);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 9;
      line(night, 8, x - 4, 11, x + 3, -11);
      line(col, 5, x - 4, 11, x + 3, -11);
      line(ivory, 2, x, -2, x + 3, -10);
    }
  }
  function node(x: number, y: number, col: string) {
    disk(x, y, 6, col);
    disk(x - 1, y - 1, 2, ivory, '');
  }
  function nuclei(count: number) {
    repeat(count, (i) => node(0, -10, i % 2 ? coral : blue));
    node(0, 0, amber);
  }
  function wave(col: string) {
    beam(col, -25, 0, -15, 0, -9, -11, -2, 15, 5, -18, 11, 1, 24, 1);
  }
  switch (id) {
    case 'mx_snap':
      loop(27, 12, amber, -0.5);
      at(1, 1, -0.5, () => {
        beam(coral, -22, 0, 8, 0);
        plate(amber, 20, 0, 3, -9, 6, 0, 3, 9);
      });
      node(-22, 6, coral);
      break;
    case 'mx_roll':
      shield(blue);
      gear(12, amber, 6);
      break;
    case 'mx_trim':
    case 'em_trim':
    case 'st_trim':
      if (id === 'mx_trim') at(0, 0, 0.54, split);
      else if (id === 'em_trim') {
        loop(25, 14, aqua, 0.2);
        split();
      } else {
        at(0, 0, -0.45, split);
        at(-7, 14, 0, () => star(amber, 10));
      }
      break;
    case 'mx_fan':
      repeat(5, () => {
        plate(blue, -3, 1, -13, -16, -5, -25, 10, -22, 5, -15, 5, 0);
        line(ice, 2, -8, -17, -4, -21, 4, -20);
      });
      core();
      break;
    case 'mx_clamp':
      disk(0, 0, 18, cold, ice);
      core();
      repeat(2, () => {
        plate(coral, -21, -10, -21, -20, 18, -20, 18, -9, 10, -6, 9, -13, -12, -13, -12, -6);
      });
      break;
    case 'mx_spring':
      for (let i = 0; i < 4; i++) at(0, -15 + 10 * i, -0.2, () => loop(16, 5, amber));
      line(ice, 3, -21, 19, 20, 19);
      break;
    case 'mx_step':
      for (let i = 0; i < 3; i++)
        at(-4 + 5 * i, -6 + 7 * i, -0.78, () => beam(i === 1 ? amber : coral, -19, 0, 16, 0, 7, -5));
      break;
    case 'mx_back':
      plate(blue, -23, 19, 0, -21, 23, 19);
      plate(night, -11, 13, 0, -7, 11, 13);
      beam(amber, -21, 3, 21, 3, 14, -3);
      break;
    case 'mx_brake':
      gear(18, amber);
      at(0, 0, 0.2, () => bolt(aqua), 0.74);
      break;
    case 'mx_sling':
      line(amber, 6, -19, -9, -13, 2, -6, 3, -2, 20);
      line(amber, 6, 12, 7, -4, 3);
      line(coral, 3, -19, -9, 13, -16, 12, 7);
      core(13, -16, 7);
      break;
    case 'mx_rivet':
      shield(amber);
      for (const x of [-9, 9]) node(x, -5, ice);
      node(0, 9, amber);
      break;
    case 'mx_spin':
      for (let i = 0; i < 3; i++)
        at((i - 1) * 14, i === 1 ? -9 : 10, i, () => gear(16, i === 1 ? amber : coral), 0.55);
      break;
    case 'em_pulse':
      loop(21, 21, blue);
      wave(aqua);
      break;
    case 'em_shunt':
      shield(aqua);
      beam(blue, -12, -6, 3, -6, 10, 2, 1, 10);
      node(-10, -6, coral);
      node(-3, 10, aqua);
      break;
    case 'em_rail':
      at(0, 0, -0.74, () => {
        for (const y of [-9, 9]) {
          line(blue, 5, -22, y, 22, y);
          line(ice, 1, -22, y - 1, 22, y - 1);
        }
        beam(amber, -21, 0, 14, 0);
        node(16, 0, amber);
      });
      break;
    case 'em_arc':
      loop(20, 18, aqua, 0.5);
      loop(24, 9, blue, -0.6);
      core(5, 0, 7, amber);
      node(-20, 7, aqua);
      break;
    case 'em_ring':
      loop(25, 14, aqua, -0.2);
      loop(20, 9, blue, -0.2);
      beam(coral, -16, 13, 21, -19);
      break;
    case 'em_quench':
      at(0, 0, 0.65, () => coil(blue));
      beam(aqua, -19, 17, 20, -18);
      break;
    case 'em_tap':
      at(-10, -1, 1.57, () => coil(amber), 0.73);
      at(10, 0, 1.57, () => coil(aqua, 5), 0.77);
      break;
    case 'em_switch':
      line(ice, 4, -23, 5, -12, 5, 8, -12);
      node(-12, 5, blue);
      node(16, 5, amber);
      at(12, 2, 0.2, () => bolt(aqua), 0.5);
      break;
    case 'em_chamber':
      loop(22, 22, blue);
      loop(16, 16, aqua);
      node(0, 19, coral);
      node(0, -19, aqua);
      at(0, 0, 0, () => star(amber, 15));
      break;
    case 'em_storm':
      for (const y of [-13, 14]) at(0, y, 0, () => loop(17, 6, blue));
      bolt(aqua);
      break;
    case 'em_ion':
      repeat(3, () => {
        beam(aqua, 0, 0, 2, -17);
        node(3, -20, amber);
      });
      core();
      break;
    case 'st_echo':
      core(-8, 0, 7);
      for (const r of [13, 20, 27]) {
        c.beginPath();
        c.arc(-8, 0, r, -0.87, 0.87);
        stroke(r === 20 ? ice : berry, 3.8);
      }
      break;
    case 'st_tile':
      shield(berry);
      line(ice, 3, -14, -4, 0, 3, 14, -4);
      line(ice, 2, 0, 3, 0, 15);
      break;
    case 'st_wave':
      loop(26, 12, berry, -0.6);
      core(0, 0, 10, amber);
      node(-19, 15, blue);
      break;
    case 'st_ice':
      repeat(6, () => {
        line(blue, 4, 0, -1, 0, -21);
        line(ice, 2, -5, -17, 0, -12, 5, -17);
      });
      core(0, 0, 6, aqua);
      break;
    case 'st_rhythm':
      line(ice, 4, -17, -17, 16, -17);
      for (let i = -1; i <= 1; i++) {
        line(i === 1 ? amber : cold, 2, 0, -17, i * 17, 15 - Math.abs(i) * 6);
        node(i * 17, 15 - Math.abs(i) * 6, i === 1 ? amber : berry);
      }
      break;
    case 'st_mass':
      at(-6, 3, 0, () => nuclei(6));
      beam(amber, 6, -6, 19, -20);
      node(20, -20, amber);
      break;
    case 'st_pulse':
      loop(22, 9, blue, 0.32);
      at(0, 0, 0.32, () => star(berry, 25));
      break;
    case 'st_hold':
      loop(18, 18, berry);
      plate(blue, -14, -2, 14, -2, 14, 19, -14, 19);
      core(0, 8, 5, amber);
      break;
    case 'st_beta':
      beam(berry, -20, 15, -14, -3, 3, 3, 9, -14, 23, -13);
      node(-19, 13, blue);
      node(3, 3, amber);
      node(19, -13, berry);
      break;
    case 'st_cold':
      repeat(3, () => line(blue, 2, 0, 0, 0, -23));
      wave(ice);
      break;
    case 'st_jet':
      at(0, 0, 0.9, () => {
        beam(berry, 0, -26, 0, 26);
        disk(0, 0, 12, night, amber);
        loop(23, 6, amber);
      });
      break;
    case 'loop_dynamo':
      gear(21, amber, 8);
      at(1, 0, 0.2, () => bolt(aqua), 0.82);
      break;
    case 'loop_burn_energy':
      plate(coral, -20, 12, -16, -6, -9, 1, 0, -28, 18, -3, 20, 12, 9, 24, -8, 24);
      at(1, 4, 0, () => bolt(amber), 0.64);
      break;
    case 'loop_burn_draw':
      plate(ice, -25, -20, 25, -20, 8, 4, 7, 19, -6, 24, -8, 4);
      line(cold, 4, -17, -12, 17, -12);
      line(cold, 4, -10, -4, 9, -4);
      for (const x of [-12, 0, 12]) node(x, -15, blue);
      node(0, 18, aqua);
      break;
    case 'loop_cadence':
      repeat(3, () => {
        beam(amber, 0, -22, 19, 11);
        node(0, -22, coral);
      });
      core(0, 0, 8, aqua);
      break;
    case 'loop_reserve_cell':
      at(0, 0, 0.36, () => {
        plate(cold, -6, -25, 6, -25, 6, -20, 14, -20, 14, 21, -14, 21, -14, -20, -6, -20);
        plate(aqua, -11, -13, 11, -13, 11, 15, -11, 15);
        at(0, 1, 0, () => bolt(), 0.65);
      });
      break;
    case 'loop_shuffle_guard':
      shield(blue);
      loop(29, 10, aqua, -0.55);
      node(21, -17, amber);
      break;
    case 'loop_friction_pad':
      at(0, 0, -0.35, () => {
        for (let i = 0; i < 3; i++) {
          const y = i * 13 - 13;
          plate(i === 1 ? amber : cold, -20, y, 18, y - 6, 23, y + 2, -15, y + 8);
        }
      });
      break;
    case 'loop_impulse_meter':
      disk(0, 0, 23, amber);
      disk(0, 0, 18, cold);
      repeat(8, () => line(ivory, 2, 0, -16, 0, -13));
      beam(coral, -7, 7, 14, -13);
      core(0, 0, 5);
      break;
    case 'loop_spring_clutch':
      at(0, 0, -0.8, () => {
        for (let i = 0; i < 5; i++) at(0, i * 9 - 18, -0.2, () => loop(14, 6, amber));
      });
      break;
    case 'loop_counterweight':
      disk(0, -10, 13, night, ice, 6);
      plate(cold, -12, -8, 12, -8, 23, 20, -23, 20);
      line(ice, 3, -17, 16, -9, -4, 7, -4);
      core(1, 7, 6);
      break;
    case 'loop_resonator':
      loop(19, 19, blue);
      loop(20, 9, aqua, 0.82);
      loop(20, 9, aqua, -0.82);
      core(0, 0, 5, amber);
      break;
    case 'loop_coil_bank':
      at(0, 0, -0.45, () => coil(amber, 5));
      break;
    case 'loop_field_gate':
      plate(blue, -23, 23, -23, -20, 23, -20, 23, 23, 10, 23, 10, -8, -10, -8, -10, 23);
      line(ice, 3, -20, 11, -20, -16, 20, -16, 20, 11);
      core(0, 7, 8, aqua);
      break;
    case 'loop_polarizer':
      for (const i of [-1, 1]) {
        line(ice, 7, i * 16, -19, i * 16, 19);
        node(i * 16, i * 14, i < 0 ? coral : blue);
      }
      bolt(amber);
      break;
    case 'loop_spectrum':
      plate(cold, 0, -23, 24, 19, -24, 19);
      beam(ice, -26, 0, -10, 0);
      for (let i = -1; i <= 1; i++) line([berry, aqua, amber][i + 1]!, 4, -8, 0, 27, i * 10);
      break;
    case 'loop_cryostat':
      plate(blue, -12, -24, 12, -24, 11, -6, 20, 13, 13, 21, -13, 21, -20, 13, -11, -6);
      loop(12, 4, ice);
      line(ice, 4, -10, -18, 10, -18);
      at(0, 6, 0, () => star(aqua, 13));
      break;
    case 'loop_pendulum':
      line(ice, 3, -20, -20, 17, -20);
      line(amber, 3, 0, -20, 13, 9);
      node(0, -20, amber);
      core(13, 11, 11, amber);
      c.beginPath();
      c.arc(0, -20, 37, 1.62, 2.15);
      stroke(blue, 3);
      break;
    case 'loop_half_life':
      disk(0, 0, 24, cold);
      disk(0, 0, 20, night, ice);
      repeat(4, () => line(amber, 2, 0, -17, 0, -13));
      wave(berry);
      break;
  }
  c.restore();
}

export function cardIllustration(c: Ctx, id: string, x: number, y: number, s: number, tone: string) {
  if (!expansionIds.has(id)) return false;
  instrument(c, id, x, y, s, tone);
  return true;
}

export function relicIllustration(c: Ctx, id: string, x: number, y: number, s: number) {
  if (id.startsWith('loop_')) instrument(c, id, x, y, s, amber, true);
  else drawSprite(c, getRelicSprite(id), x, y, s, s);
}
