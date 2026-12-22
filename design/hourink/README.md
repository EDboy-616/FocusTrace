# HourInk 品牌与动效

![浅色、深色、图标与十六至二十四像素栅格](identity.png)

## 图形与排版

两根略向右倾的小时刻线，用一笔抬起的弧线接成 H。右上墨点停在一点钟附近，取自 Ink 的首字母。字标单独描画，I 保留上下横线。中文文案使用「看见时间的去向」，英文使用 Every hour leaves a mark.。不加中文别名或水印。

- 深墨色 #122F39 用于字标、深色图标底。松绿色 #00796F 用于浅底标志。薄荷色 #71F2C5 用于暗底与图标墨点。应用内随主题继承强调色和正文色。
- 标志网格 100 × 100，组合标网格 431 × 100。周围至少保留一颗墨点直径的空白。横版不足 110 px 时优先使用独立图形。小于 32 px 时笔画从 17 增至 19，点半径增至 11。系统图标不额外套底。
- [浅底组合](lockup-light.svg) · [暗底组合](lockup-dark.svg) · [黑色](lockup-black.svg) · [反白](lockup-white.svg) · [网页图标](favicon.svg) · [Windows ICO](../../desktop/icons/hourink.ico) · [1024 PNG](../assets/hourink.png)。同目录另有独立 mark、word、tray 和 macOS 可用的透明单色 Template 栅格。PNG 为可复用资源，未制作签名 Mac 安装包。

## 动效

![首次前台打开与缩回标题栏](../../docs/images/hourink-intro.gif)

第一次打开新主窗口，淡刻度走过一圈。H 分三笔写入，墨点落下，字母依次出现，约 2.43 秒回到标题栏。单击标识重播。Esc、空格、回车、Tab 或单击开场均可跳过。托盘静默启动不会单独打开主窗口。切页仅让墨点轻跳，换主题重描短笔画，手动同步完成后按真实结果反馈。

- [日轮](../../docs/images/mosaic.png) · [潮汐](../../docs/images/tide.png) · [手札](../../docs/images/journal.png) · [星轨](../../docs/images/orbit.png) · [速览](../../docs/images/quick-view.png)
- 系统或应用选择减少动态效果时保持静态。同步状态始终可读。位置按当前窗口和标题栏重新测量，窄窗口收起字标。

## 复现

矢量源、字标和 ICO 由 [marks.mjs](../../desktop/tools/marks.mjs)生成。安装 desktop 的锁定依赖，准备 Chromium 和带 libx264、AAC 的 FFmpeg。在仓库根目录使用 PowerShell 7。可通过 PREVIEW_BROWSER 与 FFMPEG 指定本机程序路径。官网工作树默认是同级 HourInk-site。

```pwsh
node desktop/tools/marks.mjs
$env:TIMETRACE_STAGE='1'
npm --prefix desktop run pack
npm --prefix desktop run check:tray
Copy-Item desktop/dist/quick-d.png ../HourInk-site/assets/tray.png
node desktop/tools/hourink-shots.mjs
node desktop/tools/hourink-film.mjs
node desktop/tools/hourink-review.mjs
node desktop/tools/hourink-site.mjs
```

官网保留独立示例模式，使用 demo 的静态数据。变更路径后应同步官网内联标识及样式。网站检查需要把本机候选安装包和校验文件放入网站 downloads 目录。同步栏帧由 HOURINK_CAPTURE=1 时的 check:activity 生成。视频与逐秒联系表位于 desktop/dist/hourink/media。
