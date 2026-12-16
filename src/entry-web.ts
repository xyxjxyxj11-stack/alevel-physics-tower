import { openClassroom } from './platform/classroom.js';
import { openRoom } from './platform/peer.js';
import { PhysicsTowerGameApp } from './ui/game-app.js';

function bootstrapWeb(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('#game-canvas element missing');
  }

  const app = new PhysicsTowerGameApp(canvas);
  const invite = location.hash.startsWith('#duo=') ? location.hash.slice(5, 10005) : undefined;
  if (invite)
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch {}
  app.enableRooms(
    document.querySelector('meta[name=physics-classroom]') ? openClassroom : openRoom,
    invite,
  );

  const syncSize = () => {
    app.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
  };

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
  });
  const stage = document.getElementById('stage-root');
  stage?.addEventListener('contentvisibilityautostatechange', (ev: Event) => {
    const skipped = (ev as Event & { skipped?: boolean }).skipped;
    if (typeof skipped === 'boolean') {
      app.setPaused(skipped || document.hidden);
    }
  });

  syncSize();
  app.start();
  // Local smoke tests can inspect the canvas state. Keep it off the public site.
  if (['127.0.0.1', 'localhost'].includes(location.hostname) || location.protocol === 'file:') {
    (window as unknown as { __WPH11_APP__?: PhysicsTowerGameApp }).__WPH11_APP__ = app;
  }
}

bootstrapWeb();
