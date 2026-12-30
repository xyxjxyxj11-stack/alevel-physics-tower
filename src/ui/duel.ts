import type { PhysicsBaseUnitId, EnemyInstance } from '../core/types.js';
import type { Seat, TeamSession } from '../core/team.js';
import { canReceive } from '../core/simultaneous.js';
import { Paint } from './paint.js';
import { CARRY_LIFE, type Beat, type Clip } from './vfx.js';
import { robot, monster, fistPoint, bladePoints } from './fighters.js';
import {
  fusionImpact,
  fusionJoints,
  fusionPose,
  fusionRobot,
  fusionScene,
  mergePilots,
} from './fusion-robot.js';
import { fusionWeaponFrame, weaponMotion, weaponStep } from './fusion-weapons.js';
import { drawFusionTrails } from './fusion-trails.js';
import { lightning, nova, ring, shock } from './spell-art.js';
import { blade, bladePose, reactor, cut } from './spell-blade.js';
import { support } from './spell-support.js';
import {
  amount,
  beam,
  burst,
  clamp,
  dust,
  ease,
  focus,
  glow,
  palettes,
  shield,
  wake,
} from './strike-art.js';

const RED = palettes[3],
  BLUE = palettes[4],
  LIME = palettes[5];
const TAU = 2 * Math.PI;
function latest<T>(list: T[], matches: (item: T) => boolean): T | undefined {
  for (let i = list.length - 1; i >= 0; i--) if (matches(list[i]!)) return list[i];
}

// A single move has a pull-back, acceleration, held contact, and a longer return.
// Pause the pose for a few frames at contact without stopping input or the quiz.
function motion(
  start: number,
  at: number,
  end: number,
  age: number,
  heavy: boolean,
  reduced: boolean,
) {
  const t = age - at,
    span = at - start;
  const wind = ease((age - start) / (span * 0.55)) * (1 - ease((t + span * 0.45) / (span * 0.45)));
  const rush = ease((t + span * 0.48) / (span * 0.48));
  const back = ease((age - end - (heavy ? 0.09 : 0.052)) / (heavy ? 0.25 : 0.207));
  const travel = rush * (1 - back);
  return {
    wind: reduced ? 0 : wind,
    travel: reduced ? 0 : travel,
    jab: reduced ? 0 : ease((t + 0.073) / 0.073) * (1 - ease((age - end - 0.055) / 0.163)),
    lift: reduced ? 0 : Math.sin(Math.PI * rush) + 0.6 * Math.sin(Math.PI * back),
  };
}
function reaction(h: Beat | undefined, age: number, reduced: boolean) {
  const t = h ? age - h.at : -1;
  const ko = h?.lethal && t >= 0 ? clamp(t / 0.39) : 0;
  const bump =
    !h || t < 0 || reduced
      ? 0
      : (1 - ease((t - 0.064) / 0.23)) * (0.69 + 0.31 * ease(t / 0.058)) * h.power;
  const recoil = h?.lost ? bump : 0;
  const kick = reduced ? 0 : recoil + (ko ? ko * 0.96 : 0);
  return {
    kick,
    bump,
    fall: reduced ? 0 : ko,
    alpha: 1 - ease((ko - 0.49) / 0.51),
    flash: t >= 0 ? clamp(1 - t / 0.12) : 0,
  };
}
function shadow(p: Paint, x: number, y: number, w: number) {
  const c = p.c;
  c.save();
  c.translate(x, y);
  c.scale(1, 0.19);
  p.dot(0, 0, w, '#02091d9e');
  c.restore();
}
function renderActor(
  p: Paint,
  x: number,
  y: number,
  angle: number,
  scaleX: number,
  scaleY: number,
  alpha: number,
  flash: number,
  paint: () => void,
) {
  if (alpha <= 0) return;
  const c = p.c;
  c.save();
  c.globalAlpha *= alpha;
  c.translate(x, y);
  c.rotate(angle);
  c.scale(scaleX, scaleY);
  paint();
  if (flash > 0.02) {
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha *= flash * 0.8;
    paint();
  }
  c.restore();
}

