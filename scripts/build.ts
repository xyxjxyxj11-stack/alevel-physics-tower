import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DIST_WEB = path.join(ROOT, 'dist', 'web');
const DIST_WX = path.join(ROOT, 'dist', 'wxgame');

async function buildAll(): Promise<void> {
  fs.rmSync(path.join(ROOT, 'dist'), { recursive: true, force: true });
  fs.mkdirSync(DIST_WEB, { recursive: true });
  fs.mkdirSync(path.join(DIST_WX, 'openDataContext'), { recursive: true });

  const images: Record<string, string> = {};
  const wxImages: Record<string, string> = {};
  for (const file of ['cover.jpg', 'stages.jpg', 'team.png', 'cards.jpg']) {
    const name = file.split('.')[0]!;
    const src = path.join(ROOT, 'src', 'assets', file);
    images[name] =
      'data:image/' +
      (file.endsWith('png') ? 'png' : 'jpeg') +
      ';base64,' +
      fs.readFileSync(src).toString('base64');
    wxImages[name] = file;
    fs.copyFileSync(src, path.join(DIST_WX, file));
  }
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Invalid release version');
  // 1. Build Web H5 bundle
  const appTag = '<script src="./app.js?v=' + version + '"></script>';
  const indexHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <title>星轨物理塔 · A-Level 物理爬塔 U1 / U4 / U5</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100dvw;
      height: 100dvh;
      overflow: hidden;
      overscroll-behavior: none;
      background: #050d1d;
      touch-action: none;
      -webkit-touch-callout: none;
      -webkit-tap-highlight-color: transparent;
      -webkit-user-select: none;
      user-select: none;
      font-family: "PingFang SC", -apple-system, BlinkMacSystemFont, sans-serif;
    }
    #stage-root {
      width: 100dvw;
      height: 100dvh;
      content-visibility: auto;
      contain-intrinsic-size: auto 430px auto 840px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    #game-canvas {
      display: block;
      width: 100%;
      height: 100%;
      touch-action: none;
    }
  </style>
</head>
<body>
  <main id="stage-root">
    <canvas id="game-canvas" aria-label="A-Level 物理刷题爬塔双人挑战游戏画布"></canvas>
  </main>
  ${appTag}
</body>
</html>
`;
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'entry-web.ts')],
    outfile: path.join(DIST_WEB, 'app.js'),
    define: {
      __VERSION__: JSON.stringify(version),
      __ART__: JSON.stringify(images),
      __SHELL_TEMPLATE__: JSON.stringify(
        indexHtml.replace(appTag, '<script src="./app.js?v=__TOWER_VERSION__"></script>'),
      ),
    },
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    sourcemap: false,
  });

  fs.writeFileSync(path.join(DIST_WEB, 'index.html'), indexHtml, 'utf8');

  // 1b. Also emit a 100% self-contained Single-File HTML (for AirDrop / offline / email / desktop WeChat)
  const inlinedJs = fs.readFileSync(path.join(DIST_WEB, 'app.js'), 'utf8');
  const singleFileHtml = indexHtml
    .replace('星轨物理塔 · A-Level 物理爬塔 U1 / U4 / U5', '星轨全科塔 · A-Level 七科远征')
    .replace(appTag, () => `<script>${inlinedJs}</script>`);
  const singleHtmlPath = path.join(ROOT, 'dist', '星轨全科塔-单文件版.html');
  fs.writeFileSync(singleHtmlPath, singleFileHtml, 'utf8');

  // 2. Build Native WeChat Mini Game bundle (dist/wxgame)
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'entry-wxgame.ts')],
    outfile: path.join(DIST_WX, 'game.js'),
    define: { __VERSION__: JSON.stringify(version), __ART__: JSON.stringify(wxImages) },
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    minify: true,
    sourcemap: false,
  });

  const gameJson = {
    deviceOrientation: 'portrait',
    showStatusBar: false,
    openDataContext: 'openDataContext',
    networkTimeout: {
      request: 5000,
      connectSocket: 5000,
      uploadFile: 5000,
      downloadFile: 5000,
    },
  };
  fs.writeFileSync(
    path.join(DIST_WX, 'game.json'),
    JSON.stringify(gameJson, null, 2) + '\n',
    'utf8',
  );

  // No secret or real AppID committed (§1 compliance: user fills own AppID in WeChat DevTools)
  const projectConfigJson = {
    description: '星轨全科塔 · A-Level 七科 38 单元微信小游戏',
    setting: {
      urlCheck: true,
      es6: false,
      enhance: false,
      minified: true,
      newFeature: true,
    },
    compileType: 'game',
    libVersion: '3.5.0',
    appid: 'touristappid',
    projectname: 'alevel-wph11-physics-tower',
    condition: {},
  };
  fs.writeFileSync(
    path.join(DIST_WX, 'project.config.json'),
    JSON.stringify(projectConfigJson, null, 2) + '\n',
    'utf8',
  );

  // Open Data Context script for WeChat Friend Leaderboard (§2 & §3.5)
  const openDataJs = `// 微信开放数据域（好友排行榜渲染器）
const sharedCanvas = wx.getSharedCanvas();
const ctx = sharedCanvas.getContext('2d');

function drawFriendRank(list, key) {
  if (!ctx) return;
  const w = sharedCanvas.width || 360;
  const h = sharedCanvas.height || 480;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#FAF6EC';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1E293B';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('微信好友星轨爬塔榜', 16, 28);

  list.slice(0, 8).forEach((item, idx) => {
    const y = 60 + idx * 46;
    let score = 0;
    try {
      const kv = (item.KVDataList || []).find((k) => k.key === key);
      if (kv) score = JSON.parse(kv.value).wxgame.score || 0;
    } catch (e) {}
    ctx.fillStyle = '#1E293B';
    ctx.font = '14px sans-serif';
    ctx.fillText('#' + (idx + 1) + '  ' + (item.nickname || '同学'), 16, y);
    ctx.fillStyle = '#1D4ED8';
    ctx.fillText(score + ' 分', w - 90, y);
  });
}

wx.onMessage((data) => {
  if (data && data.key && (data.type === 'SHOW_FRIEND_RANK' || data.type === 'UPDATE_SCORE')) {
    wx.getFriendCloudStorage({
      keyList: [data.key],
      success: (res) => {
        const sorted = (res.data || []).sort((a, b) => {
          const sa = Number((a.KVDataList?.[0]?.value && JSON.parse(a.KVDataList[0].value)?.wxgame?.score) || 0);
          const sb = Number((b.KVDataList?.[0]?.value && JSON.parse(b.KVDataList[0].value)?.wxgame?.score) || 0);
          return sb - sa;
        });
        drawFriendRank(sorted, data.key);
      }
    });
  }
});
`;
  fs.writeFileSync(path.join(DIST_WX, 'openDataContext', 'index.js'), openDataJs, 'utf8');

  const wxSize = getDirSizeBytes(DIST_WX);
  const webSize = getDirSizeBytes(DIST_WEB);
  console.log(`Build succeeded!`);
  console.log(`  - Web H5 bundle (dist/web): ${(webSize / 1024).toFixed(1)} KB`);
  console.log(
    `  - WeChat Mini Game package (dist/wxgame): ${(wxSize / 1024).toFixed(1)} KB (Main package limit: 4096 KB)`,
  );
}

function getDirSizeBytes(dir: string): number {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += getDirSizeBytes(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
