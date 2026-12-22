[路线图](README.md) · [数据验证](01-数据验证.md) · [桌面与菜单栏](02-桌面与菜单栏.md) · [体验与发布](03-体验与发布.md) · [交接表](进度与交接.md)

# 在 Windows 上先完成什么

**W0–W5 已在 Windows 完成。** 下一项是 Mac 真机上的 M1.1。下表为开发顺序，实际完成情况见[交接表](进度与交接.md)。

| 编号 | 可在 Windows 交付的成果 | 依赖 | Mac 接手点 |
| --- | --- | --- | --- |
| W0 | 固定 v0.9.4 版本、测试范围和用时样例 | 现有代码 | M1.1 重跑同一输入 |
| W1 | 独立启动路径、档案隔离、只读授权及 IPC 限制 | W0 | M2.1 运行真正的桌面进程 |
| W2 | 合成事件、应用名和跨视图统计回归 | W0，可与 W1 并行 | M1.1 复跑，M1.2–M1.4 补实测差异 |
| W3 | 不依赖 Rust 宿主的调度、恢复及备份测试 | W1，可复用 W2 数据 | M2.3 验证真实休眠和恢复 |
| W4 | 共享页面、速览几何和交互测试 | 界面依赖 W1 的能力定义，定位可先做 | M2.2、M2.4、M3.1 实测系统交互 |
| W5 | 按平台、架构和用途拆分的资源清单及发布检查表 | 清单可先拆，随 W1–W4 补齐文件 | M2.1、M3.2–M3.4 实测依赖、能耗和安装包 |

## W0 · 可复现的 Windows 对照

在仓库根目录用 PowerShell 7（`pwsh -NoProfile`），使用已装好的根项目和 `desktop/` 两套依赖。新工作区可分别运行 `npm install` 和 `npm ci --prefix desktop`。以下各项独立记录通过数、跳过数或第一条失败。

```pwsh
git status --short --branch
git rev-parse 'v0.9.4^{commit}' HEAD
git diff --name-status v0.9.4..HEAD
node -p "JSON.stringify({node:process.version,arch:process.arch,abi:process.versions.modules})"
npm ls --depth=0
node --test test/source.test.mjs test/calendar.test.mjs test/timeline.test.mjs test/sync.test.mjs test/sampling.test.mjs test/range.test.mjs
node --test "test/*.test.mjs"
npm --prefix desktop run check:sqlite
```

六组核心测试包含在完整的 `test/` 测试集里。限定目录可避免 `npm test` 的自动发现把本机 `desktop/dist/` 下的临时脚本算进来。`check:sqlite` 仅检查本机 Electron 使用临时库写入、只读重开和完整性。W2 已将 [M1.1 内存用例](01-数据验证.md)固化为测试，以下命令可以单独复跑。

```pwsh
node --test --test-name-pattern="M1.1" test/macos-data.test.mjs
```

预期 1 项通过，两天各有一分钟，重放后新增、更新、删除均为零。

**隔离要求** · 使用内存库或随机临时档案、虚构事件和进程内注入的读接口。必须走 HTTP 时只连接测试自己启动的回环随机端口，记录请求方法和次数。测试端点未提供就失败或保持离线，不能回落到真实服务。不要启动 `live.mjs`、运行真实副本同步、安装器或操作 AW。已有 Windows 专用入口只做隔离回归。

## W1 · 先让授权脱离 Windows 启动流程

**第一个测试** · 给 `desktop/main/data.cjs` 注入临时档案、假的数据进程、时钟和只读来源。模拟 Mac 正式运行条件（没有 Windows 常驻进程，即 `resident=null`、`testing=false`），禁止任何真实进程启动和网络请求。依次执行首次授权、重启读取状态、撤权和再次授权，逐步核对返回值、`access.json` 与界面状态。

v0.9.4 中 `sync.control` 先调用 `setAccess` 写入授权，再调用 `recording.change('permission')`。`desktop/workers/recording.cjs` 在非测试且缺少 `resident` 时会抛出「需要桌面入口」。仅设置 QA 标记会跳过该检查。应先用测试复现，再将读取许可与 Windows 记录策略分离。

