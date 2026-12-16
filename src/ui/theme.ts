import type { CardCategory, LabEventDef } from '../core/types.js';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const PALETTE = {
  paper: '#FAF6EC',
  paperCard: '#FFFDF7',
  paperDark: '#F1EAD8',
  gridFine: 'rgba(79, 134, 198, 0.13)',
  gridMajor: 'rgba(79, 134, 198, 0.25)',
  marginRed: 'rgba(218, 85, 82, 0.34)',
  ink: '#1E293B',
  inkSoft: '#475569',
  inkMuted: '#64748B',
  attackBg: '#FEE2E2',
  attackAccent: '#B91C1C',
  defenseBg: '#DBEAFE',
  defenseAccent: '#1D4ED8',
  skillBg: '#D1FAE5',
  skillAccent: '#047857',
  powerBg: '#FEF3C7',
  powerAccent: '#B45309',
  chargeYellow: '#FACC15',
  chargePurple: '#6D28D9',
  shieldCyan: '#0284C7',
  hpRed: '#DC2626',
  goldAmber: '#D97706',
  okGreen: '#15803D',
};

export const FONT_SANS =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif';
export const FONT_MONO = '"JetBrains Mono", "SF Mono", Menlo, Consolas, monospace';

export function categoryColors(cat: CardCategory): { bg: string; accent: string; tag: string } {
  switch (cat) {
    case 'attack':
      return { bg: PALETTE.attackBg, accent: PALETTE.attackAccent, tag: '攻击' };
    case 'defense':
      return { bg: PALETTE.defenseBg, accent: PALETTE.defenseAccent, tag: '防御' };
    case 'skill':
      return { bg: PALETTE.skillBg, accent: PALETTE.skillAccent, tag: '技巧' };
    case 'power':
      return { bg: PALETTE.powerBg, accent: PALETTE.powerAccent, tag: '定律' };
  }
}

export function drawNotebookBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  ctx.fillStyle = PALETTE.paper;
  ctx.fillRect(0, 0, w, h);

  const step = 18;
  for (let x = 0; x <= w; x += step) {
    ctx.strokeStyle = x % (step * 5) === 0 ? PALETTE.gridMajor : PALETTE.gridFine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += step) {
    ctx.strokeStyle = y % (step * 5) === 0 ? PALETTE.gridMajor : PALETTE.gridFine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }

  // Red vertical notebook margin line
  ctx.strokeStyle = PALETTE.marginRed;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.lineTo(22, h);
  ctx.stroke();

  // Binder punch holes along left edge
  ctx.fillStyle = '#E5DEC9';
  ctx.strokeStyle = 'rgba(30,41,59,0.22)';
  ctx.lineWidth = 1;
  for (let y = 56; y < h - 30; y += 76) {
    ctx.beginPath();
    ctx.arc(10, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export interface SketchBoxOptions {
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  radius?: number;
  shadowOffset?: number;
  dashed?: boolean;
  headerBandColor?: string;
  headerHeight?: number;
}

export function drawSketchBox(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  opts: SketchBoxOptions = {},
): void {
  const {
    fill = PALETTE.paperCard,
    stroke = PALETTE.ink,
    lineWidth = 1.8,
    radius = 10,
    shadowOffset = 3,
    dashed = false,
    headerBandColor,
    headerHeight = 26,
  } = opts;

  ctx.save();
  if (shadowOffset > 0) {
    ctx.fillStyle = 'rgba(30, 41, 59, 0.12)';
    roundRectPath(ctx, rect.x + shadowOffset, rect.y + shadowOffset, rect.w, rect.h, radius);
    ctx.fill();
  }

  ctx.fillStyle = fill;
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, radius);
  ctx.fill();

  if (headerBandColor) {
    ctx.save();
    roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    ctx.clip();
    ctx.fillStyle = headerBandColor;
    ctx.fillRect(rect.x, rect.y, rect.w, headerHeight);
    ctx.restore();
  }

  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  if (dashed) ctx.setLineDash([5, 4]);
  roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, radius);
  ctx.stroke();

  // Subtle hand-sketched second inner hair-stroke for notebook feel
  if (!dashed && lineWidth >= 1.5) {
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.14)';
    ctx.lineWidth = 0.8;
    roundRectPath(ctx, rect.x + 1.2, rect.y + 0.8, rect.w - 2.4, rect.h - 1.6, Math.max(2, radius - 1));
    ctx.stroke();
  }
  ctx.restore();
}

