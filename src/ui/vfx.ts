import { drawSprite, type SpriteKey } from '../assets/cc0-atlas.js';
import { FONT_MONO, FONT_SANS, roundRectPath } from './theme.js';

export interface FloatingText {
  text: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  stroke: string;
  size: number;
  age: number;
  life: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  size: number;
  color: string;
  age: number;
  life: number;
  shape: 'circle' | 'shard' | 'spark';
}

export interface ShockRing {
  x: number;
  y: number;
  maxR: number;
  color: string;
  age: number;
  life: number;
}

export interface SlashArc {
  x: number;
  y: number;
  radius: number;
  color: string;
  angle: number;
  age: number;
  life: number;
}

export interface FlyingCardGhost {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  sprite: SpriteKey;
  color: string;
  age: number;
  life: number;
}

export interface EntityAnim {
  lungeX: number;
  hitFlash: number;
  shieldPulse: number;
  chargeGlow: number;
  displayHp: number;
}

export class VfxManager {
  public floats: FloatingText[] = [];
  public particles: Particle[] = [];
  public rings: ShockRing[] = [];
  public slashes: SlashArc[] = [];
  public ghosts: FlyingCardGhost[] = [];
  public entities = new Map<string, EntityAnim>();

  public shakeAmp = 0;
  public shakeTime = 0;
  public playerHurtFlash = 0;

  public getEntityAnim(id: string, currentHp: number): EntityAnim {
    let st = this.entities.get(id);
    if (!st) {
      st = { lungeX: 0, hitFlash: 0, shieldPulse: 0, chargeGlow: 0, displayHp: currentHp };
      this.entities.set(id, st);
    }
    return st;
  }

  public syncHpSmooth(id: string, currentHp: number, dt: number): number {
    const st = this.getEntityAnim(id, currentHp);
    if (st.displayHp > currentHp) {
      st.displayHp = Math.max(currentHp, st.displayHp - Math.max(22, (st.displayHp - currentHp) * 5.5) * dt);
    } else if (st.displayHp < currentHp) {
      st.displayHp = currentHp;
    }
    return st.displayHp;
  }

  public clearAll(): void {
    this.floats = [];
    this.particles = [];
    this.rings = [];
    this.slashes = [];
    this.ghosts = [];
    this.entities.clear();
    this.shakeAmp = 0;
    this.shakeTime = 0;
    this.playerHurtFlash = 0;
  }

