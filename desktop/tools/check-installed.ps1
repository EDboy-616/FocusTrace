# 仅用于已完成交互式全新安装、允许读取、启用记录的本机。只读，不输出活动标题。
#Requires -Version 7.0
$ErrorActionPreference = 'Stop'
$version = (Get-Content -Raw -LiteralPath "$PSScriptRoot\..\package.json" | ConvertFrom-Json).version
$root = Join-Path $env:LOCALAPPDATA 'Programs\FocusTrace'
$exe = Join-Path $root 'FocusTrace.exe'
$config = Join-Path $env:LOCALAPPDATA 'FocusTrace\config'
$aw = Join-Path $env:LOCALAPPDATA 'Programs\ActivityWatch\aw-qt.exe'
if ($root -notlike 'C:\*' -or (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -ne $version) {
    throw '安装位置或版本不匹配'
}
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in 'Programs','DesktopDirectory') {
    $link = Join-Path ([Environment]::GetFolderPath($folder)) 'FocusTrace.lnk'
    if (!(Test-Path -LiteralPath $link) -or $shell.CreateShortcut($link).TargetPath -ne $exe) {
        throw "快捷方式异常 $link"
    }
}
$tray = Get-Content -Raw -LiteralPath "$config\tray.json" | ConvertFrom-Json
$policy = Get-Content -Raw -LiteralPath "$config\recording.json" | ConvertFrom-Json
if ($tray.sample -ne $false -or $policy.stopped) { throw '预期正在记录本机数据' }
$resident = @(Get-Process -Name FocusTrace -ErrorAction SilentlyContinue | Where-Object Path -eq $exe)
$managers = @(Get-CimInstance Win32_Process -Filter "Name='aw-qt.exe'")
if ($managers.Count -ne 1 -or $managers[0].ExecutablePath -ne $aw -or $managers[0].CommandLine -notmatch '\s--no-gui(\s|$)') {
    throw '预期只有一个无界面采集实例'
}
$login = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run').FocusTrace
$state = & "$root\win-unpacked\resources\Recording.exe" query
if ($policy.mode -eq 'background') {
    $scheduler = New-Object -ComObject 'Schedule.Service'
    $scheduler.Connect()
    $task = $scheduler.GetFolder('\').GetTask('FocusTrace.Recorder.' + [Security.Principal.WindowsIdentity]::GetCurrent().User.Value)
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
"FocusTrace $version · ActivityWatch $($info.version) · 安装目录、快捷方式、$($policy.mode) 模式、进程归属、两路同步通过"
