# FocusTrace 动效原型

用户认可的独立交互稿。v0.5.2 已把品牌、开场与短反馈接入桌面应用（见[桌面说明](../../desktop/README.md) 的「v0.5.2 FocusTrace 品牌接入」一节），本目录保留为可独立复现的设计源与对照稿；预览栏、演示同步和模拟速览仍仅供评审，不进入安装包。项目状态见[交接说明](../../docs/Windows桌面版开发计划.md#新对话从这里接手)。

## 本地复现

在仓库根目录执行以下命令。

```pwsh
node design/focustrace/build.cjs
node design/focustrace/check.cjs
```

构建后直接打开 [FocusTrace.html](../../desktop/dist/focustrace/FocusTrace.html)。输出文件位于已忽略的桌面构建目录，可随时重新生成。交互检查使用 `desktop` 的 Playwright 和本机 Chromium，覆盖开场、四个页面、四套主题、模拟同步与速览、跳过和减少动态效果。只加载示例记录，不需要启动本机服务。

## 设计决策

- 产品名统一为 **FocusTrace**。保留中文界面。品牌理念为 **See where your attention goes.**
- [C2](sign.svg) 是青绿色连笔符号，[D3](word.svg) 是圆角几何字标。两者为概念稿的矢量重绘。主窗口并排显示，窄窗口和速览只用 C2。用户已取消水印。
- [动效](identity.js)、[样式](identity.css)和[界面片段](identity.fragment)由 [构建脚本](build.cjs)与现有示例页面组合。开场可点按或按 Esc 跳过。点击左上角重播。底部预览栏可收起。
- v0.5.2 起正式页面使用 `design/brand.js`、`design/brand.css` 与 `today-v4.html` 中 `brand:*` 注释标记的片段接入同一套开场与短反馈；本目录的 `identity.*` 仍是评审原型。完整开场只在首次前台打开或主动重播时出现，静默启动、后台同步和恢复窗口时保持安静。保留原有四主题、减少动态效果、窗口拖动与多屏高 DPI 行为。
