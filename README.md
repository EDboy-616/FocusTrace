# TimeTrace · 时迹

> Windows 本机时间追踪：自动采集前台应用时长（浏览器到域名级），生成单文件 HTML 可视化日报。数据不出本机。

**状态**：M0 进行中——AW 引擎桥阶段（采集层复用 [ActivityWatch](https://github.com/ActivityWatch/activitywatch)，本项目当前只做「同步 + 报告管线」）。

## 当前架构（M0）

```
ActivityWatch（采集引擎，第三方的） → aw-importer（同步脚本） → SQLite events 表 → 报告管线（面积图日报）
```

## 文档

| 文档 | 内容 |
|---|---|
| [docs/小白指南.md](docs/小白指南.md) | 纯中文保姆版：装机/日常/排障，每步带可复制命令 |
| [docs/边界与溯源.md](docs/边界与溯源.md) | **改动边界红线**＋AW 上游同步流程＋资产溯源清单 |
| [docs/产品设计.md](docs/产品设计.md) | 产品原则 / 功能 / 结构 / 报告与仪表盘定稿规格 |
| [docs/技术实现.md](docs/技术实现.md) | 采集层 API 路线（M1 自研时的依据）＋同类项目调研 |
| [docs/开工前清单.md](docs/开工前清单.md) | M0 步骤 / 待拍板 / 设计遗留 |
| [docs/构思草案.md](docs/构思草案.md) | 立项思考与已知坑 |
| design/ | 概念稿（report-v3 为主形态定稿版） |

## 开发

```powershell
node src/aw-importer/live.mjs   # 实时服务（直读 AW + 内嵌每5分钟同步 + 托管速览页）→ localhost:5175
node src/aw-importer/sync.mjs   # 手动同步一次 AW → events（也可被 live.mjs 内嵌调用）
```

**新来的（或者换新电脑的）**：不用读英文文档，直接看 [docs/小白指南.md](docs/小白指南.md)——纯中文、每步带可复制的命令。想马上看今天用了啥：开机后打开 `http://localhost:5175/design/today.html`。

## 红线（产品原则，实现不得违背）

- 不上云、不联网、无账号、无遥测——数据不出这台电脑
- 不截屏、不记录键盘内容
- 不做移动端

---
「时迹」· 一天是一条河，不是一堆饼图。