export type ButtonVariant = 'primary' | 'charge' | 'secondary' | 'danger' | 'success' | 'ghost';

export function drawButton(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  label: string,
  variant: ButtonVariant = 'primary',
  disabled = false,
  fontSize = 14,
): void {
  let fill = '#1E293B';
  let textColor = '#FFFDF7';
  let stroke = '#0F172A';

  if (disabled) {
    fill = '#E2E8F0';
    textColor = '#94A3B8';
    stroke = '#CBD5E1';
  } else {
    switch (variant) {
      case 'primary':
        fill = '#1E293B';
        textColor = '#FFFDF7';
        stroke = '#0F172A';
        break;
      case 'charge':
        fill = '#FDE047';
        textColor = '#3B0764';
        stroke = '#6D28D9';
        break;
      case 'secondary':
        fill = '#FFFDF7';
        textColor = '#1E293B';
        stroke = '#1E293B';
        break;
      case 'danger':
        fill = '#FEE2E2';
        textColor = '#991B1B';
        stroke = '#B91C1C';
        break;
      case 'success':
        fill = '#DCFCE7';
        textColor = '#14532D';
        stroke = '#15803D';
        break;
      case 'ghost':
        fill = 'rgba(255,253,247,0.72)';
        textColor = '#334155';
        stroke = '#94A3B8';
        break;
    }
  }

  drawSketchBox(ctx, rect, {
    fill,
    stroke,
    lineWidth: variant === 'charge' ? 2.2 : 1.6,
    radius: 8,
    shadowOffset: disabled ? 0 : 2,
  });

  ctx.save();
  ctx.fillStyle = textColor;
  ctx.font = `600 ${fontSize}px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5);
  ctx.restore();
}

/**
 * Tokenizes mixed Chinese + English/Physics expressions so ASCII words/units
 * (like "9.81", "m s⁻¹", "SUVAT") don't break mid-token unless wider than maxWidth.
 */
export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const tokens = para.match(/[A-Za-z0-9_.+\-×÷/=()²³⁻¹⁹⁶³°%]+|\s+|./gu) ?? [];
    let current = '';
    for (const tok of tokens) {
      const candidate = current + tok;
      if (current && ctx.measureText(candidate).width > maxWidth) {
        // Keep closing punctuation with the preceding character, even at a line break.
        const tail = current.trimEnd();
        const last = tail.match(/[A-Za-z0-9_.+⁻¹²³]+$|.$/u)?.[0] ?? '';
        if (last && tail !== last && /^[，。！、？：；,.?!%）】」”]/u.test(tok) &&
            ctx.measureText(last + tok).width <= maxWidth) {
          lines.push(tail.slice(0, -last.length).trimEnd());
          current = last + tok;
        } else {
          lines.push(tail);
          current = tok.trimStart();
        }
      } else {
        current = candidate;
      }
    }
    if (current) {
      lines.push(current.trimEnd());
    }
  }
  return lines;
}

export function fitSingleLineText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid) + '…').width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? text.slice(0, lo) + '…' : '';
}

export function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 20,
): number {
  const lines = wrapTextLines(ctx, text, maxWidth).slice(0, maxLines);
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i]!, x, y + i * lineHeight);
  }
  return lines.length * lineHeight;
}

export function drawEnemyIllustration(
  ctx: CanvasRenderingContext2D,
  enemyDefId: string,
  cx: number,
  cy: number,
  radius: number,
  timeSec: number,
  hasActiveShield: boolean,
): void {
  ctx.save();
  const bob = Math.sin(timeSec * 2.4) * 2.5;
  const y = cy + bob;

  // Active Topic Shield outer hexagonal field
  if (hasActiveShield) {
    ctx.save();
    ctx.strokeStyle = PALETTE.shieldCyan;
    ctx.fillStyle = 'rgba(2, 132, 199, 0.10)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = timeSec * 0.6 + (i * Math.PI) / 3;
      const px = cx + Math.cos(ang) * (radius + 9);
      const py = y + Math.sin(ang) * (radius + 9);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 2;

  if (enemyDefId === 'boss_perpetual_machine') {
    // Over-balanced perpetual wheel with gears & forbidden ΔE > 0 core
    ctx.fillStyle = '#FEF3C7';
    ctx.beginPath();
    ctx.arc(cx, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const ang = timeSec * 1.1 + (i * Math.PI) / 4;
      const x1 = cx + Math.cos(ang) * (radius * 0.45);
      const y1 = y + Math.sin(ang) * (radius * 0.45);
      const x2 = cx + Math.cos(ang + 0.32) * (radius * 0.92);
      const y2 = y + Math.sin(ang + 0.32) * (radius * 0.92);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.arc(x2, y2, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#1E293B';
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('η>100%?', cx, y);
  } else if (enemyDefId.startsWith('elite_')) {
    // Elite diamond-frame apparatus
    ctx.fillStyle = enemyDefId.includes('momentum') ? '#E0E7FF' : '#FCE7F3';
    ctx.beginPath();
    ctx.moveTo(cx, y - radius);
    ctx.lineTo(cx + radius, y);
    ctx.lineTo(cx, y + radius);
    ctx.lineTo(cx - radius, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.ink;
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(enemyDefId.includes('momentum') ? 'Σp=const' : 'E=σ/ε', cx, y);
  } else {
    // Normal lab anomaly sketch monster
    ctx.fillStyle = '#F1F5F9';
    ctx.beginPath();
    ctx.arc(cx, y, radius * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.arc(cx - 7, y - 4, 2.5, 0, Math.PI * 2);
    ctx.arc(cx + 7, y - 4, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Physics symbol mouth/badge
    ctx.font = `700 10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    const sym =
      enemyDefId.includes('friction')
        ? '−μR'
        : enemyDefId.includes('parallax')
          ? 'Δθ'
          : enemyDefId.includes('drag')
            ? '6πηrv'
            : enemyDefId.includes('torque')
              ? 'ΣM≠0'
              : enemyDefId.includes('plastic')
                ? 'ε_p'
                : '±Δx';
    ctx.fillText(sym, cx, y + 10);
  }

  ctx.restore();
}

