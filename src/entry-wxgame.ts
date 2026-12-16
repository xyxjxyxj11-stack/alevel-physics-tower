import { PhysicsTowerGameApp } from './ui/game-app.js';

declare const wx: any;

function bootstrapWeChatMiniGame(): void {
  const canvas = wx.createCanvas() as HTMLCanvasElement;
  const info =
    (typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : null) ?? wx.getSystemInfoSync();

  const winW: number = info.windowWidth || 375;
  const winH: number = info.windowHeight || 812;
  const dpr: number = info.pixelRatio || 2;

  // Polyfill performance.now & requestAnimationFrame if needed in older wx runtime
  if (typeof globalThis.performance === 'undefined') {
    (globalThis as any).performance = { now: () => Date.now() };
  }

  const app = new PhysicsTowerGameApp(canvas);
  app.resize(winW, winH, dpr);

  wx.onTouchStart?.((res: any) => {
    const t = res.touches?.[0] ?? res.changedTouches?.[0];
    if (t) app.handlePointerDown(t.clientX, t.clientY);
  });

  wx.onTouchMove?.((res: any) => {
    const t = res.touches?.[0] ?? res.changedTouches?.[0];
    if (t) app.handlePointerMove(t.clientX, t.clientY);
  });

  wx.onTouchEnd?.((res: any) => {
    const t = res.changedTouches?.[0] ?? res.touches?.[0];
    if (t) app.handlePointerUp(t.clientX, t.clientY);
  });

  wx.onTouchCancel?.(() => app.cancelPointer());
  wx.onHide?.(() => app.setPaused(true));
  wx.onShow?.(() => app.setPaused(false));

  wx.onWindowResize?.((res: any) => {
    const w = res.windowWidth || winW;
    const h = res.windowHeight || winH;
    app.resize(w, h, dpr);
  });

  try {
    wx.showShareMenu?.({
      withShareTicket: true,
      menus: ['shareAppMessage', 'shareTimeline'],
    });
    wx.onShareAppMessage?.(() => ({
      title: '星轨物理塔 · U1 / U4 / U5 单人爬塔与双人接力',
    }));
  } catch {
    // Ignore if share menu unavailable in simulator
  }

  app.start();
}

bootstrapWeChatMiniGame();
