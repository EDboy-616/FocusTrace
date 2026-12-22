#Requires -Version 7.4
# 只有 check-handoff.mjs 能配置本次随机测试实例。标准输入关闭时一并退出托盘。
param([Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{32}$')][string]$Identity)
$ErrorActionPreference = 'Stop'
$class = "TimeTrace.Resident.041.$Identity"
$directory = Join-Path $env:LOCALAPPDATA "TimeTrace-QA-$Identity"
$version = (Get-Content -Raw -LiteralPath "$PSScriptRoot/../package.json" | ConvertFrom-Json).version
$output = if ($env:TIMETRACE_STAGE -eq '1') { '../dist/candidate' } else { '../dist' }
$entry = "$output/v$version/FocusTrace.exe"
$program = (Resolve-Path (Join-Path $PSScriptRoot $entry)).Path
$ui = (Resolve-Path (Join-Path (Split-Path $program) 'win-unpacked/FocusTrace.exe')).Path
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
        return Post(name, expected, 0x8000 + 41, key);
    }
    public static bool Post(string name, uint expected, uint message, uint key) {
        var window = FindWindowW(name, name);
        uint pid;
        return window != IntPtr.Zero && GetWindowThreadProcessId(window, out pid) != 0 &&
               pid == expected && ((key == 0 && message == 0x8000 + 41) || PostMessageW(window, message, (UIntPtr)key, IntPtr.Zero));
    }
}
'@

$scope = @{ TIMETRACE_QA = $Identity; TIMETRACE_QA_DATA = '1'; TIMETRACE_QA_HANDOFF = '1'
    TIMETRACE_QA_AW = $env:TIMETRACE_QA_AW; AW_BASE = $env:TIMETRACE_QA_AW }
function Start-TestResident {
    $instance = Start-Process -FilePath $program -ArgumentList '--tray' -WorkingDirectory $directory `
    -WindowStyle Hidden -Environment $scope -PassThru
    $timer = [Diagnostics.Stopwatch]::StartNew()
    while (![HandoffTest]::Send($class, $instance.Id, 0)) {
        if ($instance.HasExited -or $timer.ElapsedMilliseconds -ge 7000) { throw '无法找到 QA 托盘' }
        Start-Sleep -Milliseconds 25
    }
    return $instance
}
$resident = Start-TestResident
try {
    [Console]::WriteLine('ready')
    while ($null -ne ($line = [Console]::ReadLine())) {
        if ($resident.HasExited) { throw 'QA 托盘提前退出' }
        if ($line -eq 'line-status') {
            Add-Type -AssemblyName System.Windows.Forms
            [Console]::WriteLine([System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus.ToString())
            continue
        } elseif ($line -eq 'login') {
            # 模拟第二次登录启动，只能静默退出，原托盘不得拉起界面。
            $other = Start-Process -FilePath $program -ArgumentList '--tray' -WorkingDirectory $directory `
                -WindowStyle Hidden -Environment $scope -PassThru
            if (!$other.WaitForExit(5000) -or $other.ExitCode -ne 0 -or
                ![HandoffTest]::Send($class,$resident.Id,0)) { throw '重复登录启动失败' }
            if (Get-CimInstance Win32_Process -Filter "ParentProcessId=$($resident.Id)") {
                throw '登录时出现多余子进程'
            }
        } elseif ($line -in 'sleep','wake','resume','source','clock','due') {
            # 仅向当前 QA 实例投递，禁止全局广播或切换系统电源。
            $keys = @{sleep=4; wake=18; resume=7; source=10; clock=0; due=3}
            $msg = switch ($line) { 'clock' { 0x001e } 'due' { 0x0113 } default { 0x0218 } }
            if (![HandoffTest]::Post($class,$resident.Id,$msg,$keys[$line])) { throw 'QA 系统消息未送达' }
        } elseif ($line -eq 'restart') {
            if ($resident.Path -ne $program -or ![HandoffTest]::Send($class, $resident.Id, 0)) {
                throw 'QA 实例不匹配'
            }
            # 保留由这个测试实例启动的后台任务，验证新托盘会等待交接。
            $resident.Kill()
            if (!$resident.WaitForExit(3000)) { throw 'QA 托盘未退出' }
            $resident = Start-TestResident
        } elseif ($line -match '^retired( [0-9]+)+$') {
            foreach ($number in $line.Substring(8).Split(' ')) {
                $child = Get-Process -Id ([int]$number) -ErrorAction SilentlyContinue
                if ($child -and $child.Path -eq $ui -and !$child.WaitForExit(6000)) {
                    throw '检测到未退出的测试进程'
                }
            }
        } elseif ($line -notmatch '^(1|3|4|7|10|13|14|15|16|17|18|19|20|21)$' -or ![HandoffTest]::Send($class, $resident.Id, [uint32]$line)) {
            throw 'QA 操作未送达'
        }
        [Console]::WriteLine('ok')
    }
} finally {
    if (!$resident.HasExited -and (![HandoffTest]::Send($class, $resident.Id, 5) -or !$resident.WaitForExit(20000))) {
        throw 'QA 托盘未能退出'
    }
}
