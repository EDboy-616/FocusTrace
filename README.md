# TimeTrace · 时迹

> Windows 本机时间追踪：自动记录前台应用时长（浏览器到域名级），实时可视化。**数据不出本机，不截屏，不记键盘。**

[![状态](https://img.shields.io/badge/阶段-M0·AW引擎桥-257de0)](#) [![采集引擎](https://img.shields.io/badge/采集引擎-ActivityWatch%20v0.14.4-00a888)](https://github.com/ActivityWatch/activitywatch)

---

## ⚡ 快速启动（新电脑克隆之后，看这里就够了）

**前提**：装了 [Node.js LTS](https://nodejs.org) 和 [ActivityWatch](https://activitywatch.net)（都在运行中）。

```powershell
# 1. 拿到代码
git clone https://github.com/EDboy-616/TimeTrace.git
cd TimeTrace

# 2. 装依赖（一次性）
npm install

# 3. 启动实时服务（一个命令，包办全部：实时页面 + 每5分钟自动同步数据）
node src\aw-importer\live.mjs
```

浏览器打开 [时迹 · 单日视图](http://localhost:5175/design/today-v4.html)。用「潮汐」看每小时的用时起伏，用「手札」按时间回顾一天，用「星轨」追溯各应用的使用轨迹，用「日轮」看时间分配。四个视图共用日期、时段和外观设置。

右上角「设置」可选择明暗模式、皮肤、四档字号、启动视图和减少动态效果。偏好保存在当前浏览器。皮肤默认随视图配色，也可以指定统一的颜色。系统启用减少动态效果时优先遵循系统设置。数据来源可临时切换到[示例数据](http://localhost:5175/design/today-v4.html?demo)，普通链接默认使用本机记录。

单日视图每分钟检查一次本机同步情况，页面隐藏时暂停检查。服务每 5 分钟同步一次，页面展示已同步到时迹的记录。明细显示到秒，按需显示窗口标题。应用图标优先使用本机 `reports/day-icons/` 下的可选 PNG，缺失时用首字母或首字代替。

单日视图按浏览器当前时区显示。把鼠标悬停在日期上可查看时区及当天总长度。更换时区会重新划分本地日期，跨午夜的时间分别计入两天。夏令时回拨时，¹ 和 ² 分别标记第一次、第二次出现的同一钟点。统计使用真实经过的时长。最近几分钟的记录可能随窗口延长或空闲状态回填而增减。

**核对已同步用时**　运行 `node scripts/check-day.mjs YYYY-MM-DD HH:mm`，默认按本机时区核对从当天起点到指定时分之前的记录。可追加 `--tz=Asia/Shanghai` 指定时区。省略时间可核对已结束的整天。脚本只读本机 ActivityWatch（5600）和时迹（5175）接口，不输出窗口标题。退出码 0 表示每段的应用、起止时间均匹配，1 表示存在差异，2 表示无法完成核对。核对结果衡量同步一致性，不能据此判断人的专注程度。

**设为开机自启（可选，一次）**：管理员 PowerShell 里跑

```powershell
schtasks /create /tn "TimeTrace-live" /tr "node.exe D:\你的路径\TimeTrace\src\aw-importer\live.mjs" /sc onlogon /rl limited /f
```

之后就不用管了：开机自动起服务，数据自动同步，页面随时打开随时看。

> 📖 **看不懂英文/路径？** 完全没关系：[docs/小白指南.md](docs/小白指南.md) 是纯中文保姆版，每一步带可复制的命令，从装 Node.js 开始教。
> 🔄 **ActivityWatch 出新版怎么跟？** [docs/边界与溯源.md](docs/边界与溯源.md) §二，四步换新不丢数据。

## 日常使用（就一个动作）

| 想看什么 | 去哪看 |
|---|---|
| 按天回顾、按时段查看应用占比 | `http://localhost:5175/design/today-v4.html` |
| 当前窗口和实时秒表（旧版） | `http://localhost:5175/design/today-v3.html` |
| 采集员（AW）还在工作吗 | `http://localhost:5600`（AW 自带管理页） |
| 想暂停记录（开会/演示） | 托盘 AW 小图标右键 → 暂停 |
| 想彻底删除 | 停自启任务 + 删两个文件夹，零残留（见小白指南） |

## 架构（一句话版）

```
ActivityWatch（采集，别人的成熟软件，只读）
   → aw-importer（本项目：live.mjs 实时服务 + 每5分钟同步进自己的 SQLite）
      → /api/day → today-v4.html（已同步的单日记录，扣除已识别的空闲）
      → /api/live → today-v3.html（实时页面）
```

**改动边界红线**：AW 程序与数据**零改动、零 fork、零补丁**——我们只通过它公开的本机 API 只读数据。详见 [docs/边界与溯源.md](docs/边界与溯源.md)。

## 文档

| 文档 | 内容 |
|---|---|
| [docs/小白指南.md](docs/小白指南.md) | 纯中文保姆版：装机/日常/排障，每步带可复制命令 |
| [docs/边界与溯源.md](docs/边界与溯源.md) | **改动边界红线**＋AW 上游同步流程＋资产溯源清单 |
| [docs/产品设计.md](docs/产品设计.md) | 产品原则 / 功能 / 结构 / 报告与仪表盘定稿规格 |
| [docs/技术实现.md](docs/技术实现.md) | 开发路线与精度验收，依次推进同步精度、界面分析、Windows 封装和性能优化 |
| [docs/开工前清单.md](docs/开工前清单.md) | M0 步骤 / 待拍板 / 设计遗留 |
| [docs/构思草案.md](docs/构思草案.md) | 立项思考与已知坑 |
| design/ | 概念稿（report-v3 为主形态定稿版） |

## 开发命令

```powershell
node src\aw-importer\live.mjs   # 实时服务（直读 AW + 内嵌每5分钟同步 + 托管速览页）
node src\aw-importer\sync.mjs   # 手动同步一次 AW → events（live.mjs 已内嵌，一般不用手动）
npm test                         # 隔离测试同步、数据库和时区计算
npx serve design                # 只想看设计稿不启动服务时用
```

---
「时迹」· 一天是一条河，不是一堆饼图。
