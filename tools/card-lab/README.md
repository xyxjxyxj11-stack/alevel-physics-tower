# 星轨全科塔 · 试牌室

[直接试打 132 张卡](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/cards/v5.1.0/)　[只看烧牌](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/cards/v5.1.0/#mx_trim)　[看核心拔刃](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/cards/v5.1.0/#card_elastic_limit_break)

点选卡名立即演示，点画面重播。左右方向键换牌。搜索框支持牌名、章节和动作。切换「升级」「蓄力成功」或播放速度时，重置到同一局面再出牌。跟随系统的减少动态效果设置。

这是独立的开发验收页。它使用 v5.1.0 的战斗引擎、动作、音效、卡面和烧牌绘制代码，不读写存档，不接入联机、排行榜或正式发布清单。浏览器禁止该页面发起网络数据请求。正式游戏无需加载它。

## 演示条件

- 每张牌从该章节的固定手牌与初始遗物开始，能量为 5，动量为 2，U4 电压为 3。第一张手牌替换为待演示的牌。
- 单体对手使用考点护盾已破的章节首领，群攻保留双目标。目标生命固定为 500，便于观察整个动作。牌面列出基础效果，实际伤害按引擎和遗物结算。
- 「蓄力成功」按预设答对演示。正常游戏仍需实际答题。结束后自动恢复原手牌，便于重复对照。

## 在源码根目录重建

使用项目现有 Node.js、tsx、esbuild、Playwright 和 Chromium。输出指定一个尚未使用的文件名。

```sh
work="$(mktemp -d)"
node --import tsx tools/card-lab/build.cjs "$work/preview.html"
node_modules/.bin/tsc --noEmit --project tools/card-lab/tsconfig.json
QA_OUTPUT="$work/check" node tools/card-lab/check.cjs "$work/preview.html"
```

前五组在 Chromium 中用触控事件测试。全卡遍历使用固定步长，检查两种动效设置下的基础、升级、直接和蓄力组合，共 1,056 次。只测触控界面时可加环境变量 `QUICK=1`。

同一版本的单文件可直接离线打开。发布时仅追加到独立的 `cards/v5.1.0/index.html`，保留游戏根目录、旧版标签和 `versions/` 文件原样。
