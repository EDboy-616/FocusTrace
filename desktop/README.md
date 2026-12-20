# 时迹 Windows 桌面隔离原型 v0.4.1

双击顶层 [TimeTrace.exe](dist/v0.4.1/TimeTrace.exe)。移动或解压时保留整个 v0.4.1 目录，包括 `win-unpacked`。这是未签名的 Windows x64 原型，使用本机隔离库。首次使用默认日轮，之后沿用你选择的主题。也能打开[独立网页](../design/today-v4.html)预览前端。

## 日常使用

- 关闭窗口后默认只保留右下角的托盘。最小化会保留窗口。全部窗口关掉、同步完成并空闲约两秒后，界面进程退出。要彻底退出时迹请用托盘右键菜单。ActivityWatch 仍按原样运行。
- 本机已从 v0.4.0 的隔离库建立独立快照。这个新副本在接电和使用电池时都每分钟检查一次记录。打开主窗口或速览时，如果距上次取数已有 15 秒，会顺便再查一次。记录以窗口与空闲状态都能确认到的时间为准，离线时可查看上次保存的记录。
- 可在「设置 → 托盘与同步」中立即同步，或调整后台更新、用电池时的更新与间隔。主动查看时追加的一次检查只用于开启了自动及后台同步的 1 分钟档。没有快照的新环境先展示示例，不会自动取数。切换来源用「设置 → 外观与数据 → 数据来源」。
- 这一版由程序管理内存，保留完整绘制。暂未提供登录启动和托盘右键暂停功能，原登录任务不变。详见[验收记录](../docs/Windows桌面版Rust原型验收.md)。

## 托盘与速览

- 单击托盘图标打开或收起速览，双击唤起主窗口。速览默认 336 × 296 DIP，一屏展示今日用时、同期变化、主题图、前三应用及占比、确认时间。明暗模式和配色跟随主窗口。卡片直接显示。点外部、点右上角小叉或按 Esc 直接收起。点总时长回到全天总览，点应用行查看对应应用。
- 速览遵循 Windows 的透明效果设置。Windows 11 22H2 及以上、硬件加速可用且系统允许时使用原生亚克力。关闭透明效果时显示不透明主题渐变。高对比度优先，程序不修改系统设置。
- 右键可以打开主窗口、设置或退出。关闭「关闭窗口后保留托盘图标」后，关窗口即退出。
- 程序图标暂用 [6 号印记](icons/brand.png)。[四套主题标志](icons/options.png)仅在桌面主界面和速览随主题切换。可用 `node desktop/tools/marks.mjs` 重新渲染，需 Playwright Chromium。

## 在仓库根目录复现

构建需要 Windows x64、PowerShell 7、Node.js 24、Rust 稳定版 MSVC 工具链、Visual Studio C++ 构建工具和 Windows SDK。运行打好的测试包无需这些开发工具。网页依赖缺失时先用 `npm install --ignore-scripts`。桌面依赖单独锁定，不在根目录重建 Electron 原生模块。

```pwsh
npm test
npm ci --prefix desktop
npm --prefix desktop run check:sqlite
cargo test --locked --manifest-path native/windows/Cargo.toml
npm --prefix desktop run pack
npm --prefix desktop run check:native -- -Mode smoke -LocalData
npm --prefix desktop run check:native -- -Mode bench -LocalData
npm --prefix desktop run check:native -- -Mode soak -IdleSeconds 1800
npm --prefix desktop run check:fresh -- --rounds=30
npm --prefix desktop run check:handoff
npm --prefix desktop run check:handoff -- --stall
npm --prefix desktop run check:visual
npm --prefix desktop run check:data
npm --prefix desktop run check:window
npm --prefix desktop run check:tray
npm --prefix desktop run check:pop
npm --prefix desktop run check:pickers
npm --prefix desktop run check:compact
npm --prefix desktop run check:material
npm --prefix desktop run check:resident
$env:NODE_PATH = (Resolve-Path desktop/node_modules).Path
node scripts/check-window.mjs
```

- `pack` 会先构建 Rust 发布版，再打包 Electron。已有同一源码的发布版时可用 `pack -- --prebuilt`。如需在长测期间另建候选包，把 `TIMETRACE_STAGE` 设为 `1`，对应原型测试和构建改用 `desktop/dist/candidate`。请勿覆盖正在运行的程序。
- `check:native`、`check:fresh`、`check:handoff` 走顶层 Rust 程序。`-LocalData` 为合成库。内存采样使用 Windows 11 x64 的私有工作集计数器。运行界面测试时尽量避免其他窗口抢焦点。
- `check:visual` 需要保留 v0.4.0 的对照包，检查两版界面和动效。其他窗口脚本使用隔离的 Electron 入口核对现有功能。`npm --prefix desktop start` 只用于单独调试 Electron。网页布局脚本依赖 Playwright，缺少 Chromium 时可用 `desktop/node_modules/.bin/playwright.cmd install chromium`。
- 开发、原型、自动化测试分别使用 `%LOCALAPPDATA%` 下的 `TimeTrace-Dev041`、`TimeTrace-Prototype041`、`TimeTrace-QA-<32位随机十六进制标识>`。包内[资源清单](main/assets.cjs)和[构建配置](tools/pack.cjs)不包含数据库、个人设置、截图、报告或 AW。

## 受控副本验证

本机已执行过一次 `npm --prefix desktop run seed:copy`，无需重做。该工具只读打开 `TimeTrace-Preview04/data/events.db`，使用 SQLite 在线备份核对事件、采样、同步状态和完整性，再发布到 `TimeTrace-Prototype041/data/events.db`。已有目标数据目录会拒绝覆盖。首次准备副本时才写入 1 分钟更新设置，不覆盖现有偏好。

- `npm --prefix desktop run check:data -- --copy` 从原型隔离库再取快照，对照网页与桌面统计，不连接真实 AW。
- `npm --prefix desktop run check:fresh -- --live-copy --rounds=15` 在随机 QA 快照上验证真实取数。只向 AW 的本机公开接口发送 GET。输出时间差和资源读数，不输出记录内容。测试完成后丢弃本次 QA 数据库。
- 所有启动、打包和普通测试均不会搬迁网页库。回退时从托盘完全退出原型，保留独立库，继续使用原网页或 [v0.4.0](dist/v0.4.0/win-unpacked/TimeTrace.exe)。两个副本各自更新，不自动合并。
