# 星轨物理塔

面向 Edexcel IAL Physics 的中文物理卡牌游戏。U1、U4、U5 可单选或混编，共 7 种组合。选择「A2 联考」直接进入 U4＋U5。

**[打开试玩](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/)　[U4＋U5](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/?unit=U4-U5)　[全部历史版本](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/)　[课堂用法](docs/双人挑战课堂使用.md)**

发给学生时使用上面的试玩首页或 U4＋U5 链接。从 v2.1.2 起，联网打开、切回菜单和开局前会检查正式版。正在进行的对局保持原版本，回首页后再更新。要回看某一版，请从「全部历史版本」单独进入。

## 两种玩法

- 单人爬塔共 15 层。进阶、稀有和升级牌固定带闪电。初始、普通牌每回合随机点亮。闪电牌答对有加成，答错保留基础效果。
- 双人挑战共 5 关。两人轮流领队，独立牌组，共用生命和护盾。可以送盾、补能或把题交给队友。网页版支持扫码、邀请链接或六位码，也保留同屏、手动直连及教师电脑的局域网教室。
- 击败精英立即获得遗物。单人跳过选牌仍保留奖励，双人共享一件，两人分别选牌。
- 研习档适合第一次玩，标准档是默认难度，进阶和 A★ 档增强首领。每日挑战固定使用标准档，同一单元组合使用当天同一初始种子。行动不同会改变后续抽牌和出题。
- 首页或战斗中打开「机制」。选牌后优先显示相关规则，点战斗里的状态可查本局数值。数值为游戏平衡设计，物理含义以题目中的条件和解析为准。

## 版本、进度和使用边界

[原版 v0.1.0](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/v0.1.0/)、[v2.0.0](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/v2.0.0/)、[v2.0.1](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/v2.0.1/)、[v2.1.0](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/v2.1.0/)、[v2.1.1](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/v2.1.1/)、[v2.1.2](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/v2.1.2/)、[v2.2.0](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/v2.2.0/)、[v2.2.1](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/v2.2.1/) 和 [v2.3.0](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/versions/v2.3.0/) 分别保留独立可玩页面。以后根链接更新，历史页面不覆盖。Git 标签同时保存两端的发布快照。

v2.1.0 沿用 v2 单人存档。双人进度首次读取旧记录，之后分版本保存。首次读取各单元时复制可识别的旧错题，沿用兼容的个人偏好，保留原始记录。原版的未完成局可在原设备和浏览器打开原版网址继续。清理本地网站数据会丢失进度。局域网、公开网址和本地文件使用不同的浏览器存储空间。

网页只显示本机战绩。班级码用于本机筛选。微信版在支持开放数据域时可写入单元最高分、进度和正确率，不附带姓名、班级或错题。微信开发包使用 `touristappid`，未提交微信审核。浏览器练习和同局挑战不提供防作弊或跨校成绩管理。

## 教师资料

246 道自编选择题、39 个可变参数计算模板，覆盖 17 个主题。计算题分别核对数值和单位，数值容差为 ±2%。首次改对标记为待复测，后续日期再答对才记为掌握。

- [U1 力学与材料](docs/WPH11-题库审核清单.md)
- [U4 进阶力学、场与粒子](docs/WPH14-题库审核清单.md)
- [U5 热学、核物理、引力、振动与宇宙学](docs/WPH15-题库审核清单.md)
- v2.3.1 在战斗和地图右上角点「存档并返回主页」，从同一台设备、同一浏览器继续。联机离开前会再确认，存档失败时可留在本局。兼容 v2.3.0 存档。
- v2.3.0 加入机器人出拳、怪物扑击、首领专属动作和命中音效。格挡、连击、破盾、持续伤害和击败分别显示。支持系统的减少动态效果设置，沿用 v2.2.1 的规则、联机协议和存档。
- v2.2.1 修复触屏确认后误触新弹窗的问题，保留 v2.2.0 的联机协议和存档。
- v2.2.0 增加[扫码和六位码联机](docs/双人挑战课堂使用.md)、断线续邀和精英遗物。沿用单人进度，首次读取旧双人存档按原规则回放，后续进度另存。
- v2.1.2 学生网页入口自动检查正式版，支持旧标签页和原部署包。规则及存档格式沿用 v2.1.1。
- v2.1.1 精简答题、接力和错题本界面，保留 v2.1.0 的规则和存档。
- [v2.1.0 闪电牌、机制说明与验收数据](docs/闪电牌-v2.1.0.md)
- [v2.0.1 蓄力答题与验收数据](docs/蓄力答题-v2.0.1.md)
- [v2.0.0 改版记录和验收数据](docs/V2验收.md)

