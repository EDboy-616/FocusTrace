$ErrorActionPreference = 'Stop'
$version = (Get-Content -Raw -LiteralPath "$PSScriptRoot/../package.json" | ConvertFrom-Json).version
$output = if ($env:TIMETRACE_STAGE -eq '1') { '../dist/candidate' } else { '../dist' }
$exe = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "$output/v$version/win-unpacked/FocusTrace.exe")).Path
function Get-TraceCounters {
    Get-CimInstance -ClassName Win32_PerfRawData_PerfProc_Process -Filter "Name LIKE 'aw-%' OR Name LIKE 'FocusTrace%'"
}
$initial = Get-TraceCounters
if ($initial | Where-Object { $_.Name -like 'FocusTrace*' }) { throw '请先退出其他 FocusTrace 桌面实例，避免合计混入其他进程。' }
foreach ($run in 'cold', 'bench') {
    $id = [guid]::NewGuid().ToString('N')
    $dir = Join-Path $env:LOCALAPPDATA "TimeTrace-QA-$id"
    $start = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $environment = @{TIMETRACE_QA=$id; TIMETRACE_BENCH='1'; TIMETRACE_COLD=([int]($run -eq 'cold')).ToString() }
    $proc = Start-Process -FilePath $exe -WorkingDirectory $env:TEMP -WindowStyle Hidden -Environment $environment -PassThru
    Write-Output "$run $dir"
    $rows = [Collections.Generic.List[object]]::new()
    do {
        $list = Get-TraceCounters
        $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        foreach ($p in $list) {
            $rows.Add([pscustomobject]@{
                at=$stamp; pid=$p.IDProcess; name=$p.Name; private=$p.WorkingSetPrivate
                commit=$p.PrivateBytes; cpu=$p.PercentProcessorTime; writes=$p.IOWriteBytesPersec
            })
        }
        Start-Sleep -Milliseconds 170
    } until ($proc.HasExited -or $stamp - $start -gt 250000)
    Start-Sleep -Seconds 2
    $remaining = @(Get-TraceCounters | Where-Object { $_.Name -like 'FocusTrace*' })
    if (-not (Test-Path -LiteralPath $dir)) { throw '启动失败' }
    $rows | Export-Csv -LiteralPath (Join-Path $dir 'counters.csv') -NoTypeInformation
    @{
        start=$start; cores=[Environment]::ProcessorCount; exit=$proc.ExitCode; remaining=$remaining.Count
    } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $dir 'run.json')
    if ($remaining.Count -or $proc.ExitCode -ne 0) { throw "未正常退出 $dir" }
}
