import { VfxManager, reducedMotion, type Clip } from '../../src/ui/vfx.js';
import { battleRays, bossCamera } from '../../src/ui/fusion-camera.js';
import { drawDuel } from '../../src/ui/duel.js';
import { Paint, preloadArt } from '../../src/ui/paint.js';
import { sound } from '../../src/platform/sound.js';
import type { EnemyInstance } from '../../src/core/types.js';

type Replay = {
  role: string;
  weapon: string;
  before: number;
  after: number;
  enemy: EnemyInstance;
  clip: Clip;
};
declare const __REPLAYS__: Record<string, Replay[]>;
const scenes = __REPLAYS__;
const get = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
  document.getElementById(id) as T;
const buttons = (key: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-' + key + ']'));
const canvas = get<HTMLCanvasElement>('stage');
const c = canvas.getContext('2d', { alpha: false })!;
const W = 430,
  H = 268;
const fx = new VfxManager();
const scrub = get<HTMLInputElement>('scrub');
const demo = get('demo');
const cues = ['蓄势', '拖尾', '命中', '余震'];
const summaries = [
  '戟尖上挑，三道斩痕在首领身上交汇。',
  '棍身伸长，砸下时把冲击波推向两侧。',
  '剑锋划弧，身后展开扇形剑阵。',
  '红缨旋起，一枪前刺，枪尖绽开红莲。',
];
const hashes = ['glaive', 'staff', 'sword', 'spear'];
const byHash = () => hashes.indexOf(location.hash.slice(1));
const toggle = (el: HTMLElement, on: boolean) => el.setAttribute('aria-pressed', String(on));
const initial = byHash();
let seat = initial >= 0 ? initial : 3,
  power = 12,
  speed = 1,
  muted = false;
let frame = 0,
  last = 0,
  now = 0,
  queued = false,
  queueNext = 0,
  ready = false;
let replay: Replay,
  at = 0,
  end = 1;
function loadScene() {
  replay = scenes[String(power) + (reducedMotion() ? '-still' : '')]![seat]!;
  at = replay.clip.beats[0]!.at;
  end = replay.clip.life + (replay.clip.reduced ? 0 : power === 12 ? 0.096 : 0.075);
  demo.dataset.power = String(power);
  demo.dataset.seat = String(seat);
  for (const [key, value] of [
    ['seat', seat],
    ['power', power],
    ['speed', speed],
  ] as const)
    for (const el of buttons(key)) toggle(el, Number(el.dataset[key]) === value);
  get('title').textContent = replay.weapon;
  get('skill').textContent = summaries[seat]!;
  get('detail').textContent = '9 × ' + power + ' × 1.5';
  get('strike').textContent = '−' + (replay.before - replay.after);
  get('code').textContent = '0' + (seat + 1) + '  /  ' + replay.role;
  get('current').textContent = power === 12 ? '四人全对' : '一人答错';
  canvas.setAttribute(
    'aria-label',
    replay.role +
      ' · ' +
      replay.weapon +
      '打出' +
      (replay.before - replay.after) +
      '点伤害，点击重播',
  );
  scrub.max = String(Math.round(end * 1000));
  get('rail').style.setProperty('--impact', (at / end) * 100 + '%');
}
function tick() {
  const beat =
    now < at * 0.49
      ? 0
      : now < at
        ? 1
        : now < at + (replay.clip.reduced ? 0.06 : power === 12 ? 0.096 : 0.075)
          ? 2
          : 3;
  for (const [i, el] of buttons('phase').entries()) toggle(el, beat === i);
  scrub.value = String(Math.round(now * 1000));
  get('rail').style.setProperty('--pos', Math.min(100, (now / end) * 100) + '%');
  const stamp = Math.round(now * 1000) + ' ms';
  get('time').textContent = stamp;
  scrub.setAttribute('aria-valuetext', cues[beat] + ' ' + stamp);
}
function render() {
  const scale = canvas.width / W;
  c.setTransform(scale, 0, 0, canvas.height / H, 0, 0);
  c.fillStyle = '#0a1323';
  c.fillRect(0, 0, W, H);
  const hit = fx.bossImpact;
  const pose = hit && bossCamera(hit, 742);
  c.save();
  if (pose)
    c.transform(pose.zoom, 0, 0, pose.zoom, pose.x, pose.y + (742 - H) * 0.5 * (pose.zoom - 1));
  const p = new Paint(c, 742, 0, now + 1, []);
  const team = fx.clip?.team ?? replay.clip.team!;
  const enemies = fx.enemies([replay.enemy]);
  const enemy = enemies[0]!;
  const party = fx.clip
    ? team
    : {
        ...team,
        fusion: {
          ...team.fusion!,
          used: team.players.map((_, i) => i <= seat),
          phase: seat === 3 ? ('spent' as const) : ('active' as const),
        },
      };
  drawDuel(p, fx.clip, ['U1'], party, enemies, 21, 0, 0, H);
  c.restore();
  if (hit && pose) battleRays(c, H, hit, pose.edge);
  const hp = String(enemy.hp);
  if (demo.dataset.hp !== hp) {
    demo.dataset.hp = hp;
    get('hp').textContent = hp;
    get('bar').style.width = (enemy.hp / 790) * 100 + '%';
  }
  tick();
}

