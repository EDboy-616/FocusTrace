<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hourink-dark.svg">
    <img src="docs/images/hourink.svg" width="310" alt="HourInk">
  </picture>
</p>

<p align="center">
  <strong>看见时间的去向</strong><br>
  每个应用用了多久，几点用过，都能回看。
</p>

<p align="center">
  <a href="https://github.com/EDboy-616/HourInk/releases/tag/v1.0.2"><img src="docs/images/download.svg" alt="下载 HourInk v1.0.2 Windows x64 正式版" width="142"></a>
  <a href="https://edboy-616.github.io/HourInk/"><img src="docs/images/website.svg" alt="在官网体验示例数据" width="102"></a>
</p>

<p align="center">
  <a href="docs/HourInk-v1.0.2.md">v1.0.2 更新说明</a> &nbsp;·&nbsp; Windows x64 &nbsp;·&nbsp; macOS 暂未发布 &nbsp;·&nbsp; <a href="LICENSE">MIT 许可</a>
</p>

> **FocusTrace 已更名为 HourInk。** 正在使用 v0.9.5 或更早版本？请[手动下载新版](https://github.com/EDboy-616/HourInk/releases/tag/v1.0.2)，直接覆盖安装一次。无需先卸载，原有记录和设置会保留。此后可在软件内更新。

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/orbit.png">
    <img src="docs/images/mosaic.png" alt="HourInk 总览示例，全天用时 4 小时 36 分，WPS 文字占 38%">
  </picture>
</p>

<p align="center">
  <a href="docs/images/mosaic.png">日轮</a> &nbsp;·&nbsp;
  <a href="docs/images/tide.png">潮汐</a> &nbsp;·&nbsp;
  <a href="docs/images/journal.png">手札</a> &nbsp;·&nbsp;
  <a href="docs/images/orbit.png">星轨</a> &nbsp;·&nbsp;
  <a href="docs/images/quick-view.png">托盘速览</a> &nbsp;·&nbsp;
  <a href="docs/images/hourink-intro.gif">开场动效</a>
</p>

**48 秒看完四套主题**　[横屏 16:9](https://edboy-616.github.io/HourInk/assets/film.mp4?v=09)　·　[竖屏 9:16](https://edboy-616.github.io/HourInk/assets/film-portrait.mp4)　·　两版均为 60 fps，使用示例数据。

## 回看一天

12 月 19 日的示例里，「日轮」上最大的色块属于 WPS 文字，用了 1 小时 44 分。切到「潮汐」，能看到下午 2 点到 3 点是用时高峰。「手札」按上午、下午和晚上分段，「星轨」用内外两圈对照单个应用和全天的使用时段。

| 想知道什么 | 在哪里看 |
| --- | --- |
| 今天哪个应用用得最久？ | [**总览**](docs/images/mosaic.png)　查看各应用的用时和占比，点选时间线上的片段看明细。 |
| 最近哪天用电脑最久？ | [**趋势**](docs/images/trends.png)　对照近 7 天或整个月的用时，也可以只看每天上午。 |
| 最近常在几点用 WPS？ | [**应用**](docs/images/apps.png)　选中 WPS 文字，按日期查看用时和使用时段。 |
| 上午十点半在做什么？ | [**回看**](docs/images/review.png)　输入 `10:30` 或应用名。只记得文件名时，可开启「搜索窗口标题」。 |

用 <kbd>Ctrl</kbd> + <kbd>1</kbd> 到 <kbd>Ctrl</kbd> + <kbd>4</kbd> 切换这四个页面。单击托盘图标，速览今日用时和最常用的三个应用。双击打开主窗口。

## 快速开始

[在官网试用](https://edboy-616.github.io/HourInk/)。演示只用示例数据，不读取你的电脑记录。

1. **下载 Windows x64 正式版。** [HourInk-Setup-1.0.2-win-x64.exe](https://github.com/EDboy-616/HourInk/releases/download/v1.0.2/HourInk-Setup-1.0.2-win-x64.exe) · [SHA-256 校验文件](https://github.com/EDboy-616/HourInk/releases/download/v1.0.2/HourInk-Setup-1.0.2-win-x64.exe.sha256)。安装包未签名，Windows 可能显示未知发布者。
2. **确认记录范围。** 安装程序会准备官方 [ActivityWatch](https://activitywatch.net/)，或复用已有的兼容实例。授权后，HourInk 首次最多读取最近 48 小时的本机活动，包括窗口标题。
3. **打开 HourInk。** 从桌面或开始菜单启动。桌面版只显示本机记录，刚开始使用时可能暂时没有数据。默认每 5 分钟同步一次，也可以右键托盘图标立即同步。

升级前可在「设置 → 存储」创建并校验备份。从 HourInk v1.0.0 起，可在「设置 → 关于」点击「检查更新」。发现新版本后，点击「下载最新版」，下载完成后再点「重启并更新」。只需重启 HourInk，无需重启电脑。

## 数据与隐私

HourInk 是独立项目。官方 ActivityWatch 负责记录前台窗口和空闲状态。HourInk 通过它的本机 API 只读获取数据，在本机计算用时。后台挂着的应用不会重复计时。

主窗口打开时，HourInk 默认每天向 GitHub 检查一次正式版，不上传活动记录或窗口标题。可在「设置 → 关于」关闭自动检查。只有点击「下载最新版」才会下载安装包。

> [!IMPORTANT]
> **暂停同步后，ActivityWatch 仍会记录。** 默认的「仅后台记录」模式下，退出 HourInk 也会继续记录。要停止采集，请在「设置 → 启动」点击「停止记录」。如果你单独启动了 ActivityWatch，还需单独退出它。

<details>
<summary><strong>记录存在哪里？怎样备份？</strong></summary>

为保持档案连续，HourInk 仍将 Windows 记录保存在 `%LOCALAPPDATA%\FocusTrace\data\events.db`。按 <kbd>Ctrl</kbd> + <kbd>,</kbd> 打开设置，在「存储」里创建、校验、恢复或删除备份。可按需开启每日自动备份，保留最近 1 至 3 份。手动备份不会自动删除。恢复前会自动备份当前记录，默认卸载时保留个人数据。

界面默认隐藏窗口标题，但记录库和备份里仍可能包含文件名、网页标题等个人信息。反馈问题时，请勿上传这些文件。

</details>

<details>
<summary><strong>刚用过的几分钟为什么还没显示？</strong></summary>

点顶栏的记录状态，查看「数据与同步」中前台窗口和空闲状态的确认时间。两者都确认后，对应时段才会计入。使用电池时，默认不在后台定时同步。

在「用时分析 → 应用记录完整度」可以查看记录缺口。开启「估算漏记的用时」后，只有持续活跃、前后为同一应用且不超过 1.5 秒的空白才会补算，明细中会标记估算片段。

</details>

## 本地开发

[换机与开发交接](docs/DEVELOPMENT.md) · [macOS 开发路线](docs/macos/README.md) · [官网源码](https://github.com/EDboy-616/HourInk/tree/codex/gh-pages) · [宣传片工程](desktop/tools/studio/README.md)

<details>
<summary><strong>运行本地网页版与测试</strong></summary>

准备 [Node.js 24](https://nodejs.org/)、[Git](https://git-scm.com/) 和 [ActivityWatch](https://activitywatch.net/)。启动 ActivityWatch 并确认能打开[本机服务](http://localhost:5600/)，然后在 PowerShell 7 中执行以下命令。

```powershell
git clone https://github.com/EDboy-616/HourInk.git
Set-Location HourInk
npm install
node src/aw-importer/live.mjs
```

打开[本机总览](http://127.0.0.1:5175/design/today-v4.html)或[示例页面](http://127.0.0.1:5175/design/today-v4.html?demo)。服务只监听 `127.0.0.1:5175`，默认启动时同步一次，数据写入项目下的 `data/events.db`。按 <kbd>Ctrl</kbd> + <kbd>C</kbd> 可停止本地服务。

在项目根目录另开终端运行 `npm test`。如需重建 Windows 图标助手，运行 `npm run build:icons`。保持两个服务运行，可用下面的命令只读核对指定日期从零点到 18:00 前的用时。请换成有记录的日期和对应时区。

```powershell
node scripts/check-day.mjs 2026-12-19 18:00 --tz=Asia/Shanghai
```

</details>

<details>
<summary><strong>重新生成本页截图和开场动效</strong></summary>

准备桌面端依赖、Playwright Chromium 和 FFmpeg。可用环境变量 `PREVIEW_BROWSER` 和 `FFMPEG` 指定可执行文件。运行以下命令会在离线浏览器中打开本地示例，将检查通过的图片和 GIF 写入 `docs/images`。无需启动桌面版或 ActivityWatch。

```powershell
node desktop/tools/hourink-readme.mjs
```

</details>

[品牌与素材来源](docs/HourInk-许可与来源.md) · [图标与动效](design/hourink/README.md) · [桌面版使用与构建](desktop/README.md) · [技术实现](docs/技术实现.md) · [ActivityWatch 集成边界](docs/边界与溯源.md) · [贡献约定](AGENTS.md) · [反馈问题](https://github.com/EDboy-616/HourInk/issues)
