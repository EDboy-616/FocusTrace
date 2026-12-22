#Requires -Version 7.4
# 测试只向本次随机 QA 窗口发送消息，不操作系统托盘中的其他实例。
param(
    [ValidateSet('smoke', 'bench', 'soak')] [string]$Mode = 'smoke',
    [switch]$LocalData,
    [ValidateRange(1,86400)] [int]$IdleSeconds = 1800
)

$ErrorActionPreference = 'Stop'
$id = [guid]::NewGuid().ToString('N')
$directory = Join-Path $env:LOCALAPPDATA "TimeTrace-QA-$id"
$log = Join-Path $directory 'native.jsonl'
$class = "TimeTrace.Resident.041.$id"
$version = (Get-Content -Raw -LiteralPath "$PSScriptRoot/../package.json" | ConvertFrom-Json).version
$output = if ($env:TIMETRACE_STAGE -eq '1') { '../dist/candidate' } else { '../dist' }
$relative = "$output/v$version/FocusTrace.exe"
$program = (Resolve-Path (Join-Path $PSScriptRoot $relative)).Path
$ui = (Resolve-Path (Join-Path (Split-Path $program) 'win-unpacked/FocusTrace.exe')).Path
$events = [Collections.Generic.List[object]]::new()
$hwnd = [IntPtr]::Zero
$resident = $null
if (Test-Path -LiteralPath $directory) { throw 'QA 目录已存在，停止' }
if ($LocalData) {
    node (Join-Path $PSScriptRoot 'native-fixture.mjs') $id
    if ($LASTEXITCODE -or !(Test-Path -LiteralPath (Join-Path $directory 'data/events.db') -PathType Leaf)) {
        throw '未能准备合成数据'
    }
} else {
    [void](New-Item -Path $directory -ItemType Directory)
}
Set-Content -LiteralPath (Join-Path $directory 'tray.json') -Value '{"closeAction":"tray"}' -Encoding utf8
$launch = @{
    FilePath = $program
    WorkingDirectory = $directory
    Environment = @{
        TIMETRACE_QA = $id
        TIMETRACE_QA_DATA = [string][int]$LocalData.IsPresent
        TIMETRACE_QA_AW = 'http://127.0.0.1:0'
        TIMETRACE_BENCH = '0'
        TIMETRACE_IDLE_BENCH = '0'
    }
    WindowStyle = 'Hidden'
    PassThru = $true
}
if (!('FocusTraceNativeTest' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class FocusTraceNativeTest {
    [DllImport("user32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    public static extern IntPtr FindWindowW(string name, string title);
    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", ExactSpelling=true)]
    public static extern bool PostMessageW(IntPtr hwnd, uint msg, UIntPtr key, IntPtr value);
}
'@
}

function Test-ResidentWindow {
    if (!$resident -or $resident.HasExited) { return $false }
    $window = [FocusTraceNativeTest]::FindWindowW($class, $class)
    if ($window -eq [IntPtr]::Zero) { return $false }
    [uint32]$owner = 0
    [void][FocusTraceNativeTest]::GetWindowThreadProcessId($window, [ref]$owner)
    if ($owner -ne $resident.Id) { throw '无法确认 QA 窗口所属进程' }
    $script:hwnd = $window
    return $true
}

function Send-ResidentMessage([int]$Key, [int]$Mouse = 0) {
    if (!(Test-ResidentWindow)) { throw 'QA 托盘未运行' }
    $message = if ($Mouse) { 0x8000 + 39 } else { 0x8000 + 41 }
    if (![FocusTraceNativeTest]::PostMessageW($hwnd, $message, [UIntPtr]$Key, [IntPtr]$Mouse)) {
        throw '托盘消息未送达'
    }
}

function Read-ResidentEvents {
    if (![IO.File]::Exists($log)) { return }
    $stream = [IO.File]::Open($log, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
    $reader = [IO.StreamReader]::new($stream)
    try { $lines = $reader.ReadToEnd().Split("`n") } finally { $reader.Dispose() }
    for ($i = $events.Count; $i -lt $lines.Length; $i++) {
        if (!$lines[$i].EndsWith('}')) { break }
        $entry = ConvertFrom-Json -InputObject $lines[$i]
        $events.Add($entry)
        if ($entry.event -in @('main','quick') -and $entry.gpu -eq $false) { throw '硬件加速未开启' }
        if ($entry.event -eq 'error') { throw "界面报告错误，见 QA 日志第 $($i+1) 行" }
    }
}

function Wait-ResidentEvent([string]$Name, [int]$From, [int]$Timeout = 9000) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        Read-ResidentEvents
        while ($From -lt $events.Count) {
            $entry = $events[$From++]
            if ($entry.event -eq $Name) { return $entry }
        }
        if ($resident.HasExited) { throw "等待 $Name 时托盘提前退出" }
        Start-Sleep -Milliseconds 25
    } while ($timer.ElapsedMilliseconds -lt $Timeout)
    throw "等待 $Name 超时，最近事件：$(($events | Select-Object -Last 6).event -join ', ')"
}

function Invoke-ResidentAction([int]$Key, [string]$Expected) {
    Read-ResidentEvents
    $start = $events.Count
    Send-ResidentMessage $Key
    Wait-ResidentEvent $Expected $start
}

function Wait-UiExit([int]$ProcessId) {
    $process = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
    if ($process -and $process.Path -eq $ui -and !$process.WaitForExit(10000)) {
        throw "界面进程 $ProcessId 未退出"
    }
}

function Close-ResidentWindow([switch]$Main, [switch]$Cold) {
    $start = $events.Count
    $closed = if ($Main) { Invoke-ResidentAction 4 'closed-main' } else { Invoke-ResidentAction 3 'closed-card' }
    if ($Cold) {
        $exit = Wait-ResidentEvent 'exit' $start 15000
        if ($exit.pid -ne $closed.pid) { throw '收到其他界面实例退出消息' }
        Wait-UiExit $closed.pid
    }
}

function Test-ResidentSmoke {
    # 模拟通知区回调，走真实的单双击组合，不发送系统鼠标输入。
    Send-ResidentMessage 1 0x201
    Send-ResidentMessage 1 0x202
    Start-Sleep -Milliseconds 90
    Send-ResidentMessage 1 0x203
    Send-ResidentMessage 1 0x202
    [void](Wait-ResidentEvent 'main' 0)
    [void](Invoke-ResidentAction 6 'settings')
    if ($events.event -contains 'quick') { throw '双击时意外显示速览' }
    # First close dismisses the modal only. The same UI must remain available.
    Send-ResidentMessage 4
    Start-Sleep -Milliseconds 550
    Read-ResidentEvents
    if ($events.event -contains 'closed-main') { throw '设置打开时误关主窗口' }
    Close-ResidentWindow -Main -Cold
    Write-Host '双击直接进入主窗口、打开设置及完整回收通过'

    $start = $events.Count
    $second = Start-Process @launch
    if (!$second.WaitForExit(6000) -or $second.ExitCode -ne 0) { throw '重复启动未正确退出' }
    $main = Wait-ResidentEvent 'main' $start
    if (!(Test-ResidentWindow)) { throw '单实例唤醒失败' }
    $start = $events.Count
    Send-ResidentMessage 1 0x201
    Send-ResidentMessage 1 0x202
    $quick = Wait-ResidentEvent 'quick' $start
    if ($quick.pid -ne $main.pid) { throw '主窗口已在运行却启动了另一个界面进程' }
    [void](Invoke-ResidentAction 9 'closed-card')
    # 跳过托盘失焦后的防误触间隔
    Start-Sleep -Milliseconds 280
    [void](Invoke-ResidentAction 1 'quick')
    [void](Invoke-ResidentAction 8 'closed-card')
    Close-ResidentWindow -Main -Cold
    Write-Host '重复启动、单击、失焦及 Esc 关闭通过'

    foreach ($jump in @(@(11,'apps'), @(10,'overview'))) {
        [void](Invoke-ResidentAction 1 'quick')
        $start = $events.Count
        [void](Invoke-ResidentAction $jump[0] $jump[1])
        [void](Wait-ResidentEvent 'closed-card' $start)
        Close-ResidentWindow -Main -Cold
    }
    Write-Host '主窗口不在时从应用和总时长进入对应页面通过'

    $before = Invoke-ResidentAction 7 'main'
    Send-ResidentMessage 12
    Wait-UiExit $before.pid
    $after = Invoke-ResidentAction 7 'main'
    if ($after.pid -eq $before.pid) { throw '模拟崩溃后没有重新创建界面进程' }
    Write-Host '界面异常退出后托盘仍可恢复主窗口'
}

function Measure-ResidentWindows([string]$Label, [int]$Count, [switch]$Cold, [switch]$Main) {
    $previous = 0
    if (!$Cold) {
        # 先触发一次冷启动，后面的复用数据不包含首次打开。
        $previous = (Invoke-ResidentAction 1 'quick').pid
        Close-ResidentWindow
    }
    $durations = foreach ($index in 1..$Count) {
        $shown = if ($Main) { Invoke-ResidentAction 7 'main' } else { Invoke-ResidentAction 1 'quick' }
        if ($null -eq $shown.ms -or $shown.ms -le 0) { throw '缺少有效内容帧耗时' }
        if ($previous -and ((!$Cold) -ne ($shown.pid -eq $previous))) { throw "$Label 第 $index 次进程复用情况异常" }
        $previous = $shown.pid
        [double]$shown.ms
        Close-ResidentWindow -Main:$Main -Cold:($Cold -or $index -eq $Count)
    }
    $sorted = @($durations | Sort-Object)
    $p50 = $sorted[[math]::Ceiling($Count * 0.50) - 1]
    $p95 = $sorted[[math]::Ceiling($Count * 0.95) - 1]
    Write-Host "$Label  $Count 次，P50 $p50 ms，P95 $p95 ms，最大 $($sorted[-1]) ms"
}

function Assert-UiReleased {
    # 界面父 PID 消失后，另外核对之前记录的图形和辅助进程。
    $uiIds = @($events | ForEach-Object { $_.pid; $_.processes } | Where-Object { $_ })
    $alive = Get-CimInstance Win32_Process -Filter "Name='FocusTrace.exe' OR Name='WindowsIcons.exe'" |
        Where-Object { ($_.ProcessId -in $uiIds -or $_.ParentProcessId -in $uiIds) -and
            $_.ExecutablePath -in @($ui,(Join-Path (Split-Path $ui) 'resources/WindowsIcons.exe')) }
    if ($alive) { throw '仍有界面、图形、数据或辅助进程未退出' }
}

function Measure-ResidentIdle {
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $baseline = $null
    $checks = if ($IdleSeconds -gt 60) { 0,60,$IdleSeconds } else { 0,$IdleSeconds }
    foreach ($second in $checks) {
        while ($clock.Elapsed.TotalSeconds -lt $second) {
            $delay = [Math]::Min(30000, [Math]::Ceiling($second*1000 - $clock.Elapsed.TotalMilliseconds))
            if ($delay -gt 0 -and $resident.WaitForExit([int]$delay)) { throw '静置期间托盘意外退出' }
        }
        if (!(Test-ResidentWindow)) { throw '静置期间托盘窗口异常' }
        Assert-UiReleased
        $counter = Get-Process -Id $resident.Id
        $processMs = $counter.TotalProcessorTime.TotalMilliseconds
        $elapsed = $clock.Elapsed.TotalMilliseconds
        $raw = & (Join-Path $PSScriptRoot 'resident-memory.ps1') -RootId $resident.Id -Samples 8
        $rows = @($raw | ConvertFrom-Json)
        $rows | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $directory "idle-$second.json") -Encoding utf8
        $appRows = @($rows | Where-Object name -NotLike 'aw-*')
        if ($appRows.Count -lt 3 -or @($appRows | Where-Object pid -NE $resident.Id).Count) {
            throw '静默时仍有子进程或工作集样本不足'
        }
        $aw = ($rows | Where-Object name -Like 'aw-*' | Measure-Object private -Sum).Sum / $appRows.Count
        $workspace = $appRows | Measure-Object private -Average -Maximum
        $committed = ($appRows | Measure-Object commit -Average).Average
        if (!$baseline) { $baseline = @{ cpu = $processMs; writes = $appRows[0].writes; at = $elapsed } }
        $delta = $processMs - $baseline.cpu
        $cpu = if ($second) { 100 * $delta / ($elapsed - $baseline.at) / [Environment]::ProcessorCount } else { 0 }
        [pscustomobject]@{
            seconds = $second
            avgMiB = [math]::Round($workspace.Average / 1MB, 3)
            peakMiB = [math]::Round($workspace.Maximum / 1MB, 3)
            commitMiB = [math]::Round($committed / 1MB, 3)
            awMiB = [math]::Round($aw / 1MB, 3)
            totalMiB = [math]::Round(($workspace.Average + $aw) / 1MB, 3)
            cpuPercent = [math]::Round($cpu, 6)
            cpuMs = $delta
            writeBytes = $appRows[0].writes - $baseline.writes
        } | ConvertTo-Json -Compress | Tee-Object -FilePath (Join-Path $directory 'idle.jsonl') -Append
    }
}

Write-Host "QA $id  $Mode  LocalData=$($LocalData.IsPresent)"
try {
    $resident = Start-Process @launch -ArgumentList '--tray'
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while (!(Test-ResidentWindow)) {
        if ($resident.HasExited -or $timer.ElapsedMilliseconds -gt 6000) { throw '无法找到 QA 托盘' }
        Start-Sleep -Milliseconds 30
    }
    switch ($Mode) {
        'smoke' { Test-ResidentSmoke }
        'bench' {
            Measure-ResidentWindows '冷启动速览' 10 -Cold
            Measure-ResidentWindows '冷启动主窗口' 5 -Main -Cold
            Measure-ResidentWindows '连续打开速览' 50
        }
        'soak' {
            Measure-ResidentWindows '连续打开速览' 50
            Measure-ResidentIdle
        }
    }
    Read-ResidentEvents
} finally {
    if (Test-ResidentWindow) {
        Send-ResidentMessage 5
        if (!$resident.WaitForExit(15000)) { throw "本次 QA 托盘未退出，PID $($resident.Id)" }
        if ($events.Count) { Wait-UiExit $events[-1].pid }
        Assert-UiReleased
        Write-Host 'QA 托盘及界面进程已退出'
    }
}
