import { beginImpacts, endImpacts, type Impact } from '../core/impacts.js';
import type { RunState, BattleState, EnemyInstance } from '../core/types.js';
import type { TeamSession } from '../core/team.js';
import { FUSION_CONTACT, IMPACT_LIFE, type BossImpact } from './fusion-camera.js';
import { sound } from '../platform/sound.js';
import { spellProfile, type SpellProfile, type SpellStyle } from './spell-profile.js';

type Action =
  | { type: 'play'; uid: string; target?: string }
  | { type: 'answer'; correct: boolean }
  | { type: 'pass' | 'aid' };
type Watch = {
  run: RunState;
  live: RunState;
  team?: TeamSession;
  liveFusion?: TeamSession['fusion'];
  battle: BattleState;
  events: Impact[];
};
export type Beat = Impact & {
  at: number;
  index: number;
  count: number;
  lethal: boolean;
  power: number;
};
export const CARRY_LIFE = 0.18;
type Contact = Impact & {
  age: number;
  unit: number;
  fusion?: 6 | 12;
  style?: SpellStyle;
  palette?: SpellProfile['palette'];
  owner?: number;
  x: number;
};
export type Clip = {
  age: number;
  life: number;
  finishing: boolean;
  reduced: boolean;
  run: RunState;
  team?: TeamSession;
  fusion?: 6 | 12;
  // Only the cast animation pauses. Network and answer clocks keep running.
  stop?: number;
  beats: Beat[];
  carry: Contact[];
  charged: boolean;
  unit: number;
  guard: number;
  aid: boolean;
  incoming: boolean;
  spell?: SpellProfile;
  target?: string;
  healed: number;
  drawn: number;
};

