# HourInk 开发交接

本轮以 [Windows v1.0.1](HourInk-v1.0.1.md) 为已发布基线。Windows 进入细节打磨阶段，下一项平台开发是 **在 Mac 上做 M1.1 数据验证**。macOS 真机、安装包、签名和公证均未验收。

## 新设备从哪里开始

```sh
git clone https://github.com/EDboy-616/HourInk.git
cd HourInk
git status --short --branch
git log -1 --oneline
git branch -r
git merge-base --is-ancestor v1.0.1 HEAD
```

默认分支为 `main`。最后一条命令退出码为 0 表示包含正式版基线。旧分支的 macOS 前期适配已经合入主线。继续开发时以最新的 `origin/main` 为起点，保留后续提交的文档与工具。若新设备已有克隆，先检查工作区，再运行 `git fetch origin` 核对进度。

| 工作 | 入口 | 当前状态 |
| --- | --- | --- |
| 桌面端 | [desktop](../desktop/README.md) · [Windows 正式版](https://github.com/EDboy-616/HourInk/releases/tag/v1.0.1) | `v1.0.1` 对应 `eae47df`，提供 Windows x64 安装包与校验文件 |
| Mac | [路线](macos/README.md) · [交接表](macos/进度与交接.md) | Windows 先行验证 W0–W5 已完成。早期适配提交 `0f1a1f7` 已合并 |
| 官网 | [线上页面](https://edboy-616.github.io/HourInk/) · [源码](https://github.com/EDboy-616/HourInk/tree/codex/gh-pages) | GitHub Pages 从 `codex/gh-pages` 根目录部署。交接时为 `e951cd0` |
| 宣传片 | [48 秒版工程](../desktop/tools/studio/README.md) | 由示例界面、三维分镜和程序配乐重建横竖两版。旧的 `hourink-film.mjs` 对应 40 秒版 |

## 在 Mac 上先做什么

从新克隆开始可运行 `git switch -c codex/macos-next origin/main`。使用与机器架构一致的 Node.js 24，按 [M1.1](macos/01-数据验证.md) 记录系统、CPU 架构、Node 版本和 ABI。打开 `design/today-v4.html` 先看离线示例。根目录执行以下命令验证数据处理和平台逻辑。

```sh
npm install
node --test test/source.test.mjs test/calendar.test.mjs test/timeline.test.mjs test/sync.test.mjs test/sampling.test.mjs test/range.test.mjs test/macos-data.test.mjs test/desktop-platform.test.mjs
```

Windows 交接复测通过 80 项，使用 Node.js 26.15.1。请把 Mac 实际结果单独记入[交接日志](macos/进度与交接.md#交接日志)。后续按以下顺序推进。

1. [数据验证](macos/01-数据验证.md)先确认原生 SQLite 依赖与合成数据，再经读取授权核对官方 ActivityWatch 提供的窗口、空闲、锁屏与唤醒记录。使用隔离的开发档案。
2. [桌面与菜单栏](macos/02-桌面与菜单栏.md)从根目录执行 `npm ci --prefix desktop`，再运行 `npm --prefix desktop run check:sqlite`，检查 Electron 数据进程、授权、菜单栏速览、Dock 和多屏焦点。
3. [体验与发布](macos/03-体验与发布.md)验证登录启动、后台资源、安装、升级与回退。按[架构记录](macos/候选包与资源测量记录.md)填写实测结果。

## Windows 维护范围

优先修复可复现的问题，保留四套主题及明暗对比度、减少动态效果与托盘暂停策略。交互回归重点如下。

- 前台冷启动播放开场，开机静默启动、托盘唤醒、最小化恢复及后台回收界面后重开均跳过开场。
- 日轮进入总览时回弹，静置后仅最大色块持续动。检查窗口按钮、趋势悬停、键盘日期切换和窄窗口。
- 涉及更新与存储时使用隔离安装目录和示例档案，核对升级、偏好、备份、开机自启和默认保留数据的卸载行为。

Windows 命令使用 PowerShell 7 `-NoProfile`。各平台均遵守 [AGENTS.md](../AGENTS.md) 和[集成边界](边界与溯源.md)。只通过官方 ActivityWatch 的本机 API 读取，不修改上游安装、配置或数据库。界面工作保留既有空闲裁剪、跨日切分和去重规则。

## 单独检出官网

在仓库根目录执行一次以下命令，把官网放在相邻目录。应用开发仍在原目录进行。

```sh
git worktree add -b codex/site-next ../HourInk-site origin/codex/gh-pages
git -C ../HourInk-site status --short --branch
```

页面入口是 `index.html`，布局和交互见 `site.css`、`mobile.css`、`site.js`。检查「更多信息 → 观看短片」按需加载横屏或竖屏片源、旋转时保留进度、末屏只剩一个下载按钮。官网已经发布的播放文件保留在 Pages 分支。

## 换机范围

Git 交接包括代码、文档、网站和宣传片生成工具。根目录、桌面端和宣传片工程分别安装依赖。重新安装开发环境无需复制旧机器的依赖目录、编译缓存、素材母版或草稿。真实使用记录、个人偏好、备份和凭据不随 Git 迁移。需要迁移自己的历史时，在原机「设置 → 存储」创建并校验备份，单独私下转移。
