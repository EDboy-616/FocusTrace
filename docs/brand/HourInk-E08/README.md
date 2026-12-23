# HourInk · 月下小憩

用户选定 08 月下小憩与 E 细笔手记。这里保存品牌设计定稿。桌面端与官网预览已接入。[Windows 候选包](../../HourInk-v1.0.0.md)已在本地构建，未公开发布。

![黑底组合、应用图标和小尺寸预览](preview.png)

## 使用

- [主视觉](HourInk.svg)使用纯黑 #000000 底、纯白 #FFFFFF 线条和字标，月牙沿用 08 的暖金色 #E3A02C。
- [应用图标](app.svg)与[小尺寸图标](favicon.svg)为纯黑圆角底，四角透明。16、20、24 px 沿用对照页的小尺寸加粗规则。各尺寸 PNG 按 icon-尺寸.png 命名。
- 在黑底上用[白色组合](lockup-dark.svg)，在浅底上用[黑色组合](lockup-light.svg)。两种版本的月牙均为暖金色。单色印刷可用 [mono-light.svg](mono-light.svg) 和 [mono-dark.svg](mono-dark.svg)。

## 导航与对比度

上两行截自独立 Electron 测试窗口。下方用同一份应用内 SVG 和样式演示深色、月牙同色及浅色背景。应用只改变猫和字标的线色，金色月牙在亮度相近的底色上增加细边。

![两种导航外观与三种图形底色](contrast.png)

## 来源

[图形原稿](08-original.svg)来自本次对话中用 SVG 路径绘制的第 08 款，原稿归档于此供溯源。猫的身体、尾巴、闭眼与月牙保持原有轮廓。字标取自 [E 款加留白原稿](../HourInk-E/HourInk-E-padded.svg)，保留全部字母路径、角度与下划线。两份源稿均不依赖字体文件。

[生成脚本](render.mjs)核对两份原稿的 SHA-256。在已安装 desktop 开发依赖的仓库根目录运行 node docs/brand/HourInk-E08/render.mjs，可用 PREVIEW_BROWSER 指定 Chromium。只生成设计文件，不调用应用打包程序。

[此前 E 稿的来源记录](../HourInk-E/README.md)涵盖字标和早期 H 试样。猫与月牙为后续新增图形，未完成图形近似商标检索。本记录不修改项目许可。