| 拆分位置 | Windows 上的改动与验收 |
| --- | --- |
| `desktop/main/index.cjs`、`desktop/main/preferences.cjs` | 在拼接路径和启动子进程前选平台。用模拟的 `appData` 测试正式、开发、QA 三个目录互不重叠。模拟 Mac 打包启动时即使没有 `LOCALAPPDATA` 也不会调用 `FocusTrace.exe`、管道、迁移或图标助手。诊断显示实际平台 |
| `desktop/main/data.cjs`、`desktop/main/monitor.cjs`、`desktop/workers/access.cjs` | Mac 只做读取授权与状态探测，离线也不加载 Windows 组件管理器。新档案未授权时不发事件请求，不能因已创建空库就获得授权。撤权使在途读取失效，迟到结果不写库。写授权失败时界面不报成功 |
| `desktop/preload/`、`desktop/ipc/index.cjs`、`shared/contracts/v1.cjs` | 主进程决定能力。隐藏不支持的按钮，并对直接发来的 `sync.control` 的 `start/install` 和 `window.recording` 的三种模式、`stop/resume` 拒绝执行。保留 `sync.control` 的暂停与恢复，以及缺口确认 `acknowledge`。继续校验发送窗口、主帧和参数 |

**落地与复测** · [平台入口](../../desktop/main/platform.cjs)在建档前选择路径、启动程序和记录管理能力。只读路径不加载 Windows 组件管理器。主进程、预加载和页面分别限制组件操作，保留缺口确认。Windows 保留原有管道、路径、旧档案授权迁移和三种记录模式。

在 Windows 项目根目录执行。第一个命令覆盖模拟平台和 IPC。第二个命令在临时目录注入 Mac 平台选择，走非 QA 的 Windows Electron 和真实数据进程。后三个命令用 Windows 源码入口、独立 QA 档案及模拟来源验证原流程。

```pwsh
node --test test/desktop-platform.test.mjs
node desktop/tools/check-readonly.mjs
node desktop/tools/check-onboarding.mjs --source
node desktop/tools/check-close.mjs --source
node desktop/tools/check-activity.mjs --source
```

## W2 · 用同一份合成事件核对数据

[跨视图测试](../../test/macos-data.test.mjs)使用内存 SQLite 和[模拟来源](../../test-support/activity-source.mjs)。模拟来源在随机回环端口响应只读 GET，支持按区间裁剪、倒序、条数限制和中断响应。测试调用正式的读取与同步代码，再用页面的 `prepare`、`periodData.model`、标题搜索和 `querySummary` 核对结果。[平台测试](../../test/desktop-platform.test.mjs)另验缺口确认后同一提示消失、新提示重新出现。运行时不需要安装或启动 AW。

```pwsh
node --test test/macos-data.test.mjs test/desktop-platform.test.mjs
```

W2 验收时两份文件合计 21 项，其中新加数据测试 11 项、缺口确认测试 1 项，另有 W1 的 9 项。实际服务字段和主机别名留待 M1.2 验证。

| 输入或故障 | 必须能核对的结果 |
| --- | --- |
| [M1.1](01-数据验证.md) 的 Safari 四分钟窗口，中间空闲两分钟 | 保留原内存样例，再从模拟原始 JSON 经 `readActivity`、`runSync` 到日视图、区间、搜索和速览。两天各 60,000 毫秒，重复导入增、改、删均为 0。区间和摘要按同一时区及截止点比较 |
| 中文名、空格、无标题、旧名 TimeTrace / 时迹、同名应用 | 核对 `design/app-names.js`、`src/aw-importer/range.mjs`、`shared/contracts/summary.cjs` 的筛选键和显示名。保留原始标识，不补 `.exe`。无标题仍计时，无法区分同名应用时不猜测身份 |
| 伪造主机更名、`.local`、远端同名桶、多候选、缺桶、空桶和异常时间 | 覆盖 `source.mjs` 的精确匹配、唯一归属与拒绝歧义。先保护不串机的行为，实际别名规则待 M1.2。身份检查成功、双桶可读、记录新鲜分别断言 |
| 跨午夜、夏令时 23/25 小时日、断线、七天未打开、响应截断 | 复用已有日历、同步和接口测试。检查断点、补读和幂等性，失败不能冒充新快照。确认同一 `gapId` 只消去该提示，保留重查，新缺口仍提示 |

