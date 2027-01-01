import { invitation, consume } from './platform/room-link.cjs';
import { deadline } from './platform/release-feed.js';
import { openClassroom } from './platform/classroom.js';
import { openQuickRoom } from './platform/online.js';
import {
  newerGame,
  registerBuild,
  studentEntry,
  type WebBuild,
} from './platform/student-updates.js';
import { PhysicsTowerGameApp, type PlayChoice } from './ui/game-app.js';

declare const __VERSION__: string;

function bootstrapWeb(initial: WebBuild): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('#game-canvas element missing');
  }

  const entry = studentEntry();
  let app = initial.create(canvas);
  let version = initial.version;
  let checking: Promise<void> | undefined;
  const info = document.documentElement.dataset;
  const classroom = !!document.querySelector('meta[name=physics-classroom]');
  const invite = classroom
    ? /^#desk=(\d{6})$/.exec(location.hash)?.[1]
    : invitation() || /^#duo=(\d{6}|PT2O[ZR][a-zA-Z0-9_-]{1,10000})$/.exec(location.hash)?.[1];
  if (!classroom) consume();
  if (invite)
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch {}
  const syncSize = () => {
    app.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  };

  const start = () => {
    if (entry) {
      app.beforePlay = (choice) => void enter(choice);
      app.onHome = check;
    }
    syncSize();
    app.start();
    if (document.hidden) app.setPaused(true);
    if (['127.0.0.1', 'localhost'].includes(location.hostname) || location.protocol === 'file:')
      (window as unknown as { __WPH11_APP__?: PhysicsTowerGameApp }).__WPH11_APP__ = app;
    info.towerVersion = version;
  };

  const menu = () => (document.querySelector('dialog[open]') ? null : app.menuState());
  // Coalesce simultaneous page/visibility events and a fast tap into one check.
  // A late response must never replace a fight, a dialog or a connected room.
  function check() {
    if (!entry || !menu()) return;
    if (!checking) {
      info.towerCheck = 'checking';
      checking = newerGame(version)
        .then(async (build) => {
          const state = menu();
          if (build && state) {
            const replacement = build.create(canvas!);
            replacement.restoreMenu(state);
            const previous = app;
            const oldVersion = version;
            previous.setPaused(true);
            app = replacement;
            version = build.version;
            try {
              start();
            } catch (error) {
              replacement.setPaused(true);
              app = previous;
              version = oldVersion;
              syncSize();
              app.setPaused(document.hidden);
              throw error;
            }
            info.gameVersion = version;
            info.gameSource = 'update';
            // Let a slow device finish the transaction before opening the
            // map. Storage may be blocked, so it must never stall the game.
            if (entry.installed) await deadline(build.remember(), 1500).catch(() => {});
          }
          info.towerCheck = build && !state ? 'deferred' : 'current';
        })
        .catch(() => {
          // Timeouts, a corrupt release or a blocked script leave the current game intact.
          info.towerCheck = 'unavailable';
        })
        .finally(() => {
          checking = undefined;
        });
    }
    return checking;
  }

  async function enter(choice: PlayChoice | { invitation: string }) {
    if (app.waitingSince !== null) return;
    app.waitingSince = performance.now();
    await check();
    app.waitingSince = null;
    if (!menu()) return;
    if (typeof choice === 'string') app.play(choice);
    else app.acceptInvitation(choice.invitation);
  }

  // Prevent WeChat built-in browser rubber-band overscroll on touchmove
  canvas.addEventListener(
    'touchmove',
    (e) => {
      e.preventDefault();
    },
    { passive: false },
  );

  window.addEventListener('resize', syncSize);
  canvas.addEventListener('pointerdown', (e) => {
    if (app.waitingSince !== null) return;
    canvas.setPointerCapture?.(e.pointerId);
    app.handlePointerDown(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointermove', (e) => {
    app.handlePointerMove(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointercancel', () => app.cancelPointer());
  canvas.addEventListener('pointerup', (e) => {
    app.handlePointerUp(e.clientX, e.clientY);
  });
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      app.handleWheel(e.deltaY);
    },
    { passive: false },
  );
  window.addEventListener('keydown', (e) => {
    if (!e.repeat && !document.querySelector('dialog[open]')) app.handleKeyDown(e.key);
  });

  // Pause rendering & timers when hidden or skipped off-screen (Modern Web Guidance)
  document.addEventListener('visibilitychange', () => {
    app.setPaused(document.hidden);
    if (!document.hidden) check();
  });
  const stage = document.getElementById('stage-root');
  stage?.addEventListener('contentvisibilityautostatechange', (ev: Event) => {
    const skipped = (ev as Event & { skipped?: boolean }).skipped;
    if (typeof skipped === 'boolean') {
      app.setPaused(skipped || document.hidden);
    }
  });

  start();
  if (entry) {
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) check();
    });
    window.addEventListener('online', check);
  }
  if (invite) void enter({ invitation: invite });
  else if (new URLSearchParams(location.search).get('lab') === 'loop') void enter('practice');
  else if (entry?.checkOnLoad) check();
}

registerBuild(
  {
    version: 'v' + __VERSION__,
    create(canvas) {
      document.title = '星轨全科塔 · A-Level 七科远征';
      canvas.setAttribute('aria-label', 'A-Level 七科卡牌爬塔游戏');
      // The canvas handles taps on pointerup. A later compatibility click
      // can otherwise hit Cancel on the dialog that tap just opened. Install
      // this on the canvas in create() so a live menu upgrade fixes it too.
      canvas.ontouchend = (event) => {
        if (event.cancelable) event.preventDefault();
      };
      const app = new PhysicsTowerGameApp(canvas);
      const desk = !!document.querySelector('meta[name=physics-classroom]');
      app.enableRooms(
        desk ? openClassroom : openQuickRoom,
        desk ? 'local' : location.protocol === 'file:' ? 'manual' : 'online',
      );
      return app;
    },
  },
  bootstrapWeb,
);
