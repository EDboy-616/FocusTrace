# HourInk v1.0.2 · 自动备份与托盘速览优化

已安装 HourInk v1.0.0 或 v1.0.1 的用户可以打开「设置 → 关于」，点击「检查更新」，下载后选择「重启并更新」。升级前建议到「设置 → 存储」创建并校验一份备份。

[下载 Windows x64 安装包](https://github.com/EDboy-616/HourInk/releases/download/v1.0.2/HourInk-Setup-1.0.2-win-x64.exe)　·　[下载 SHA-256 校验文件](https://github.com/EDboy-616/HourInk/releases/download/v1.0.2/HourInk-Setup-1.0.2-win-x64.exe.sha256)

## 这次更新了什么

- **可选的每日自动备份。** 在「设置 → 存储」开启，默认关闭。数据进程启动时检查，距上次自动备份满 24 小时才会再创建。可保留 1 至 3 份，默认 3 份。调低份数会立即清理多余的旧自动备份。
- **备份更容易管理。** 可以打开备份目录、查看备份类型、识别损坏的备份并确认删除。手动备份不参与自动清理。恢复前单独保留回退点，恢复成功后保留最近两份。
- **托盘速览更快。** 打开小窗时同步准备摘要，减少等待。后台生成摘要时减少重复查询和内存占用。单击查看速览、双击打开主窗口的操作保持不变。
- **简化设置。** 只在需要时显示自动备份保留份数，合并重复的存储说明，保留危险操作确认。

## 手动升级与校验

使用 FocusTrace v0.9.5 或更早版本的用户请手动下载并覆盖安装，无需先卸载。原有记录、偏好和备份会保留。安装包尚未进行 Windows 代码签名，手动安装前可核对 SHA-256。

```text
2ace719ac5e85302af624055ba6a0e4ab1f1e93d9de9b6674d5d689b516cc962  HourInk-Setup-1.0.2-win-x64.exe
```

[使用指南](https://github.com/EDboy-616/HourInk/blob/v1.0.2/docs/小白指南.md)　·　[许可与来源](https://github.com/EDboy-616/HourInk/blob/v1.0.2/docs/HourInk-许可与来源.md)　·　[完整改动](https://github.com/EDboy-616/HourInk/compare/v1.0.1...v1.0.2)
