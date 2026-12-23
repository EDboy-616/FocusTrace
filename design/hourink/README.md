# HourInk 品牌与动效

![浅色、深色、图标与十六至二十四像素栅格](identity.png)

## 图形与排版

沙漏的上沿是一道微微起伏的墨面，下半部留出一滴墨。七个字母均由路径绘制。小写 r 的收笔呼应墨滴，大写 I 的腰部略向内收，上下横画与小写 l 区分。界面保留「看见时间的去向」，组合标可以单独使用。

- 墨黑 #102A25 用于字标与暗底，松绿 #006B59 用于浅底标志与应用图标底，薄荷色 #83DFBB 用于暗底标志。应用内沿用各主题的强调色和正文色。
- 标志网格 100 × 100，字标网格 346 × 66，组合标网格 431 × 100。周围至少留出图形网格宽度的 20%。横版不足 110 px 时优先使用独立图形。24 px 及以下的托盘图标放大沙漏，并把墨滴从 28 加宽到 32 个网格单位，便于识别。
- [浅底组合](lockup-light.svg) · [暗底组合](lockup-dark.svg) · [黑色](lockup-black.svg) · [反白](lockup-white.svg) · [网页图标](favicon.svg) · [Windows ICO](../../desktop/icons/hourink.ico) · [1024 PNG](../assets/hourink.png)。同目录另有独立 mark、word、tray 和 macOS 可用的透明单色 Template 栅格。PNG 为可复用资源，未制作签名 Mac 安装包。

## 动效

![首次前台打开与缩回标题栏](../../docs/images/hourink-intro.gif)

第一次打开新主窗口，淡刻度走过一圈。沙漏显现，墨滴从窄口向下展开，字母依次出现，约 2.43 秒回到标题栏。单击标识重播。Esc、空格、回车、Tab 或单击开场均可跳过。托盘静默启动不会单独打开主窗口。切页时沙漏轻轻下沉，换主题重播落墨，手动同步完成后按真实结果反馈。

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
