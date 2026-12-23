# HourInk · 许可、名称与素材来源

核对对象为 HourInk v1.0.0 Windows x64。此表记录技术核验结果，商标注册和法律意见另计。

## 名称和图形

- 产品统一写作 **HourInk**，英文大写 H 和 I。中文界面使用「看见时间的去向」。不加 ®，不宣称拥有相关域名或得到其他厂商认证。
- 本仓库改名前，GitHub 按仓库名检索 HourInk 未见同名结果。搜索范围有限，已有 [Hourlink 计时项目](https://github.com/kentahgoo3-del/Hourlink)。初查的 WIPO 文字结果只作线索。新加坡 our.ink（40202629432V）需按号复核，尚未独立确认其最新状态。
- [WIPO 全球品牌数据库](https://www.wipo.int/en/web/global-brand-database/index)与[国际检索指引](https://www.wipo.int/en/web/madrid-system/how_to/search/index)可作为起点。中国境内文字、读音、图形及类似商品尚未完整查验。公开推广前可在[中国商标网](https://sbj.cnipa.gov.cn/)核对 HourInk、Hour Ink、HourLink、our.ink、近音拼写及蜷睡猫、螺旋尾巴、月牙和手写字标的组合图形。先按可下载软件核对第 9 类，如提供在线软件服务，再按实际服务核对第 42 类。申请与否需权利人决定。
- [08 图形原稿和定稿](brand/HourInk-E08/README.md)与[E 字标溯源](brand/HourInk-E/README.md)保存用户提出的方向、AI 辅助绘制的 SVG 曲线及选款记录。[生成脚本](../desktop/tools/marks.mjs)验证路径并输出应用资源。猫与手写字标不依赖外部字体、旧 ft 图形或下载图标。尚未完成国内文字和图形近似检索。
- 原有 [MIT 声明](../LICENSE)与 © 2026 EDboy-616 保留。Windows 属性采用 EDboy-616。安装包没有数字签名，发行者字段无法代替证书。

## ActivityWatch

HourInk 独立开发，无 ActivityWatch 官方背书。仅通过上游公开回环接口只读取得活动。安装包保留官方程序原样，审核对象为 [0.14.5 Windows x64 classic 发行包](https://github.com/ActivityWatch/activitywatch/releases/tag/v0.14.5)。SHA-256 为
`c0472170ba204adcf0385fa28370f8308473ad69f6f09d9e48aa19538b53aa7b`。

- 上游主仓库使用 [MPL 2.0](https://github.com/ActivityWatch/activitywatch/blob/v0.14.5/LICENSE.txt)。按 [Mozilla MPL 2.0 第 3.2 节](https://www.mozilla.org/en-US/MPL/2.0/)提供对应源码定位、可获得方式与许可。保留组件原声明及署名。安装目录附 [ActivityWatch.txt](../desktop/tools/ActivityWatch.txt) 和 [LICENSE.ActivityWatch.txt](../desktop/tools/LICENSE.ActivityWatch.txt)。
- 对应源码为 [v0.14.5 和固定子模块](https://github.com/ActivityWatch/activitywatch/tree/v0.14.5)，可执行 `git clone --recursive --branch v0.14.5 https://github.com/ActivityWatch/activitywatch.git`。根据 [.gitmodules](https://github.com/ActivityWatch/activitywatch/blob/v0.14.5/.gitmodules)核对仓库地址，不能仅使用 GitHub 自动生成的主仓库 ZIP。
- 核对固定提交的 aw-client、aw-core、aw-qt、aw-server、aw-server-rust、aw-watcher-afk、aw-watcher-window、aw-notify-rs 等许可标记为 MPL-2.0。可选的 aw-watcher-input 使用其 [pyproject.toml](https://github.com/ActivityWatch/aw-watcher-input/blob/58c440321c228bb5c62b27cd8e87adb603df651d/pyproject.toml)声明。不同平台和可选模块的实际组合由上游构建决定。未逐个审计上游打包器中所有嵌套二进制与可选插件的传递许可。

## 构建与分发

| 范围 | 来源、处理和复核位置 |
| --- | --- |
| HourInk 外壳 | 原 MIT 全文在 win-unpacked/LICENSE.HourInk.txt 与 THIRD-PARTY.txt。无品牌改名导致的权利转移。 |
| Electron 45.5.0 | 原版发行目录内 LICENSE.electron.txt 和 LICENSES.chromium.html 保留 Electron、Chromium 及其第三方声明。 |
| Node 运行依赖 | @js-temporal/polyfill 0.5.1（ISC）、better-sqlite3 13.2.0（MIT）、jsbi 4.3.2（Apache-2.0）、node-addon-api 8.9.2（MIT）。随包汇总各自上游许可全文。SQLite 的[公共领域声明](https://sqlite.org/copyright.html)单独列出。 |
| Rust | cargo tree --locked --edges normal 列出 serde_json、serde_core、itoa、memchr、zmij、windows-sys、windows-link。可选 MIT 时采用 MIT 并收录全文。标准库的工具链声明复制为 Rust-library.html。 |
| 安装器 | NSIS 对应工具目录的 COPYING 随包汇总。构建用的 electron-builder、编译器、Playwright、FFmpeg 不作为应用运行时再分发。 |
| 系统文字与图标 | 应用按系统字体栈渲染，不配发字体文件。影片使用本机字体栅格化文字，参考[微软字体使用说明](https://learn.microsoft.com/typography/fonts/font-faq)。应用图标由用户设备本地读取。示例页面使用字母和文字，产品名仅为示例记录。 |
| 影片与声音 | 由 [离线示例画面](../desktop/tools/hourink-film-views.mjs)、[分镜脚本](../desktop/tools/hourink-film.mjs)与[合成配乐](../desktop/tools/hourink-score.mjs)生成。没有导入原宣传片、商业音乐、采样包或真实桌面录屏。 |

构建时，[notices.cjs](../desktop/tools/notices.cjs)读取实际 npm 锁文件、Rust 依赖和本机安装工具声明。安装目录的 THIRD-PARTY.txt 为可离线查阅的文本。更换平台、原版安装器或依赖后应重新核对。此清单没有替代对新版本全部传递授权的审查。
