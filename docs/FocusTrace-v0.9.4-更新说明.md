# FocusTrace v0.9.4 · 托盘速览

[Windows x64 正式版](https://github.com/EDboy-616/FocusTrace/releases/tag/v0.9.4) · [上一个正式版](https://github.com/EDboy-616/FocusTrace/releases/tag/v0.9.3)

单击任务栏右下角的 FocusTrace 图标，速览四角现在能透出后面的桌面。普通模式保留 14 DIP 圆角，底色、渐变和细边都画在卡片内。启用亚克力时，由 Windows 一起绘制材质和圆角，弧度随系统而定。如果在速览打开期间重新开启系统透明效果，下次打开速览时生效。

![蓝色测试底板上的左上角放大图。旧版有黑色方角，修复后沿圆弧直接露出蓝色。](images/quick-corners.png)

## 安装与升级

安装包未签名。已安装旧版时，可先在「设置 → 存储」创建备份，再运行新安装包进行原地升级。记录、授权、暂停和启动偏好保留。安装位置、首次授权和三种记录模式沿用 [v0.9.3 的安装流程](FocusTrace-v0.9.3-安装与验收.md#安装和更新)。

本次更新不改变统计和导入规则。官方 ActivityWatch 0.14.5 安装器与既有版本一致，来源及校验值见[组件说明](../desktop/tools/ActivityWatch.txt)。

## 验收范围

- 在 Windows 11 x64、175% 缩放下，使用示例数据和纯色底板比较四个圆角，排除紧贴圆弧的抗锯齿像素。旧版角外的 392 个采样点全部变色，修复后没有采样点变色。速览内容区仍为 336 × 296 DIP。
- 实机系统关闭了透明效果。测试进程内单独模拟允许透明效果，核对 Windows 的亚克力和原生圆角属性。未修改系统设置。
- 在 Chromium 中检查 100%、125%、150%、175% 和 200% 缩放下的浅色、深色和强制颜色。四套主题覆盖 192 组大小、字号和内容组合。
- 候选包通过托盘单击、双击、失焦、Esc、跳转和窗口回收检查。安装器展开文件通过关窗流程和快捷方式检查。核对速览代码与候选包一致，安装包不含示例数据。

在已准备好开发依赖和 Playwright Chromium 的工作区，可以直接检查当前源码。以下命令使用隔离的示例档案。

```pwsh
node desktop/tools/check-material.mjs --source
node desktop/tools/check-pop.mjs --source
node desktop/tools/check-displays.mjs --source
```
