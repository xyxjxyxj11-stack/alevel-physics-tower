import type { Hotspot } from './paint.js';

export const FUSION_CONTACT = [0.39, 0.35, 0.41, 0.48] as const;
export type BossImpact = {
  age: number;
  seat: number;
  multiplier: 6 | 12;
};
export type CameraPose = { zoom: number; x: number; y: number; edge: number };

export const IMPACT_LIFE = 0.36;

// Analytic, damped impulses in the direction of the actual weapon. A
// small punch-in covers all four edges. No image capture or extra canvas.
export function bossCamera(hit: BossImpact, h: number): CameraPose | undefined {
  const t = hit.age;
  if (t < 0 || t >= IMPACT_LIFE) return;
  const full = hit.multiplier === 12;
  const u = t / IMPACT_LIFE;
  const envelope = (1 - u) ** 2;
  const energy = (full ? 1 : 0.72) * envelope;
  const horizontal = [0.86, 0.48, 1, 0.94][hit.seat] ?? 1;
  const vertical = [0.77, 1, 0.34, -0.52][hit.seat] ?? 0.65;
  const kick = Math.cos(t * 88) + 0.17 * Math.sin(t * 151);
  const dx = ((215 * 18 * 0.84) / h) * horizontal * energy * kick;
  const dy = 7.65 * vertical * energy * Math.cos(t * 102);
  // Leave the full stage counter and the 12 px HUD inset readable even at peak recoil.
  const zoom = 1 + (energy * 18) / h;
  return {
    zoom,
    x: dx - (zoom - 1) * 215,
    y: dy - energy * 9,
    edge: energy,
  };
}

// The browser and the mini-game dispatch taps using these same bounds.
export function moveBattleTargets(zones: Hotspot[], pose: CameraPose) {
  for (const { rect: r } of zones) {
    r.x = pose.x + pose.zoom * r.x;
    r.y = pose.y + pose.zoom * r.y;
    r.w *= pose.zoom;
    r.h *= pose.zoom;
  }
}

// Thin impact rays at the playable frame point toward the battlefield.
// Keep the centre, card labels, health and damage numbers unobscured.
export function battleRays(c: CanvasRenderingContext2D, h: number, hit: BossImpact, edge: number) {
  if (edge < 0.08) return;
  const gold = hit.multiplier === 12;
  c.save();
  c.fillStyle = gold ? '#ffd683' : '#81f8ff';
  c.globalAlpha = 0.48 * edge;
  c.beginPath();
  for (let i = 0; i < 18; i++) {
    const side = i % 2 === 0 ? 0 : 430;
    const y = ((Math.floor(i / 2) + 0.37 + ((i * 7) % 11) / 23) * h) / 9;
    const k = edge * (0.064 + ((i * 13) % 9) * 0.009);
    c.moveTo(side, y - 2.3);
    c.lineTo(side + (288 - side) * k, y + (h * 0.26 - y) * k);
    c.lineTo(side, y + 3.2);
  }
  c.fill();
  c.restore();
}
