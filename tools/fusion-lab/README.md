# 星轨全科塔 · 四席专武试演

[星火 · 火尖枪](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/fusion/v5.2.0/#spear)　[先锋 · 三尖两刃戟](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/fusion/v5.2.0/#glaive)　[守望 · 定海金箍棒](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/fusion/v5.2.0/#staff)　[领航 · 如意神剑](https://xyxjxyxj11-stack.github.io/wph11-physics-tower/fusion/v5.2.0/#sword)

点武器看一击，点「四人连击」从先锋依次播到星火。用「半速」放慢动作，进度条可拖动，四个节点能分别定格前摇、武器拖尾、命中和余震。键盘支持数字 1 至 4、左右方向键和空格。动作速度只改变回放，单次音效以原速播放。遵循系统的减少动态效果设置。

## 战局来源

使用 v5.2.0 游戏引擎、正式画面绘制代码和原声音效。`battle.json` 是为回归测试生成的四人局操作记录。物理 U1、A★、种子 FUSION-201。前 743 步打到第 20 层反冲钻机破盾，随后四人依次打出同一张基础伤害为 9 的「矢量点刺」。一次 747 步，另一条记录只改变同步试炼中星火的选项。倍率和每一击伤害由引擎重算。

| 试炼结果 | 每击 | 四次命中后的首领生命 |
| --- | --- | --- |
| 一人答错 | 9 × 6 × 1.5 = 81 | 687 → 606 → 525 → 444 |
| 四人全对 | 9 × 12 × 1.5 = 162 | 606 → 444 → 282 → 120 |

独立网页只包含回放所需的角色、场景和动作片段。它不读写游戏存档，不创建房间，无法带着回放状态进入游戏。页面禁止网络数据请求，两个导航链接均需主动打开。正式游戏不会下载该页面或加载测试战局。[实战触发条件](../../docs/四人合体-v5.2.0.md)

## 复现

在 v5.2.0 源码根目录运行。请使用新的输出文件名，测试需本机已经安装 Playwright 使用的 Chromium。

```sh
node_modules/.bin/tsc -p tools/fusion-lab
node --import tsx tools/fusion-lab/build.cjs /tmp/fusion-5.2.html
node tools/fusion-lab/check.cjs /tmp/fusion-5.2.html /tmp/fusion-5.2-shots
```

构建阶段检查层数、首领、倍率、逐击伤害、第四次攻击后解除合体，并分别生成标准和减动片段。浏览器检查触摸、键盘、半速播放、拖动、四人连续回放和页面隔离。
