import { BASE_UNIT_CATALOGS as catalogs } from '../../src/core/catalog.js';
import { withRunRng } from '../../src/core/run-engine.js';
import {
  getCardDef,
  getCardStats,
  playCard,
  canChargeCard,
  resolveBattleQuiz,
} from '../../src/core/battle-engine.js';
import { Paint, preloadArt, kind } from '../../src/ui/paint.js';
import { drawDuel } from '../../src/ui/duel.js';
import { VfxManager } from '../../src/ui/vfx.js';
import { spellProfile } from '../../src/ui/spell-profile.js';
import { drawHandFace, handCardRect } from '../../src/ui/arena.js';
import { CardFlames } from '../../src/ui/card-flames.js';
import { shortCardText, shortBonusText } from '../../src/ui/card-text.js';
import { sound } from '../../src/platform/sound.js';
import type { RunState, CardDef, PhysicsBaseUnitId } from '../../src/core/types.js';
declare const __START__: Record<PhysicsBaseUnitId, RunState>;
declare const __BOSSES__: Record<
  PhysicsBaseUnitId,
  NonNullable<RunState['battle']>['enemies'][number]
>;
const bosses = __BOSSES__;
const states = __START__;
const get = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
  document.getElementById(id) as T;
const canvas = get<HTMLCanvasElement>('stage'),
  ctx = canvas.getContext('2d', { alpha: false })!;
const fx = new VfxManager(),
  flames = new CardFlames(),
  list = get<HTMLDivElement>('rows');
const field = get<HTMLInputElement>('find'),
  unit = get<HTMLSelectElement>('unit'),
  style = get<HTMLSelectElement>('style');
const names = {
  arc: '电弧',
  impact: '冲击',
  blade: '拔刃',
  nova: '脉冲',
  shield: '护盾',
  charge: '蓄能',
  draw: '抽牌',
  field: '力场',
};
const icons = {
  arc: 'M14 2L4 14h7l-1 8L20 9h-7z',
  impact: 'M3 6l6 6-6 6M10 6l6 6-6 6M18 8l4 4-4 4',
  blade: 'M7 14L17 4l5-2-2 5-10 10M4 12l8 8M3 21l5-5',
  nova: 'M12 1l2.5 8L22 12l-7.5 2.5L12 23l-2.5-8.5L2 12l7.5-3z',
  shield: 'M12 2l8 3v7q-1 6-8 10-7-4-8-10V5zM8 12l3 3 5-6',
  charge: 'M10 3h4M7 6h10v15H7zM12 10v7m-3-3h6',
  draw: 'M10 5h10v15H10zM6 17L3 5l5-2M13 10h4m-4 4h3',
  field:
    'M12 2v4m0 12v4M2 12h4m12 0h4M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
};
for (const [k, label] of Object.entries(names)) style.add(new Option(label, k));
style.add(new Option('消耗牌', 'burn'));
const featured = [
  'u4_card_cap_discharge',
  'card_impulse_strike',
  'mx_trim',
  'card_elastic_limit_break',
  'card_freebody_guard',
  'mx_brake',
  'card_momentum_conservation',
  'card_work_energy_loop',
];
const cards = (Object.keys(catalogs) as PhysicsBaseUnitId[]).flatMap((unit) =>
  catalogs[unit].cards.map((def: CardDef) => ({ unit, def })),
);
const order = (id: string) => (featured.includes(id) ? featured.indexOf(id) : 999);
cards.sort((a, b) => order(a.def.id) - order(b.def.id));
type Entry = (typeof cards)[number];
const quick = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-card]'));
const pressed = (el: HTMLElement, on: boolean) => el.setAttribute('aria-pressed', String(on));
let filtered = cards,
  chosen = cards[0]!,
  up = false,
  charged = false,
  rate = 1,
  frame = 0,
  last = 0,
  age = 0,
  ready = false;
let scene: RunState,
  visible: RunState,
  rest: RunState,
  raf = 0,
  fade = 0,
  animTime = 0;
