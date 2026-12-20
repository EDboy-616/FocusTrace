#Requires -Version 7.4
# 只有 check-handoff.mjs 能配置本次随机测试实例。标准输入关闭时一并退出托盘。
param([Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{32}$')][string]$Identity)
$ErrorActionPreference = 'Stop'
$class = "TimeTrace.Resident.041.$Identity"
$directory = Join-Path $env:LOCALAPPDATA "TimeTrace-QA-$Identity"
$entry = if ($env:TIMETRACE_STAGE -eq '1') { '../dist/candidate/v0.4.1/TimeTrace.exe' } else { '../dist/v0.4.1/TimeTrace.exe' }
$program = (Resolve-Path (Join-Path $PSScriptRoot $entry)).Path
$ui = (Resolve-Path (Join-Path (Split-Path $program) 'win-unpacked/TimeTrace.exe')).Path
if ($Identity -cnotmatch '^[a-f0-9]{32}$' -or $env:TIMETRACE_QA -cne $Identity -or
    $env:TIMETRACE_QA_DATA -ne '1' -or $env:TIMETRACE_QA_HANDOFF -ne '1' -or
    $env:TIMETRACE_QA_AW -cnotmatch '^http://127\.0\.0\.1:[0-9]{1,5}$' -or
    $env:AW_BASE -cne $env:TIMETRACE_QA_AW -or
    !(Test-Path -LiteralPath (Join-Path $directory 'data/events.db') -PathType Leaf)) {
    throw '请用 check-handoff.mjs 创建测试环境'
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class HandoffTest {
    [DllImport("user32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern IntPtr FindWindowW(string name, string title);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", ExactSpelling=true)]
    static extern bool PostMessageW(IntPtr hwnd, uint msg, UIntPtr key, IntPtr value);
    public static bool Send(string name, uint expected, uint key) {
        var window = FindWindowW(name, name);
        uint pid;
        return window != IntPtr.Zero && GetWindowThreadProcessId(window, out pid) != 0 &&
               pid == expected && (key == 0 || PostMessageW(window, 0x8000 + 41, (UIntPtr)key, IntPtr.Zero));
    }
}
'@

$scope = @{ TIMETRACE_QA = $Identity; TIMETRACE_QA_DATA = '1'; TIMETRACE_QA_HANDOFF = '1'
    TIMETRACE_QA_AW = $env:TIMETRACE_QA_AW; AW_BASE = $env:TIMETRACE_QA_AW }
$resident = Start-Process -FilePath $program -ArgumentList '--tray' -WorkingDirectory $directory `
    -WindowStyle Hidden -Environment $scope -PassThru
try {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while (![HandoffTest]::Send($class, $resident.Id, 0)) {
        if ($resident.HasExited -or $timer.ElapsedMilliseconds -ge 7000) { throw '无法找到 QA 托盘' }
        Start-Sleep -Milliseconds 25
    }
    [Console]::WriteLine('ready')
    while ($null -ne ($line = [Console]::ReadLine())) {
        if ($resident.HasExited) { throw 'QA 托盘提前退出' }
        if ($line -match '^retired( [0-9]+)+$') {
            foreach ($number in $line.Substring(8).Split(' ')) {
                $child = Get-Process -Id ([int]$number) -ErrorAction SilentlyContinue
                if ($child -and $child.Path -eq $ui -and !$child.WaitForExit(6000)) {
                    throw '检测到未退出的测试进程'
                }
            }
        } elseif ($line -notmatch '^(1|3|4|7|10)$' -or ![HandoffTest]::Send($class, $resident.Id, [uint32]$line)) {
            throw 'QA 操作未送达'
        }
        [Console]::WriteLine('ok')
    }
} finally {
    if (!$resident.HasExited -and (![HandoffTest]::Send($class, $resident.Id, 5) -or !$resident.WaitForExit(20000))) {
        throw 'QA 托盘未能退出'
    }
}
