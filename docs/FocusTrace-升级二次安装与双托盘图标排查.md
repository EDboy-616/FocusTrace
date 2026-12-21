# 升级路径二次安装与双托盘图标排查

**2026-12-22 · Windows x64 · v0.8.6 本机实测**

从旧版（v0.5.3）直接安装 v0.8.6 后发现两个体验问题：软件内再次出现「安装 ActivityWatch」，且任务栏多出一个独立的 ActivityWatch 托盘图标。本文记录排查结论与可行方案，未改动任何代码。

## 现象一：升级安装后软件内还要再装一次

### 复现路径

1. 机器上已有 FocusTrace v0.5.3（未装过 ActivityWatch，也没有其数据）。
2. 运行 v0.8.6 安装包。安装器首页检测到旧档案（`%LOCALAPPDATA%\TimeTrace\config\access.json` 或 `events.db`），进入「更新 FocusTrace」分支，主按钮文案为「更新 FocusTrace / 保留本机记录、同步偏好、读取权限和登录设置」——此分支不安装 ActivityWatch，仅当勾选单独的「一并安装并启动 ActivityWatch」复选框时才会安装。
3. 安装完成后打开软件，设置 → 数据与同步检测到本机服务不在（`installation === 'absent'`），出现「安装 ActivityWatch」按钮与「安装选项」提示。
4. 用户需要在软件内再确认一次安装，随后由 [component.cjs](../desktop/workers/component.cjs) 校验 SHA-256 并静默运行包内同一份官方安装器。

### 根因

- v0.8.0 安装方案将「升级」与「新装」分流：升级分支按设计不代替用户安装或启动采集组件（见 [v0.8.0 方案](FocusTrace-v0.8.0-安装与采集方案.md) 第 5 节），避免覆盖用户既有的退出选择。
- 但「从没装过 ActivityWatch 的旧版升级」这一场景没有专门的分支判断：只要旧档案存在就一律走「更新」，导致这类用户必然要在软件内二次确认。安装的包与校验值和安装器路径完全一致，不算重复下载，只是多一次确认。

### 结论

设计行为，非缺陷；但该场景体验不顺，属于 v0.8.x 的已知缝隙。修复方向（待后续版本实施，本文不改代码）：

- 升级分支里区分「旧版从未装过采集组件」与「旧版曾装过/曾选择不装」：前者可以直接把组件安装并入升级主路径，或把「一并安装」复选框改为默认勾选。
- 判断依据可用旧档案里是否留有采集组件相关配置（如 access.json 的授权代次、sync.json 是否本机模式），而非仅凭档案存在与否。

## 现象二：任务栏出现独立的 ActivityWatch 托盘图标

### 根因

aw-qt 有两种运行形态，托盘图标随启动参数变化：

| 启动方式 | 形态 | 托盘图标 |
| --- | --- | --- |
| `aw-qt.exe`（无参数） | GUI 模式，创建 QSystemTrayIcon（Modules 开关、Open Dashboard、Quit 等） | 有 |
| `aw-qt.exe --no-gui` | 仅终端输出，不建托盘；由调用方管理进程树 | 无 |

- 软件内「安装 ActivityWatch」走 [component.cjs 的 launch()](../desktop/workers/component.cjs)，当前**不带参数**启动 aw-qt，即 GUI 模式 → 出现官方托盘图标。
- 联动模式（设置 → 启动 → 退出 FocusTrace 时 → 随应用启停，v0.8.3 引入）由 Rust 常驻层用 `aw-qt --no-gui` 启动（见 [activitywatch.rs](../native/windows/src/activitywatch.rs)），配合 Windows 作业对象随 FocusTrace 退出整树结束 → 单托盘。
- 用户升级后未开启联动模式，因此看到 FocusTrace 托盘 + ActivityWatch 托盘两个图标。

### 可行方案（按侵入程度排序）

1. **现成功能，零改码**：手动开启「随应用启停」，先在 ActivityWatch 托盘退出当前实例，再重开 FocusTrace。仅本机生效，新装机仍默认双图标。
2. **改默认行为（推荐，待实施）**：软件内 launch() 也带 `--no-gui`，让 FocusTrace 安装的组件默认无独立图标，统一走托盘联动与退出询问路径。想用官方界面时用户仍可手动无参启动 aw-qt，两条路径天然兼容。注意联动退出、作业对象归属与「停止记录」恢复逻辑需按 [desktop/README.md](../desktop/README.md) 的边界核对。
3. **只藏图标**：需改 aw-qt 上游代码或注入，违反 AGENTS.md 红线（不改 AW 本体），不可行。

## 附：本机清理与重装记录

排查后按用户决定将本机两套软件全部卸载并清理（数据均为测试数据，其中 v0.5.3 隔离库 `TimeTrace-Prototype041` 一并删除，用户确认不要）。清理范围：两套官方卸载器、369 个 `%LOCALAPPDATA%` 数据目录（主数据、361 个 QA 沙箱、Preview 系列、rollback 包、activitywatch 嵌套数据）、计划任务 `TimeTrace-live`、开始菜单 URL、登录自启动项。验证七项（进程/安装目录/数据目录/注册表/自启动/任务/快捷方式）全部为零残留。

重装使用 [Release v0.8.6](https://github.com/EDboy-616/FocusTrace/releases/tag/v0.8.6) 安装包（206,714,047 字节，SHA256 `5C2E9B879DD86418B0E4E9A3907D3C3F3E2BB3D67FA654E2498576FCA85F8228`）。全新安装走「安装并开始记录」主路径，安装器与软件内只确认一次。
