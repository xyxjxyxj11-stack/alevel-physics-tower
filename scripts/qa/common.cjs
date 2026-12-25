const { chromium, webkit } = require('playwright');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const base = process.env.GAME_URL || 'http://127.0.0.1:48622/';
const output = process.env.QA_OUTPUT;
const errs = [];
const read = (p) =>
  p.evaluate(() => {
    const a = window.__WPH11_APP__;
    const t = a.team.view ?? a.team.session,
      r = a.screen === 'team' && t ? t.players[t.active] : a.run;
    return {
      screen: a.screen,
      phase: t?.phase ?? r?.phase,
      stage: t?.stage,
      room: a.team.seat,
      revision: a.team.revision,
      active: t?.active,
      answering: t?.answering,
      turn: r?.battle?.turn,
      health: r?.hp,
      floor: r?.floor,
      ally: t?.players.map((r) => r.hp),
      quiz: a.activeQuiz?.question,
      fb: a.quizFeedback?.title,
      zones: a.hitZones.map((v) => v.label),
      popup: a.popup?.title,
      wait: a.team.waiting,
      disconnect: a.team.disconnected,
    };
  });
const shot = (p, k) =>
  output ? p.screenshot({ path: join(output, k + '.png') }) : Promise.resolve();
const refresh = async (p) => {
  await p.evaluate(
    () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))),
  );
};
async function tap(p, label, timeout = 3000) {
  const pat =
    label instanceof RegExp
      ? label.source
      : '^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$';
  const check = (pat) => {
    const a = window.__WPH11_APP__,
      item = a?.hitZones.find((v) => new RegExp(pat).test(v.label));
    if (!item) return null;
    const r = item.rect;
    return [(r.x + r.w / 2) * a.scale + a.offsetX, (r.y + r.h / 2) * a.scale + a.offsetY];
  };
  try {
    const xy = await (await p.waitForFunction(check, pat, { timeout })).jsonValue();
    await p.touchscreen.tap(...xy);
    await refresh(p);
  } catch (e) {
    console.error('tap failure', String(label), JSON.stringify(await read(p)).slice(0, 660));
    throw e;
  }
}
async function page(browser, w = 390, h = 844, unit = 'U4-U5', url, desktop = false) {
  const p = await browser.newPage({
    viewport: { width: w, height: h },
    deviceScaleFactor: 1,
    isMobile: !desktop,
    hasTouch: true,
  });
  p.on('pageerror', (e) => {
    errs.push(e.message);
    console.error('ERROR', e.stack?.slice(0, 480));
  });
  await p.goto(url || base + '?unit=' + unit, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__WPH11_APP__?.hitZones.length > 0, null, { timeout: 6000 });
  await refresh(p);
  return p;
}
const launch = async () => (process.env.WEBKIT ? webkit : chromium).launch({ headless: true });
module.exports = { assert, launch, refresh, page, tap, shot, read, errs, base, output };
