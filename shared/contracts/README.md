# TimeTrace API v1 · 原型约定

只传可序列化数据。调用成功返回 `{ok:true,data}`，失败返回 `{ok:false,error:{code}}`。当前只允许从主窗口顶层的 `timetrace://app/today-v4.html` 调用预加载桥。页面无法传入 SQL、文件路径、进程参数或自选 IPC 通道。

| 方法 | 权限与请求 | 成功示例 | 失败示例 |
|---|---|---|---|
| `timeTrace.records.getDay` | 单日只读，传入 `{"date":"2026-12-19","timeZone":"Asia/Shanghai"}` | 下方为响应节选 | `2026-02-30` 或未知时区返回 `INVALID_ARGUMENT` |
| `records.getDetails` | 单日同上，仅在用户展开标题明细时请求 | events 中附 title | 额外传 titles 返回 `INVALID_ARGUMENT` |
| `records.getRange` | 只读，传 `{"from":"2026-12-01","to":"2026-12-31","timeZone":"Asia/Shanghai"}`。含首尾，限单日、连续七日或完整自然月 | days 与 failed 分别返回成功日和失败日 | 两日范围返回 `INVALID_ARGUMENT` |
| `records.searchTitles` | 同范围，另传 query，可选 app 和 part，例如 `[480,720]`。仅供主动检索，关键词不进 URL | days 中包含命中的记录，另有 failed | 空白 query 返回 `INVALID_ARGUMENT` |
| `apps.getIcons` | 同单日，可附非负整数 since | 返回 items、revision、pending，版本相同时返回 `{"unchanged":true}` | 负数版本返回 `INVALID_ARGUMENT` |
| `sync.getStatus` | 主窗口只读，传 `{}`，不发起同步 | 本机模式含 mode、syncing、confirmedThroughMs、next、sync 和调度偏好 | `{"run":true}` 返回 `INVALID_ARGUMENT` |
| `sync.run` / `sync.visible` | 传 `{}`，分别为手动同步和前台到期检查。只写独立库 | 返回同上，检查 sync.ok、stale、pending 和 missing | 本机入口切到示例后返回 `FORBIDDEN` |
| `sync.setPreferences` | 只写桌面偏好，传 `{"key":"automatic","value":true}` ，automatic、background、battery 只接受布尔值，minutes 只接受 1、5、15、30 | 返回更新后的状态，onBattery 表示当前供电情况 | startup 或未知选项返回 `INVALID_ARGUMENT` |
| `desktop.startup()` | 主窗口查询登录启动，传布尔值时设置当前打包版的固定路径和 `--tray` 参数。QA 仅模拟 | `{"ok":true,"data":{"enabled":false}}` | 同名异路径或无法回读时返回 `UNAVAILABLE` |
| `timeTrace.window.openMain` | 主窗口唤醒自身。省略参数或传 `{}`，复用重复启动的显示逻辑 | `{"ok":true,"data":{"visible":true}}` | 来自子框架或其他窗口的请求返回 `FORBIDDEN`，多余参数返回 `INVALID_ARGUMENT` |

单日响应节选仅显示第一条。完整示例有 17 条，合计 16,560,000 毫秒。时间段左闭右开，时间戳为 UTC 整数毫秒。应用沿用样本标识，普通结果没有窗口标题。偏移表的 at 是距当日起点的实际分钟，offset 东正西负，单位为分钟。

```json
{
  "ok": true,
  "data": {
    "date": "2026-12-19", "timeZone": "Asia/Shanghai",
    "startMs": 1797609600000, "endMs": 1797696000000,
    "dayMinutes": 1440, "offsets": [{"at": 0, "offset": 480}],
    "events": [{"startMs": 1797642600000, "endMs": 1797647040000, "app": "wps.exe"}]
  }
}
```

