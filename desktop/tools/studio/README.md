# HourInk 48 秒宣传片工程

横屏 1920 × 1080，竖屏 1080 × 1920，均为 60 fps。这个工程可以从干净的仓库生成两套分镜、原创配乐、成片、封面和本地播放器。产品界面使用 [HourInk 离线示例](../../../design/today-v4.html)，字标和猫标从[品牌曲线](../signature.mjs)读取。渲染过程不启动桌面应用，不连接 ActivityWatch，也无需下载旧母版。

## 首次使用

准备 Node.js 24、Python 3、支持 WebGL 2 的 Chromium 和带有 libx264、AAC、ebur128 的 FFmpeg。渲染工具使用独立依赖。Windows 使用 PowerShell 7，Mac 可用 zsh。以下命令从仓库根目录开始。

```sh
cd desktop/tools/studio
npm ci
npx playwright install chromium --no-shell
```

Windows 继续执行以下命令。已安装的 Chrome/Chromium 可通过环境变量 `PREVIEW_BROWSER` 指定可执行文件。FFmpeg 默认从 PATH 读取，也可以通过 `FFMPEG` 指定可执行文件。

```powershell
python -m venv .venv
./.venv/Scripts/python.exe -m pip install -r requirements.txt
npm run capture
npm run preview
npm run audit
./.venv/Scripts/python.exe score.py
npm run render
./.venv/Scripts/python.exe check.py
```

在 macOS 上预期的等价命令如下。当前只在 Windows 上验证过全流程。不同系统的中文字体、浏览器版本和 GPU 会影响排版、纹理和抗锯齿，请先看预览再导出。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm run capture
npm run preview
npm run audit
.venv/bin/python score.py
npm run render
.venv/bin/python check.py
```

## 查看与检查

- `capture.mjs` 在独立浏览器中切换四主题、展开日轮、切换日期与应用、选择回看记录，生成 14 张双倍分辨率画面。仅在拍摄用的示例页面固定日轮纹样。界面结构改动后先检查 `build/plates` 和点击位置。
- `npm run preview` 输出 `build/h/sheet.jpg` 和 `build/v/sheet.jpg`。核对文字、图标、色块、光标和四张卡片的相对位置。预览使用较低分辨率。
- `npm run audit` 分别检测两种构图的四卡展开过程，记录卡片深度、最小间距和边缘留白，结果在各自的 `geometry.json` 中。
- `score.py` 合成 48 kHz 立体声配乐和点击声。修改时间轴时同步调整脚本里的点击时间及 `check.py` 的检查点。
- `npm run render` 渲染两个方向并调用 `master.mjs` 封装。打开 `build/output/index.html` 可切换横竖版并按章节播放。同一目录下有两份 MP4、PNG 封面和 SHA-256 清单。
- `check.py` 核对文件校验值、音轨、时长、帧率、尺寸和每版的 2,880 帧，记录黑帧、亮度变化和十处音效的编码偏移。复查 `build/check.json` 和 `build/*-fan-check.jpg`。
- 生成物都在 Git 忽略的 `build/` 内。再次渲染会覆盖同名分镜和导出文件。工程不会自动推送或替换线上视频。

## 修改镜头

`engine.js` 提供 Three.js 相机、灯光、字体和卡片。横竖构图、转场和动作在 `studio.js` 中，各场景的计时从分镜起点开始。

| 秒数 | 函数 | 动作 |
| --- | --- | --- |
| 0–4 | opening | 1.50 秒点击猫标 |
| 4–12 | day | 8.00 秒展开其他应用 |
| 12–20 | week | 15.00、17.50 秒切换日期 |
| 20–28 | orbit | 22.50、25.50 秒切换应用 |
| 28–36 | journal | 30.50、33.50 秒选择记录 |
| 36–42 | four | 38.00 秒展开四张主题卡 |
| 42–44 | privacy | 42.50 秒锁扣落下 |
| 44–48 | close | 月牙、字标和「看见时间的去向」 |

按秒指定检查位置或分镜起点。`h` 为横屏，`v` 为竖屏。转场会同时出现相邻两幕，改动交界处时请重渲染两侧分镜。已有两套完整分镜和配乐时可单独运行封装命令。

```sh
node render.mjs h proof 1.5,8,15,22.5,30.5,38,40,47.9
node render.mjs v still 17.6,38.5
node render.mjs v encode 36,42,44
node master.mjs
```

旧的 [40 秒版脚本](../hourink-film.mjs) 保留用于历史版本。示例中的第三方应用名称与图标归各自权利人所有，详见[许可与素材来源](../../../docs/HourInk-许可与来源.md)。
