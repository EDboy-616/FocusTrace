# HourInk 品牌与动效

![浅色、深色、图标与十六至二十四像素栅格](identity.png)

## 图形与排版

一小轮太阳从三笔墨线间升起。圆弧取自「日轮」，层叠的曲线来自「潮汐」，斜向的收笔像「手札」上的笔迹。轮廓之间留白，合起来成为可以回看的一天。HourInk 的七个字母均用矢量路径绘制，笔画末端顺着曲线向右上方抬起。大写 I 的横画与小写 l 区分。界面保留「看见时间的去向」。

- 太阳 #FF7041，三笔从上至下为 #12B6AF、#2465F5、#192C63。字标使用 #14203B。暗底用更明亮的反色稿。软件内的中间一笔跟随所选强调色，底部一笔与字标同色。
- 标志网格 100 × 100，字标网格 341 × 66，组合标网格 431 × 100。周围至少留出图形网格宽度的 20%。横版不足 110 px 时优先使用独立图形。24 px 及以下的图标将图形缩放比例从 84% 提高到 94%，保留三笔之间的空隙。
- [浅底组合](lockup-light.svg) · [暗底组合](lockup-dark.svg) · [黑色](lockup-black.svg) · [反白](lockup-white.svg) · [网页图标](favicon.svg) · [Windows ICO](../../desktop/icons/hourink.ico) · [1024 PNG](../assets/hourink.png)。同目录另有独立 mark、word、tray 和 macOS 可用的透明单色 Template 栅格。PNG 为可复用资源，未制作签名 Mac 安装包。

## 动效

![首次前台打开与缩回标题栏](../../docs/images/hourink-intro.gif)

第一次打开新主窗口，淡刻度走过一圈。三笔墨线依次铺开，太阳升起，字母依次出现，约 2.43 秒回到标题栏。单击标识重播。Esc、空格、回车、Tab 或单击开场均可跳过。托盘静默启动不会单独打开主窗口。切页时太阳轻轻上移，换主题重播日升，手动同步完成后按真实结果反馈。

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