const prof = (item: Entry) => spellProfile(item.def.id, charged, up);
const burn = (item: Entry) =>
  item.def.exhaustOnPlay ||
  item.def.category === 'power' ||
  getCardStats(item.def, up).baseEffects.some((e) => e.type === 'purge');
const template = () => JSON.parse(JSON.stringify(states[chosen.unit])) as RunState;

function make() {
  const r = template(),
    b = r.battle!,
    first = b.hand[0]!;
  first.defId = chosen.def.id;
  first.upgraded = up;
  const inDeck = r.deck.find((c) => c.uid === first.uid);
  if (inDeck) Object.assign(inDeck, first);
  b.energy = 5;
  r.hp -= 15;
  b.playerStatuses.momentum = 2;
  if (chosen.unit === 'U4') b.playerStatuses.voltage = 3;
  if (chosen.unit === 'U5') {
    b.enemies[0]!.statuses.decay = 0;
    const twin = JSON.parse(JSON.stringify(b.enemies[0]));
    twin.uid = 'E2_' + twin.defId;
    b.enemies.push(twin);
  }
  // A single-target cast faces a chapter boss on a cleared shield. Keep two
  // opponents for group attacks so both hits can be seen.
  const stats = getCardStats(chosen.def, up);
  if (
    ![...stats.baseEffects, ...(charged ? stats.chargeBonusEffects || [] : [])].some(
      (e) => e.type === 'damage_all',
    )
  ) {
    const boss = JSON.parse(JSON.stringify(bosses[chosen.unit]));
    if (boss.topicShield) {
      boss.topicShield.chargesRemaining = 0;
      boss.topicShield.shattered = true;
    }
    b.enemies = [boss];
  }
  for (const e of b.enemies) e.hp = e.maxHp = 500;
  b.litCardUids = (b.litCardUids ?? []).filter((uid) => uid !== first.uid);
  if (charged) b.litCardUids.push(first.uid);
  return r;
}

