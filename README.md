<div align="center">

# FocusTrace

**回看今天用电脑的时间，找回某一刻正在做的事。**

Windows 本地时间追踪工具，基于 [ActivityWatch](https://github.com/ActivityWatch/activitywatch) 的前台窗口和空闲记录。

[快速开始](#快速开始) · [用时怎么算](#用时怎么算) · [隐私与存储](#隐私与存储) · [开发文档](#开发文档)

</div>

| 潮汐 · 哪段时间用得最多？ | 手札 · 一天是怎么过的？ |
| :---: | :---: |
| [![潮汐的分时用量曲线和高峰时段明细](docs/images/tide.png)](docs/images/tide.png) | [![手札按上午、下午和晚上分章展示记录](docs/images/journal.png)](docs/images/journal.png) |
| **星轨 · 什么时候用过这个应用？** | **日轮 · 时间都花在哪儿了？** |
| [![星轨用双层钟面对照所选应用和全天记录](docs/images/orbit.png)](docs/images/orbit.png) | [![日轮用色块面积展示应用占比并关联时间线](docs/images/mosaic.png)](docs/images/mosaic.png) |

四张图展示同一天的总览原型，可点击放大。点顶栏的主题名，或打开 **设置 → 界面主题**，即可为四页切换主题。换肤后回到今天的全天总览，示例模式则回到示例日。日期、统计周期和自定义时段恢复默认，数据源、明暗模式、字号等设置保留。

在同一主题内从顶栏切页，仍会沿用当前统计范围。换主题、从顶栏切页或再点一次当前页，都会清空搜索，恢复默认的应用选择、图表位置、缩放和展开状态。在趋势里点「应用详情」，或在记录旁点「回看」，会直接定位到对应的应用或时段。

查看今天的本机记录时，日期旁显示当前时间，页脚的「同步至」表示数据已经确认到的时刻。潮汐默认跟随当前时段，点「查看高峰」可查看用时最多的一格，点空白处或按 Esc 回到现在。如果选定的时段已经结束，游标会落到最后一格有记录的时间。空闲期间时钟照常前进，使用时长不会因此增加。

## 快速开始

### 先用示例体验

[下载源码 ZIP](https://github.com/EDboy-616/FocusTrace/archive/refs/heads/main.zip)，解压后用浏览器打开 `design/today-v4.html`。无需安装 Node.js 或 ActivityWatch。

在 12 月 19 日的总览选「上午」，进入「趋势」查看 13 日至 19 日的七个上午。切到「应用」，选择 Microsoft Edge，19 日上午共有两段，合计 22 分钟。点第一段的「回看」，可以看到 10:24 到 10:40 的原记录，以及之后 20 分钟的空档。浏览器后退可回到原来的筛选和位置。

### 查看自己的记录

Windows 桌面候选版可在 [Releases](https://github.com/EDboy-616/FocusTrace/releases) 下载（`FocusTrace-*-win-x64.zip`，解压后运行 `TimeTrace.exe`，自带托盘与速览，无需另装 Node.js）。也可以继续以本地网页运行：准备好 [Node.js 24](https://nodejs.org/)、[Git](https://git-scm.com/) 和 [ActivityWatch](https://activitywatch.net/)，启动 ActivityWatch 后确认能打开[它的本机页面](http://localhost:5600/)。

在 PowerShell 中运行以下命令。已解压源码的用户可直接在项目目录执行最后两行。

```powershell
git clone https://github.com/EDboy-616/FocusTrace.git
Set-Location FocusTrace
npm install
node src/aw-importer/live.mjs
```

打开 **[FocusTrace 总览](http://localhost:5175/design/today-v4.html)**。默认启动时同步一次，随后每 5 分钟在后台同步。在终端按 `Ctrl+C` 可以停止手动启动的 FocusTrace 服务。ActivityWatch 独立运行。

在 **设置 → 启动与后台** 可以立即同步，或选择每 1、5、15、30 分钟同步。关闭后台同步后，只有可见的本机记录页面会触发自动同步。关闭自动同步后，仍可手动同步。偏好保存在 FocusTrace 自己的本机库，所有浏览器共用。

Windows 用户安装 PowerShell 7 后，还可在这里管理当前用户的 `TimeTrace-live` 登录任务、电池供电和连续运行时长。首次开启自启动会创建任务。停用自启动不结束当前服务。示例模式不读取或修改这些设置。

Windows 用户可在项目目录运行 `pwsh -NoProfile -File .\scripts\make-shortcuts.ps1`，创建或更新「时迹 · 今日」快捷方式。打开快捷方式或访问 [本机首页](http://localhost:5175/) 都会显示本机记录。需要演示时可单独打开 [示例版](http://localhost:5175/design/today-v4.html?demo)。

## 用时怎么算

| 想核对什么 | 在哪里看 |
| --- | --- |
| 今天比昨天多用了多久？ | 点 **用时分析** 看变化。今天只与昨天相同截止时刻之前的记录比较，点日期旁的时长可查看当天明细。 |
| 同一时段在不同日子里用了多久？ | **趋势** 支持以所选日结尾的近 7 天和所选日所在的自然月。时段筛选对每天分别生效，点日期只选中当天。 |
| 某个应用用了多少时间？ | 在 **应用** 搜索程序，查看所选范围的累计用时、占比、出现天数和当天记录。 |
| 只记得时刻或文件名怎么办？ | 在 **回看** 输入应用名、时刻或精确到秒的时间。若只记得标题的一部分，可以手动开启「搜索窗口标题」。 |
| 为什么刚用过的几分钟还没出现？ | 看页底的同步时间。窗口和空闲状态都确认后，最近的记录才会计入。 |
| 为什么有些时间没有对应的应用？ | 展开 **用时分析 → 应用记录完整度**，可以看到实际记录了多久、还能估算多久，以及有多少时间无法确定在用哪个应用。 |
| 跨午夜或换时区怎么办？ | 按浏览器当前时区划分日期，跨日记录分开计算。夏令时回拨时，¹ 和 ² 标明重复出现的钟点。 |

FocusTrace 默认只统计实际记录到的前台用时，扣除已识别的空闲时间。可以在设置里开启 **估算漏记的用时**。如果你一直在用电脑，前后又是同一个应用，FocusTrace 会补算中间不超过 1.5 秒的空白，并在明细中标出。

## 隐私与存储

- FocusTrace 只读 ActivityWatch 的本机 API，不修改它的程序、配置或数据库。FocusTrace 服务只监听 `127.0.0.1:5175`。
- 同步记录保存在本机 `data/events.db`，**可能包含窗口标题**。默认不请求标题。单日明细可以勾选「显示窗口标题」。回看页可主动搜索单日、近 7 天或自然月内已保存的标题，示例数据和估算片段没有标题。
- 关闭标题搜索、改变搜索范围、离开回看或刷新时，页面会清空本次标题搜索词和结果。本机已保存的记录会保留。请勿公开分享数据库。
- 应用图标从本机分批查找并缓存。暂时找不到时先显示文字标识，之后自动重试。

## 开发文档

```powershell
npm test                       # 运行隔离测试
npm run build:icons            # 重新构建 Windows 图标助手
node scripts/check-day.mjs 2026-12-19 18:00 --tz=Asia/Shanghai
```

最后一条命令只读核对指定日期从零点到 18:00 前的记录。请换成有本机数据的日期，并保持两个服务运行。省略时刻可核对完整的一天。

[安装与排障](docs/小白指南.md) · [统计口径与开发路线](docs/技术实现.md) · [Windows 桌面版开发计划](docs/Windows桌面版开发计划.md) · [桌面版说明](desktop/README.md) · [ActivityWatch 集成边界](docs/边界与溯源.md) · [贡献约定](AGENTS.md) · [MIT 许可证](LICENSE)
