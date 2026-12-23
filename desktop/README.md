# HourInk Windows 桌面版 · v1.0.0

[更新说明](../docs/HourInk-v1.0.0.md) · [许可与素材](../docs/HourInk-许可与来源.md) · [GitHub 当前正式版](https://github.com/EDboy-616/HourInk/releases/latest)。安装包未签名。运行不要求另装 Node.js、PowerShell 或编译工具。

## 检查更新

仓库已更名为 EDboy-616/HourInk。旧版更新器不会跟随仓库重定向，FocusTrace v0.9.5 及更早版本需要从 [GitHub Releases](https://github.com/EDboy-616/HourInk/releases) 手动升级一次。可先在「设置 → 存储」创建备份，再直接运行新安装包，无需卸载。

从 HourInk v1.0.0 开始，Windows x64 安装版在主窗口可见时默认每隔 24 小时检查一次正式版。有新版时，设置齿轮和「关于」会显示圆点。在「设置 → 关于」可以关闭自动检查，也可以随时点「检查更新」。检查会连接 GitHub，GitHub 能看到请求来源 IP。软件不会发送活动记录、窗口标题、诊断信息或用户标识。仅运行托盘时不会为检查更新唤起界面。

点「下载最新版」后显示进度，可以取消。下载完成后点「重启并更新」，安装器会等待原程序退出，覆盖程序文件并打开新版。只重启 HourInk。更新入口不运行 ActivityWatch 安装或修复流程。如果下载后完全退出应用，下次打开时需要联网重新获取校验值，已有文件通过校验即可复用。无法连接 GitHub 时仍可使用本机记录。

### 发布新的 Windows 版本

1. 提高 `desktop/package.json` 和锁文件根包版本，同步 Rust 的 `Cargo.toml`、`Cargo.lock`、`app.rc` 及 `desktop/tools/ActivityWatch.txt`，以及两个 C# 助手的文件版本。按下方构建说明生成完整安装包。
2. 保留旧 AppID 和用户档案路径。在 EDboy-616/HourInk 的正式标签下上传 `HourInk-Setup-<版本>-win-x64.exe` 和同名 `.sha256`。发布前运行 `node desktop/tools/check-hourink.mjs` 核对安装包、应用归档、许可、图标、更新地址和上游组件。
3. 核对 [最新正式版接口](https://api.github.com/repos/EDboy-616/HourInk/releases/latest) 的标签、附件大小和 `digest`。客户端只接受已上传的对应 Windows x64 安装包，下载后和启动安装前分别校验大小和 SHA-256。缺少摘要时只提供手动发布页入口。摘要来自同一 GitHub 仓库，无法独立验证发布者身份。当前包尚未做 Windows 代码签名。
4. `node --test test/updates.test.mjs` 运行离线测试。编译 Rust release 后，执行 `node desktop/tools/check-updates.mjs` 验证设置、模拟下载、NSIS 参数、临时替换和重启。正式分发前在隔离 Windows 环境验证相邻两版的实际覆盖、单实例、偏好与记录保留。

## 桌面与开始菜单

安装后可在开始菜单搜索 **HourInk**，也可双击桌面的 **HourInk**。两个入口使用相同的应用图标与 Windows 应用标识，都指向外层主程序。重新运行安装包可以补建缺失的图标、修复旧目标。普通启动不会重复创建图标。卸载时移除两个入口。

## 设置与导航

点顶栏齿轮或按 Ctrl + 逗号，从右侧打开设置。点记录状态直达「同步」，托盘右键的「设置」直达「启动」。点击模糊背景、按 Esc 或点「返回」收起。面板覆盖右侧标题栏，打开期间主窗口关闭按钮不可点击，原页面的筛选和位置会保留。按方向键切换左侧分类。刚打开下拉菜单或确认框时，Esc 会先收起当前操作。

| 分类 | 可调整的内容 |
| --- | --- |
| 外观 | 主题、明暗、强调色、文字大小、动效与窗口位置 |
| 启动 | 三种启动模式、关闭主窗口时的操作、停止与恢复记录、后台同步和电池策略 |
| 同步 | 本机记录、自动同步与间隔、估算、连接状态和读取权限 |
| 存储 | 记录库位置、缓存图标数、备份与恢复 |
| 关于 | 版本、重看引导、组件许可与诊断信息 |

## 四主题与外观

在「设置 → 外观」点击或拖动色轴可统一四套主题的强调色。每次点「随机」重新为潮汐、手札、星轨、日轮各选一个色相。顶栏和设置页都支持从点击位置向外展开的明暗切换。系统或应用开启「减少动态效果」时直接切换。

## 安装和启动

点「同意并开始记录」后，程序安装到当前用户 C 盘目录，自动校验和安装官方 ActivityWatch 0.14.5。已有兼容的独立实例会继续运行。安装版只显示本机记录。新装、升级和完全退出后再次打开时播放开屏动画，支持跳过，并遵循减少动态效果设置。

关闭主窗口默认询问，可选择「最小化到托盘」或「退出应用」。勾选「记住我的选择」后，重启应用或切换记录模式仍沿用该选择。在「设置 → 启动 → 关闭主窗口时」可随时修改。最小化到托盘后双击图标重新打开窗口。托盘菜单的退出命令始终直接退出。

| 设置 → 启动 | 登录 Windows | 完全退出 |
| --- | --- | --- |
| 仅后台记录（推荐，默认） | 只运行官方 `aw-qt.exe --no-gui` | 继续采集 |
| 随应用启停 | 不启动 | 停止联动采集 |
| 开机启动 HourInk | 静默启动，显示一个托盘图标 | 停止联动采集 |

第一种使用当前用户登录触发的计划任务，直接运行采集组件。后两种由 Rust 使用 Windows 作业对象管理自己启动的进程树。独立打开的 ActivityWatch 不会被接管，它的图标会保留。要改用内置启动方式，可从它自己的菜单退出，再打开 HourInk。

## 同步与卸载

新授权默认每 5 分钟同步，电池供电时默认不在后台定时同步。打开主窗口立即检查并按原有断点补读。「暂停同步」仅暂停导入，「停止记录」会停止受管采集并移除对应登录项。「清除本次缺口提示」仅确认已知缺口。同步仍会重试，新缺口、离线或错误会再次提示。

卸载清理本应用创建的登录任务和启动项，停止受管记录。默认保留个人数据和 ActivityWatch，独立实例可能继续采集。用户可另选官方卸载器移除 ActivityWatch，保留其历史。升级沿用原授权、暂停和启动偏好，静默安装不新增授权。

## 性能复测

使用 PowerShell 7，在仓库根目录执行 `$env:TIMETRACE_STAGE='1'` 后依次运行 `npm --prefix desktop run pack`、`npm --prefix desktop run check:hover` 和 `npm --prefix desktop run check:fresh -- --rounds=2`。悬停测试使用示例窗口，后台测试只向隔离库写入模拟记录。前者测渲染任务、帧间隔和布局，后者将官方组件和 HourInk 私有工作集分开统计。短测结果见[开发计划](../docs/Windows桌面版开发计划.md)。

## 构建说明

安装依赖后，在仓库根目录用 PowerShell 7 执行 `$env:TIMETRACE_STAGE = $null`，再运行 `npm --prefix desktop run pack:installer`。正式安装包位于 `desktop/dist/v1.0.0/installer/HourInk-Setup-1.0.0-win-x64.exe`。发布前用 `Get-FileHash -Algorithm SHA256` 核对同目录的 `.exe.sha256`。下文测试命令设置 `$env:TIMETRACE_STAGE = '1'`，候选包单独输出到 `desktop/dist/candidate/`。

`npm --prefix desktop run pack:installer` 使用安装器文件 `desktop/dist/upstream/activitywatch-v0.14.5-windows-x86_64-setup.exe`。首次缺少文件会从官方发行地址下载。离线构建可预先放置原文件。打包和补安装前均校验 [固定 SHA-256](workers/component.cjs)。安装版附带 [上游来源与公告](tools/ActivityWatch.txt) 及 [MPL 2.0](tools/LICENSE.ActivityWatch.txt)。本机服务仅通过回环 GET 读取。

Rust 管理单实例、托盘、窗口唤起、电源事件、同步排期和安装前探测。Electron 和 JavaScript 承担界面、权限、导入与统计。esbuild 只压缩明确列出的打包副本，`src/aw-importer/sync.mjs` 原文件和上游安装器按原始字节随包。完整流程见 [v0.9 安装与验收](../docs/FocusTrace-v0.9.3-安装与验收.md)。

## 托盘与速览

- 单击托盘图标打开或收起速览，双击唤起主窗口。速览默认 336 × 296 DIP，一屏展示今日用时、同期变化、主题图、前三应用及占比、确认时间。明暗模式和配色跟随主窗口。普通模式的底色和细边共用 14 DIP 圆角，亚克力模式使用 Windows 原生圆角。点外部、点右上角小叉或按 Esc 直接收起。点顶部「打开主窗口」可还原最小化或隐藏的窗口，保留原页面和筛选。如果界面已释放，则重新打开主窗口。点总时长回到全天总览，点应用行查看对应应用。
- 速览遵循 Windows 的透明效果设置。Windows 11 22H2 及以上、硬件加速可用且系统允许时使用原生亚克力。关闭透明效果时显示不透明主题渐变。高对比度优先，程序不修改系统设置。
- 右键可打开主窗口、设置或退出，也能选「立即同步」「暂停同步」或「恢复同步」。关闭自动同步后仍可手动同步。暂停时当前任务正常收尾，后续同步停下，ActivityWatch 继续记录。恢复后沿用原设置，到期时补一次。关窗偏好和启动模式分别保存。
- 主窗口显示墨点与带上下横线的大写 I，窄窗口只留图形。详见[矢量源稿与动效规范](../design/hourink/README.md)。标志可点按重播，按 Esc 或点击开场即可跳过。

## 在仓库根目录复现

构建需要 Windows x64、PowerShell 7、Node.js 24、Rust 稳定版 MSVC 工具链、Visual Studio C++ 构建工具和 Windows SDK。运行打好的测试包无需这些开发工具。网页依赖缺失时先用 `npm install --ignore-scripts`。桌面依赖单独锁定，不在根目录重建 Electron 原生模块。

打包时，esbuild 把桌面端使用的脚本和样式逐文件压缩到 `desktop/dist/renderer/`，保留原来的加载顺序和文件名。修改界面请编辑 `design/` 中的源文件。生成安装包前先运行 `pack` 更新候选包。

```pwsh
$env:TIMETRACE_STAGE = '1'
npm test
npm ci --prefix desktop
npm --prefix desktop run check:sqlite
cargo test --locked --manifest-path native/windows/Cargo.toml
npm --prefix desktop run pack
npm --prefix desktop run pack:installer
npm --prefix desktop run check:native -- -Mode smoke -LocalData
npm --prefix desktop run check:native -- -Mode bench -LocalData
npm --prefix desktop run check:native -- -Mode soak -IdleSeconds 1800
npm --prefix desktop run check:fresh -- --rounds=30
npm --prefix desktop run check:handoff
npm --prefix desktop run check:handoff -- --stall
npm --prefix desktop run check:handoff -- --window
npm --prefix desktop run check:handoff -- --menu
npm --prefix desktop run check:handoff -- --restart
npm --prefix desktop run check:handoff -- --power
npm --prefix desktop run check:visual
npm --prefix desktop run check:data
npm --prefix desktop run check:protect
npm --prefix desktop run check:onboarding
npm --prefix desktop run check:activity
# check:install 仅限专用空白测试机器，会执行卸载和数据清理。
npm --prefix desktop run check:displays
npm --prefix desktop run check:dpi
npm --prefix desktop run check:window
npm --prefix desktop run check:close
# 先生成安装包，再在隔离目录中测试两个入口和升级修复
npm --prefix desktop run check:shortcuts
npm --prefix desktop run check:tray
npm --prefix desktop run check:pop
npm --prefix desktop run check:pickers
npm --prefix desktop run check:compact
npm --prefix desktop run check:material
npm --prefix desktop run check:resident
$env:NODE_PATH = (Resolve-Path desktop/node_modules).Path
node scripts/check-window.mjs
```

- `pack` 会先构建 Rust 发布版，再打包 Electron（`TIMETRACE_STAGE=1` 时输出到 `desktop/dist/candidate`）。已有同一源码的发布版时可用 `pack -- --prebuilt`。如需在长测期间另建候选包，把 `TIMETRACE_STAGE` 设为 `1`，对应原型测试和构建改用 `desktop/dist/candidate`。`pack:installer` 会运行 Rust 构建、Electron 目录打包和 NSIS 两步构建，生成 `desktop/dist/candidate/v1.0.0/installer/HourInk-Setup-1.0.0-win-x64.exe`（可加 `-- --prebuilt` 跳过 cargo）；请勿覆盖正在运行的程序。
- `check:native`、`check:fresh`、`check:handoff` 走顶层 Rust 程序。`-LocalData` 为合成库。内存采样使用 Windows 11 x64 的私有工作集计数器。运行界面测试时尽量避免其他窗口抢焦点。
- `check:visual` 需要保留 v0.4.0 的对照包，检查两版界面和动效（v0.5.2 起在 150% 屏上旧版速览尺寸为 340 × 302 DIP，脚本改为核对新版速览为 336 × 296 DIP，并忽略速览左上角新增的 C2 标识区域）。v0.5.3 起截图前会临时关闭速览页的指针事件并合成移动一次鼠标，清掉真实系统光标停在卡片上产生的悬停底色，避免与旧版逐像素对照时误报。其他窗口脚本使用隔离的 Electron 入口核对现有功能。`npm --prefix desktop start` 只用于单独调试 Electron。网页布局脚本依赖 Playwright，缺少 Chromium 时可用 `desktop/node_modules/.bin/playwright.cmd install chromium`。
- 安装版沿用 `%LOCALAPPDATA%\FocusTrace\`。旧安装版与原型目录只用于迁移。开发与自动化测试使用隔离目录。包内[资源清单](main/assets.cjs)和[构建配置](tools/pack.cjs)不包含数据库、个人设置、截图、报告。官方 ActivityWatch 安装器仅随完整安装包提供。

> 下方按版本保留历史记录。早期程序名称、命令和截图仅用于追溯。
## 历史版本记录

下文记录当时的路径与行为，当前安装方式见文首。

### v0.7.0 安装、首次准备与迁移

- **安装包**：`npm --prefix desktop run pack:installer`。NSIS 包安装到 `%LOCALAPPDATA%\Programs\TimeTrace\`：外层 `TimeTrace.exe` 是 Rust 入口（388 KB），`win-unpacked/` 是 Electron 界面、`resources/app.asar`（含 `workers/setup.cjs`、`workers/migrate.cjs`、`workers/pulse.cjs`）和 `LICENSE.TimeTrace.txt`。安装时创建桌面与开始菜单「时迹」快捷方式、当前用户卸载注册表项；`/S` 静默安装。卸载默认保留个人数据并只清理指向安装目录的 HKCU Run `FocusTrace`；`/currentuser /S --delete-app-data` 连同 `%LOCALAPPDATA%\TimeTrace\` 一起删除，不触碰 ActivityWatch 和旧数据目录。
- **数据目录**：安装版为 `%LOCALAPPDATA%\TimeTrace\`，下设 `config/`、`data/events.db`、`backups/`、`logs/`、`cache/`、`updates/`。配置都在 `config/`（`tray.json`、`sync.json`、`paused.json`、`window.json`、`setup.json`、`legacy-task.json`）。QA 隔离库采用扁平配置，开发版使用 `TimeTrace-Dev041/config/`。
- **首次启动准备**：外层 Rust 入口取得单实例锁后，若缺少 `config/setup.json`，用随包 Electron 以 `ELECTRON_RUN_AS_NODE=1` 运行 `resources/app.asar/workers/setup.cjs`：创建 6 个目录；若旧 `%LOCALAPPDATA%\TimeTrace-Prototype041\data\events.db` 存在且新库不存在，则用 SQLite 在线备份迁移数据库，核对完整性、事件/采样数、确认截止与逐行指纹，并按本地日期逐段对照，复制 `window.json` `tray.json` `sync.json` `paused.json`，写 `migration-report.json`（version 2）；失败自动回滚、不写 `setup.json`。新安装的 `setup.json` 记录 `migrated:false`、`loginItem:"off"`，不写 Run 项。
- **旧登录任务接管**：只处理通过归属校验的 `TimeTrace-live`（当前用户、交互登录、最低权限、单一启用的登录触发器、Node 启动旧 `src\aw-importer\live.mjs`）。先把原始任务 XML 保存到 `config/legacy-task.json`，再停用旧任务并写入 `HKCU\...\Run` 的 `FocusTrace = "<安装目录>\TimeTrace.exe" --tray`；已有相同启动项时直接复用，发生冲突或无法读取启动项时保留原任务。回退只删除本次创建且内容未变的启动项。`setup.cjs` 容忍 `schtasks /XML` 省略默认的 `<RunLevel>` 与触发器 `<Enabled>`。
- **后台与界面**：Rust 后台调度读取 `config/` 下的偏好；到期且满足条件时以 `ELECTRON_RUN_AS_NODE=1` 运行 `resources/app.asar/workers/pulse.cjs` 同步 ActivityWatch，并回写 `config/sync.json` 的 `lastStart`/`lastSync`。安装版界面带 `--timetrace-installed --timetrace-local`，设置页显示新版登录开关并隐藏旧策略说明。
- **实机验收**：`npm --prefix desktop run check:install`（`desktop/tools/check-install.mjs`，需机器处于未安装状态）覆盖 11 段：静默安装与文件/asar/快捷方式/卸载项核对、干净首次准备、真实 ActivityWatch 同步与空闲裁剪核对、主界面启动与窗口状态保存、覆盖安装保数据、旧数据与旧任务迁移/最小 PATH 启动、默认卸载保留数据并清登录项、重装后再同步、`--delete-app-data` 彻底卸载与清理。2026-12-21 在 REDMIBOOK-WORK 用官方 ActivityWatch v0.14.4 实测全部通过；`check:handoff -- --power`（模拟睡眠/唤醒/供电切换）、`check:data`、`check:settings`、`check:onboarding`、`npm test`（198 项，197 通过、1 跳过）与 Rust 10 项测试通过。`check:onboarding` 用隔离 QA 目录和回环模拟 ActivityWatch 验证干净配置的首次使用路径：无 `events.db` 时以示例打开 → 在「数据与同步」切到本机记录并自动建库 → 开启自动/后台同步与 1 分钟间隔 → 手动同步写入记录。验收后已把 v0.7.0 安装到本机 `%LOCALAPPDATA%\Programs\TimeTrace\`，配置为「本机记录 + 自动/后台同步 1 分钟（含电池）」由托盘后台运行，官方 ActivityWatch 真实同步导入 128 条记录。

## v0.6.0 数据保护：备份、恢复与迁移

- **备份清单**：桌面试用库生成备份时，每个备份目录改为 `<manual|before-restore>-<UTC时间>-<6位随机>`，除 `events.db` 外还有 `backup.json` 清单，记录版本、类型、创建时间、完整性、记录数、采样数、确认截止和逐行内容指纹，不含窗口标题、应用名或路径。设置「存储与备份」按时间倒序列出备份，显示大小、记录数，创建时校验的标为「创建时已校验」，没有清单的旧目录标为「旧版备份」。旧备份目录仍可校验和恢复。
- **校验**：每份备份可单独点「校验」，按实际文件重跑 `integrity_check` 与逐行指纹计算。有清单时还会核对指纹、记录数、采样数和确认截止时间。清单损坏或内容不符时停止恢复并保留现有库。
- **覆盖恢复**：点「恢复…」在同一条目内展开确认，再点「确认恢复」才会执行。流程为：校验备份名字与目录、完整校验快照 → 自动生成一份 `before-restore` 恢复前备份 → 用 SQLite 在线备份把备份库复制到暂存文件并再次核对指纹 → 关闭当前数据库、清掉 WAL/SHM → 原子替换 `data/events.db` → 核对新库指纹 → 清理暂存与旧摘要缓存。任一步失败都会回退到恢复前的数据库，并清理本次暂存文件与本次自动备份，原有备份不受影响；恢复成功的自动备份会留在列表中，再次选择它恢复即可回到恢复前的状态。恢复成功后界面自动重载，顶部提示「已从备份恢复 N 条记录」。恢复和备份期间拒绝并发请求；数据进程若被强制中断，下次启动会清理残留的 `restore-staging.db` 与 `restore-previous.db`。
- **迁移工具**：`node desktop/tools/migrate.mjs --source <profile目录> --target <profile目录> [--time-zone Asia/Shanghai]`。只用只读事务固定来源视图，再通过 SQLite 在线备份生成目标库，不直接复制运行中的数据库文件；校验完整性、记录/采样数量、确认截止与逐行指纹；按每个本地日期重算单日统计（含标题口径）逐段对照；复制 `window.json`、`tray.json`、`sync.json`、`paused.json` 四项偏好（缓存、日志、备份不随迁）。新安装在目标同级目录暂存，核对通过后整体发布数据库、偏好和报告。迁移至已有空目录时在目录内暂存，保留其权限。目标已有任何内容时拒绝覆盖；失败时清理暂存、不留下半成品、不改动来源；回退即删除目标目录，来源不变、可重新迁移。
- **验证**：`npm --prefix desktop run check:protect` 与 `npm test` 共用 `test/protect.test.mjs` 中的 7 组临时库演练，覆盖清单核对、旧版兼容、覆盖恢复、回退、损坏与故障注入、逐段迁移和并发发布。`check:settings` 增加了备份列表、单项校验、恢复确认与取消、恢复后重载提示、再次打开列表见恢复前自动备份及示例模式禁止备份/恢复的断言。睡眠、唤醒、拔插电源与时间变化用 `check:handoff --power` 的模拟消息复核，未真实休眠。

## v0.5.3 仓库更名、发布准备与动效补齐

- 采集与同步逻辑与 v0.5.2 相同，仍为中文界面；本版做仓库更名后的收尾：GitHub 仓库由 `TimeTrace` 更名为 `FocusTrace`，README、小白指南、关于页的发布页链接和克隆地址同步改为 `EDboy-616/HourInk`，版本号升至 0.5.3，便于以 `FocusTrace-0.5.3-win-x64.zip` 发布首个 GitHub Release。
- 内部标识（`TimeTrace-Prototype041`、`TimeTrace.Resident.041.*`、管道、`TimeTrace.exe`、`TimeTrace-live` 任务、`appId`）保持不变，历史数据、偏好和登录任务不受影响。
- 以真实用户操作逐项点按后补齐缺失的收尾动效，全部克制、短促，并受「减少动态效果」与系统偏好控制：
  - 弹窗（用时分析、应用用时、使用明细）关闭时淡出并轻微回落 160 毫秒，背景遮罩同步淡出；淡出期间不拦截点击，内容在过渡结束后再清理，减少动态效果时立即关闭。
  - 主题与明暗菜单、日期/时段/下拉选择面板收起时轻落淡出约 130 毫秒；换页、换主题或重新打开时立即归位，不保留副本。
  - 设置抽屉从右侧滑入，关闭时向右收回。切换分类时，新面板原位淡入 190 毫秒；日历翻月或切换选月视图时日历格淡入 170 毫秒。
  - 潮汐主题应用页在周/月视图切换日期时，水波轻涌、读数原位淡入；用时分析里展开「应用记录完整度」时明细逐项淡入。
  - 未新增任何循环或常驻动画；静默刷新、自动/后台同步、换日与窗口拖动仍不重播动画。

## v0.5.2 FocusTrace 品牌接入

- 产品名统一为 **FocusTrace**。主窗口左上角为 C2 青绿连笔符号与 D3 圆角几何字标并排，窄窗口与速览只用 C2；关于页展示组合、标语 `See where your attention goes.` 与版本。程序图标、托盘、快捷方式与安装资源换为 C2，内部标识（`TimeTrace-Prototype041`、`TimeTrace.Resident.041.*`、管道、`TimeTrace.exe`、登录任务）保持不变，以延续历史数据、偏好、单实例与登录任务。
- 首次前台打开主窗口播放完整开场：四色光点汇成 C2，写出笔画并展开 D3 与标语，随后收进标题栏。点按、空格或 Esc 可跳过；点击左上角标识可重播。静默启动、后台同步与恢复窗口不播放。开启减少动态效果或系统偏好时跳过开场，重播只给出提示。
- 短反馈沿用原型：切页时 C2 轻闪并掠过光点，换主题时 C2 按主题形变，设置中手动点「立即同步」时按钮旋转并回执、C2 轻点，主窗口可见时打开速览会朝托盘方向掠过光点。自动同步与后台同步保持安静。未接入原型中的预览栏、演示同步与模拟速览。
- 开场只在桌面端首次前台打开时自动播放（`localStorage` 键 `timetrace.intro`）；浏览器直接打开页面、示例模式与 QA 自动化默认不自动播放，QA 用 `TIMETRACE_QA_INTRO=1` 单独验证。
- `node desktop/tools/marks.mjs` 从同一矢量源生成程序、托盘与网页图标，其中 16/20 px 只画 C2 符号、24 px 起放在深色圆角方块上。`check:visual` 以 v0.4.0 为基线：标题栏与速览 C2 标识不计入差异，其余内容逐像素对照，150% 屏上旧版速览尺寸不同时改为核对新版确为 336 × 296 DIP。

## v0.5.1 标题栏与设置

- 在主窗口按 Ctrl + 逗号打开设置，Ctrl + 1 至 4 切换页面。输入框和对话框内保留原有键盘操作。点击标题栏记录状态直达「数据与同步」，托盘设置直达「启动与后台」。
- 五类设置支持方向键、Home 和 End。窗口变窄后分类横排，内容独立滚动。重置窗口只调整当前屏幕上的正常窗口位置与大小。
- 候选版不写登录项。关窗保留托盘、自动同步、后台同步和电池策略独立保存。界面内存由宿主自动释放。
- 「存储与备份」显示当前记录库及相关 SQLite 文件占用和图标数。手动备份由数据进程调用 SQLite 在线备份，校验后保存到原型目录的 `backups/manual-*/events.db`，其中含窗口标题。示例模式禁止读取存储或创建备份。覆盖恢复后续单独验收。
- 「关于与诊断」支持手动打开项目发布页，复制的诊断信息仅含软件与系统版本、架构、屏幕数量及缩放。没有自动更新。
- 使用 `TIMETRACE_STAGE=1` 环境变量运行 `npm --prefix desktop run check:settings`，随机 QA 目录与模拟托盘连接使用合成记录，不改系统剪贴板或登录项。640 × 480、800 × 570 和 1280 × 800 窗口下四主题、两档字号和五分类共 120 组，另测键盘、同步设置回读、模拟连接失败和备份。`check:dpi` 覆盖五档模拟缩放，`check:displays` 在 100% 与 150% 的实机双屏程序化往返。

## v0.5.0 多屏与高 DPI

2026-12-20 更新。窗口按逻辑像素保存正常尺寸、显示器和工作区。重新排列屏幕、改变缩放后按原工作区中的相对位置恢复。原显示器缺失时，在可用屏幕内重新居中。拖动跨屏时等 Windows 完成移动后再校正，避免反复套用缩放比例。显示器设置变化时收起旧速览，下一次单击按新的图标位置和工作区定位。

- `check:displays` 使用打包的 Electron、随机 QA 目录与透明鼠标穿透窗口。在 100% 主屏及左侧 150% 副屏测试四种窗口尺寸，每种尺寸各用一套主题往返。32 次位置检查中，1280 × 794、760 × 520、1001 × 651、930 × 650 均没有累积放大。检查搜索内容、系统按钮避让、速览与重启后的最大化恢复。速览内容区均为 336 × 296，副屏外框因取整高 1 DIP。
- `check:dpi` 用 Chromium 模拟 100%、125%、150%、175%、200%，四主题、四档字号与 12 种视口共 960 组。覆盖 1080p、2K、4K、竖屏及窄窗口的标题栏布局与横向溢出。另跑网页四页回归、191 项 Node 测试及 10 项 Rust 测试。
- 拔屏、最小化、吸附时延迟校正由单元测试模拟。未实际拔插显示器、切换系统缩放或手动执行 Windows 吸附。透明窗口测试检验布局和还原，不评估肉眼可见的拖动流畅度。

## v0.4.2 验证记录

2026-12-20 在 Windows 11 x64 隔离环境验证。187 项 Node 测试和 10 项 Rust 测试通过。合成记录按一分钟排期，实测后台开启且主窗口最小化时两轮相隔 60.000 秒，无窗口时相隔 60.083 秒。关窗交接、离线与重连、读取超时通过。桌面与网页合成库的已确认时长相差 0 毫秒。短测结果不代表长期运行表现。

四主题从浅色切换至深色时，示例总览同时运行的颜色过渡由 51～105 个降为 0。100% 与 150% 双屏的 32 个画面对照通过，保留主题动效。系统使用不透明背景，未复核实机亚克力效果。

- Rust 托盘负责定时。开启自动同步、关闭后台同步时，仅主窗口可见且到期才会同步。最小化或关闭后停止排期，恢复时只补到期的一次。允许后台同步时，窗口开关不重置计时。设置里的手动请求可以跟正在执行的一轮共用结果。
- `check:handoff -- --window` 在随机 QA 库中模拟同一条持续记录，验证最小化、恢复、手动与定时重合、运行中修改后台开关、关窗等待写入和再次打开。普通模式验证无窗口与界面交接、离线和重连，`--stall` 验证读取超时。均仅使用回环模拟接口。
- `check:visual` 以 v0.4.0 为画面对照，另在新包上保持动效开启，检查换色当帧的背景、颜色过渡数量、主窗口与速览的 40 组配色及跟随系统。对照用示例数据，模拟系统明暗只作用于测试进程。
- `check:handoff -- --menu` 覆盖有窗口与无窗口同步、暂停后等待在途任务、跨窗口保留暂停、关闭自动时手动更新和恢复到期补查。Rust 单元测试另检查原生菜单文字和可用状态。
- 拖动或调整窗口大小时延后静默重绘与刷新。日轮时间线按应用分组高亮，在 1200 段合成记录中，切换卡片的脚本与强制布局耗时中位数从 62.2 毫秒降至 2.4 毫秒。该测试只衡量页面操作。跨软件切换时偶发的鼠标停顿仍待复查。

### 异常重启和速览候选包

2026-12-20 已安装 `dist/candidate/v0.4.2`，含托盘菜单、拖动优化、异常恢复、摘要缓存和电源管理。设置进程环境变量 `$env:TIMETRACE_STAGE = '1'` 后，构建和验证命令均使用候选目录。

- 有窗口的数据进程和无窗口任务先争用独立的 SQLite 写锁，最多等待 8 秒。锁只管理写入资格。上一个进程意外结束时，系统释放锁，下次打开先检查隔离库完整性和必要表。验证失败时保留原库，停止写入。
- `check:handoff -- --restart` 只在随机 QA 实例持有模拟请求时结束测试托盘，保留旧任务并立即重启。已验证只同步一次，之后仍可手动更新。独立子进程测试覆盖未提交事务回滚和缺失、空白、损坏的数据库。
- 同步后在隔离目录的 `data/summary.json` 存一份本机汇总，包含主要应用名称和用时，不含窗口标题、域名和事件明细。有效期 5 分钟。换日、时区、来源、估算开关或确认截止变化时重新查询。离线沿用上次截止，写入期间或异常退出后跳过缓存。已验证首次打开命中缓存、损坏后回查，两次显示相同。首次显示速度仍需单独验收。
- 本阶段保留旧版登录任务和原数据，未修改系统电源、显示或输入设备设置。真实睡眠唤醒、切换时区、接电和电池状态留待实机验证。

### 登录与电源验证

2026-12-20 在 Windows 11 x64 使用 `npm --prefix desktop run check:handoff -- --power`。所有模拟通知只发给随机 QA 实例，测试数据来自本机模拟接口。未注销、挂起电脑或改动系统登录项、电源计划和时区。

| 场景 | 验证结果 |
| --- | --- |
| 模拟登录 | 用打包后的 Rust 入口加 `--tray` 启动，再重复启动两次，原托盘保留，未到期时没有界面和数据子进程 |
| 睡眠与唤醒 | 托盘收到睡眠通知后停止排期，忽略迟到的定时和手动请求。模拟错过 3 小时后，自动唤醒和用户恢复通知连续到达仅补一轮。已在执行的任务正常收尾 |
| 接电和电池 | 模拟电池供电时分别验证允许和禁止后台更新，模拟接电后按需补查。重启托盘并撤去模拟后，Windows 报告 Online，关闭电池后台选项时到期仍正确同步 |
| 界面进程 | 独立连接实际打包的界面进程，验证睡眠、供电、唤醒与时间变化通知，拒绝迟到的同步命令，未弹出窗口 |
| 安装复核 | 103 个程序文件与候选包一致，两处快捷方式指向安装目录。原用户偏好保留，真实副本同步成功，确认截止与数据库、速览摘要一致 |

保留原网页登录任务。真实睡眠与唤醒、物理拔插和系统时区切换仍待实机复核。

## 受控副本验证

本机已执行过一次 `npm --prefix desktop run seed:copy`，无需重做。该工具只读打开 `TimeTrace-Preview04/data/events.db`，使用 SQLite 在线备份核对事件、采样、同步状态和完整性，再发布到 `TimeTrace-Prototype041/data/events.db`。已有目标数据目录会拒绝覆盖。首次准备副本时才写入 1 分钟更新设置，不覆盖现有偏好。

- `npm --prefix desktop run check:data -- --copy` 从原型隔离库再取快照，对照网页与桌面统计，不连接真实 AW。
- `npm --prefix desktop run check:fresh -- --live-copy --rounds=15` 在随机 QA 快照上验证真实取数。只向 AW 的本机公开接口发送 GET。输出时间差和资源读数，不输出记录内容。测试完成后丢弃本次 QA 数据库。
- 所有启动、打包和普通测试均不会搬迁网页库。回退时从托盘完全退出原型，保留独立库，继续使用原网页或 已保留的 v0.4.0 本地副本。两个副本各自更新，不自动合并。
