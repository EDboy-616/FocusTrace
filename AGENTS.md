# TimeTrace 项目开发规则

HourInk 当前的 Windows 维护范围、macOS 真机验证计划、官网分支和宣传片工程见[开发交接](docs/DEVELOPMENT.md)。

以下规则适用于整个仓库及参与开发、测试、打包和维护的所有 Agent。

## 必须保持 ActivityWatch 采集核心原样

**系统级采集交给官方原版 ActivityWatch（AW）。所有开发和优化只在 TimeTrace 自有外壳中进行。**

- 禁止修改、派生、打补丁或替换 AW 的底层实现，包括 `aw-server`、`aw-watcher-window`、`aw-watcher-afk` 和其他上游组件。不得另写系统级采集器绕过 AW。
- 不改动 AW 安装目录（本项目为 `downloads/aw/`）、配置和数据目录（包括 `%LOCALAPPDATA%/activitywatch/`）。不得直接操作 AW 数据库。
- 仅通过 AW 公开的本机 API 只读获取数据。不得向 AW 写入、修改或删除事件。需要保存的统计、分类、标注和偏好只写入 TimeTrace 自有存储。

## 在 TimeTrace 内实现需求

- 可以优化界面、时间线、统计分析、只读接口适配、本地 SQLite 查询、桌面封装、托盘和自启动。性能优化或引入 Rust 也必须遵守上述边界。
- 界面调整不得顺带改变 `src/aw-importer/sync.mjs` 中的空闲裁剪、跨日切分和去重规则。
- 如果上游 API 变化，调整 TimeTrace 的适配层。如果某项需求必须改动 AW 才能实现，停止该部分工作，说明限制并提出外壳层可行的方案。
- 交付前核对改动范围。AW 安装目录已被 Git 忽略，不能仅凭 `git status` 判断其中的文件是否被改动。

相关说明见 [边界与溯源](docs/边界与溯源.md)。