function paint() {
  if (!scene) return;
  const scale = canvas.width / 430;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#09162c';
  ctx.fillRect(0, 0, 431, 392);
  const p = new Paint(ctx, 742, 0, animTime, []);
  const b = scene.battle!,
    vis = fx.enemies(b.enemies),
    reg = prof(chosen).unit;
  drawDuel(p, fx.clip, [chosen.unit], null, vis, fx.buffer(b.playerBuffer), reg, 0, 237);
  ctx.save();
  ctx.translate(0, 263 - handCardRect(p, 0).y);
  const live = visible.battle!,
    cat = catalogs[chosen.unit];
  for (const [i, card] of live.hand.slice(0, 5).entries()) {
    const sel = visible === rest && i === 0;
    const def = getCardDef(cat, card.defId);
    drawHandFace(
      p,
      handCardRect(p, i, sel),
      def,
      card.upgraded,
      sel,
      canChargeCard(live, card, def),
      getCardStats(def, card.upgraded).cost <= live.energy,
    );
  }
  if (flames.active) flames.draw(p);
  ctx.restore();
}
function layout() {
  const scale = Math.max(1, Math.min(2.5, ((canvas.clientWidth || 430) / 430) * devicePixelRatio));
  const w = Math.round(430 * scale),
    h = Math.round(391 * scale);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  paint();
}
function end() {
  cancelAnimationFrame(raf);
  raf = 0;
  age = 0;
  fx.clearAll();
  flames.clearAll();
  canvas.dataset.playing = 'no';
}
function still() {
  end();
  rest = make();
  scene = rest;
  visible = rest;
  animTime = 0.2;
  paint();
}
function draw(now: number) {
  raf = 0;
  const dt = Math.min(0.052, Math.max(0, (now - last) / 1000)) * rate;
  last = now;
  age += dt;
  animTime += dt;
  fx.update(dt);
  flames.update(dt);
  paint();
  if (age < fade || fx.clip || flames.active) raf = requestAnimationFrame(draw);
  else {
    canvas.dataset.playing = 'no';
    scene = visible = rest;
    animTime = 0.2;
    paint();
  }
}
function fire() {
  if (!ready) return;
  end();
  if (innerWidth <= 800 && window.scrollY > 14) window.scrollTo({ top: 0, behavior: 'instant' });
  sound.playTap();
  rest = make();
  scene = make();
  visible = scene;
  const r = scene,
    b = r.battle!,
    card = b.hand[0]!,
    uid = card.uid,
    enemy = b.enemies[0]!.uid,
    cat = catalogs[chosen.unit];
  if (!charged) {
    fx.watch(r);
    flames.watch(r, 0, uid);
  }
  const action = withRunRng(r, (rng) => playCard(r, uid, charged, enemy, cat, rng));
  if (action.error) throw Error(action.error);
  if (action.startedQuiz) {
    const question = b.pendingQuiz!.question;
    fx.watch(r);
    flames.watch(r, 0, uid);
    const answer =
      question.kind === 'mcq'
        ? { kind: question.kind, selectedIndex: question.correctIndex }
        : {
            kind: question.kind,
            numericInput: question.numericAnswer,
            selectedUnit: question.correctUnit,
          };
    const verdict = withRunRng(r, (rng) => resolveBattleQuiz(r, answer, cat, rng));
    if (!verdict.correct) throw Error('预设蓄力没有结算');
    fx.play({ type: 'answer', correct: true });
  } else fx.play({ type: 'play', uid, target: enemy });
  const count = flames.play(uid);
  if (count > 0) sound.playBurn();
  const spell = fx.clip?.spell;
  if (!spell || spell.defId !== chosen.def.id || !!spell.charged !== charged)
    throw Error('卡牌动画缺失');
  canvas.dataset.effect = spell.style;
  canvas.dataset.exhaust = String(count);
  canvas.dataset.cast = spell.defId;
  canvas.dataset.playing = 'yes';
  canvas.dataset.seq = String(++frame);
  fade = Math.max(0.84, (fx.clip?.life || 0.5) + 0.18);
  last = performance.now();
  age = 0;
  animTime = 0.2;
  paint();
  raf = requestAnimationFrame(draw);
}
function describe() {
  const f = chosen.def,
    style = prof(chosen),
    s = getCardStats(f, up);
  get('name').textContent = f.name + (up ? ' +' : '');
  get('meta').textContent = chosen.unit + '　' + kind[f.category] + ' · ' + names[style.style];
  get('meta').style.setProperty('--tone', style.palette[1]);
  const detail = shortCardText(f, s, 3, chosen.unit === 'U4' ? 3 : undefined);
  const bonus = charged && shortBonusText(s);
  get('stats').textContent = '牌面　' + detail + (bonus ? '　＋ ' + bonus : '');
  canvas.setAttribute('aria-label', f.name + '，' + names[style.style] + '，点击重播');
  pressed(get('base'), !up);
  pressed(get('upgrade'), up);
  pressed(get('direct'), !charged);
  pressed(get('power'), charged);
  for (const b of quick) pressed(b, b.dataset.card === f.id);
  get('prev').disabled = get('next').disabled = filtered.length < 2;
}
function mark(reveal = true) {
  const target = list.querySelector<HTMLElement>('[aria-pressed=true]');
  if (target) pressed(target, false);
  const now = list.querySelector<HTMLElement>('[data-id="' + chosen.def.id + '"]');
  if (now) {
    pressed(now, true);
    if (reveal) {
      const a = list.getBoundingClientRect(),
        b = now.getBoundingClientRect();
      if (b.top < a.top || b.bottom > a.bottom)
        list.scrollTop += b.top - a.top - (a.height - b.height) / 2;
    }
  }
}
function show(item: Entry, play = true) {
  chosen = item;
  describe();
  mark();
  if (play && ready) fire();
  else still();
}
function renderList(preview = true) {
  const term = field.value.trim().toLowerCase(),
    u = unit.value,
    mode = style.value;
  filtered = cards.filter(
    (x) =>
      (u === '' || x.unit === u) &&
      (!mode || (mode === 'burn' ? burn(x) : prof(x).style === mode)) &&
      (!term ||
        (x.def.name + x.unit + kind[x.def.category] + names[prof(x).style])
          .toLowerCase()
          .includes(term)),
  );
  const frag = document.createDocumentFragment();
  for (const item of filtered) {
    const b = document.createElement('button'),
      sp = prof(item);
    b.className = 'row';
    b.dataset.id = item.def.id;
    b.style.setProperty('--tone', sp.palette[1]);
    b.innerHTML =
      '<span class="sym"><svg viewBox="0 0 24 24"><path d="' +
      icons[sp.style] +
      '"/></svg></span><span class="unit">' +
      item.unit +
      '</span><b></b><span class="info"><small>' +
      names[sp.style] +
      ' · ' +
      getCardStats(item.def, up).cost +
      ' 能</small>' +
      (burn(item) ? '<small>消耗</small>' : '') +
      '</span>';
    b.querySelector('b')!.textContent = item.def.name + (up ? ' +' : '');
    pressed(b, item === chosen);
    frag.appendChild(b);
  }
  list.replaceChildren(frag);
  list.hidden = filtered.length === 0;
  get('empty').hidden = !!filtered.length;
  get('count').textContent = filtered.length + ' / ' + cards.length + ' 张';
  if (preview && filtered.length && !filtered.includes(chosen)) chosen = filtered[0]!;
  describe();
  mark();
  if (preview) still();
}
const reset = () => {
  unit.value = field.value = style.value = '';
  renderList(false);
};
for (const b of quick)
  b.onclick = () => {
    const entry = cards.find((c) => c.def.id === b.dataset.card);
    if (entry) {
      reset();
      show(entry);
    }
  };
