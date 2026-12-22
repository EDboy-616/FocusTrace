<p align="center">
  <a href="https://edboy-616.github.io/FocusTrace/"><img src="docs/images/focustrace.svg" width="100%" alt="FocusTrace · 看见时间的去向"></a>
</p>

<p align="center">
  <strong>Windows 本地时间追踪工具</strong><br>
  每个应用用了多久，几点用过，都能回看。
</p>

<p align="center">
  <a href="https://github.com/EDboy-616/FocusTrace/releases/download/v0.9.5/FocusTrace-Setup-0.9.5-win-x64.exe"><img src="docs/images/download.svg" alt="下载 FocusTrace v0.9.5 正式版，Windows x64" width="142"></a>
  <a href="https://edboy-616.github.io/FocusTrace/"><img src="docs/images/website.svg" alt="在官网体验示例数据" width="102"></a>
</p>

<p align="center">
  <a href="https://github.com/EDboy-616/FocusTrace/releases/tag/v0.9.5">v0.9.5 正式版</a> &nbsp;·&nbsp; Windows x64 &nbsp;·&nbsp; <a href="LICENSE">MIT 许可</a>
</p>

> **还在用 v0.9.4 或更早版本？** 请手动[下载安装 v0.9.5](https://github.com/EDboy-616/FocusTrace/releases/download/v0.9.5/FocusTrace-Setup-0.9.5-win-x64.exe) 升级一次，无需卸载。以后打开「设置 → 关于」就能直接下载并安装新版。[查看更新说明](docs/FocusTrace-v0.9.5-更新说明.md)

[![深色星轨视图。全天用时 4 小时 36 分，其中 Microsoft Edge 共使用 3 次，合计 1 小时 18 分。](docs/images/orbit.png)](docs/images/orbit.png)

<p align="center">
  <sub>星轨 · 外圈看全天，内圈看选中的应用</sub>
</p>

## 回看一天

上图中，Edge 一共用了 **1 小时 18 分**。点选它，内圈会亮起 3 段紫色弧线。再点「最长一段」，就能看到从 **14:00 到 14:56** 的记录。

| 想知道什么 | 在哪里看 |
| --- | --- |
| 今天哪个应用用得最久？ | **总览**　查看各应用的用时和占比，点选时间线上的片段看明细。 |
| 最近哪天用电脑最久？ | **趋势**　对照近 7 天或整个月的用时，也可以只看每天上午。 |
| 最近常在几点用 WPS？ | **应用**　选中 WPS 文字，按日期查看用时和使用时段。 |
| 昨天上午十点半在做什么？ | **回看**　输入时刻或应用名。只记得文件名时，可开启「搜索窗口标题」。 |

用 <kbd>Ctrl</kbd> + <kbd>1</kbd> 到 <kbd>Ctrl</kbd> + <kbd>4</kbd> 切换这四个页面。单击托盘图标，速览今日用时和最常用的三个应用。双击打开主窗口。

## 快速开始

想先试试手感？[打开官网](https://edboy-616.github.io/FocusTrace/)，点击「在线体验」。演示只用示例数据，不读取你的电脑记录。

1. **下载安装包。** [Windows x64 正式版](https://github.com/EDboy-616/FocusTrace/releases/download/v0.9.5/FocusTrace-Setup-0.9.5-win-x64.exe) 尚未签名，Windows 可能提示未知发布者。可下载 [SHA-256 校验文件](https://github.com/EDboy-616/FocusTrace/releases/download/v0.9.5/FocusTrace-Setup-0.9.5-win-x64.exe.sha256) 核对安装包。
2. **确认记录范围。** 安装程序会准备官方 [ActivityWatch](https://activitywatch.net/)，或复用已有的兼容实例。授权后，FocusTrace 首次最多读取最近 48 小时的本机活动，包括窗口标题。
3. **打开 FocusTrace。** 从桌面或开始菜单启动。桌面版只显示本机记录，刚开始使用时可能暂时没有数据。默认每 5 分钟同步一次，也可以右键托盘图标立即同步。

升级前可在「设置 → 存储」创建备份。直接运行新版安装包会保留已有记录和偏好。

## 数据与隐私

官方 ActivityWatch 负责记录前台窗口和空闲状态。FocusTrace 通过它的本机 API 只读获取数据，在本机计算用时。后台挂着的应用不会重复计时。

主窗口打开时，FocusTrace 默认每天向 GitHub 检查一次正式版，不上传活动记录或窗口标题。可在「设置 → 关于」关闭自动检查。只有点击「下载最新版」才会下载安装包。

> [!IMPORTANT]
> **暂停同步后，ActivityWatch 仍会记录。** 默认的「仅后台记录」模式下，退出 FocusTrace 也会继续记录。要停止采集，请在「设置 → 启动」点击「停止记录」。如果你单独启动了 ActivityWatch，还需单独退出它。

<details>
<summary><strong>记录存在哪里？怎样备份？</strong></summary>

Windows 桌面版将记录保存在 `%LOCALAPPDATA%\FocusTrace\data\events.db`。按 <kbd>Ctrl</kbd> + <kbd>,</kbd> 打开设置，在「存储」里创建、校验或恢复备份。恢复前会自动备份当前记录，默认卸载时保留个人数据。

界面默认隐藏窗口标题，但记录库和备份里仍可能包含文件名、网页标题等个人信息。反馈问题时，请勿上传这些文件。

</details>

<details>
<summary><strong>刚用过的几分钟为什么还没显示？</strong></summary>

点顶栏的记录状态，查看「数据与同步」中前台窗口和空闲状态的确认时间。两者都确认后，对应时段才会计入。使用电池时，默认不在后台定时同步。

在「用时分析 → 应用记录完整度」可以查看记录缺口。开启「估算漏记的用时」后，只有持续活跃、前后为同一应用且不超过 1.5 秒的空白才会补算，明细中会标记估算片段。

</details>

## 本地开发

<details>
<summary><strong>运行本地网页版与测试</strong></summary>

准备 [Node.js 24](https://nodejs.org/)、[Git](https://git-scm.com/) 和 [ActivityWatch](https://activitywatch.net/)。启动 ActivityWatch 并确认能打开[本机服务](http://localhost:5600/)，然后在 PowerShell 7 中执行以下命令。

```powershell
git clone https://github.com/EDboy-616/FocusTrace.git
Set-Location FocusTrace
npm install
node src/aw-importer/live.mjs
```

打开[本机总览](http://127.0.0.1:5175/design/today-v4.html)或[示例页面](http://127.0.0.1:5175/design/today-v4.html?demo)。服务只监听 `127.0.0.1:5175`，默认启动时同步一次，数据写入项目下的 `data/events.db`。按 <kbd>Ctrl</kbd> + <kbd>C</kbd> 可停止本地服务。

在项目根目录另开终端运行 `npm test`。如需重建 Windows 图标助手，运行 `npm run build:icons`。保持两个服务运行，可用下面的命令只读核对指定日期从零点到 18:00 前的用时。请换成有记录的日期和对应时区。

```powershell
node scripts/check-day.mjs 2026-12-19 18:00 --tz=Asia/Shanghai
```

</details>

[桌面版使用与构建](desktop/README.md) · [技术实现](docs/技术实现.md) · [ActivityWatch 集成边界](docs/边界与溯源.md) · [贡献约定](AGENTS.md) · [反馈问题](https://github.com/EDboy-616/FocusTrace/issues)