以上方法均在 `window.timeTrace` 下。无记录时成功返回空 events。错误示例为 `{"ok":false,"error":{"code":"INVALID_ARGUMENT"}}`。数据进程失败返回 `DATA_UNAVAILABLE`，超时返回 `TIMEOUT`，正在退出或请求数达到上限返回 `UNAVAILABLE`。同步接口返回成功仅表示调用完成，读取结果时需检查内层 sync。AW 离线时可读取已保存快照。

## v0.4.1 原型中的托盘与同步交接

- 顶层 Rust 程序拥有托盘和本次登录会话的单实例锁。仅向它启动的界面进程开放本机管道。首次命令随子进程传入，后续命令包括序号、时间及速览、关闭速览、主窗口或设置等动作。只接受匹配当前序号的空闲通知。管道不传递应用记录、标题或数据库路径。
- 正常运行时，界面进程与单次后台取数任务轮流持有调度权。双方共用独立用户目录中的 `sync.json`，`lastStart` 为上轮开始时的 Unix 毫秒数，`lastSync` 保存确认时间与成功、离线或待确认状态。以库中 `confirmed_until` 为准，缓存与其一致时才采用缓存状态。
- 后台按需读取官方本机接口，使用同一统计服务。后台读取有 5 秒整轮期限，超时不提交未完成的记录。界面主动查看时可以补查一次，速览仅接收刷新通知和新的无标题摘要。保持下方 v1 权限，不公开调用后台任务、指定路径或获取任意网址的方法。
- 原型保留关闭到托盘选项，旧的画质和窗口保留时长设置不再控制原型。登录启动接口返回 `UNAVAILABLE`。下文的 `memory`、`saver`、`restart` 供旧版与独立 Electron 验收继续使用。

## v0.4 桌面与速览

主窗口通过 `timeTrace.desktop.update({view,theme,skin,font,motion,estimates})` 通知外观和估算偏好。可附加 `system` 布尔值表示跟随系统明暗。保存窗口设置时传 `retain` 布尔值与 `memory` 的 low、balanced 或 fast，可同时传 `saver` 布尔值。响应中 `restart` 表示省内存模式是否需要重启才能生效。数据源从主框架地址判断。`desktop.listen` 接受回调，供设置、同步状态、关窗清理、总览和应用定位使用，返回取消监听函数。

速览独占临时会话、预加载桥和主框架校验。它只获得 `window.quickView`，没有标题、原始事件、任意日期、同步写入、网页设置或文件访问接口。

| 速览方法 | 权限、结果和限制 |
|---|---|
| `getSummary()` | 只读当前日。主进程固定时区、数据源与估算开关。成功返回外观、sample、paused 和 summary。示例 total 为 16560000，delta 为 -2160000。无同期时 delta 为 null。total、delta、hourly、各项 ms 的单位均为毫秒。through 为 ISO 确认截止或 null |
| `total()` / `app(1)` | 恢复主窗口并打开今日总览或索引为 1 的应用。只接受 0 至 4 的整数，主进程验证当前摘要并解析应用标识。过期或不存在的项返回 INVALID_ARGUMENT |
| `close()` | 只关闭速览 |
| `listen(update)` | 接收同步和外观更新，返回取消监听函数 |

速览首次填充内容后发送一次 `quick-rendered` 事件。隔离的预加载脚本等首帧绘制后通知主进程显示窗口。页面无权改变窗口形状或读取桌面坐标。

内部 `records.getSummary` 在数据进程内使用今日和昨日的无标题数据，向主进程返回排名前五、分时合计和每小时统计。速览展示前三项。跨窗口调用失败为 `FORBIDDEN`。暂停同步后调用 `sync.run` 返回 `PAUSED`。复现命令为 `npm --prefix desktop run check:tray` 和 `node --test test/tray.test.mjs`。

在仓库根目录运行 `node --test test/desktop.test.mjs test/desktop-data.test.mjs`。打包后运行 `npm --prefix desktop run check:data`，以合成数据对照 HTTP 和桌面 IPC。详见[复现步骤](../../desktop/README.md)。
