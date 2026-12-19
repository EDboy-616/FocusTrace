# make-shortcuts.ps1 · 一次性创建「时迹」快速入口（任务栏/开始菜单/桌面）
# 原理：指向一个本地 URL 快捷方式（浏览器秒开 5175 实时页），不新增任何常驻进程。
# 用法：右键「使用 PowerShell 运行」，或在 PowerShell 里执行： powershell -ExecutionPolicy Bypass -File scripts\make-shortcuts.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$url = 'http://localhost:5175/design/today-v2.html'
$icon = Join-Path $root 'design\assets\timetrace.ico'

# URL 快捷方式内容（.url 文件，Windows 原生支持，双击即用默认浏览器打开；IconFile 指向时迹专属图标）
$urlContent = @"
[InternetShortcut]
URL=$url
IconFile=$icon
IconIndex=0
"@

$targets = @(
  @{ dir = "$env:USERPROFILE\Desktop";        name = '时迹 · 今日.url' },
  @{ dir = "$env:APPDATA\Microsoft\Windows\Start Menu\Programs"; name = '时迹 · 今日.url' },
  @{ dir = "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"; name = '时迹 · 今日.url' }
)

foreach ($t in $targets) {
  if (-not (Test-Path $t.dir)) { New-Item -ItemType Directory -Path $t.dir -Force | Out-Null }
  $p = Join-Path $t.dir $t.name
  $urlContent | Out-File -FilePath $p -Encoding ASCII -Force
  Write-Output "已创建: $p"
}

Write-Output ''
Write-Output '完成。桌面/开始菜单/任务栏现在都有「时迹 · 今日」（专属时钟绿点图标），点击即开实时页。'
Write-Output '注：若图标一时没刷新，是 Windows 图标缓存所致——注销重登或等几分钟即好。'
