import { cardIllustration } from './instruments.js';
import { FONT_SANS, FONT_MONO, roundRectPath, wrapTextLines, type Rect } from './theme.js';
import {
  getCardDef,
  getCardStats,
  hasFixedCharge,
  type GameCatalog,
} from '../core/battle-engine.js';
import { shortCardText, shortBonusText } from './card-text.js';
import type { CardDef, CardInstance, PhysicsBaseUnitId, PhysicsTopic } from '../core/types.js';

declare const __ART__: Record<string, string>;
declare const wx: any;

export const C = {
  bg: '#09162c',
  deep: '#071226',
  panel: '#142844',
  raised: '#1d3756',
  line: '#355374',
  ink: '#f5f5ec',
  soft: '#b9cce1',
  muted: '#93adc9',
  gold: '#ffcb72',
  teal: '#70e2ce',
  red: '#ff9079',
  blue: '#89c5ff',
  violet: '#c4aaff',
  dark: '#112038',
  paper: '#fff8e9',
};
export const chargeMode = (card: CardInstance, def: CardDef) =>
  hasFixedCharge(card, def) ? '固定蓄力' : '随机蓄力';
export const color = { attack: C.red, defense: C.blue, skill: C.teal, power: C.gold };
export const kind = { attack: '攻击', defense: '防御', skill: '技巧', power: '定律' };
export const emblem: Record<PhysicsTopic, number> = {
  kinematics: 0,
  forces_newton: 3,
  momentum: 2,
  work_energy_power: 3,
  fluids: 12,
  materials: 1,
  quantities_vectors: 13,
  u4_further_mech: 2,
  u4_electric_fields: 7,
  u4_capacitance: 4,
  u4_magnetic_induction: 5,
  u4_particle_physics: 6,
  u5_thermodynamics: 8,
  u5_nuclear: 9,
  u5_gravity: 10,
  u5_oscillations: 11,
  u5_cosmology: 14,
};
export const unitIndex = (id: PhysicsBaseUnitId) => (id === 'U1' ? 0 : id === 'U4' ? 1 : 2);
export const accent = [C.red, C.teal, C.gold];
export const unitName = ['力学与材料', '电磁与粒子', '热核与宇宙'];
export type Tap = () => void;
export type Hotspot = { label: string; rect: Rect; onClick: Tap };
const images: Record<string, HTMLImageElement> = {};
export function preloadArt() {
  if (typeof __ART__ === 'undefined') return;
  for (const [name, url] of Object.entries(__ART__)) {
    const img: HTMLImageElement =
      typeof wx !== 'undefined' && wx.createImage ? wx.createImage() : new Image();
    img.onload = () => {
      images[name] = img;
    };
    img.src = url;
  }
}

