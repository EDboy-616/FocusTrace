#Requires -Version 7.4
# 由 check-fresh.mjs 准备独立 QA 目录和回环地址。只记录数值，不读取窗口标题。
param([Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{32}$')][string]$Identity,
      [Parameter(Mandatory)][ValidateRange(1,30)][int]$Rounds,
      [Parameter(Mandatory)][int]$DriverId)
$ErrorActionPreference = 'Stop'
$directory = Join-Path $env:LOCALAPPDATA "TimeTrace-QA-$Identity"
$stop = Join-Path $directory 'fresh.stop'
$version = (Get-Content -Raw -LiteralPath "$PSScriptRoot/../package.json" | ConvertFrom-Json).version
$output = if ($env:TIMETRACE_STAGE -eq '1') { '../dist/candidate' } else { '../dist' }
$relative = "$output/v$version/FocusTrace.exe"
$program = (Resolve-Path (Join-Path $PSScriptRoot $relative)).Path
if ($env:TIMETRACE_QA -cne $Identity -or $env:TIMETRACE_QA_DATA -ne '1' -or
    $env:TIMETRACE_QA_AW -cnotmatch '^http://127\.0\.0\.1:[0-9]{1,5}$' -or
    !(Test-Path -LiteralPath (Join-Path $directory 'data/events.db') -PathType Leaf) -or
    (Test-Path -LiteralPath $stop) -or ![Environment]::Is64BitProcess) {
    throw '需要 check-fresh.mjs 提供全新隔离环境和 64 位 PowerShell'
}

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class FreshCounter {
    // Windows 11 x64, PROCESS_MEMORY_COUNTERS_EX2 in Psapi.h.
    [StructLayout(LayoutKind.Explicit, Size=96)]
    struct Counters {
        [FieldOffset(0)] public uint cb;
        [FieldOffset(72)] public ulong PrivateUsage;
        [FieldOffset(80)] public ulong PrivateWorkingSetSize;
    }
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Entry {
        public uint Size, Usage, Pid;
        public UIntPtr Heap;
        public uint Module, Threads, Parent;
        public int Priority;
        public uint Flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string Exe;
    }
    [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint id);
    [DllImport("kernel32.dll", ExactSpelling=true)] static extern bool Process32FirstW(IntPtr snapshot, ref Entry entry);
    [DllImport("kernel32.dll", ExactSpelling=true)] static extern bool Process32NextW(IntPtr snapshot, ref Entry entry);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint id);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")] static extern bool K32GetProcessMemoryInfo(IntPtr handle, ref Counters memory, uint size);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
    [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr handle, out long created, out long exited, out long kernel, out long user);
    [StructLayout(LayoutKind.Sequential)]
    struct IoCounters {
        public ulong ReadCount, WriteCount, OtherCount, ReadBytes, WriteBytes, OtherBytes;
    }
    [DllImport("kernel32.dll")] static extern bool GetProcessIoCounters(IntPtr handle, out IoCounters io);
    [DllImport("user32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    public static extern IntPtr FindWindowW(string name, string title);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint id);
    [DllImport("user32.dll", ExactSpelling=true)] static extern bool PostMessageW(IntPtr hwnd, uint msg, UIntPtr key, IntPtr value);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    delegate bool WindowCallback(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(WindowCallback callback, IntPtr data);

    public static bool Quit(string name, uint root) {
        var w = FindWindowW(name, name);
        uint id;
        return w != IntPtr.Zero && GetWindowThreadProcessId(w, out id) != 0 &&
            id == root && PostMessageW(w, 0x8000 + 41, (UIntPtr)5, IntPtr.Zero);
    }
    public class Sample {
        public long at;
        public ulong host, jobs, aw, commit;
        public bool visible;
        public List<uint> children = new List<uint>();
    }
    public static Sample Capture(uint root) {
        // Follow actual parent IDs so a concurrently running desktop version is excluded.
        var snapshot = CreateToolhelp32Snapshot(2, 0);
        if (snapshot == new IntPtr(-1)) throw new Exception("Snapshot unavailable");
        var parents = new Dictionary<uint,uint>();
        var aw = new List<uint>();
        try {
            var p = new Entry { Size = (uint)Marshal.SizeOf<Entry>() };
            if (Process32FirstW(snapshot, ref p)) do {
                parents[p.Pid] = p.Parent;
                if (p.Exe.StartsWith("aw-", StringComparison.OrdinalIgnoreCase)) aw.Add(p.Pid);
            } while (Process32NextW(snapshot, ref p));
        } finally { CloseHandle(snapshot); }
        var tree = new HashSet<uint> {root};
        int before;
        do {
            before = tree.Count;
            foreach (var entry in parents) if (tree.Contains(entry.Value)) tree.Add(entry.Key);
        } while (tree.Count > before);
        var result = new Sample { at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() };
        foreach (uint pid in tree) {
            var read = Memory(pid, true);
            if (pid == root) result.host = read.PrivateWorkingSetSize;
            else {
                result.jobs += read.PrivateWorkingSetSize;
                result.children.Add(pid);
            }
            result.commit += read.PrivateUsage;
        }
        foreach (uint pid in aw) result.aw += Memory(pid).PrivateWorkingSetSize;
        EnumWindows((hwnd, _) => {
            uint id;
            if (IsWindowVisible(hwnd) && GetWindowThreadProcessId(hwnd, out id) != 0 && tree.Contains(id))
                result.visible = true;
            return !result.visible;
        }, IntPtr.Zero);
        return result;
    }
    // Keep handles to this QA tree only. Query cumulative counters after exit,
    // including the time and writes before the first and after the last sample.
    static readonly Dictionary<uint, IntPtr> retained = new Dictionary<uint, IntPtr>();
    static Counters Memory(uint pid, bool keep = false) {
        if (!retained.TryGetValue(pid, out var handle)) {
            handle = OpenProcess(keep ? 0x101000u : 0x1000u, false, pid);
            if (keep && handle != IntPtr.Zero) retained.Add(pid, handle);
        }
        var m = new Counters { cb = 96 };
        if (handle != IntPtr.Zero) {
            try {
                if (!K32GetProcessMemoryInfo(handle, ref m, m.cb)) return default(Counters);
            } finally { if (!keep) CloseHandle(handle); }
        }
        return m;
    }
    public class ProcessCost {
        public uint pid;
        public string role;
        public double cpuMs, kernelMs, userMs, durationMs;
        public ulong writeBytes;
    }
    public class TreeCost {
        public double spanMs, cpuMs;
        public ulong writeBytes;
        public List<ProcessCost> processes = new List<ProcessCost>();
    }
    public static TreeCost Cost(uint root) {
        if (!retained.ContainsKey(root)) throw new Exception("Missing root process");
        var cost = new TreeCost();
        long ticks = 0;
        foreach (var entry in retained) {
            var handle = entry.Value;
            if (WaitForSingleObject(handle, 2000) != 0 ||
                !GetProcessTimes(handle, out long created, out long exited, out long kernel, out long user) ||
                !GetProcessIoCounters(handle, out IoCounters io))
                throw new Exception("Final process counters unavailable");
            var row = new ProcessCost {
                pid = entry.Key, role = entry.Key == root ? "host" : "job",
                cpuMs = (kernel + user) / 10000.0, kernelMs = kernel / 10000.0,
                userMs = user / 10000.0, durationMs = (exited - created) / 10000.0,
                writeBytes = io.WriteBytes
            };
            if (entry.Key == root) cost.spanMs = row.durationMs;
            cost.processes.Add(row);
            ticks += kernel + user;
            cost.writeBytes += row.writeBytes;
        }
        cost.cpuMs = ticks / 10000.0;
        return cost;
    }
    public static void Release() {
        foreach (var handle in retained.Values) CloseHandle(handle);
        retained.Clear();
    }
}
'@

$sampleFile = Join-Path $directory 'fresh-samples.json'
$class = "TimeTrace.Resident.041.$Identity"
$samples = [Collections.Generic.List[object]]::new()
$launch = @{
    FilePath = $program
    ArgumentList = '--tray'
    WorkingDirectory = $directory
    WindowStyle = 'Hidden'
    PassThru = $true
    Environment = @{ TIMETRACE_QA = $Identity; TIMETRACE_QA_DATA = '1'; TIMETRACE_QA_AW = $env:TIMETRACE_QA_AW }
}
$driver = Get-Process -Id $DriverId
$clock = [Diagnostics.Stopwatch]::StartNew()
$hostProcess = Start-Process @launch
try {
    while (![IO.File]::Exists($stop)) {
        if ($hostProcess.HasExited) { throw '后台任务期间托盘提前退出' }
        if ($driver.HasExited -or $clock.Elapsed.TotalSeconds -gt (60*$Rounds + 50)) { throw '等待 QA 完成超时' }
        $sample = [FreshCounter]::Capture($hostProcess.Id)
        if ($sample.host -gt 0) { $samples.Add($sample) }
        elseif ($clock.Elapsed.TotalSeconds -gt 2) { throw '无法读取 Windows 11 私有工作集计数器' }
        $phase = $clock.Elapsed.TotalMilliseconds % 60000
        # 预期启动附近和数据进程在场时密集采样。最终均值按真实时间加权。
        if ($sample.children.Count -or $phase -lt 5000 -or $phase -gt 58500) {
            Start-Sleep -Milliseconds 12
        } else {
            Start-Sleep -Milliseconds 100
        }
    }
} finally {
    try {
        if (!$hostProcess.HasExited) {
            for ($attempt = 0; $attempt -lt 60; $attempt++) {
                if ($hostProcess.HasExited -or [FreshCounter]::Quit($class, $hostProcess.Id)) { break }
                Start-Sleep -Milliseconds 50
            }
            if (!$hostProcess.WaitForExit(20000)) { throw 'QA 托盘未能退出' }
        }
        $cost = [FreshCounter]::Cost($hostProcess.Id)
        [IO.File]::WriteAllText((Join-Path $directory 'fresh-cost.json'), (ConvertTo-Json -InputObject $cost -Depth 4 -Compress))
        [IO.File]::WriteAllText($sampleFile, (ConvertTo-Json -InputObject $samples -Depth 4 -Compress))
    } finally { [FreshCounter]::Release() }
}
if ($hostProcess.ExitCode -ne 0) { throw 'QA 托盘退出状态异常' }