跨视图测试要统一主机。可在隔离子进程加载模块前设置虚构的 `COMPUTERNAME`，或在内存库使用模块的 `hostName` 且不输出。单独给 `dayData` 传 `fixture` 不能保证区间查询读到同一组记录。保留 `sync.mjs` 原样，真机差异优先在来源适配层消化。

## W3 · 不依赖 Windows 宿主的同步与恢复

复用 `src/schedule.cjs`、`desktop/main/data.cjs`、`desktop/workers/{data,storage,protect,summary-cache}.cjs`。在 `test/{resident,desktop-data,protect}.test.mjs` 的模拟时钟和临时库基础上补无宿主场景。

- **调度** · 同时触发打开窗口、定时、手动和模拟唤醒，只执行一轮到期同步。自动关闭、暂停、后台禁用和电池限制分别测试。暂停后不再发起新任务，允许已开始的一轮收尾。撤权则取消读取。关窗保留菜单栏时仍按偏好排期。
- **恢复** · 独立入口只保存成功一轮的排期，重开后从数据库断点补读，离线保留旧截止，恢复后刷新两个窗口。速览继续使用内存摘要，失效后直接查库，暂不启用 Windows 常驻版的磁盘摘要缓存。
- **写入** · 在途任务遇到退出、进程中断、写锁竞争、备份和恢复时，验证只有一个写入者，请求能结束，损坏备份不覆盖原库。恢复成功后丢弃旧摘要并从恢复的库读取进度。

仅在 `managedRecording === false` 且没有 `resident` 时启用独立调度和备份保护。Windows 开发和 QA 入口也可能没有常驻进程，不能单凭这一点切换行为。共享调度器只新增等待在途任务的接口。

```pwsh
node --test test/desktop-schedule.test.mjs test/desktop-platform.test.mjs test/desktop-data.test.mjs test/resident.test.mjs test/protect.test.mjs
node desktop/tools/check-readonly.mjs
```

第一组包含模拟时钟和临时 SQLite 库测试。第二组在 Windows Electron 中模拟 Mac 平台选择，打开真实主窗与速览，验证离线、重连、换库和子进程中断。脚本只损坏临时档案内的测试备份，只中断自己启动的数据子进程。另跑 W0 的完整测试、SQLite 检查及 W1 的三项 Windows 源码检查。

## W4 · 在 Windows 上完成共享交互和定位计算

- **页面** · 为 `design/{desktop,desktop-settings,activity,guide,quick}.js` 提供模拟能力和状态。分别测未授权空页、无服务、缺桶、暂停、缺口、恢复和已有历史。Mac 不显示 Windows 标题栏按钮、组件安装与启停、任务计划或无法回读的登录开关。估算不可用时忽略已保存的开关，主窗、区间和摘要都只显示确认值。无图标保留名称和占位。
- **交互** · 用四主题 × 明暗两档检查主窗、速览、设置、键盘焦点和减少动态效果。覆盖顶部唤起保留筛选、总时长回总览、应用行定位，以及关闭窗口、暂停和退出三种独立动作。登录开关用模拟系统回读覆盖拒绝、待处理和外部变更。
- **几何** · 在 `desktop/main/position.cjs` 旁拆出图标下方居中策略，用 `test/tray.test.mjs` 覆盖多屏负坐标、工作区裁剪、图标失效及拔屏后的指针回退。实际焦点、刘海屏、Spaces 和 Retina 留给 M2.2。

保留 Windows 原有速览点击、关窗询问和圆角表现。涉及这些代码时，按 [v0.9.4 说明](../FocusTrace-v0.9.4-更新说明.md)在具备 Playwright Chromium 的环境追加源码级窗口检查，单独记录实测范围。

