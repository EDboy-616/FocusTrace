# 创建或更新FocusTrace的 Windows 入口，不启动额外服务。
# 用法  pwsh -NoProfile -File .\scripts\make-shortcuts.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$url = 'http://localhost:5175/design/today-v4.html'
$icon = Join-Path $root 'design\assets\timetrace.ico'

$content = @(
  '[InternetShortcut]'
  "URL=$url"
  "IconFile=$icon"
  'IconIndex=0'
)
$folders = @(
  [Environment]::GetFolderPath('DesktopDirectory')
  [Environment]::GetFolderPath('Programs')
  Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
)
foreach ($folder in $folders) {
  if (-not (Test-Path -LiteralPath $folder -PathType Container)) {
    New-Item -ItemType Directory -Path $folder -Force | Out-Null
  }
  $shortcut = Join-Path $folder 'FocusTrace · 今日.url'
  # Windows InternetShortcut 兼容 UTF-16，保留路径中的中文。
  Set-Content -LiteralPath $shortcut -Value $content -Encoding unicode
  Write-Output "已更新 $shortcut"
}
Write-Output '快捷方式打开本机记录。任务栏是否显示图标由 Windows 的固定状态决定。'