export class Paint {
  constructor(
    public c: CanvasRenderingContext2D,
    public h: number,
    public top: number,
    public time: number,
    public targets: Hotspot[],
  ) {}
  rect(x: number, y: number, w: number, h: number, fill = C.panel, stroke = '', r = 12, lw = 1) {
    const c = this.c;
    roundRectPath(c, x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.lineWidth = lw;
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  line(x: number, y: number, X: number, Y: number, stroke = C.line, lw = 1) {
    const c = this.c;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(X, Y);
    c.strokeStyle = stroke;
    c.lineWidth = lw;
    c.stroke();
  }
  dot(x: number, y: number, r: number, fill: string, stroke = '', lw = 1) {
    const c = this.c;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = lw;
      c.stroke();
    }
  }
  label(
    text: string,
    x: number,
    y: number,
    size = 15,
    fill = C.ink,
    weight = 600,
    align: CanvasTextAlign = 'left',
    width = 400,
    mono = false,
  ) {
    const c = this.c;
    c.fillStyle = fill;
    c.font = weight + ' ' + size + 'px ' + (mono ? FONT_MONO : FONT_SANS);
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillText(text, x, y, Math.max(1, width));
    c.textBaseline = 'alphabetic';
  }
  center(text: string, y: number, size = 16, fill = C.ink, weight = 600, width = 392) {
    this.label(text, 215, y, size, fill, weight, 'center', width);
  }
  para(
    text: string,
    x: number,
    y: number,
    w: number,
    size = 14,
    fill = C.soft,
    gap = 21,
    rows = 3,
    weight = 500,
  ) {
    const c = this.c;
    c.font = weight + ' ' + size + 'px ' + FONT_SANS;
    const lines = wrapTextLines(c, text, w);
    for (let j = 0; j < Math.min(lines.length, rows); j++) {
      const line = lines[j]!;
      this.label(
        j === rows - 1 && lines.length > rows ? line.slice(0, -1) + '…' : line,
        x,
        y + j * gap,
        size,
        fill,
        weight,
        'left',
        w,
      );
    }
    return Math.min(rows, lines.length) * gap;
  }
  zone(label: string, x: number, y: number, w: number, h: number, onClick?: Tap) {
    if (onClick) this.targets.push({ label, rect: { x, y, w, h }, onClick });
  }
  button(
    label: string,
    x: number,
    y: number,
    w: number,
    h: number,
    action: Tap | undefined,
    tone = 'plain',
    size = 15,
  ) {
    const selected = tone !== 'plain' && tone !== 'dark';
    const fill = !action ? '#162840' : selected ? tone : tone === 'dark' ? C.deep : C.raised;
    const ink = !action ? '#7892af' : selected ? C.dark : C.ink;
    if (action && selected)
      this.rect(
        x,
        y + 3,
        w,
        h,
        tone === C.gold ? '#a56b39' : tone === C.teal ? '#267674' : '#4b5286',
        '',
        12,
      );
    this.rect(x, y, w, h, fill, selected && action ? '#ffffff55' : C.line, 12);
    this.label(label, x + w / 2, y + h / 2 + 0.5, size, ink, 700, 'center', w - 12);
    this.zone(label, x, y, w, h, action);
  }
  tag(label: string, x: number, y: number, w: number, ink = C.teal, h = 24) {
    this.rect(x, y, w, h, ink + '1a', ink + '5d', 8);
    this.label(label, x + w / 2, y + h / 2 + 0.5, 12, ink, 700, 'center', w - 8);
  }
  bar(x: number, y: number, w: number, h: number, value: number, max: number, tint = C.teal) {
    this.rect(x, y, w, h, '#020c1f', '', h / 2);
    if (value > 0) this.rect(x, y, Math.max(h, Math.min(w, (w * value) / max)), h, tint, '', h / 2);
  }
  sky() {
    const c = this.c;
    const grad = c.createLinearGradient(0, 0, 0, this.h);
    grad.addColorStop(0, '#102851');
    grad.addColorStop(0.42, C.bg);
    grad.addColorStop(1, '#071227');
    c.fillStyle = grad;
    c.fillRect(0, 0, 430, this.h);
    for (let k = 1; k < 68; k++) {
      const x = (k * 83) % 433,
        y = (k * k * 11) % Math.round(this.h);
      const amp = 0.27 + 0.19 * Math.sin(this.time * 1.4 + k);
      c.fillStyle = 'rgba(151,216,245,' + amp + ')';
      c.fillRect(x, y, k % 6 === 0 ? 2 : 1.1, k % 6 === 0 ? 2 : 1.1);
    }
  }
  cover(y: number, h: number) {
    const img = images.cover,
      c = this.c;
    if (img) {
      const width = (img.width * h) / img.height;
      c.drawImage(
        img,
        Math.min(0, Math.max(430 - width, 322 - width * 0.777)),
        y,
        Math.max(width, 430),
        h,
      );
    }
    const left = c.createLinearGradient(0, 0, 300, 0);
    left.addColorStop(0, '#0613319e');
    left.addColorStop(0.57, '#0a1c3d64');
    left.addColorStop(1, '#0c1d3600');
    c.fillStyle = left;
    c.fillRect(0, y, 430, h);
    const shade = c.createLinearGradient(0, y + h * 0.68, 0, y + h);
    shade.addColorStop(0, '#09162c00');
    shade.addColorStop(1, C.bg);
    c.fillStyle = shade;
    c.fillRect(0, y + h * 0.68, 430, h * 0.32 + 1);
  }
  stage(index: number, y: number, h: number) {
    const img = images.stages,
      c = this.c;
    if (img) {
      const sh = img.height / 3;
      const crop = Math.min(img.width, (sh * 430) / h);
      c.drawImage(img, (img.width - crop) / 2, index * sh + 2, crop, sh - 4, 0, y, 430, h);
    }
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#030819d8');
    g.addColorStop(0.55, '#0508241e');
    g.addColorStop(0.8, '#0f12332e');
    g.addColorStop(1, C.bg);
    c.fillStyle = g;
    c.fillRect(0, y, 430, h + 1);
  }
  pilot(id: number, x: number, y: number, size: number) {
    if (id !== 3) {
      this.tile(id, x, y, size, true);
      return;
    }
    const c = this.c;
    c.save();
    // Starfire shares the blue model’s joints. Add twin vanes and a glowing shoulder star that also work on mini-game canvas.
    this.tile(1, x, y, size, true);
    c.translate(x, y);
    c.scale(size / 100, size / 100);
    for (const side of [-1, 1]) {
      c.save();
      c.translate(49, 0);
      c.scale(side, 1);
      c.beginPath();
      c.moveTo(12, 24);
      c.lineTo(25, 9);
      c.lineTo(22, 30);
      c.lineTo(14, 33);
      c.closePath();
      c.fillStyle = '#ff6eaa';
      c.fill();
      c.strokeStyle = '#371d44';
      c.lineWidth = 2;
      c.stroke();
      c.restore();
    }

    this.dot(37, 52, 7, '#c44174', '#401337', 2);
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 2 : 6,
        angle = (i * Math.PI) / 4;
      c.lineTo(37 + Math.cos(angle) * r, 52 + Math.sin(angle) * r);
    }
    c.fillStyle = '#fff0be';
    c.fill();
    c.restore();
  }
  tile(id: number, x: number, y: number, size: number, avatar = false, radius = 8) {
    const img = images[avatar ? 'team' : 'cards'];
    if (!img) return;
    const n = avatar ? 3 : 4,
      cell = img.width / n;
    const c = this.c;
    c.save();
    if (!avatar) {
      roundRectPath(c, x, y, size, size, radius);
      c.clip();
    }
    c.drawImage(img, (id % n) * cell, Math.floor(id / n) * cell, cell, cell, x, y, size, size);
    c.restore();
  }
  lightning(x: number, y: number, radius = 11) {
    const c = this.c;
    this.dot(x, y, radius, C.gold, C.deep, 1.6);
    c.save();
    c.translate(x, y);
    c.scale(radius / 11, radius / 11);
    c.beginPath();
    c.moveTo(0, -8);
    c.lineTo(5.2, -8);
    c.lineTo(1.7, -1.8);
    c.lineTo(6.1, -1.8);
    c.lineTo(-2.8, 8.8);
    c.lineTo(-1.1, 1.2);
    c.lineTo(-5.6, 1.2);
    c.closePath();
    c.fillStyle = C.deep;
    c.fill();
    c.restore();
  }
  cardArt(d: CardDef, x: number, y: number, size: number) {
    if (!cardIllustration(this.c, d.id, x, y, size, color[d.category]))
      this.tile(emblem[d.topic], x, y, size);
  }
  cardRow(
    card: CardInstance,
    cat: GameCatalog,
    x: number,
    y: number,
    w: number,
    h: number,
    action?: Tap,
    badge = '',
  ) {
    const d = getCardDef(cat, card.defId),
      s = getCardStats(d, card.upgraded),
      tone = color[d.category];
    this.rect(x, y, w, h, C.panel, card.upgraded ? C.gold : C.line, 13);
    const side = Math.min(58, h - 24);
    this.cardArt(d, x + 10, y + 10, side);
    this.dot(x + 12, y + 12, 11, tone, C.deep, 2);
    this.label(String(s.cost), x + 12, y + 13, 13, C.dark, 800, 'center', 22, true);
    const X = x + side + 21,
      width = w - side - 31;
    this.label(
      d.name + (card.upgraded ? ' +' : ''),
      X,
      y + 21,
      16,
      tone,
      700,
      'left',
      width - (badge ? 70 : 8),
    );
    if (badge) this.label(badge, x + w - 12, y + 21, 13, C.gold, 700, 'right', 70);
    const n = this.para(shortCardText(d, s), X, y + 44, width, 13.5, C.ink, 18, h > 90 ? 2 : 1);
    if (h >= 90 && s.chargeHint)
      this.label(
        chargeMode(card, d) + ' · 追加 ' + shortBonusText(s),
        X,
        Math.min(y + h - 14, y + 47 + n),
        12.5,
        C.teal,
        500,
        'left',
        width,
      );
    this.zone(d.name, x, y, w, h, action);
  }
}