在仓库根目录复测。前两项使用模拟屏幕、合成记录与内存登录项。第三项使用临时 SQLite 和回环服务。后四项用 Windows 原入口的独立 QA 档案，另跑 W1 的首启、关窗与同步检查。若 Playwright 缺少默认 Chromium，可以将当前进程的 `PREVIEW_BROWSER` 指向已安装的 Chromium 可执行文件。

```pwsh
node --test test/runtime-refresh.test.mjs test/tray.test.mjs test/desktop-platform.test.mjs
node desktop/tools/check-macos-ui.mjs
node desktop/tools/check-readonly.mjs
node desktop/tools/check-tray.mjs --source
node desktop/tools/check-material.mjs --source
node desktop/tools/check-pop.mjs --source
node desktop/tools/check-displays.mjs --source
```

Mac 分支保留原生窗框，关窗时隐藏主窗以保留筛选。登录项只有在适配器能回读状态时才显示。W4 仅向临时测试入口注入适配器，实际系统接入留在 M3.1。Windows 的关窗偏好、记录模式、估算和四边定位沿用原路径。

## W5 · 先验资源清单，再上 Mac 打包

1. 从 `desktop/tools/pack-config.cjs` 与 `desktop/main/assets.cjs` 提取可单测的清单生成逻辑，显式输入平台、架构、正式或 QA 用途。Windows 上检查 `win32-x64`、`darwin-arm64`、`darwin-x64` 的预期清单，不承诺两种 Mac 架构都能运行。
2. 核对主进程、预加载、数据进程、共享契约、四主题、速览和许可。检查 HTML 引用及动态加载资源都有来源。`sync.mjs` 保持原字节。正式包去掉示例和来源切换器，示例 QA 包仍可加载。Windows 原清单和入口保持兼容。
3. Mac 清单排除 Windows 专有程序和构建步骤，详见 [M3.3](03-体验与发布.md)。用缺文件、架构错配、误带 Windows 资源和个人库的反例验证检查能失败。准备不同架构的安装、升级、回退和资源测量记录模板。Windows 不生成可发布的 Mac 包。

### W5 复测

从仓库根目录执行。第一项只需源码和 Node，后两项使用已安装的 `desktop/` 依赖。检查只在系统临时目录准备副本，不执行 `pack`、NSIS、原生模块重建或应用安装。

```pwsh
node --test test/pack-manifest.test.mjs
node desktop/tools/check-pack.mjs --list
node desktop/tools/check-pack.mjs --ui
```

[`createManifest`](../../desktop/tools/pack-manifest.cjs) 接收 `platform`、`arch` 和 `purpose`。每个目标都生成 `qa` 和 `release` 两份独立清单。Windows 的 `baseConfig(false)` 与 `baseConfig(true)` 分别沿用这两种用途，原入口、助手和后处理保持不变。Mac 不调用 Windows 构建入口。

| 目标 | 自有压缩模块 | SQLite 解包文件名 | 页面图标与许可 |
| --- | --- | --- | --- |
| win32-x64 | 38 | `win32-x64.node` | 原 ICO，项目许可随外部文件，安装版沿用原 AW 许可步骤 |
| darwin-arm64 | 30 | `darwin-arm64.node` | 项目 PNG，项目许可随资源 |
| darwin-x64 | 30 | `darwin-x64.node` | 项目 PNG，项目许可随资源 |

`--list` 输出文件来源、过滤器和解包路径。省略参数可只做预检。[`check-pack.mjs`](../../desktop/tools/check-pack.mjs) 使用真实 esbuild 和过滤器，核对原样复制的导入器、静态与动态引用、示例摘要及 SQLite 文件头。Windows 的 Rust 外层、编译生成的助手、安装器和第三方依赖全集不在本轮临时副本中。

`--ui` 追加宿主 Electron 检查。六组都使用随机 QA 档案，正式清单应进入未授权空页，示例清单应显示样例、加载应用页和速览摘要。目标 SQLite 文件放在单独的解包目录，运行使用宿主依赖。Windows 上不会加载 Mac 二进制或生成可发布的 Mac 包。Mac 真机使用[分架构记录模板](候选包与资源测量记录.md)重新验证。

每项完成后在[交接表](进度与交接.md)登记提交、命令、样本、结果与留给真机的项目。未运行的检查保留「未测」。