export function drawEventDiagram(
  ctx: CanvasRenderingContext2D,
  diagramType: LabEventDef['diagramType'],
  rect: Rect,
): void {
  drawSketchBox(ctx, rect, { fill: '#FFFDF9', stroke: '#475569', lineWidth: 1.4, radius: 8, shadowOffset: 0 });
  ctx.save();
  const ox = rect.x + 26;
  const oy = rect.y + rect.h - 18;
  const gw = rect.w - 46;
  const gh = rect.h - 34;

  ctx.strokeStyle = PALETTE.ink;
  ctx.fillStyle = PALETTE.ink;
  ctx.lineWidth = 1.6;
  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  switch (diagramType) {
    case 'vt_graph': {
      // Axes + terminal velocity curve
      ctx.beginPath();
      ctx.moveTo(ox, oy - gh);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + gw, oy);
      ctx.stroke();
      ctx.fillText('v', ox - 12, oy - gh + 6);
      ctx.fillText('t', ox + gw - 6, oy + 12);

      ctx.strokeStyle = PALETTE.defenseAccent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.quadraticCurveTo(ox + gw * 0.32, oy - gh * 0.88, ox + gw * 0.95, oy - gh * 0.88);
      ctx.stroke();

      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = PALETTE.attackAccent;
      ctx.beginPath();
      ctx.moveTo(ox, oy - gh * 0.88);
      ctx.lineTo(ox + gw, oy - gh * 0.88);
      ctx.stroke();
      ctx.fillText('v_term', ox + 6, oy - gh * 0.88 - 4);
      break;
    }
    case 'stress_strain': {
      ctx.beginPath();
      ctx.moveTo(ox, oy - gh);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + gw, oy);
      ctx.stroke();
      ctx.fillText('σ', ox - 12, oy - gh + 6);
      ctx.fillText('ε', ox + gw - 6, oy + 12);

      ctx.strokeStyle = PALETTE.attackAccent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + gw * 0.35, oy - gh * 0.68); // proportional limit P
      ctx.quadraticCurveTo(ox + gw * 0.65, oy - gh * 0.95, ox + gw * 0.88, oy - gh * 0.78);
      ctx.stroke();
      ctx.fillText('P', ox + gw * 0.35 - 10, oy - gh * 0.68);
      ctx.fillText('UTS', ox + gw * 0.62, oy - gh * 0.9);
      break;
    }
    case 'stokes_tube': {
      const cx = rect.x + rect.w / 2;
      ctx.strokeRect(cx - 22, rect.y + 10, 44, rect.h - 20);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.28)';
      ctx.fillRect(cx - 21, rect.y + 20, 42, rect.h - 31);
      ctx.strokeStyle = PALETTE.attackAccent;
      ctx.beginPath();
      ctx.moveTo(cx - 25, rect.y + 34);
      ctx.lineTo(cx + 25, rect.y + 34);
      ctx.moveTo(cx - 25, rect.y + rect.h - 24);
      ctx.lineTo(cx + 25, rect.y + rect.h - 24);
      ctx.stroke();
      ctx.fillStyle = PALETTE.ink;
      ctx.beginPath();
      ctx.arc(cx, rect.y + 50, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText('W = U + 6πηrv', cx + 32, rect.y + rect.h / 2);
      break;
    }
    case 'micrometer': {
      const my = rect.y + rect.h / 2;
      ctx.strokeRect(ox, my - 14, 90, 28);
      ctx.beginPath();
      ctx.moveTo(ox, my);
      ctx.lineTo(ox + 90, my);
      ctx.stroke();
      ctx.strokeRect(ox + 90, my - 22, 54, 44);
      ctx.fillStyle = PALETTE.attackAccent;
      ctx.fillText('0 刻度偏下 +0.03 mm', ox + 152, my + 4);
      break;
    }
    case 'air_track': {
      const my = rect.y + rect.h / 2 + 10;
      ctx.beginPath();
      ctx.moveTo(ox, my - 6);
      ctx.lineTo(ox + gw, my + 4);
      ctx.stroke();
      ctx.fillStyle = PALETTE.defenseBg;
      ctx.fillRect(ox + 50, my - 18, 34, 14);
      ctx.strokeRect(ox + 50, my - 18, 34, 14);
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText('光电门1      光电门2 (t₁ > t₂)', ox + 20, my - 26);
      break;
    }
    case 'projectile': {
      ctx.beginPath();
      ctx.moveTo(ox, oy - gh);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + gw, oy);
      ctx.stroke();
      const pts = [0, 1, 2, 3, 4];
      ctx.fillStyle = PALETTE.chargePurple;
      for (const i of pts) {
        const px = ox + i * (gw * 0.21);
        const py = oy - gh + (i * i * gh) / 18;
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillText('Δx 恒定，Δy = 1:3:5:7', ox + 48, oy - 8);
      break;
    }

    // ============ Unit 4 (WPH14) Lab Diagrams ============
    case 'rc_discharge': {
      ctx.beginPath();
      ctx.moveTo(ox, oy - gh);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + gw, oy);
      ctx.stroke();
      ctx.fillText('V', ox - 12, oy - gh + 6);
      ctx.fillText('t', ox + gw - 6, oy + 12);

      ctx.strokeStyle = PALETTE.chargePurple;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= 32; i++) {
        const u = i / 32;
        const px = ox + u * gw * 0.94;
        const py = oy - Math.exp(-3.2 * u) * gh * 0.9;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Mark t = tau = RC (37% V0)
      const tx = ox + (1 / 3.2) * gw * 0.94;
      const ty = oy - Math.exp(-1) * gh * 0.9;
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = PALETTE.attackAccent;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ox, ty);
      ctx.lineTo(tx, ty);
      ctx.lineTo(tx, oy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.attackAccent;
      ctx.fillText('0.37V₀ (t=RC)', tx + 6, ty + 3);
      ctx.fillStyle = PALETTE.chargePurple;
      ctx.fillText('V = V₀e^(-t/RC)', ox + gw * 0.48, oy - gh * 0.72);
      break;
    }
    case 'bubble_chamber': {
      const vx = rect.x + 76;
      const vy = rect.y + rect.h / 2;
      // Incoming invisible gamma ray dashed line
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = PALETTE.inkMuted;
      ctx.beginPath();
      ctx.moveTo(rect.x + 14, vy);
      ctx.lineTo(vx, vy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.fillText('γ (无迹)', rect.x + 16, vy - 8);

      // For +x motion and B into the page, v × B is upwards (negative canvas y).
      // Integrate a shrinking radius of curvature instead of changing the entry tangent.
      const drawSpiral = (dir: 1 | -1, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        let px = vx, py = vy;
        ctx.moveTo(px, py);
        for (let i = 0; i < 160; i++) {
          const dTheta = Math.PI / 40;
          const theta = (i + 0.5) * dTheta;
          const radius = Math.min(36, rect.h * 0.24) * Math.exp(-0.14 * theta);
          px += Math.cos(theta) * radius * dTheta;
          py += dir * Math.sin(theta) * radius * dTheta;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      };
      drawSpiral(-1, PALETTE.defenseAccent);
      drawSpiral(1, PALETTE.attackAccent);
      ctx.fillStyle = PALETTE.defenseAccent;
      ctx.fillText('e⁺ 正电子 · 先向上偏转', vx + 68, vy - 24);
      ctx.fillStyle = PALETTE.attackAccent;
      ctx.fillText('e⁻ 电子 · 先向下偏转', vx + 68, vy + 30);
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText('⊗ B 入纸', rect.x + rect.w - 74, rect.y + 18);
      break;
    }
    case 'efield_plates': {
      const topY = rect.y + 22;
      const botY = rect.y + rect.h - 22;
      const px1 = rect.x + 36;
      const px2 = rect.x + rect.w - 110;
      ctx.strokeStyle = PALETTE.attackAccent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(px1, topY);
      ctx.lineTo(px2, topY);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.defenseAccent;
      ctx.beginPath();
      ctx.moveTo(px1, botY);
      ctx.lineTo(px2, botY);
      ctx.stroke();

      // Uniform field arrows downward
      ctx.strokeStyle = 'rgba(71,85,105,0.45)';
      ctx.lineWidth = 1.2;
      for (let x = px1 + 18; x < px2 - 10; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, topY + 6);
        ctx.lineTo(x, botY - 6);
        ctx.moveTo(x - 4, botY - 12);
        ctx.lineTo(x, botY - 6);
        ctx.lineTo(x + 4, botY - 12);
        ctx.stroke();
      }
      // Hovering charged oil droplet
      const mx = (px1 + px2) / 2;
      const my = (topY + botY) / 2;
      ctx.fillStyle = PALETTE.chargePurple;
      ctx.beginPath();
      ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText('+V (上板)', px2 + 8, topY + 4);
      ctx.fillText('0V (下板)', px2 + 8, botY + 4);
      ctx.fillStyle = PALETTE.chargePurple;
      ctx.fillText('|q|V/d = mg', px2 + 8, my + 4);
      break;
    }
    case 'lenz_coil': {
      const cx = rect.x + 92;
      // Copper tube walls
      ctx.fillStyle = 'rgba(217, 119, 6, 0.22)';
      ctx.fillRect(cx - 24, rect.y + 14, 48, rect.h - 28);
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - 24, rect.y + 14, 48, rect.h - 28);
      // Falling magnet inside
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(cx - 10, rect.y + 38, 20, 14);
      ctx.fillStyle = '#1D4ED8';
      ctx.fillRect(cx - 10, rect.y + 52, 20, 14);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('S', cx - 3, rect.y + 49);
      ctx.fillText('N', cx - 3, rect.y + 63);
      // Explanation labels
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText('竖直厚壁铜管', cx + 38, rect.y + 36);
      ctx.fillStyle = PALETTE.okGreen;
      ctx.fillText('终速时 ↑ 磁力 = mg', cx + 38, rect.y + 58);
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.fillText('ε = -d(NΦ)/dt', cx + 38, rect.y + 78);
      break;
    }

    // ============ Unit 5 (WPH15) Lab Diagrams ============
    case 'heating_curve': {
      ctx.beginPath();
      ctx.moveTo(ox, oy - gh);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + gw, oy);
      ctx.stroke();
      ctx.fillText('θ', ox - 12, oy - gh + 6);
      ctx.fillText('t', ox + gw - 6, oy + 12);

      ctx.strokeStyle = PALETTE.attackAccent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(ox, oy - gh * 0.08);
      ctx.lineTo(ox + gw * 0.14, oy - gh * 0.42); // Solid warming
      ctx.lineTo(ox + gw * 0.59, oy - gh * 0.42); // Melting plateau (0 °C)
      ctx.lineTo(ox + gw * 0.95, oy - gh * 0.85); // Liquid warming
      ctx.stroke();

      ctx.fillStyle = PALETTE.defenseAccent;
      ctx.fillText('0 °C 熔化 · Q = mL', ox + gw * 0.25, oy - gh * 0.48);
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.fillText('平均动能不变 · 势能增大', ox + gw * 0.25, oy - gh * 0.22);
      break;
    }
    case 'decay_curve': {
      ctx.beginPath();
      ctx.moveTo(ox, oy - gh);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + gw, oy);
      ctx.stroke();
      ctx.fillText('C', ox - 14, oy - gh + 6);
      ctx.fillText('铅厚 x', ox + gw - 42, oy + 14);

      // Background dashed line
      const bgY = oy - gh * 0.14;
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = PALETTE.inkMuted;
      ctx.beginPath();
      ctx.moveTo(ox, bgY);
      ctx.lineTo(ox + gw, bgY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.fillText('本底 B', ox + gw * 0.15, bgY - 5);

      ctx.strokeStyle = PALETTE.okGreen;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= 32; i++) {
        const u = i / 32;
        const px = ox + u * gw * 0.94;
        const py = bgY - Math.pow(0.5, u * 3) * (gh * 0.78);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.fillStyle = PALETTE.okGreen;
      ctx.fillText('C = B + C₀ exp(−μx)', ox + gw * 0.43, oy - gh * 0.76);
      break;
    }
    case 'resonance_curve': {
      ctx.beginPath();
      ctx.moveTo(ox, oy - gh);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + gw, oy);
      ctx.stroke();
      ctx.fillText('A', ox - 12, oy - gh + 6);
      ctx.fillText('f', ox + gw - 6, oy + 12);

      const f0X = ox + gw * 0.475;
      // Displacement response to sinusoidal forcing at r = f/f0.
      // Both curves have the same static displacement in the low-frequency limit.
      for (const zeta of [0.08, 0.29]) {
        ctx.strokeStyle = zeta < 0.1 ? PALETTE.attackAccent : PALETTE.defenseAccent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i <= 128; i++) {
          const r = i / 64;
          const amplitude = 0.144 / Math.hypot(1 - r * r, 2 * zeta * r);
          const px = ox + r * gw * 0.475;
          const py = oy - amplitude * gh;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = PALETTE.inkMuted;
      ctx.beginPath();
      ctx.moveTo(f0X, oy);
      ctx.lineTo(f0X, oy - gh * 0.9);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.attackAccent;
      ctx.fillText('轻阻尼 · 虚线为 f₀', f0X + 29, oy - gh * 0.78);
      ctx.fillStyle = PALETTE.defenseAccent;
      ctx.fillText('阻尼增大 · 峰左移', f0X + 36, oy - gh * 0.32);
      break;
    }
    case 'hr_diagram': {
      ctx.beginPath();
      ctx.moveTo(ox, oy - gh);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + gw, oy);
      ctx.stroke();
      ctx.fillText('L', ox - 12, oy - gh + 6);
      ctx.fillText('T (左热→右冷)', ox + gw - 76, oy + 12);

      // Main sequence band (top-left to bottom-right)
      ctx.strokeStyle = 'rgba(29, 78, 216, 0.35)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ox + 16, oy - gh * 0.85);
      ctx.lineTo(ox + gw * 0.85, oy - gh * 0.15);
      ctx.stroke();
      ctx.lineCap = 'butt';

      // Red Giants (top-right)
      ctx.fillStyle = 'rgba(220, 38, 38, 0.25)';
      ctx.beginPath();
      ctx.ellipse(ox + gw * 0.78, oy - gh * 0.76, 28, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.attackAccent;
      ctx.fillText('红巨星', ox + gw * 0.67, oy - gh * 0.72);

      // White Dwarfs (bottom-left)
      ctx.fillStyle = 'rgba(2, 132, 199, 0.25)';
      ctx.beginPath();
      ctx.ellipse(ox + gw * 0.24, oy - gh * 0.2, 24, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.defenseAccent;
      ctx.fillText('白矮星', ox + gw * 0.14, oy - gh * 0.16);
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText('主序带', ox + gw * 0.42, oy - gh * 0.46);
      break;
    }
  }
  ctx.restore();
}
