import { beginImpacts, endImpacts, type Impact } from '../core/impacts.js';
import type { RunState, BattleState, EnemyInstance } from '../core/types.js';
import type { TeamSession } from '../core/team.js';
import { sound } from '../platform/sound.js';

type Action =
  | { type: 'play'; uid: string }
  | { type: 'answer'; correct: boolean }
  | { type: 'pass' | 'aid' };
type Watch = { run: RunState; team?: TeamSession; battle: BattleState; events: Impact[] };
export type Beat = Impact & { at: number; index: number; count: number; lethal: boolean; power: number };
export type Clip = {
  age: number;
  life: number;
  finishing: boolean;
  reduced: boolean;
  run: RunState;
  team?: TeamSession;
  beats: Beat[];
  charged: boolean;
  unit: number;
  guard: number;
  aid: boolean;
  incoming: boolean;
};

function reducedMotion() {
  return (
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

// Card effects can hit the same target several times in one blow. Merge these,
// but keep the number and order of individually mitigated enemy combo hits.
function arrange(w: Watch, charged: boolean, reduced: boolean) {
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
      e.kind === 'strike' ? beats.find((h) => h.kind === 'strike' && h.enemy === e.enemy) : undefined;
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
          : charged
            ? 0.275
            : 0.185;
    beats.push({ ...e, index, count: index + 1, at, lethal: left === 0 && hp > 0, power: 0 });
    if (combo) for (let i = 1; i <= index; i++) beats[beats.length - i - 1]!.count = index + 1;
  }
  for (const beat of beats) {
    const big = charged || beat.kind === 'break' || beat.lethal;
    beat.power = Math.min(1.35, (big ? 1 : 0.56) + Math.min(0.5, beat.lost / 50));
    if (!beat.lost) beat.power *= 0.67;
    if (beat.kind === 'ongoing' || beat.kind === 'brace') beat.power = 0.32;
    if (reduced) beat.at *= 0.48;
  }
  return beats;
}

export class VfxManager {
  private observing?: Watch;
  clip?: Clip;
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
    }
    this.observing = { run, team, battle: b, events: beginImpacts(b) };
  }
  private unwatch() {
    if (this.observing) endImpacts(this.observing.battle);
    this.observing = undefined;
  }
  play(action: Action) {
    const w = this.observing;
    this.unwatch();
    this.clip = undefined;
    if (!w) return;
    const b = w.run.battle!;
    const incoming = action.type === 'pass';
    const charged = action.type === 'answer' && action.correct;
    const uid = action.type === 'play' ? action.uid : b.pendingQuiz?.cardUid;
    const def =
      b.hand.find((c) => c.uid === uid)?.defId ??
      b.enemies.find((e) => e.uid === w.events[0]?.enemy)?.defId ??
      '';
    const unit = def.startsWith('u4_') ? 1 : def.startsWith('u5_') ? 2 : 0;
    const guard = incoming ? 0 : Math.max(0, w.battle.playerBuffer - b.playerBuffer);
    const reduced = reducedMotion();
    const beats = arrange(w, charged, reduced);
    const last = beats[beats.length - 1];
    if (!last && !guard && (incoming || b.pendingQuiz?.purpose === 'topic_shield')) return;
    const finishing =
      w.battle.defeat || w.battle.victory || beats.some((h) => h.lethal && h.kind === 'retaliation');
    this.clip = {
      run: w.run,
      team: w.team,
      age: 0,
      charged,
      guard,
      beats,
      finishing,
      unit,
      incoming,
      reduced,
      aid: action.type === 'aid',
      life: (last?.at ?? 0) + (reduced ? 0.32 : finishing ? 0.52 : 0.47),
    };
    if (!last) sound.playCard();
  }
  update(dt: number) {
    const clip = this.clip;
    if (!clip) return;
    const start = clip.age;
    clip.age += dt;
    for (const beat of clip.beats) {
      const lead = beat.at - (clip.reduced ? 0.03 : 0.097);
      if (
        !clip.reduced &&
        beat.index === 0 &&
        beat.kind !== 'ongoing' &&
        beat.kind !== 'brace' &&
        start < lead &&
        clip.age >= lead &&
        clip.age < beat.at
      )
        sound.playSwing(clip.charged);
      if (start >= beat.at || clip.age < beat.at) continue;
      if (beat.kind === 'brace') sound.playCard();
      else if (beat.kind === 'break') sound.playShieldBreak();
      else
        sound.playImpact(beat.power, !beat.lost && !!beat.blocked, beat.kind === 'ongoing', clip.unit);
    }
    if (clip.age >= clip.life) this.clip = undefined;
  }
  heroHp(actual: number) {
    const clip = this.clip;
    if (!clip?.incoming) return actual;
    return Math.max(
      0,
      clip.run.hp -
        clip.beats.reduce((n, h) => n + (h.at <= clip.age && h.kind === 'retaliation' ? h.lost : 0), 0),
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
    this.unwatch();
    this.clip = undefined;
  }
}
