# 第三方依赖与素材许可证清单 (Third-Party Licenses)

## 1. 发布包与素材记录（`dist/wxgame` 与 `dist/web`）

- 游戏以 TypeScript 编写，使用 Canvas 2D 与 Web Audio。package.json 未引入第三方运行时包。
- v2.2.0 由浏览器原生 WebSocket、WebRTC 与本地二维码编码器实现邀请。网页快速联机使用 PeerJS 的 PeerServer Cloud 公共配对服务和 Google STUN 地址探测。未打包第三方联机 SDK 或二维码脚本。
- 封面、机器人、三位首领、战斗背景和卡牌图标在本次改版中使用图像生成工具制作。原始图集与 Pixelorama 工程存于私有库 art 目录。
- 旧版保留的部分敌人、地图和遗物图块取自 src/assets/cc0-atlas.ts。按该文件原有来源记录，素材为 OpenGameArt 的 Dungeon Crawl 32x32 tiles，许可标注为 CC0 1.0。
- Pixelorama、FFmpeg、pngquant 和 macOS 自带图像工具仅用于素材准备。各工具的程序文件不随游戏分发。

## 2. 开发与测试工具链依赖（`devDependencies` 及其子依赖，共 58 个包，不进入发布包）

| 包名 | 版本 | SPDX 许可证 |
| :--- | :--- | :--- |
| `@esbuild/darwin-arm64` | `0.25.12` | `MIT` |
| `@jridgewell/sourcemap-codec` | `1.6.0` | `MIT` |
| `@rollup/rollup-darwin-arm64` | `4.70.2` | `MIT` |
| `@types/chai` | `5.2.3` | `MIT` |
| `@types/deep-eql` | `4.0.2` | `MIT` |
| `@types/estree` | `1.0.11` | `MIT` |
| `@types/node` | `26.6.12` | `MIT` |
| `@vitest/expect` | `3.2.7` | `MIT` |
| `@vitest/mocker` | `3.2.7` | `MIT` |
| `@vitest/pretty-format` | `3.2.7` | `MIT` |
| `@vitest/runner` | `3.2.7` | `MIT` |
| `@vitest/snapshot` | `3.2.7` | `MIT` |
| `@vitest/spy` | `3.2.7` | `MIT` |
| `@vitest/utils` | `3.2.7` | `MIT` |
| `assertion-error` | `2.0.1` | `MIT` |
| `cac` | `6.7.14` | `MIT` |
| `chai` | `5.3.3` | `MIT` |
| `check-error` | `2.1.3` | `MIT` |
| `debug` | `4.4.3` | `MIT` |
| `deep-eql` | `5.0.2` | `MIT` |
| `es-module-lexer` | `1.7.0` | `MIT` |
| `esbuild` | `0.25.12` | `MIT` |
| `estree-walker` | `3.0.3` | `MIT` |
| `expect-type` | `1.4.0` | `Apache-2.0` |
| `fdir` | `6.5.0` | `MIT` |
| `fsevents` | `2.3.3` | `MIT` |
| `js-tokens` | `9.0.1` | `MIT` |
| `loupe` | `3.2.1` | `MIT` |
| `magic-string` | `0.30.21` | `MIT` |
| `ms` | `2.1.3` | `MIT` |
| `nanoid` | `3.3.20` | `MIT` |
| `pathe` | `2.0.3` | `MIT` |
| `pathval` | `2.0.1` | `MIT` |
| `picocolors` | `1.1.1` | `ISC` |
| `picomatch` | `4.0.7` | `MIT` |
| `playwright` | `1.61.1` | `Apache-2.0` |
| `playwright-core` | `1.61.1` | `Apache-2.0` |
| `postcss` | `8.5.34` | `MIT` |
| `prettier` | `3.6.2` | `MIT` |
| `rollup` | `4.70.2` | `MIT` |
| `siginfo` | `2.0.0` | `ISC` |
| `source-map-js` | `1.3.0` | `BSD-3-Clause` |
| `stackback` | `0.0.2` | `MIT` |
| `std-env` | `3.10.0` | `MIT` |
| `strip-literal` | `3.1.0` | `MIT` |
| `tinybench` | `2.9.0` | `MIT` |
| `tinyexec` | `0.3.2` | `MIT` |
| `tinyglobby` | `0.2.17` | `MIT` |
| `tinypool` | `1.1.1` | `MIT` |
| `tinyrainbow` | `2.0.0` | `MIT` |
| `tinyspy` | `4.0.6` | `MIT` |
| `tsx` | `4.23.15` | `MIT` |
| `typescript` | `5.9.3` | `Apache-2.0` |
| `undici-types` | `8.9.0` | `MIT` |
| `vite` | `7.3.8` | `MIT` |
| `vite-node` | `3.2.4` | `MIT` |
| `vitest` | `3.2.7` | `MIT` |
| `why-is-node-running` | `2.3.0` | `MIT` |
