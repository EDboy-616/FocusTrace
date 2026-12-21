# ![FocusTrace](docs/images/focustrace.svg)

<div align="center">

**今天的时间花在哪儿了？上午十点半，我在用哪个应用？**

FocusTrace 是一款 Windows 本地时间追踪工具。它把 [ActivityWatch](https://github.com/ActivityWatch/activitywatch) 的前台窗口和空闲记录整理成可回看的时间线。

[快速开始](#快速开始)　·　[四种视角](#四种视角)　·　[同步与托盘](#同步与托盘)　·　[用时怎么算](#用时怎么算)　·　[隐私与存储](#隐私与存储)　·　[本地开发](#本地开发)

</div>

[![日轮浅色总览。色块面积表示各应用的用时，选中应用可在时间线上查看对应片段。](docs/images/overview.png)](docs/images/overview.png)

## 快速开始

### 先看示例

从仓库的 **Code → Download ZIP** 下载源码，解压后用浏览器打开 [`design/today-v4.html`](design/today-v4.html)。示例使用内置数据，无需安装 Node.js 或 ActivityWatch。

1. 在 **总览** 选择 12 月 19 日的「上午」，切到 **趋势**，对照 13 日至 19 日这七个上午。
2. 打开 **应用**，选中 Microsoft Edge。七个上午合计 3 小时 33 分钟，其中 19 日上午有两段记录，合计 **22 分钟**。
3. 点第一段旁的 **回看**。10:24 至 10:40 用的是 Edge，之后有 20 分钟没有应用记录。按浏览器后退键即可回到原来的筛选和位置。

### 在 Windows 上记录

**[下载 FocusTrace v0.8.6 · Windows x64](https://github.com/EDboy-616/FocusTrace/releases/download/v0.8.6/FocusTrace-Setup-0.8.6-win-x64.exe)**　197 MiB · 未签名

[发行说明](https://github.com/EDboy-616/FocusTrace/releases/tag/v0.8.6) · [SHA-256 校验文件](https://github.com/EDboy-616/FocusTrace/releases/download/v0.8.6/FocusTrace-Setup-0.8.6-win-x64.exe.sha256) · [升级与校验步骤](docs/FocusTrace-v0.8.6-更新说明.md) · [本地构建](desktop/README.md#构建说明)

已安装 v0.8.5 可直接覆盖升级。建议先同步，在旧版的 **设置 → 隐私与存储** 创建备份。使用「随应用启停」时，升级期间采集会短暂停止。升级后打开主窗口，点顶栏记录状态确认两路记录继续更新。

运行安装包即可选择如何开始，无需另装 Node.js 或 PowerShell。

| 选择 | 会发生什么 |
| --- | --- |
| **先看示例** | 不安装或启动 ActivityWatch，也不读取个人活动。随时可以在「数据与同步」切换到本机记录并授权。 |
| **开始记录** | 确认授权后优先复用已有的 ActivityWatch，缺少时安装包会校验并调用内附的官方经典版 0.14.4。首次连接会读取最近 48 小时的活动，**包括窗口标题**。 |

## 四种视角

**日轮** 把各应用的用时画成色块。上图里，WPS 文字占了 38%，Microsoft Edge 占了 28%。点顶栏的主题名，可以换个角度看同一天。下方三张截图均可点击放大。

| 潮汐 · 高峰在哪一段 | 手札 · 一天是怎么过的 | 星轨 · 什么时候用过它 |
| :---: | :---: | :---: |
| [![潮汐的分时用量曲线](docs/images/tide.png)](docs/images/tide.png) | [![手札分时段展示活动记录](docs/images/journal.png)](docs/images/journal.png) | [![星轨用双层钟面对照全天与所选应用](docs/images/orbit.png)](docs/images/orbit.png) |
| 按小时找出用时高峰 | 按上午、下午和晚上分章回顾 | 在双层钟面上对照应用与全天 |

切换主题会保留日期、时段、选中的应用和搜索内容。在 **设置 → 外观** 拖动色轴，四个主题就会共用一种强调色。每点一次「随机」，都会从色轴上重新选取四种颜色，分给四个主题。

深浅模式从点击处向外过渡。开启「减少动态效果」后直接切换。v0.8.6 也修复了 Windows 在 175% 缩放下反复移动窗口时高度逐渐偏移的问题。

## 同步与托盘

点顶栏的记录状态，**数据与同步** 面板会从右侧滑出。授权后即可查看连接详情、调整频率或立即同步。左侧脉冲代表 ActivityWatch，右侧图标显示同步状态。记录正常时两股彩色星流相向移动，暂停时静止，断开时中间留出空隙。

[![深色模式下的侧滑设置面板，展示 ActivityWatch 连接状态、彩色星流与同步控制。](docs/images/settings-sync.png)](docs/images/settings-sync.png)

- **快捷键**　在主窗口按 <kbd>Ctrl</kbd> + <kbd>,</kbd> 打开设置，按 <kbd>Esc</kbd> 收起。<kbd>Ctrl</kbd> + <kbd>1</kbd> 至 <kbd>4</kbd> 依次切换总览、趋势、应用和回看。
- **同步频率**　桌面版默认每 5 分钟同步，可选 1、5、15 或 30 分钟。电池供电时默认不在后台定时同步。关闭自动同步后仍可手动同步。
- **[托盘速览](docs/images/quick-view.png)**　单击托盘图标查看今日用时和前三个应用。点速览顶部的「打开主窗口」，或双击托盘图标，可唤起主窗口。窗口仍在后台时会保留原来的页面和筛选。右键点击托盘图标可立即同步、暂停或恢复。
- **退出与记录**　关闭窗口默认保留托盘。要停止采集，从托盘退出并选择「停止记录」。在 **设置 → 启动 → 退出 FocusTrace 时** 选择「随应用启停」后，托盘菜单会提供「退出并停止记录」。

> [!IMPORTANT]
> **暂停同步后，ActivityWatch 仍会继续记录。** 恢复同步时，FocusTrace 可能补读暂停期间的活动。

## 用时怎么算

默认只统计有前台窗口记录的时间，扣除已识别的空闲时段。打开 **用时分析 → 应用记录完整度**，可以分别查看实际记录、可估算的空白和无法确定应用的时长。

| 常见问题 | 核对方法 |
| --- | --- |
| 刚用过的几分钟去哪了？ | 在「数据与同步」核对窗口和空闲记录的确认时间。两者都确认后才计入用时。 |
| 今天和昨天怎么比？ | 「用时分析」按相同的截止时刻比较。「趋势」可对照近 7 天或自然月，时段筛选对每天分别生效。 |
| 能补上很短的空白吗？ | 开启「估算漏记的用时」后，持续活跃且前后是同一应用时，补算不超过 1.5 秒的空白，并在明细中标记。 |
| 只记得时间或文件名怎么办？ | 「回看」支持按应用名或精确到秒的时刻查找。若文件名曾出现在窗口标题里，可开启「搜索窗口标题」。 |
| 跨午夜或切换时区怎么办？ | 按当前本地时区分日，跨午夜的片段分开计算。夏令时回拨时，用 ¹ 和 ² 区分重复的钟点。 |

## 隐私与存储

系统采集由官方 ActivityWatch 完成。FocusTrace 仅读取它的本机 API，统计、分类和偏好写入自己的存储，不改动 ActivityWatch 的程序、配置或数据库。

- **记录位置**　Windows 安装版保存在 `%LOCALAPPDATA%\TimeTrace\data\events.db`，本地网页版使用项目目录下的 `data/events.db`。
- **窗口标题**　记录库和备份可能包含文件名、网页标题等个人信息，请勿公开分享。界面默认隐藏标题，可在单日明细中主动显示。示例和估算片段没有标题。关闭标题搜索、改变范围、离开「回看」或刷新，会清空本次标题搜索词和结果，已保存的记录仍在本机。
- **备份恢复**　桌面版可在 **设置 → 存储** 创建、校验和恢复备份。恢复前会自动备份当前记录。默认卸载时保留个人数据。
- **应用图标**　从本机查找并缓存。找不到时先显示文字标识，稍后自动重试。

## 本地开发

### 运行本地网页版

准备 [Node.js 24](https://nodejs.org/)、[Git](https://git-scm.com/) 和 [ActivityWatch](https://activitywatch.net/)。启动 ActivityWatch，确认能打开[本机服务页面](http://localhost:5600/)。以下命令在 PowerShell 7 中执行，已有源码时可在项目根目录直接执行最后两行。

```powershell
git clone https://github.com/EDboy-616/FocusTrace.git
Set-Location FocusTrace
npm install
node src/aw-importer/live.mjs
```

打开 [本机总览](http://127.0.0.1:5175/design/today-v4.html) 或 [示例版](http://127.0.0.1:5175/design/today-v4.html?demo)。服务仅监听 `127.0.0.1:5175`，默认启动时同步一次，随后每 5 分钟同步。按 `Ctrl+C` 停止手动启动的服务，ActivityWatch 独立运行。

<details>
<summary>网页版的后台同步、自启动和快捷方式</summary>

在「设置 → 启动与后台」调整自动同步。关闭后台同步后，只有可见的本机记录页面会触发自动同步。各浏览器共用这份本机偏好。

Windows 用户可在此管理当前用户的 `TimeTrace-live` 登录任务、电池供电和连续运行时长。停用登录任务不会终止当前服务。运行 `pwsh -NoProfile -File .\scripts\make-shortcuts.ps1` 可创建或更新「时迹 · 今日」快捷方式。

</details>

### 测试与核对

```powershell
npm test
npm run build:icons
node scripts/check-day.mjs 2026-12-19 18:00 --tz=Asia/Shanghai
```

以上命令依次运行隔离测试、重建 Windows 图标助手、只读核对当天零点到 18:00 前的记录。核对时请换成有本机记录的日期，并保持两个服务运行。省略时刻可核对完整的一天。

[安装与排障](docs/小白指南.md) · [技术实现](docs/技术实现.md) · [Windows 桌面版计划](docs/Windows桌面版开发计划.md) · [桌面版说明](desktop/README.md) · [集成边界](docs/边界与溯源.md) · [贡献约定](AGENTS.md) · [MIT 许可证](LICENSE)