审核清单供教师复核，未签字。适合概念、快算和单位检查。完整实验评价、推导和长答题仍需另行练习。

## 本地开发

使用 Node.js、npm 和 Git。V2 已在 Node.js 26 上构建。下载源码后，在项目根目录执行以下命令。

```sh
npm ci
npm run build
npm run typecheck
npm test
npm run dev
```

浏览器打开终端显示的本机地址。也可以直接打开 `dist/物理刷题爬塔-U1U4U5单文件版.html`。微信开发者工具选择小游戏项目，导入 `dist/wxgame`。本地设置与密钥请勿提交。

```sh
npx playwright install chromium webkit
npm run test:browser
WEBKIT=1 npm run test:browser
npm run balance -- 500 standard
npm run duo:balance -- 250
npm run export:questions
```

单独验证战斗动画时，构建后运行 `node scripts/qa/run.mjs combat`。19 个场景各以完整和减少动态效果两种模式回放，按帧检查伤害目标、格挡、生命值和奖励页切换。

浏览器测试自动启动并关闭回环地址的临时服务。指定 `QA_OUTPUT` 可保存截图。课堂用局域网服务需要手动运行 `npm run classroom` 或双击 `启动双人教室.command`。

## 使用免费像素编辑器

在 macOS 安装 [Pixelorama](https://github.com/Orama-Interactive/Pixelorama/releases/tag/v1.2.4) 后，双击 [打开美术工程.command](art/打开美术工程.command)，两个工程会在同一个新窗口中打开。请避免在多个窗口同时修改同一份文件。角色工程含三位机器人、三位首领和空白特效层。卡牌工程含 16 个独立图标和空白特效层。参考线标出每个图块的边界。两个工程均为单帧图集。关节和轮廓坐标由 `src/ui/fighters.ts` 按 320 像素图块定位。修改手臂、靴子或围巾的位置后，请同时检查挥拳和格挡时的衔接。

原始图集在 `art/original`，可编辑工程在 `art`。修改后导出整张 PNG，保留原有网格、顺序与角色透明背景。网页和小游戏构建读取 `src/assets/team.png`（960×640）和 `src/assets/cards.jpg`（640×640）。手动替换对应的压缩图，再执行 `npm run build`。如需从原图重建工程，运行 `node scripts/pack-art.mjs cards /tmp/cards.pxo` 或将 cards 换为 crew。脚本依赖 FFmpeg、sips、zip、unzip，验证每层合成结果并拒绝覆盖已有文件。

## 交给其他人部署网页

[自动更新部署说明](docs/网页自动更新.md) 包含打包、验收和回退步骤。独立站点首次使用自动更新网页包。后续正式发布完成后，学生重新打开、回到首页或开局时自动跟进新版。源码库的开发提交不会触发更新。

## 保留发布记录

源码库保存源码、测试、素材工程和构建产物。试玩库仅包含可运行的 H5 文件、版本索引与校验记录。发布工具使用已登录的 GitHub CLI。

1. 更新 `package.json` 和锁文件的版本号。运行构建、测试、浏览器验收及 `npm run deploy:check`。
2. 将源码和构建产物提交到源码库 main，给同一提交创建附注标签，例如 `v2.0.0`。将 main 与标签一起推送，确认两个远端引用指向同一提交。
3. 在干净的 main 上运行 `npm run deploy`。脚本先检查远端源码标签、已发布版本文件和 SHA-256，再向现有试玩库追加提交及同名标签。遇到重复版本号、旧文件被改动或远端分支冲突时，发布会停止。
4. 在 Pages 构建完成后，读回首页、`versions/`、新版和旧版各自的 HTML 与 JS。对照源码标签核验，并实际打开两个游戏版本。

修复或回退时用新的版本号正常追加提交。保留既有标签、目录和 Git 历史。
