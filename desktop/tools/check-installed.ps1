# 仅用于已完成交互式全新安装、允许读取、启用记录的本机。只读，不输出活动标题。
#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$version = (Get-Content -Raw -LiteralPath "$PSScriptRoot\..\package.json" | ConvertFrom-Json).version
$root = Join-Path $env:LOCALAPPDATA 'Programs\FocusTrace'
$exe = Join-Path $root 'HourInk.exe'
$config = Join-Path $env:LOCALAPPDATA 'FocusTrace\config'
$aw = Join-Path $env:LOCALAPPDATA 'Programs\ActivityWatch\aw-qt.exe'
if ($root -notlike 'C:\*' -or (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -ne $version) {
    throw '安装位置或版本不匹配'
}
$shell = New-Object -ComObject WScript.Shell
$explorer = New-Object -ComObject Shell.Application
foreach ($folder in 'Programs','DesktopDirectory') {
    $link = Join-Path ([Environment]::GetFolderPath($folder)) 'HourInk.lnk'
    if (!(Test-Path -LiteralPath $link)) { throw "缺少快捷方式 $link" }
    $entry = $shell.CreateShortcut($link)
    $item = $explorer.NameSpace((Split-Path $link)).ParseName('HourInk.lnk')
    if ($entry.TargetPath -ne $exe -or $entry.Arguments -or $entry.IconLocation.Split(',')[0] -ne $exe -or
        $item.ExtendedProperty('System.AppUserModel.ID') -cne 'local.focustrace') {
        throw "快捷方式异常 $link"
    }
}
# 等待 Windows Shell 刷新刚创建的菜单项，检查应用目录中的名称和身份。
for ($retry=0; $retry -lt 15; $retry++) {
    $matchesFound = @($explorer.NameSpace('shell:AppsFolder').Items() | Where-Object {
        $_.Name -like 'HourInk*' -and $_.ExtendedProperty('System.AppUserModel.ID') -ceq 'local.focustrace'
    })
    if ($matchesFound.Count -eq 1 -and $matchesFound[0].Name -ceq 'HourInk') { break }
    Start-Sleep -Milliseconds 500
}
if ($retry -eq 15) { throw 'Windows 应用目录中未找到唯一的 HourInk 入口' }
$tray = Get-Content -Raw -LiteralPath "$config\tray.json" | ConvertFrom-Json
$policy = Get-Content -Raw -LiteralPath "$config\recording.json" | ConvertFrom-Json
if ($tray.sample -ne $false -or $policy.stopped) { throw '预期正在记录本机数据' }
$resident = @(Get-Process -Name HourInk -ErrorAction SilentlyContinue | Where-Object Path -eq $exe)
$managers = @(Get-CimInstance Win32_Process -Filter "Name='aw-qt.exe'")
if ($managers.Count -ne 1 -or $managers[0].ExecutablePath -ne $aw -or $managers[0].CommandLine -notmatch '\s--no-gui(\s|$)') {
    throw '预期只有一个无界面采集实例'
}
$login = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run').HourInk
$state = & "$root\win-unpacked\resources\Recording.exe" query
if ($policy.mode -eq 'background') {
    $scheduler = New-Object -ComObject 'Schedule.Service'
    $scheduler.Connect()
    try { $task = $scheduler.GetFolder('\').GetTask('HourInk.Recorder.' + [Security.Principal.WindowsIdentity]::GetCurrent().User.Value) } catch { $task = $scheduler.GetFolder('\').GetTask('FocusTrace.Recorder.' + [Security.Principal.WindowsIdentity]::GetCurrent().User.Value) }
    if ($state -ne 'running' -or $login -or $task.GetInstances(0).Count -ne 1 -or
        $task.GetInstances(0).Item(1).EnginePID -ne $managers[0].ProcessId -or !$task.Definition.Triggers.Item(1).Enabled) {
        throw '后台记录任务异常'
    }
} elseif ($state -ne $policy.mode -or $resident.Count -ne 1 -or $managers[0].ParentProcessId -ne $resident[0].Id -or
          (($policy.mode -eq 'login') -ne ($login -eq ('"'+$exe+'" --tray')))) {
    throw '联动进程或启动项异常'
}
$base = 'http://127.0.0.1:5600/api/0'
$info = Invoke-RestMethod "$base/info" -TimeoutSec 5 -MaximumRedirection 0
if ($info.version -ne 'v0.14.5') { throw '采集服务版本不匹配' }
$buckets = (Invoke-RestMethod "$base/buckets/" -TimeoutSec 5 -MaximumRedirection 0).PSObject.Properties.Name
$last = (Get-Content -Raw -LiteralPath "$config\sync.json" | ConvertFrom-Json).lastSync
foreach ($channel in 'window','afk') {
    if ($buckets -notcontains "aw-watcher-$($channel)_$($info.hostname)" -or !$last.ok -or !$last.channels.$channel) {
        throw "未确认 $channel 的本机记录，请在完成首次同步后复查"
    }
}
"HourInk $version · ActivityWatch $($info.version) · 安装目录、快捷方式、$($policy.mode) 模式、进程归属、两路同步通过"
