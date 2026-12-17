import { snapshots } from './release-cache.js';
import type { PhysicsTowerGameApp } from '../ui/game-app.js';
import {
  channel,
  compare,
  compatibleShell,
  deadline,
  latestRelease,
  verifiedBundle,
  type Release,
} from './release-feed.js';

declare const __SHELL_TEMPLATE__: string;

// The first release shipped with the independent site. This fingerprint
// pins the project, even when a browser kept an old copy of the entry page.
const anchor: Release = {
  version: 'v2.0.0',
  sha256: {
    'app.js': 'db7aca045fa4e50b9c716c516c2706f68963d64d6f4f4cf6967989b09827ec86',
    'index.html': 'd52fdee7d80def6e97dbdf55c0c12b4231b2f7c45e970c13a014a99655fb4223',
  },
};

export type WebBuild = {
  version: string;
  create: (canvas: HTMLCanvasElement) => PhysicsTowerGameApp;
};

// The new bundle registers its factory on its own script element. There is
// only one canvas, one set of input listeners and one active animation loop.
type UpdateScript = HTMLScriptElement & { receiveTowerBuild?: (build: WebBuild) => void };
export function registerBuild(build: WebBuild, mount: (initial: WebBuild) => void) {
  const script = document.currentScript as UpdateScript | null;
  if (script?.receiveTowerBuild) script.receiveTowerBuild(build);
  else mount(build);
}

async function receiveBuild(next: Release) {
  if (!(await compatibleShell(next, __SHELL_TEMPLATE__))) throw Error('unsupported shell');
  const bundle = await verifiedBundle(next);
  const { bytes } = bundle;
  const src = URL.createObjectURL(new Blob([bytes], { type: 'application/javascript' }));
  const script: UpdateScript = document.createElement('script');
  try {
    const build = await deadline(
      new Promise<WebBuild>((resolve, reject) => {
        let received: WebBuild | undefined;
        script.receiveTowerBuild = (build) => {
          received = build;
        };
        script.onload = () => {
          if (received?.version === next.version && typeof received.create === 'function')
            resolve(received);
          else reject(Error('incompatible build'));
        };
        script.onerror = () => reject(Error('blocked script'));
        script.src = src;
        document.head.append(script);
      }),
      2400,
    );
    return { ...build, remember: () => snapshots(bundle) };
  } finally {
    script.remove();
    URL.revokeObjectURL(src);
  }
}

export function studentEntry() {
  if (
    !window.isSecureContext ||
    !window.crypto?.subtle ||
    location.protocol === 'file:' ||
    document.querySelector('meta[name=physics-classroom]')
  )
    return null;
  const current = location.origin + location.pathname;
  const panel = document.getElementById('tower-launch');
  if (current === channel || current === channel + 'index.html')
    return { checkOnLoad: true, installed: false };
  if (!panel || /\/versions\/v\d+\.\d+\.\d+(\/|$)/.test(location.pathname)) return null;
  // Installer 1.1 already made an uncached request; 1.0 used minute buckets.
  return {
    installed: true,
    checkOnLoad: !panel.dataset.entry && new URLSearchParams(location.search).get('update') !== 'check',
  };
}

export async function newerGame(current: string) {
  const next = await latestRelease(anchor, current);
  if (compare(next.version, current) <= 0) return null;
  return receiveBuild(next);
}