function layout() {
  const px = Math.max(1, Math.min(3, (devicePixelRatio * (canvas.clientWidth || 430)) / W));
  const w = Math.round(W * px);
  if (canvas.width !== w) {
    canvas.width = w;
    canvas.height = Math.round(H * px);
  }
  if (ready) render();
}
function halt() {
  cancelAnimationFrame(frame);
  frame = 0;
  clearTimeout(queueNext);
  queueNext = 0;
  queued = false;
  get('all').textContent = '四人连击';
  demo.dataset.playing = 'no';
}
function seek(t: number) {
  halt();
  now = Math.min(end, Math.max(0, t));
  sound.muted = true;
  fx.clearAll();
  const original = replay.clip;
  fx.clip = { ...original, age: 0, stop: 0, carry: [] };
  fx.update(Math.min(now, at));
  if (now > at) fx.update(now - at);
  sound.muted = muted;
  render();
}
function loop(ts: number) {
  const dt = Math.min(0.064, Math.max(0, ts - last) / 1000) * speed;
  last = ts;
  now = Math.min(end, now + dt);
  fx.update(dt);
  render();
  if (fx.clip || fx.bossImpact) {
    frame = requestAnimationFrame(loop);
    return;
  }
  if (queued && seat < 3) {
    queueNext = window.setTimeout(() => {
      seat++;
      loadScene();
      strike(true);
    }, 170);
    return;
  }
  halt();
}
function strike(chain = false) {
  if (!ready) return;
  // Mobile controls may be below the fold. Bring the strike into view before
  // its clock starts, preserving the weapon buttons where they already fit.
  const bounds = canvas.getBoundingClientRect();
  if (bounds.top < -1 || bounds.bottom > innerHeight + 1)
    canvas.scrollIntoView({ block: 'start', behavior: 'instant' });
  seek(0);
  queued = chain;
  if (chain) get('all').textContent = '停止连击';
  demo.dataset.playing = 'yes';
  last = performance.now();
  sound.playTap();
  frame = requestAnimationFrame(loop);
}
function choose(index: number) {
  if (!ready) return;
  seat = (index + 4) % 4;
  loadScene();
  strike();
}
function freeze() {
  seek(at + (replay.clip.reduced ? 0.012 : 0.038));
}
function start() {
  if (ready) return;
  ready = true;
  loadScene();
  layout();
  freeze();
  document.querySelectorAll<HTMLButtonElement>('button').forEach((el) => {
    el.disabled = false;
  });
}
for (const [i, el] of buttons('seat').entries()) el.onclick = () => choose(i);
for (const el of buttons('power'))
  el.onclick = () => {
    power = Number(el.dataset.power);
    loadScene();
    strike();
  };
for (const el of buttons('speed'))
  el.onclick = () => {
    speed = Number(el.dataset.speed);
    for (const button of buttons('speed')) toggle(button, el === button);
    if (!frame) strike();
  };
for (const [i, el] of buttons('phase').entries())
  el.onclick = () => {
    seek(
      [
        at * 0.32,
        at * 0.86,
        at + (replay.clip.reduced ? 0.012 : 0.038),
        Math.min(end - 0.02, at + 0.22),
      ][i]!,
    );
  };
get('replay').onclick = get('cast').onclick = () => strike();
get('sound').onclick = () => {
  sound.muted = muted = !muted;
  toggle(get('sound'), !muted);
  get('sound').textContent = muted ? '音效关' : '音效开';
  if (!muted) sound.playTap();
};
get('all').onclick = () => {
  if (queued) {
    seek(now);
    return;
  }
  seat = 0;
  loadScene();
  strike(true);
};
scrub.oninput = () => {
  if (ready) seek(+scrub.value / 1000);
};
window.addEventListener('keydown', (e) => {
  if (!ready || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target === scrub) return;
  if (/^Digit[1-4]$/.test(e.code)) choose(Number(e.key) - 1);
  else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight')
    choose(seat + (e.code === 'ArrowLeft' ? -1 : 1));
  else if (e.code === 'Space' && e.target === document.body) strike();
  else return;
  e.preventDefault();
});
window.addEventListener('hashchange', () => {
  if (byHash() >= 0) choose(byHash());
});
window.addEventListener('resize', layout);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ready) seek(now);
});
window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => {
  if (ready) {
    loadScene();
    freeze();
  }
});
document.querySelectorAll<HTMLButtonElement>('button').forEach((el) => {
  el.disabled = true;
});
preloadArt();
window.addEventListener('load', start);
