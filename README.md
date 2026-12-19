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

然后浏览器打开 **http://localhost:5175/design/today-v3.html** ——看到带秒表的「今日实时」页面就全通了。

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
| 今天用了啥（实时、带秒表） | `http://localhost:5175/design/today-v3.html` |
| 采集员（AW）还在工作吗 | `http://localhost:5600`（AW 自带管理页） |
| 想暂停记录（开会/演示） | 托盘 AW 小图标右键 → 暂停 |
| 想彻底删除 | 停自启任务 + 删两个文件夹，零残留（见小白指南） |

## 架构（一句话版）

```
ActivityWatch（采集，别人的成熟软件，只读）
   → aw-importer（本项目：live.mjs 实时服务 + 每5分钟同步进自己的 SQLite）
      → today-v3.html（实时页面） → 攒够数据后：面积图日报（design/report-v3.html 定稿）
```

**改动边界红线**：AW 程序与数据**零改动、零 fork、零补丁**——我们只通过它公开的本机 API 只读数据。详见 [docs/边界与溯源.md](docs/边界与溯源.md)。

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

## 开发命令

```powershell
node src\aw-importer\live.mjs   # 实时服务（直读 AW + 内嵌每5分钟同步 + 托管速览页）
node src\aw-importer\sync.mjs   # 手动同步一次 AW → events（live.mjs 已内嵌，一般不用手动）
npx serve design                # 只想看设计稿不启动服务时用
```

---
「时迹」· 一天是一条河，不是一堆饼图。