  public triggerShake(amp = 6, duration = 0.24): void {
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  public triggerLunge(id: string, direction: 1 | -1, currentHp: number): void {
    const st = this.getEntityAnim(id, currentHp);
    st.lungeX = direction * 26;
  }

  public triggerHit(id: string, currentHp: number): void {
    const st = this.getEntityAnim(id, currentHp);
    st.hitFlash = 0.28;
    st.lungeX = (id === 'hero' ? -1 : 1) * 10;
  }

  public triggerShieldPulse(id: string, currentHp: number): void {
    const st = this.getEntityAnim(id, currentHp);
    st.shieldPulse = 0.45;
  }

  public triggerChargeGlow(id: string, currentHp: number): void {
    const st = this.getEntityAnim(id, currentHp);
    st.chargeGlow = 0.65;
  }

  public spawnFloat(
    text: string,
    x: number,
    y: number,
    color = '#FEF08A',
    size = 18,
    stroke = '#0F172A',
  ): void {
    this.floats.push({
      text,
      x: x + (Math.random() - 0.5) * 16,
      y,
      vx: (Math.random() - 0.5) * 28,
      vy: -68 - Math.random() * 24,
      color,
      stroke,
      size,
      age: 0,
      life: 0.95,
    });
  }

  public spawnBurst(
    x: number,
    y: number,
    color: string,
    count = 16,
    shape: Particle['shape'] = 'spark',
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = 45 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        gravity: shape === 'shard' ? 280 : 120,
        size: shape === 'shard' ? 4 + Math.random() * 4 : 2.5 + Math.random() * 3.5,
        color,
        age: 0,
        life: 0.42 + Math.random() * 0.36,
        shape,
      });
    }
  }

  public spawnSlash(x: number, y: number, color = '#F87171'): void {
    this.slashes.push({
      x,
      y,
      radius: 34,
      color,
      angle: -0.7 + (Math.random() - 0.5) * 0.5,
      age: 0,
      life: 0.28,
    });
  }

  public spawnRing(x: number, y: number, maxR = 62, color = '#38BDF8'): void {
    this.rings.push({ x, y, maxR, color, age: 0, life: 0.42 });
  }

  public spawnCardFlight(
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    sprite: SpriteKey,
    color: string,
  ): void {
    this.ghosts.push({ sx, sy, tx, ty, sprite, color, age: 0, life: 0.28 });
  }

  public update(dt: number): void {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeAmp = 0;
    }
    if (this.playerHurtFlash > 0) {
      this.playerHurtFlash = Math.max(0, this.playerHurtFlash - dt * 2.2);
    }

    for (const st of this.entities.values()) {
      st.lungeX *= Math.pow(0.001, dt);
      if (Math.abs(st.lungeX) < 0.2) st.lungeX = 0;
      if (st.hitFlash > 0) st.hitFlash = Math.max(0, st.hitFlash - dt);
      if (st.shieldPulse > 0) st.shieldPulse = Math.max(0, st.shieldPulse - dt);
      if (st.chargeGlow > 0) st.chargeGlow = Math.max(0, st.chargeGlow - dt);
    }

    for (const f of this.floats) {
      f.age += dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy += 110 * dt;
    }
    this.floats = this.floats.filter((f) => f.age < f.life);

    for (const p of this.particles) {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
    }
    this.particles = this.particles.filter((p) => p.age < p.life);

    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < r.life);

    for (const s of this.slashes) s.age += dt;
    this.slashes = this.slashes.filter((s) => s.age < s.life);

    for (const g of this.ghosts) g.age += dt;
    this.ghosts = this.ghosts.filter((g) => g.age < g.life);
  }

  public getShakeOffset(): { ox: number; oy: number } {
    if (this.shakeTime <= 0 || this.shakeAmp <= 0) return { ox: 0, oy: 0 };
    const intensity = this.shakeAmp * (this.shakeTime / 0.24);
    return {
      ox: (Math.random() - 0.5) * 2 * intensity,
      oy: (Math.random() - 0.5) * 2 * intensity,
    };
  }

  public render(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();

    // 1. Expanding shockwave rings
    for (const r of this.rings) {
      const t = r.age / r.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3.5 * (1 - t * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, 12 + r.maxR * t, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Flying card ghosts along quadratic Bezier arc
    for (const g of this.ghosts) {
      const t = Math.min(1, g.age / g.life);
      const ease = 1 - (1 - t) * (1 - t);
      const ctrlX = (g.sx + g.tx) / 2;
      const ctrlY = Math.min(g.sy, g.ty) - 70;
      const inv = 1 - ease;
      const x = inv * inv * g.sx + 2 * inv * ease * ctrlX + ease * ease * g.tx;
      const y = inv * inv * g.sy + 2 * inv * ease * ctrlY + ease * ease * g.ty;
      const sc = 1 - 0.35 * ease;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sc, sc);
      ctx.globalAlpha = 1 - ease * 0.25;
      ctx.fillStyle = g.color;
      roundRectPath(ctx, -26, -34, 52, 68, 8);
      ctx.fill();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.5;
      roundRectPath(ctx, -26, -34, 52, 68, 8);
      ctx.stroke();
      drawSprite(ctx, g.sprite, -18, -18, 36, 36);
      ctx.restore();
    }

    // 3. Slash arcs
    for (const s of this.slashes) {
      const t = s.age / s.life;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 5 * (1 - t * 0.5);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, s.radius, -1.1, -1.1 + 2.2 * Math.min(1, t * 2.1));
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, s.radius - 2, -0.9, -0.9 + 1.8 * Math.min(1, t * 2.1));
      ctx.stroke();
      ctx.restore();
    }

    // 4. Particles
    for (const p of this.particles) {
      const t = p.age / p.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.fillStyle = p.color;
      if (p.shape === 'shard') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.age * 10);
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.7, 0);
        ctx.lineTo(0, p.size);
        ctx.lineTo(-p.size * 0.7, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. Floating combat text (outlined punchy numbers)
    for (const f of this.floats) {
      const t = f.age / f.life;
      const pop = t < 0.16 ? 0.75 + (t / 0.16) * 0.45 : 1.2 - Math.min(0.2, (t - 0.16) * 0.6);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(pop, pop);
      ctx.globalAlpha = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;
      ctx.font = `900 ${f.size}px ${/^[+\-\d!]+$/.test(f.text) ? FONT_MONO : FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = f.stroke;
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }

    // 6. Player damage red vignette flash
    if (this.playerHurtFlash > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(220, 38, 38, ${Math.min(0.6, this.playerHurtFlash * 0.65)})`;
      ctx.lineWidth = 18;
      ctx.strokeRect(9, 9, w - 18, h - 18);
      ctx.restore();
    }

    ctx.restore();
  }
}
