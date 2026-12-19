const { assert, launch, page, errs, output } = require('./common.cjs');
const { join } = require('node:path');
const { writeFileSync } = require('node:fs');
const fixtures = require('./impact-fixtures.cjs');

// Step the real renderer and battle engine together at 60 Hz. A paused game
// loop keeps the assertion at a precise instant even on slow CI machines.
(async () => {
  const browser = await launch();
  try {
    const scenes = await fixtures();
    for (const reduced of [false, true]) {
      const p = await page(browser, reduced ? 320 : 390, reduced ? 568 : 844);
      await p.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await p.evaluate(() => {
        const app = window.__WPH11_APP__;
        app.setPaused(true);
        window.clock = 2000;
        Object.defineProperty(performance, 'now', { value: () => window.clock });
      });
      for (const [name, scene] of Object.entries(scenes)) {
        const data = await p.evaluate(
          ({ name, scene, reduced, capture }) => {
            const { r, card, opt } = scene,
              a = window.__WPH11_APP__;
            a.clearAction();
            a.run = r;
            a.screen = 'run';
            a.selectedUnit = r.unitId;
            const draw = () => a.render(window.clock / 1000);
            const tap = (pattern, i = 0) => {
              draw();
              const z = a.hitZones.filter((t) => pattern.test(t.label))[i];
              if (!z) throw Error(name + ' missing ' + pattern);
              const { x, y, w, h } = z.rect;
              const u = (x + w / 2) * a.scale + a.offsetX,
                v = (y + h / 2) * a.scale + a.offsetY;
              a.handlePointerDown(u, v);
              a.handlePointerUp(u, v);
              draw();
            };
            const check = (ok, msg) => {
              if (!ok) throw Error(name + ' ' + msg);
            };
            const b = r.battle,
              before = structuredClone(r);
            if (opt.second) tap(/^目标 /, 1);
            if (card === 'pass') tap(/^结束回合/);
            else {
              if (card !== 'shield') tap(/^手牌 /);
              if (opt.charged || card === 'shield') {
                tap(card === 'shield' ? /破盾答题/ : /^答题蓄力$/);
                const q = a.activeQuiz.question;
                a.activeQuiz.onSubmit(
                  q.kind === 'mcq'
                    ? { kind: q.kind, selectedIndex: q.correctIndex }
                    : { kind: q.kind, numericInput: q.numericAnswer, selectedUnit: q.correctUnit },
                );
                check(a.quizFeedback?.result.correct && !a.vfx.clip, 'no impact under the answer');
                window.clock += 350;
                tap(/^继续$/);
              } else tap(/^直接打出/);
            }
            const fx = a.vfx,
              clip = fx.clip;
            check(clip && clip.reduced === reduced, 'did not honor motion preference');
            check(clip.charged === !!(opt.charged || card === 'shield'), 'incorrect charge feedback');
            const hits = clip.beats;
            const initial = before.battle.enemies;
            const heroHits = hits.filter((h) => h.kind === 'retaliation');
            check(heroHits.reduce((n, h) => n + h.lost, 0) === before.hp - r.hp, 'hero loss mismatch');
            check(fx.heroHp(r.hp) === before.hp, 'early hero hit');
            for (const [i, e] of b.enemies.entries()) {
              const change = hits.filter((h) => h.enemy === e.uid && h.kind !== 'retaliation');
              check(
                change.reduce((n, h) => n + h.lost, 0) === initial[i].hp - e.hp,
                'damage target mismatch',
              );
              check(fx.enemies(b.enemies)[i].hp === initial[i].hp, 'early enemy hit');
            }
            if (name === 'second')
              check(hits.length === 1 && hits[0].enemy === initial[1].uid, 'wrong enemy');
            if (name === 'combo' || name === 'classicCombo') {
              check(
                heroHits.length === 4 && heroHits.every((h, i) => h.index === i && h.count === 4),
                'missing combo beat or wrong hit index',
              );
              check(
                heroHits.map((h) => h.blocked).join(',') ===
                  (name === 'classicCombo' ? '5,3,0,0' : '4,3,0,0'),
                'block segmentation',
              );
            }
            if (name === 'burn') check(hits.at(-1).kind === 'ongoing', 'wrong damage over time');
            if (name === 'guard') check(!hits.length && clip.guard === b.playerBuffer, 'guard');
            if (name === 'prepare') check(hits.length === 1 && hits[0].kind === 'brace', 'non-attack');
            if (name === 'break') check(hits[0].kind === 'break', 'shield break');
            if (name === 'dual' || name === 'duoAttack')
              check(new Set(hits.map((h) => h.enemy)).size === 2, 'group attack');
            if (name === 'finish' || name === 'fatal')
              check(clip.finishing && hits.at(-1).lethal, 'missing finisher');
            const save = JSON.stringify(r);
            let contact,
              frame = 0;
            while (fx.clip && frame++ < 110) {
              window.clock += 1000 / 60;
              a.update(1 / 60);
              draw();
              if (!fx.clip) break;
              const arrived = hits.filter((h) => h.at <= clip.age);
              const hp =
                before.hp -
                arrived.filter((h) => h.kind === 'retaliation').reduce((n, h) => n + h.lost, 0);
              check(fx.heroHp(r.hp) === hp, 'health out of sync');
              for (const [i, e] of fx.enemies(b.enemies).entries()) {
                const dealt = arrived.filter((h) => h.kind !== 'retaliation' && h.enemy === e.uid);
                check(
                  e.hp === initial[i].hp - dealt.reduce((n, h) => n + h.lost, 0),
                  'enemy health out of sync',
                );
              }
              if (clip.finishing) {
                check(!a.hitZones.length, 'reward exposed before knockout');
                if (frame === 1) a.handlePointerDown(170, 460);
              } else
                check(
                  a.hitZones.some((z) => z.label === '结束回合'),
                  'nonterminal attack blocked input',
                );
              if (capture && !contact && clip.age >= (hits.at(-1)?.at ?? 0.09) + 0.032) {
                contact = a.canvas.toDataURL().split(',')[1];
              }
            }
            check(!fx.clip, 'animation stalled');
            if (name === 'finish') {
              check(r.phase === 'reward', 'rewards did not open');
              const original = JSON.stringify(r);
              const box = a.hitZones.at(-1).rect;
              a.handlePointerUp(
                (box.x + box.w / 2) * a.scale + a.offsetX,
                (box.y + box.h / 2) * a.scale + a.offsetY,
              );
              check(JSON.stringify(r) === original, 'touch leaked into reward');
            } else if (name === 'fatal') check(r.phase === 'defeat', 'defeat did not open');
            else check(JSON.stringify(r) === save, 'renderer changed serialized state');
            return { contact, frame };
          },
          { name, scene, reduced, capture: !!output && !reduced },
        );
        if (data.contact)
          writeFileSync(join(output, 'impact-' + name + '.png'), Buffer.from(data.contact, 'base64'));
        assert(data.frame < 110);
      }
      console.log(
        'Combat',
        Object.keys(scenes).length,
        'scenes passed',
        reduced ? 'reduced motion' : 'full motion',
      );
      await p.close();
    }
    assert.deepEqual(errs, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.stack?.slice(0, 720));
  process.exitCode = 1;
});
