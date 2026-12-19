<div align="center">

# TimeTrace · 时迹

**回看今天用电脑的时间，找回某一刻正在做的事。**

Windows 本地时间追踪工具，基于 [ActivityWatch](https://github.com/ActivityWatch/activitywatch) 的前台窗口和空闲记录。

[快速开始](#快速开始) · [用时怎么算](#用时怎么算) · [隐私与存储](#隐私与存储) · [开发文档](#开发文档)

</div>

| 潮汐 · 哪段时间用得最多？ | 手札 · 一天是怎么过的？ |
| :---: | :---: |
| [![潮汐的分时用量曲线和高峰时段明细](docs/images/tide.png)](docs/images/tide.png) | [![手札按上午、下午和晚上分章展示记录](docs/images/journal.png)](docs/images/journal.png) |
| **星轨 · 什么时候用过这个应用？** | **日轮 · 时间都花在哪儿了？** |
| [![星轨用双层钟面对照所选应用和全天记录](docs/images/orbit.png)](docs/images/orbit.png) | [![日轮用色块面积展示应用占比并关联时间线](docs/images/mosaic.png)](docs/images/mosaic.png) |

四张图来自同一天的示例数据，可点击放大。打开 **设置 → 总览主题** 切换视图，日期、时段和明暗模式都会保留。

## 快速开始

### 先用示例体验

[下载源码 ZIP](https://github.com/EDboy-616/TimeTrace/archive/refs/heads/main.zip)，解压后用浏览器打开 `design/today-v4.html`。无需安装 Node.js 或 ActivityWatch。

试着点开总用时，在明细中输入 `10:30`。你会找到一段从 10:24 到 10:40 的 Microsoft Edge 记录。再切到「星轨」选择 Edge，就能看到它在一天里出现过几次。

### 查看自己的记录

当前版本以本地网页运行，Windows 桌面安装包仍在规划中。准备好 [Node.js 24](https://nodejs.org/)、[Git](https://git-scm.com/) 和 [ActivityWatch](https://activitywatch.net/)，启动 ActivityWatch 后确认能打开[它的本机页面](http://localhost:5600/)。

在 PowerShell 中运行以下命令。已解压源码的用户可直接在项目目录执行最后两行。

```powershell
git clone https://github.com/EDboy-616/TimeTrace.git
Set-Location TimeTrace
npm install
node src/aw-importer/live.mjs
```

打开 **[时迹总览](http://localhost:5175/design/today-v4.html)**。服务启动时同步一次，随后每 5 分钟同步。关闭浏览器不影响同步，在终端按 `Ctrl+C` 可以停止时迹服务。ActivityWatch 独立运行。

## 用时怎么算

| 想核对什么 | 在哪里看 |
| --- | --- |
| 今天比昨天多用了多久？ | 点 **用时分析**。今天只与昨天相同截止时刻之前的记录比较，点击时长可回看明细。 |
| 为什么刚用过的几分钟还没出现？ | 看页底的同步时间。窗口和空闲状态都确认后，最近的记录才会计入。 |
| 为什么有些时间没有对应的应用？ | 展开 **用时分析 → 采样覆盖率**，分别查看实测、可估算和仍未归属的时间。 |
| 跨午夜或换时区怎么办？ | 按浏览器当前时区划分日期，跨日记录分开计算。夏令时回拨时，¹ 和 ² 标明重复出现的钟点。 |

默认只统计扣除已识别空闲时间后的实测记录。可在设置里开启 **计入同应用短间隙估算**。只有间隙两端为同一应用、全程非空闲且不超过 1.5 秒时才会补计，明细会单独标出估算记录。

## 隐私与存储

- 时迹只读 ActivityWatch 的本机 API，不修改它的程序、配置或数据库。时迹服务只监听 `127.0.0.1:5175`。
- 同步记录保存在本机 `data/events.db`，**可能包含窗口标题**。单日总览默认不请求标题，勾选明细中的「显示窗口标题」后才会读取。请勿公开分享数据库。
- 应用图标从本机分批查找并缓存。暂时找不到时先显示文字标识，之后自动重试。

## 开发文档

```powershell
npm test                       # 运行隔离测试
npm run build:icons            # 重新构建 Windows 图标助手
node scripts/check-day.mjs 2026-12-19 18:00 --tz=Asia/Shanghai
```

最后一条命令只读核对指定日期从零点到 18:00 前的记录。请换成有本机数据的日期，并保持两个服务运行。省略时刻可核对完整的一天。

[安装与排障](docs/小白指南.md) · [统计口径与开发路线](docs/技术实现.md) · [ActivityWatch 集成边界](docs/边界与溯源.md) · [贡献约定](AGENTS.md) · [MIT 许可证](LICENSE)