export function reducedMotion() {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

// Card effects can hit the same target several times in one blow. Merge these,
// but keep the number and order of individually mitigated enemy combo hits.
function arrange(w: Watch, charged: boolean, reduced: boolean, spell?: SpellProfile) {
  const beats: Beat[] = [];
  let remaining = w.run.hp;
  const targets = new Map(w.run.battle!.enemies.map((e) => [e.uid, e.hp]));
  for (const e of w.events) {
    const prev = beats[beats.length - 1];
    const incoming = e.kind === 'retaliation';
    const hp = incoming ? remaining : (targets.get(e.enemy) ?? 0);
    const left = Math.max(0, hp - e.lost);
    if (incoming) remaining = left;
    else targets.set(e.enemy, left);
    const same =
      e.kind === 'strike'
        ? beats.find((h) => h.kind === 'strike' && h.enemy === e.enemy)
        : undefined;
    if (same) {
      same.lost += e.lost;
      same.blocked += e.blocked;
      same.lethal = left === 0;
      continue;
    }
    const combo = prev && incoming && prev.kind === e.kind && e.enemy === prev.enemy;
    const index = combo ? prev.index + 1 : 0;
    const at = prev
      ? prev.at + (combo ? 0.135 : e.kind === 'ongoing' ? 0.2 : e.kind === 'strike' ? 0.055 : 0.325)
      : e.kind === 'brace'
        ? 0.15
        : incoming
          ? 0.245
          : spell
            ? spell.at
            : charged
              ? 0.275
              : 0.185;
    beats.push({ ...e, index, count: index + 1, at, lethal: left === 0 && hp > 0, power: 0 });
    if (combo) for (let i = 1; i <= index; i++) beats[beats.length - i - 1]!.count = index + 1;
  }
  for (const beat of beats) {
    const big = charged || spell?.style === 'blade' || beat.kind === 'break' || beat.lethal;
    beat.power = Math.min(
      1.35,
      (big ? 1 : 0.56) + Math.min(0.5, beat.lost / 50) + (spell?.upgraded ? 0.08 : 0),
    );
    if (!beat.lost) beat.power *= 0.67;
    if (beat.kind === 'ongoing' || beat.kind === 'brace') beat.power = 0.32;
    if (reduced) beat.at *= 0.48;
  }
  return beats;
}

function bossHit(clip: Clip, beat: Beat) {
  return clip.run.battle!.enemies.some((e) => e.uid === beat.enemy && e.tier === 'boss');
}

function contactSound(clip: Clip, beat: Beat) {
  if (clip.fusion && beat.kind === 'strike' && clip.team) {
    if (beat === clip.beats.find((h) => h.kind === 'strike'))
      sound.playFusionImpact(
        clip.team.active,
        clip.fusion,
        clip.beats.some((h) => h.kind === 'strike' && bossHit(clip, h)),
      );
    return;
  }
  if (beat.kind === 'brace') sound.playCard();
  else if (beat.kind === 'break') sound.playShieldBreak();
  else
    sound.playImpact(
      beat.power,
      !beat.lost && !!beat.blocked,
      beat.kind === 'ongoing',
      clip.unit,
      clip.spell?.style,
    );
}

// The engine has already applied the old card. If a new action wins the
// screen before contact, settle its sound now. Only short, target-local
// traces survive, never replay a hand or count damage in the new beats.
function finishContacts(previous: Clip, land: (clip: Clip, beat: Beat) => void): Contact[] {
  const traces = previous.carry.slice();
  const owner = previous.team?.active;
  const enemies = previous.run.battle!.enemies.filter((e) => e.hp > 0);
  for (const beat of previous.beats) {
    const age = previous.age - beat.at;
    if (beat.kind === 'brace' || age >= CARRY_LIFE) continue;
    if (age < 0) land(previous, beat);
    const i = enemies.findIndex((e) => e.uid === beat.enemy);
    traces.push({
      kind: beat.kind,
      enemy: beat.enemy,
      unit: previous.unit,
      fusion: beat.kind === 'strike' ? previous.fusion : undefined,
      owner,
      style: previous.spell?.style,
      palette: previous.spell?.palette,
      age: Math.max(0, age),
      lost: beat.lost,
      blocked: beat.blocked,
      x: enemies.length === 2 && i >= 0 ? 215 + i * 142 : 324,
    });
  }
  return traces.slice(-4);
}

export class VfxManager {
  private observing?: Watch;
  // All seats in the same battle share this exact enemy array. UIDs can
  // repeat in another room or a new fight, so never use them as scene IDs.
  private scene?: EnemyInstance[];
  clip?: Clip;
  bossImpact?: BossImpact;
  private land(clip: Clip, beat: Beat) {
    contactSound(clip, beat);
    if (
      clip.fusion &&
      clip.team &&
      !clip.reduced &&
      beat.kind === 'strike' &&
      (beat.lost > 0 || beat.blocked > 0) &&
      bossHit(clip, beat)
    )
      this.bossImpact = { age: 0, seat: clip.team.active, multiplier: clip.fusion };
  }
  get finishing() {
    return !!this.clip?.finishing;
  }

  // The live battle may disappear before the last hit is drawn (co-op rewards).
  // Retain only the visible pre-action values, never rewind the actual game.
  watch(r: RunState, t?: TeamSession) {
    this.unwatch();
    const b = r.battle;
    if (!b) return;
    const snapshot: BattleState = {
      ...b,
      hand: b.hand.slice(),
      playerStatuses: { ...b.playerStatuses },
      enemies: b.enemies.map((e) => ({
        ...e,
        statuses: { ...e.statuses },
        topicShield: e.topicShield && { ...e.topicShield },
      })),
    };
    const run = { ...r, battle: snapshot };
    const team = t ? { ...t } : undefined;
    if (team) {
      team.players = [...team.players];
      team.players[team.active] = run;
      // The fourth cast spends the last core before its first frame. Retain
      // the four lights visible at launch, even across a quiz explanation.
      if (team.fusion?.phase === 'active')
        team.fusion = { ...team.fusion, used: team.fusion.used.slice() };
    }
    this.observing = {
      run,
      live: r,
      team,
      liveFusion: t?.fusion,
      battle: b,
      events: beginImpacts(b),
    };
  }
  // A teammate may add guard or finish the fight while an answer is still
  // open. Seal this cast's deltas without discarding its pre-action scene.
  freeze() {
    const w = this.observing;
    if (!w) return;
    endImpacts(w.battle);
    const battle = { ...w.battle, hand: w.battle.hand.slice() };
    w.live = { ...w.live, battle: w.live.battle === w.battle ? battle : null };
    w.battle = battle;
  }
  unwatch() {
    if (this.observing) endImpacts(this.observing.battle);
    this.observing = undefined;
  }
  play(action: Action) {
    const w = this.observing;
    const previous = this.clip;
    this.unwatch();
    this.clip = undefined;
    const sameScene =
      w && previous && this.scene === w.battle.enemies && previous.team?.save === w.team?.save;
    this.scene = undefined;
    if (!w) return;
    const carry = sameScene ? finishContacts(previous, (clip, beat) => this.land(clip, beat)) : [];
    const b = w.run.battle!;
    const incoming = action.type === 'pass';
    const charged = action.type === 'answer' && action.correct;
    const uid =
      action.type === 'play'
        ? action.uid
        : action.type === 'answer' && b.pendingQuiz?.purpose === 'charge_card'
          ? b.pendingQuiz.cardUid
          : undefined;
    const card = b.hand.find((c) => c.uid === uid);
    let spell = card && spellProfile(card.defId, charged, card.upgraded);
    const selected = action.type === 'play' ? action.target : b.pendingQuiz?.targetEnemyUid;
    const target = (
      b.enemies.find((e) => e.hp > 0 && e.uid === selected) ?? b.enemies.find((e) => e.hp > 0)
    )?.uid;
    const def = b.enemies.find((e) => e.uid === w.events[0]?.enemy)?.defId ?? '';
    const unit = spell?.unit ?? (def.startsWith('u4_') ? 1 : def.startsWith('u5_') ? 2 : 0);
    const guard = incoming ? 0 : Math.max(0, w.battle.playerBuffer - b.playerBuffer);
    const f = w.team?.fusion;
    const fusion =
      w.team &&
      f?.phase === 'active' &&
      f.multiplier !== 1 &&
      !f.used[w.team.active] &&
      w.liveFusion?.used[w.team.active] &&
      w.events.some((h) => h.kind === 'strike')
        ? f.multiplier
        : undefined;
    const reduced = reducedMotion();
    const beats = arrange(w, charged, reduced, spell);
    if (fusion && w.team && !reduced) {
      const contact = beats.find((b) => b.kind === 'strike')!;
      const at = FUSION_CONTACT[w.team.active];
      const delta = at - contact.at;
      // Retain every individual hit and its order. A blade card's usual
      // local pose hold is replaced by the common weapon impact stop.
      for (const beat of beats) beat.at = Math.max(0.01, beat.at + delta);
      if (spell) spell = { ...spell, at, hold: 0 };
    }
    const last = beats[beats.length - 1];
    const quiet = !last && !guard && (incoming || b.pendingQuiz?.purpose === 'topic_shield');
    if (quiet && !carry.length) return;
    const drawn = card
      ? w.battle.hand.filter((c) => c.uid === card.uid || !b.hand.some((old) => old.uid === c.uid))
          .length
      : 0;
    const finishing =
      w.battle.defeat ||
      w.battle.victory ||
      beats.some((h) => h.lethal && h.kind === 'retaliation');
    // The knockout uses the old scene even after a room switches to rewards.
    // Keep the old target HP but never resurrect a played card under its ashes.
    if (card && finishing) {
      b.hand =
        w.live.battle === w.battle ? w.battle.hand.slice() : b.hand.filter((c) => c.uid !== uid);
      b.energy = w.battle.energy;
    }
    this.scene = w.battle.enemies;
    this.clip = {
      run: w.run,
      team: w.team,
      fusion,
      age: 0,
      charged,
      guard,
      beats,
      carry,
      spell,
      target,
      healed: spell ? Math.max(0, w.live.hp - w.run.hp) : 0,
      drawn,
      finishing,
      unit,
      incoming,
      reduced,
      aid: action.type === 'aid',
      life: quiet
        ? CARRY_LIFE
        : (last?.at ?? (reduced ? 0 : (spell?.at ?? 0))) +
          (reduced ? 0.32 : (finishing ? 0.52 : 0.47) + (spell?.hold ?? 0)),
    };
    if (!last && !quiet) sound.playCard(spell?.style);
  }
  update(dt: number) {
    if (this.bossImpact) {
      this.bossImpact.age += dt;
      if (this.bossImpact.age >= IMPACT_LIFE) this.bossImpact = undefined;
    }
    const clip = this.clip;
    if (!clip) return;
    const start = clip.age;
    const stopped = Math.min(clip.stop ?? 0, dt);
    if (stopped) clip.stop = clip.stop! - stopped;
    clip.age += dt - stopped;
    if (clip.fusion && !clip.reduced) {
      const at = clip.beats.find((h) => h.kind === 'strike')!.at;
      if (start < at && clip.age >= at) {
        // Account for the fractional frame that has already elapsed since
        // contact. A long background frame must not replay an entire stop.
        const hold = clip.fusion === 12 ? 0.096 : 0.075;
        const over = clip.age - at;
        clip.stop = Math.max(0, hold - over);
        clip.age = at + Math.max(0, over - hold);
      }
    }
    for (let i = clip.carry.length - 1; i >= 0; i--) {
      const trace = clip.carry[i]!;
      trace.age += dt;
      if (trace.age >= CARRY_LIFE) clip.carry.splice(i, 1);
    }
    for (const beat of clip.beats) {
      const lead = beat.at - (clip.spell?.lead ?? 0.097);
      if (
        !clip.reduced &&
        beat.index === 0 &&
        (!clip.spell || beat === clip.beats[0]) &&
        beat.kind !== 'ongoing' &&
        beat.kind !== 'brace' &&
        start < lead &&
        clip.age >= lead &&
        clip.age < beat.at
      )
        sound.playSwing(clip.charged, clip.spell?.style);
      if (start >= beat.at || clip.age < beat.at) continue;
      this.land(clip, beat);
    }
    if (clip.age >= clip.life) {
      this.clip = undefined;
      this.scene = undefined;
    }
  }
  heroHp(actual: number) {
    const clip = this.clip;
    if (!clip?.incoming) return actual;
    return Math.max(
      0,
      clip.run.hp -
        clip.beats.reduce(
          (n, h) => n + (h.at <= clip.age && h.kind === 'retaliation' ? h.lost : 0),
          0,
        ),
    );
  }
  buffer(actual: number) {
    const clip = this.clip;
    if (!clip) return actual;
    if (!clip.incoming) return clip.age < 0.08 ? clip.run.battle!.playerBuffer : actual;
    if (clip.age > (clip.beats[clip.beats.length - 1]?.at ?? 0) + 0.24) return actual;
    return Math.max(
      0,
      clip.run.battle!.playerBuffer -
        clip.beats.reduce(
          (n, h) => n + (h.at <= clip.age && h.kind === 'retaliation' ? h.blocked : 0),
          0,
        ),
    );
  }
  enemies(live: EnemyInstance[]) {
    const clip = this.clip;
    if (!clip?.beats.length) return live;
    return clip.run
      .battle!.enemies.filter((e) => e.hp > 0)
      .map((old) => {
        const hits = clip.beats.filter((h) => h.enemy === old.uid);
        const actual = live.find((e) => e.uid === old.uid);
        if (actual && !clip.finishing && clip.age > (hits[hits.length - 1]?.at ?? 0) + 0.16)
          return actual;
        const e = { ...old };
        for (const h of hits)
          if (h.at <= clip.age && h.kind !== 'retaliation') {
            e.hp = Math.max(0, e.hp - h.lost);
            e.buffer = Math.max(0, e.buffer - h.blocked);
            if (h.kind === 'break' && e.topicShield)
              e.topicShield = { ...e.topicShield, shattered: true };
          }
        return e;
      });
  }
  clearAll() {
    this.bossImpact = undefined;
    this.unwatch();
    this.clip = undefined;
    this.scene = undefined;
  }
}
