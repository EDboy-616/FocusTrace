# FocusTrace v0.8.6 · Windows x64

2026-12-21 · [GitHub Releases](https://github.com/EDboy-616/FocusTrace/releases/tag/v0.8.6) · Windows x64 · 未签名

## 从速览回到正在看的页面

单击托盘图标，在小窗顶部点 **打开主窗口**。如果主窗口还在，FocusTrace 会恢复这个窗口，保留原来的页面和筛选。若界面已被释放，会新建一个主窗口。即使用时数据还在加载，也可以打开主窗口。

原来的快捷入口仍可用。点击总时长进入全天总览，点击应用行直接查看对应应用。[查看四套主题下的速览](images/quick-view.png)

## 设置从右侧滑出

点击顶栏齿轮或按 Ctrl + 逗号，左侧可直接切换外观、启动、同步、存储和关于。点模糊背景、右上角 × 或按 Esc 即可回到原页面。菜单或确认框打开时，Esc 先取消当前操作。

- 数据来源和退出方式的选项跟随主题、强调色、明暗和字号。下方空间不足时，菜单向上打开。
- 同步间隔、后台同步和电池选项在暂不可用时保留位置。备份路径、许可和诊断信息直接显示。
- 点击顶栏记录状态直达同步面板。脉冲代表 ActivityWatch，对勾表示记录正常。暂停时星流静止，断开时星流中间留空。悬停或键盘聚焦可读到状态说明。

[![深色同步面板](images/settings-sync.png)](images/settings-sync.png)

## 显示与数据

修复 Windows 175% 缩放下反复移动窗口后的高度偏差。此次界面调整保留原有空闲裁剪、跨日切分与去重规则。选择本机记录后，首次读取仍需授权。收回授权后保留已同步的历史。

## 下载与校验

[下载安装包](https://github.com/EDboy-616/FocusTrace/releases/download/v0.8.6/FocusTrace-Setup-0.8.6-win-x64.exe) · [下载 SHA-256 校验文件](https://github.com/EDboy-616/FocusTrace/releases/download/v0.8.6/FocusTrace-Setup-0.8.6-win-x64.exe.sha256)

安装包共 206,714,047 字节。在下载目录用 PowerShell 7 运行以下命令。

```pwsh
(Get-FileHash -Algorithm SHA256 -LiteralPath '.\FocusTrace-Setup-0.8.6-win-x64.exe').Hash
```

结果应为 `5C2E9B879DD86418B0E4E9A3907D3C3F3E2BB3D67FA654E2498576FCA85F8228`。若不一致，请停止安装并重新下载。

## 从 v0.8.5 升级

1. 在旧版「数据与同步」点「立即同步」，再到「隐私与存储」创建并校验备份。
2. 运行新版安装包，直接更新原安装目录。开启「随应用启停」时，升级期间采集会短暂停止。
3. 打开 FocusTrace，在「关于」确认版本为 v0.8.6。检查原记录和备份，再点「立即同步」，确认窗口与空闲两路时间继续推进。

本次实机验证覆盖 v0.8.5 安装版。使用更早的便携版时，请先保留原目录和数据备份。构建、使用和备份说明见 [Windows 桌面版文档](../desktop/README.md)。