export function drawDuel(
  p: Paint,
  clip: Clip | undefined,
  units: PhysicsBaseUnitId[],
  team: TeamSession | null | undefined,
  enemies: EnemyInstance[],
  buffer: number,
  region: number,
  top: number,
  height: number,
) {
  const { c, time } = p,
    age = clip?.age ?? 0,
    beats = clip?.beats ?? [];
  const fusion = fusionScene(p, team, clip);
  const reduced = clip?.reduced ?? fusion?.reduced ?? false;
  const base = top + height * 0.84,
    normalSize = Math.min(134, height * 0.55),
    size = fusion
      ? Math.min(enemies.length > 1 ? 145 : 181, Math.max(36, base - top - 63))
      : normalSize;
  const heroX = fusion
    ? enemies.length > 1
      ? 85
      : 104
    : team
      ? team.players.length > 2
        ? 134
        : 104
      : 82;
  const ally = clip?.team?.active ?? team?.active;
  const id = team ? (ally ?? 0) : region;
  const unit = clip?.unit ?? id,
    pal = clip?.spell?.palette ?? palettes[unit]!;
  const charged = !!clip?.charged;
  const spell = clip?.spell,
    style = spell?.style;
  const powered = !!(fusion && clip?.fusion);
  const hold = reduced || powered ? 0 : (spell?.hold ?? 0);
  // Only the hit pose stops. The app clock, input, HP and every individual
  // sound cue continue to follow the recorded timeline.
  const poseTime = (beat?: Beat) => (beat ? age - Math.min(hold, Math.max(0, age - beat.at)) : age);
  const inbound = beats.filter((b) => b.kind === 'retaliation');
  // A shield event may precede the damage. The weapon, screen shake and
  // contact sound all lock to the first actual strike.
  const outgoing = beats.filter(
    (b) => b.kind === 'strike' || (!powered && (b.kind === 'break' || b.kind === 'crack')),
  );
  const primary = outgoing[0],
    last = outgoing[outgoing.length - 1];
  const targets = enemies.map((enemy, i) => {
    const x = enemies.length === 2 ? 215 + i * 142 : 324;
    const boss = enemy.tier === 'boss',
      elite = enemy.tier === 'elite';
    const s = Math.min(height * 0.57, boss ? 162 : elite ? 116 : 86);
    return { enemy, x, s, boss, elite, tx: x - s * 0.21, ty: base - s * 0.48 };
  });
  const aim = targets.find((t) => t.enemy.uid === (primary?.enemy ?? clip?.target));
  const body = latest(inbound, (h) => h.at <= age);
  const recoil = reaction(body, age, reduced);
  const parry = body?.blocked ? recoil.bump : 0;
  const stamp = poseTime(last);
  const sword =
    style === 'blade' && !powered && !reduced && primary && last
      ? bladePose(stamp, primary.at, last.at)
      : undefined;
  const swing = motion(
    0,
    primary?.at ?? 1,
    last?.at ?? 1,
    stamp,
    powered || charged || !!sword,
    reduced || !primary,
  );
  const gesture =
    spell && !reduced && !beats.length
      ? ease(age / spell.at) * (1 - ease((age - spell.at - 0.08) / 0.26))
      : 0;
  const charge =
    powered && primary && last ? weaponMotion(age, primary.at, last.at, reduced) : undefined;
  const wind = charge?.wind ?? swing.wind;
  const travel = charge?.swing ?? swing.travel;
  const lift = charge ? Math.sin(charge.swing * Math.PI) : swing.lift;
  const jab = charge
    ? charge.swing
    : sword
      ? swing.jab * 0.26
      : swing.jab + gesture * (style === 'field' ? 0.86 : style === 'draw' ? 0.53 : 0);
  const multi = outgoing.length > 1;
  const rear = !!aim && targets.length === 2 && aim === targets[1];
  const ranged =
    rear ||
    multi ||
    !!sword ||
    style === 'arc' ||
    style === 'nova' ||
    style === 'field' ||
    primary?.kind === 'break' ||
    primary?.kind === 'crack';
  const block = clip?.guard && !reduced ? ease(age / 0.09) * (1 - ease((age - 0.12) / 0.24)) : 0;
  const brace = sword ? 0 : clamp(block + parry + (style === 'charge' ? gesture * 0.75 : 0));
  const armed = !!fusion && (!primary || powered);
  const pose =
    fusion && fusionPose(wind, jab, recoil.kick, brace, ranged, sword, armed ? id : undefined);
  const sockets = pose && fusionJoints(pose, size);
  const hand = sockets?.fist ?? fistPoint(id, size, wind, jab, ranged);
  const reach = fusion
    ? fusionJoints(fusionPose(0, 1, 0, 0, ranged), size).fist
    : fistPoint(id, size, 0, 1, ranged);
  const targetX = aim ? Math.max(0, aim.tx - (sword ? size * 0.94 : reach.x) - heroX) : 0;
  const dx =
    (powered && aim
      ? weaponStep(id, aim.x - heroX, size)
      : ranged && (!sword || rear || multi)
        ? Math.min(targetX, 30)
        : targetX) * travel;
  const dy = !ranged && aim && !fusion ? (aim.ty - base - reach.y) * travel : 0;
  const hx = heroX + dx - (fusion ? 0 : 14) * wind - 19 * recoil.kick - 6 * parry;
  const rise = powered
    ? Math.min(15, Math.max(0, base - top - size - 64))
    : spell?.drop
      ? Math.min(62, height * 0.22)
      : charged
        ? 18
        : 11;
  const hy =
    base +
    dy -
    rise * lift -
    8 * recoil.kick +
    recoil.fall ** 2 * 23 -
    (style === 'charge' ? gesture * 9 : 0);
  // Keep the heavy suit's feet grounded. Its arm compensates for small foes.
  if (pose && !powered && !ranged && aim) {
    const drop = (aim.ty - base - reach.y) * jab;
    pose.wristY += (drop * 160) / size;
    hand.y += drop;
  }
  const fists = { x: hx + hand.x, y: hy + hand.y };
  const joints = sword && (sockets ?? bladePoints(id, size, wind, jab, sword));
  const hilt = joints ? { x: hx + joints.hilt.x, y: hy + joints.hilt.y } : fists;
  const recent = latest(beats, (b) => b.at <= age);
  const elapsed = recent ? poseTime(recent) - recent.at : 1;
  const weight = recent && recent.kind !== 'brace' && recent.kind !== 'ongoing' ? recent.power : 0;
  const shake = reduced ? 0 : weight * 3.7 * (1 - clamp(elapsed / 0.156)) ** 2;
  const side = recent?.kind === 'retaliation' ? -1 : 1;
  c.save();
  c.beginPath();
  c.rect(0, top, 430, height);
  c.clip();
  c.translate(shake * side * Math.cos(elapsed * 118), -shake * 0.58 * Math.cos(elapsed * 90));
  p.stage(region, top, height);
  if (!reduced && clip) {
    const shade = clamp(
      (sword ? sword.grip * 0.39 : (charged ? 0.28 : 0.14) * wind) +
        weight * 0.21 * (1 - ease((elapsed - 0.035) / 0.186)),
    );
    if (shade > 0) {
      c.fillStyle = 'rgba(5,5,27,' + shade + ')';
      c.fillRect(-6, top, 442, height);
    }
  }
  if (team && !fusion) {
    const aid = clip?.aid && !reduced ? Math.sin(Math.PI * clamp(age / 0.34)) : 0;
    const rest = team.players.map((_, i) => i).filter((i) => i !== ally);
    const scale = rest.length === 1 ? 0.63 : rest.length === 2 ? 0.52 : 0.42;
    rest.forEach((i, k) => {
      const x = rest.length === 1 ? 42 : 20 + k * (rest.length === 2 ? 45 : 35);
      const y = base - 4 - (rest.length - 1 - k) * size * 0.105;
      const ready = team.live?.ready[i];
      const busy = !canReceive(team, i as Seat);
      shadow(p, x, y, size * 0.16);
      renderActor(p, x, y - aid * 5, 0.1 * aid, 1, 1, ready ? 0.58 : 1, 0, () =>
        robot(p, i, size * scale, 0, aid, 0, 0),
      );
      if (team.live)
        p.dot(x, y + 2, 3.6, busy ? '#fac677' : ready ? '#60edbd' : '#83b1ed', '#0a1026', 1);
    });
    if (aid) beam(p, 60, base - 30, heroX, base - 51, 1, age, aid * 0.7);
  }

  const hero = () => {
    if (fusion && fusion.join < 1)
      mergePilots(p, heroX, base, normalSize, size, team?.active ?? id, fusion.join);
    const bob =
      sword || powered || reduced
        ? 0
        : (1 - clamp(travel + wind + recoil.bump)) * Math.sin(time * 2.8 + id) * 1.4;
    const mark = aim ?? targets[0];
    const weapon =
      armed && fusion && sockets && mark
        ? fusionWeaponFrame({
            owner: id,
            power: fusion.power,
            top,
            base,
            size,
            reduced,
            grip: { x: hx + sockets.grip.x, y: hy + bob + sockets.grip.y },
            chest: { x: hx + sockets.socket.x, y: hy + bob + sockets.socket.y },
            target: { x: mark.x, y: mark.ty },
            age: powered ? age : 0,
            at: primary?.at ?? 0,
            end: last?.at ?? 0,
          })
        : undefined;
    if (weapon && powered) drawFusionTrails(p, weapon, 'behind');
    shadow(p, hx + 5, base - 2, size * 0.36);
    if (primary && !reduced) {
      dust(p, heroX + 4, base - 6, -1, stamp - primary.at * 0.55);
      if (!powered && (!ranged || sword || style === 'impact') && dx > 4) {
        const trail =
          clamp((stamp - primary.at * 0.56) * 18) * clamp((primary.at + 0.151 - stamp) * 7);
        wake(p, hx + 20, hy - size * 0.365, dx + 50, trail, pal);
        if (!fusion && trail > 0.03)
          for (let k = 2; k >= 1; k--)
            renderActor(
              p,
              hx - dx * 0.265 * k,
              hy + k * 3,
              0,
              1,
              1,
              trail * (0.46 - 0.105 * k),
              0,
              () => robot(p, id, size, 0, jab, 0, 0, ranged, sword),
            );
      }
    }
    const draw = () =>
      fusion && pose
        ? fusionRobot(p, fusion, pose, size, id, powered, weapon)
        : robot(p, id, size, wind, jab, recoil.kick, brace, ranged, sword);
    renderActor(
      p,
      hx,
      hy + bob,
      -recoil.fall * 0.67,
      sword || powered ? 1 : 1 + (fusion ? 0 : 0.07) * wind - 0.07 * recoil.bump,
      sword || powered ? 1 : 1 - 0.09 * wind + 0.035 * recoil.bump,
      recoil.alpha * (fusion?.unfold ?? 1),
      reduced ? 0 : recoil.flash,
      draw,
    );
    const middle = hy - size * (fusion ? 0.49 : 0.409);
    if (fusion?.pulse) {
      const r = size * (0.43 + 0.22 * fusion.unfold);
      const light = fusion.power === 12 ? '#ffce49' : '#63f9ff';
      glow(p, hx, middle, r, light, fusion.pulse * 0.8);
      ring(p, hx, middle, r, r, 0, light + '70', fusion.pulse * 4);
    }
    if (buffer > 0 || parry || block > 0)
      shield(
        p,
        hx + 5,
        middle,
        size * 0.51 + brace * 4,
        fusion?.power === 12 ? '#ffe184' : '#77e7ff',
        brace,
      );
    if (clip && !beats.length && spell) {
      support(p, clip, { x: hx + 5, y: middle }, fists, size, aim && { x: aim.x, y: aim.ty });
    } else if (clip && !beats.length && !clip.incoming) {
      const u = clamp(age / 0.36);
      if (!reduced) {
        const ink = clip.guard ? BLUE : LIME;
        glow(p, hx, middle, size * 0.52, ink[0], Math.sin(u * Math.PI) * 0.57);
        c.save();
        c.globalAlpha *= 1 - u;
        p.dot(hx, middle, size * (0.22 + u * 0.44), '#ffffff00', ink[1], 3 * (1 - u));
        c.restore();
      }
    }
    if (weapon && powered) drawFusionTrails(p, weapon, 'front');
    else if (spell && sword && joints && aim && last) {
      reactor(
        p,
        { x: hx + joints.socket.x, y: hy + joints.socket.y },
        hilt,
        sword,
        stamp,
        pal,
        size,
      );
      blade(p, hilt, { x: aim.tx, y: aim.ty }, sword, stamp - last.at, size, pal, spell.variant);
    } else if (primary && wind > 0.02)
      focus(p, fists.x + 3, fists.y, wind * (charged ? 1 : 0.6), pal);
  };

  const foes = () => {
    for (const [i, { x, s, enemy: e, boss, elite }] of targets.entries()) {
      const own = beats.filter((h) => h.enemy === e.uid);
      const attacks = own.filter((h) => h.kind === 'retaliation');
      const first = attacks[0],
        end = attacks[attacks.length - 1];
      const brace = own.find((h) => h.kind === 'brace');
      const buff =
        brace && !reduced ? Math.sin(clamp((age - brace.at + 0.13) / 0.375) * Math.PI) : 0;
      const hit = latest(own, (h) => h.at <= age && h.kind !== 'retaliation' && h.kind !== 'brace');
      const hurt = reaction(hit, poseTime(hit), reduced);
      const move = motion(
        Math.max(0, (first?.at ?? 0) - 0.245),
        first?.at ?? 1,
        end?.at ?? 1,
        age,
        boss || elite,
        reduced || !first,
      );
      const cast =
        region !== 0 && (boss || elite || /spark|heat_leak|phantom|wisp|rad$/.test(e.defId));
      const guard = buffer || body?.blocked;
      const target = heroX + size * (guard ? 0.51 : 0.285);
      const close = target + s * (boss ? 0.59 : 0.32);
      const pulse = attacks.reduce(
        (v, h) => Math.max(v, 1 - clamp(Math.abs(age - h.at) / 0.081)),
        0,
      );
      const shift = (cast ? 20 : Math.max(0, x - close)) * move.travel;
      const ox =
        x -
        shift +
        move.wind * 14 +
        hurt.kick * (boss ? 11 : 18) +
        (reduced ? 0 : move.jab * (1 - pulse) * 10);
      const jump = move.lift * (boss ? 12 : elite ? 25 : 21);
      const offset = reduced
        ? 0
        : Math.sin(time * 2.3 + i) * 1.7 * (1 - clamp(move.travel + hurt.kick));
      const oy =
        base + offset - jump - 6 * move.travel - 11 * hurt.kick + 32 * hurt.fall ** 2 - 10 * buff;
      const angle =
        move.wind * 0.19 - (cast ? 0 : 0.21) * move.travel + hurt.kick * 0.174 + hurt.fall * 0.65;
      const color = cast ? palettes[region]! : RED;
      const sparkX = ox - (boss ? 0.035 : 0.21) * s,
        sparkY = oy - s * 0.46;
      shadow(p, ox, base - 3, s * 0.34);
      if (first && !reduced) {
        if (move.wind > 0) focus(p, sparkX, sparkY, move.wind, color);
        if (!cast) {
          const trail = clamp((age - first.at + 0.104) * 16) * clamp((first.at + 0.135 - age) * 9);
          wake(p, ox, oy - s * 0.45, -shift - 15, trail, RED);
          dust(p, x - 8, base - 3, 1, age - first.at + 0.112);
        }
      }
      const spin = move.wind * 0.29 - (first ? ease((age - first.at + 0.1) / 0.285) * TAU : 0);
      renderActor(
        p,
        ox,
        oy,
        angle,
        1 + move.wind * 0.14 - hurt.bump * 0.105 + 0.04 * buff,
        1 - move.wind * 0.18 + 0.065 * hurt.bump + 0.045 * buff,
        hurt.alpha,
        reduced ? 0 : hurt.flash,
        () => monster(p, e, region, s, move.wind, move.jab, reduced ? 0 : spin),
      );
      if (e.topicShield && !e.topicShield.shattered && hurt.alpha > 0)
        shield(p, ox, oy - s * 0.46, s * 0.52, '#dfbdff', hurt.bump);
      if (buff > 0) {
        glow(p, sparkX, sparkY, s * 0.68, BLUE[0], buff * 0.8);
        shield(p, ox, oy - s * 0.46, s * 0.52, '#85efff', buff);
      }
      if (!reduced && first && cast) {
        const a = age - first.at;
        beam(
          p,
          sparkX,
          sparkY,
          sparkX + (target - sparkX) * ease((a + 0.069) / 0.069),
          base - size * 0.411,
          region,
          age,
          ease((a + 0.069) / 0.06) *
            (1 - ease((age - end!.at - 0.052) / 0.13)) *
            (0.7 + 0.3 * pulse),
        );
      }
    }
  };
  if (inbound.length) {
    hero();
    foes();
  } else {
    foes();
    hero();
  }
  if (clip && !reduced) {
    for (const h of beats) {
      const heroHit = h.kind === 'retaliation';
      const mark = targets.find((t) => t.enemy.uid === h.enemy);
      if (!mark || h.kind === 'brace') continue;
      const t = poseTime(h) - h.at;
      const x = heroHit ? heroX + size * (h.blocked ? 0.5 : 0.285) : mark.tx;
      const y = heroHit ? base - size * 0.405 : mark.ty;
      const ink = h.kind === 'ongoing' ? LIME : h.blocked && !h.lost ? BLUE : heroHit ? RED : pal;
      const arch = targets[1] === mark ? Math.min(65, height * 0.18) : 0;
      const point = { x, y };
      if (powered && h.kind === 'strike' && h === primary) {
        // Keep the cast's subject colour as a small secondary contact.
        // Its ordinary sword or projectile would cover the signature weapon.
        c.save();
        c.globalAlpha *= 0.1;
        burst(p, x, y, h, t, ink, 1, true, spell?.variant);
        c.restore();
        continue;
      }
      if (spell && h.kind === 'strike') {
        if (spell.arc)
          lightning(
            p,
            hilt,
            point,
            t,
            clip.run.battle!.playerStatuses.voltage,
            arch,
            spell.defId === 'u4_card_cap_discharge' ? 0 : spell.variant,
          );
        if (sword) cut(p, hilt, point, t, pal, h !== primary);
        else if (style === 'nova') nova(p, fists, point, t, h.power, pal, arch, spell);
        else if (style === 'impact')
          shock(p, !ranged && t < 0 ? fists : point, t, h.power, pal, spell.variant);
      }
      if (
        (!spell || style === 'impact') &&
        !heroHit &&
        h.kind !== 'ongoing' &&
        ranged &&
        t > -0.09 &&
        t < 0.16
      ) {
        const power = ease((t + 0.09) / 0.08) * (1 - ease((t - 0.055) / 0.105));
        const endX = fists.x + (x - fists.x) * ease((t + 0.084) / 0.084);
        if (unit > 0 && !spell) beam(p, fists.x, fists.y, endX, y, unit, t, power, arch);
        else {
          wake(p, endX, y, endX - fists.x, power, pal);
          glow(p, endX, y, 24, pal[0], power);
          p.dot(endX, y, 6 * power, '#ffffde', pal[1], 1.8);
        }
      }
      burst(p, x, y, h, t, ink, heroHit ? -1 : 1, !!spell && style !== 'impact', spell?.variant);
    }
  }
  if (reduced && spell && primary) {
    // A fixed pair of aiming brackets keeps the topic colour on a hit even
    // when dashes, flashes and trails are disabled.
    for (const mark of targets) {
      const h = outgoing.find((b) => b.enemy === mark.enemy.uid);
      if (!h || age < h.at) continue;
      const r = mark.s * 0.38,
        a = spell.variant * 0.72;
      if (powered && h === primary) continue;
      c.save();
      c.globalAlpha *= 0.87 * (1 - ease((age - h.at - 0.12) / 0.16));
      for (const turn of [a, a + Math.PI])
        ring(p, mark.x, mark.ty, r, r, 0, pal[1], 2.3, turn - 0.46, turn + 0.46);
      c.restore();
    }
  }
  // A fast second card can replace the pilot's pose, never the first hit.
  // Finish at the original mark, even if one enemy of a pair has disappeared.
  if (clip)
    for (let i = 0; i < clip.carry.length; i++) {
      const hit = clip.carry[i]!,
        heroHit = hit.kind === 'retaliation';
      const mark = targets.find((m) => m.enemy.uid === hit.enemy);
      const x = heroHit ? heroX + 10 : (mark?.x ?? hit.x);
      const y = heroHit ? base - size * 0.43 : (mark?.ty ?? base - 44);
      const pal = heroHit
        ? RED
        : hit.blocked && !hit.lost
          ? BLUE
          : (hit.palette ?? palettes[hit.unit]!);
      const u = clamp(hit.age / CARRY_LIFE);
      c.save();
      c.globalAlpha *= 1 - ease((u - 0.53) / 0.47);
      if (hit.fusion && hit.owner !== undefined)
        fusionImpact(p, x, y, hit.owner, hit.fusion, hit.age, reduced);
      let stack = 0;
      for (let j = 0; j < i; j++) {
        const other = clip.carry[j]!;
        if (
          heroHit
            ? other.kind === 'retaliation'
            : other.kind !== 'retaliation' && other.enemy === hit.enemy
        )
          stack++;
      }
      if (!reduced && !stack) {
        const r = 20 + 37 * ease(u);
        glow(p, x, y, r * 1.26, pal[0], 0.65 * (1 - u));
        ring(p, x, y, r * 0.75, r, -0.28, pal[1], 2.6 - 1.6 * u, -1.75, 1.8);
        if (hit.style === 'blade') {
          p.line(x - r, y + r * 0.62, x + r, y - r * 0.62, pal[0], 5);
          p.line(x - r, y + r * 0.62, x + r, y - r * 0.62, '#fff8d6', 2);
        }
      }
      const dx =
        (clip.beats.some((b) => b.enemy === hit.enemy && b.kind === hit.kind) ? -33 : 0) +
        (stack % 2) * (x > 346 ? -55 : 55);
      const ty = Math.max(top + 87, y - 37 - Math.floor(stack / 2) * 24 - (stack % 2) * 14);
      if (hit.lost)
        amount(
          p,
          x + dx,
          ty,
          '−' + hit.lost,
          heroHit ? '#ff8970' : '#ffe385',
          20,
          hit.age,
          reduced,
        );
      if (hit.blocked)
        amount(
          p,
          x + dx,
          ty + (hit.lost ? 21 : 0),
          '盾' + hit.blocked,
          '#98edff',
          16,
          hit.age,
          reduced,
        );
      c.restore();
    }
  c.restore();
  // Keep combat text and input targets outside the camera transform.
  if (!clip) return;
  if (clip.guard)
    amount(
      p,
      heroX + (clip.healed ? -20 : 6),
      base - size * 0.79,
      '+' + clip.guard,
      '#9ffaff',
      20,
      age - 0.08,
      reduced,
    );
  if (clip.healed)
    amount(
      p,
      heroX + (clip.guard ? 46 : 6),
      base - size * 0.79,
      '♥+' + clip.healed,
      '#88ffbc',
      17,
      age - 0.08,
      reduced,
    );
  for (const h of beats) {
    const t = age - h.at,
      heroHit = h.kind === 'retaliation',
      mark = targets.find((m) => m.enemy.uid === h.enemy);
    if (!mark || t < 0 || t > 0.445) continue;
    const x = heroHit
      ? heroX + 13 + (h.index - (h.count - 1) / 2) * Math.min(47, 126 / Math.max(1, h.count - 1))
      : mark.x;
    const y = Math.max(top + 101, base - (heroHit ? size * 0.8 : mark.s * 0.88) - 9);
    const ink = h.kind === 'ongoing' ? '#a0ffc9' : heroHit ? '#ff8970' : '#ffe385';
    if (h.lost)
      amount(
        p,
        x,
        y,
        '−' + h.lost,
        ink,
        h.count > 1 ? 20 : charged || h.lethal ? 28 : 24,
        t,
        reduced,
      );
    if (h.blocked)
      amount(
        p,
        x,
        y + (h.lost ? 25 : 0),
        '盾' + h.blocked,
        '#98edff',
        h.lost ? 14 : 17,
        t,
        reduced,
      );
  }
}