list.onclick = (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  const entry = filtered.find((c) => c.def.id === btn?.dataset.id);
  if (entry) show(entry);
};
function next(step: number) {
  if (!filtered.length) return;
  const idx = filtered.indexOf(chosen);
  show(filtered[(Math.max(0, idx) + step + filtered.length) % filtered.length]!);
}
function change(a: boolean, c: boolean) {
  up = a;
  charged = c;
  const scroll = list.scrollTop;
  renderList(false);
  if (!filtered.includes(chosen) && style.value) {
    style.value = '';
    renderList(false);
  }
  list.scrollTop = scroll;
  mark();
  fire();
}
get('base').onclick = () => change(false, charged);
get('upgrade').onclick = () => change(true, charged);
get('direct').onclick = () => change(up, false);
get('power').onclick = () => change(up, true);
get('speed').onclick = () => {
  rate = rate === 1 ? 0.5 : 1;
  get('speed').textContent = rate + '×';
  fire();
};
get('sound').onclick = () => {
  sound.muted = !sound.muted;
  pressed(get('sound'), !sound.muted);
  get('sound').querySelector('span')!.textContent = sound.muted ? '音效关' : '音效开';
};
get('cast').onclick = canvas.onclick = fire;
get('prev').onclick = () => next(-1);
get('next').onclick = () => next(1);
get('clear').onclick = () => {
  reset();
  mark();
};
field.oninput = () => renderList();
style.onchange = unit.onchange = () => renderList();
window.addEventListener('resize', layout);
document.addEventListener('keydown', (e) => {
  if (
    e.defaultPrevented ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.repeat ||
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLSelectElement
  )
    return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    next(e.key === 'ArrowRight' ? 1 : -1);
  }
  if (e.code === 'Space' && e.target === document.body) {
    e.preventDefault();
    fire();
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) still();
});
// Warm only the artwork used by the live duel. Keep the idle frame static.
preloadArt();
layout();
const wanted = location.hash.slice(1);
chosen = cards.find((c) => c.def.id === wanted) || chosen;
renderList();
mark(false);
window.addEventListener('load', () => {
  ready = true;
  get('cast').disabled = false;
  layout();
  paint();
});
