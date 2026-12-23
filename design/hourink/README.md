# HourInk 品牌与动效

![浅色、深色、图标与十六至二十四像素栅格](identity.png)

## 图形与排版

[月下小憩](../../docs/brand/HourInk-E08/README.md)搭配 [E 款细笔手记](../../docs/brand/HourInk-E/README.md)。猫蜷在金色月牙下，尾巴向内收成一圈。HourInk 的五组手写路径保留倾角与下划线，界面沿用「看见时间的去向」。

- 桌面图标、Windows 托盘和网页小图标固定纯黑圆角底、白线和 #E3A02C 月牙。16、20、24 px 放大主体并加粗轮廓。单色印刷和系统模板另存。
- 软件顶栏和正文共用画布色。猫与字标通过 CSS contrast-color() 在各处的底色上选择黑或白，旧浏览器按明暗模式回退。月牙填色始终保留，接近金色的中高亮度背景上自动增加细边。强制色模式尊重系统设置。
- 官网导航、页脚、下载窗口和示例随系统明暗切换。图形画布 100 × 100，字标 496 × 180，横版组合 648 × 180。窄窗口优先保留猫咪。
- [浅底组合](lockup-light.svg) · [暗底组合](lockup-dark.svg) · [黑色](lockup-black.svg) · [反白](lockup-white.svg) · [网页图标](favicon.svg) · [Windows ICO](../../desktop/icons/hourink.ico) · [1024 PNG](../assets/hourink.png)。同目录另有独立 mark、word、tray 和 macOS 可用的透明单色 Template 栅格。PNG 为可复用资源，未制作签名 Mac 安装包。

## 动效

![首次前台打开与缩回标题栏](../../docs/images/hourink-intro.gif)

第一次打开新主窗口，淡刻度走过一圈。猫咪浮现，月牙升起，逐笔写出 HourInk，约 2.43 秒回到标题栏。单击标识重播。Esc、空格、回车、Tab 或单击开场均可跳过。托盘静默启动不会单独打开主窗口。切页时月牙轻轻上移，换主题时字标依次轻抬，手动同步完成后按真实结果反馈。

- [日轮](../../docs/images/mosaic.png) · [潮汐](../../docs/images/tide.png) · [手札](../../docs/images/journal.png) · [星轨](../../docs/images/orbit.png) · [速览](../../docs/images/quick-view.png)
- 系统或应用选择减少动态效果时保持静态。同步状态始终可读。位置按当前窗口和标题栏重新测量，窄窗口收起字标。

## 复现

矢量源、字标和 ICO 由 [marks.mjs](../../desktop/tools/marks.mjs)生成。安装 desktop 的锁定依赖，准备 Chromium 和带 libx264、AAC 的 FFmpeg。在仓库根目录使用 PowerShell 7。可通过 PREVIEW_BROWSER 与 FFMPEG 指定本机程序路径。官网工作树默认是同级 HourInk-site。

```pwsh
node desktop/tools/marks.mjs ../HourInk-site
node scripts/check-motion.mjs
node desktop/tools/check-dpi.mjs
node desktop/tools/check-brand.mjs --source
Copy-Item desktop/dist/hourink/media/tray-light.png ../HourInk-site/assets/tray.png -Force
Copy-Item desktop/dist/hourink/media/tray-light.png docs/images/quick-view.png -Force
node desktop/tools/check-tray.mjs --source
$env:HOURINK_CAPTURE='1'
node desktop/tools/check-activity.mjs --source
node desktop/tools/hourink-shots.mjs
node desktop/tools/hourink-film.mjs
node desktop/tools/hourink-review.mjs
node desktop/tools/hourink-site.mjs
```

桌面端测试使用独立 QA 档案，官网使用静态示例。生成脚本同步图形、字标与品牌样式。涉及通用画布和设置颜色时，须一并核对官网 demo 下的 day.css 和 runtime.css。视频与预览位于 desktop/dist/hourink/media。本地预览下载入口指向 GitHub 当前正式版。
