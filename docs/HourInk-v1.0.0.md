# HourInk v1.0.0 · 看见时间的去向

FocusTrace 正式更名为 **HourInk**。四套主题，四种读懂一天的方式。记录和偏好继续留在这台电脑上。

**[下载 HourInk v1.0.0 · Windows x64](https://github.com/EDboy-616/HourInk/releases/download/v1.0.0/HourInk-Setup-1.0.0-win-x64.exe)**　·　[校验文件](https://github.com/EDboy-616/HourInk/releases/download/v1.0.0/HourInk-Setup-1.0.0-win-x64.exe.sha256)　·　[在线体验](https://edboy-616.github.io/HourInk/)

## 老用户请手动升级一次

**FocusTrace v0.9.5 及更早版本**的更新器无法跟随仓库改名后的跳转。建议先在「设置 → 存储」创建并校验备份，然后直接运行上面的安装包。**无需卸载旧版**，安装会沿用原有的记录、分类、偏好和备份。已安装 v1.0.0 测试包的用户也请手动覆盖一次。

从这个正式版开始，在「设置 → 关于」就能检查更新。有新版时，点击「下载最新版」，下载完成后选择「重启并更新」即可，只需重启应用。

## 这一版有什么新变化

- **看一眼今天**　日轮用色块呈现用时占比，潮汐显示忙闲起伏，手札按时段读，一颗星球对应一个应用。总览有了持续的小动效，切走或收进托盘时暂停，支持「减少动态效果」。
- **从一周看到一条记录**　在趋势里对比每天的分布，进入应用查看用时，再从回看定位到应用、窗口标题或具体时刻。调整了选中样式、分隔线和页面之间的过渡。
- **新的桌面和托盘图标**　金色月牙下的小猫搭配手写字标。应用里的标识会根据底色自动调整对比度。开场可单击或按 Esc 跳过，点击左上角标识可以重播。单击托盘看今日速览，双击回到主窗口。

## 安装与校验

仅提供 Windows x64 安装包。安装包未做代码签名，Windows 可能提示未知发布者。请从本发布页下载，核对文件名和 SHA-256。

```text
e642d6eac0563685b88db82cbc7c41a5489a27910d3ce8f0f30b5d30b319a707  HourInk-Setup-1.0.0-win-x64.exe
```

首次使用请阅读记录授权说明。HourInk 是独立项目，使用官方原版 ActivityWatch 记录前台应用、窗口标题与空闲状态，通过本机接口只读获取数据。暂停 HourInk 同步不会停止 ActivityWatch 记录。

## 本地数据和回退

安装位置沿用 `%LOCALAPPDATA%\Programs\FocusTrace`，个人档案仍在 `%LOCALAPPDATA%\FocusTrace`。卸载默认保留这些记录、备份和设置。请勿勾选删除个人数据或卸载 ActivityWatch，除非确实要进行该操作。

需要退回时，先备份，再从 Windows 卸载 HourInk 并保留数据，运行 [v0.9.5 发布包](https://github.com/EDboy-616/HourInk/releases/tag/v0.9.5)。重新核对「设置 → 启动」与读取授权。卸载会清理本应用的启动项。

[许可与来源](HourInk-许可与来源.md) · [验收范围](HourInk-验收.md) · [开场预览](images/hourink-intro.gif) · [上架素材](HourInk-上架文案.md)
