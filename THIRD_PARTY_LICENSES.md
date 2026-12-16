# 第三方依赖与素材许可证清单 (Third-Party Licenses)

## 1. 运行时产物依赖（`dist/wxgame` 与 `dist/web`）

- **第三方运行时代码依赖**：**0 个**（`package.json` 的 `dependencies` 为空，打包产物仅含本项目自研 TypeScript 代码）。
- **美术与音频素材**：角色、怪物、遗物、地图节点与卡面插画采用 **OpenGameArt.org《Dungeon Crawl 32x32 tiles》CC0 1.0 Universal（公有领域）** 精选精灵图集（打包为 63 KB PNG 图集），搭配自研 Canvas 2D 实验室草稿本边框、实验示意图与 WebAudio 实时合成音效，零版权风险。
- **GPL / LGPL / AGPL 检查结果**：**0 个传染性许可证**。

## 2. 开发与测试工具链依赖（`devDependencies` 及其子依赖，共 55 个包，不进入发布包）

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
| `postcss` | `8.5.34` | `MIT` |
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
