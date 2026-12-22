param([int]$RootId, [int]$Samples=8)
$ErrorActionPreference = 'Stop'
$result = foreach ($index in 1..$Samples) {
    $list = Get-CimInstance -ClassName Win32_PerfRawData_PerfProc_Process -Filter "Name LIKE 'FocusTrace%' OR Name LIKE 'WindowsIcons%' OR Name LIKE 'aw-%'"
    if (-not ($list | Where-Object { $_.IDProcess -eq $RootId })) {
        if (-not (Get-Process -Id $RootId -ErrorAction SilentlyContinue)) { break }
        Start-Sleep -Milliseconds 200
        continue
    }
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $ids = @($RootId)
    foreach ($depth in 1..3) {
        $ids += @($list | Where-Object { $_.CreatingProcessID -in $ids -and $_.IDProcess -notin $ids } | Select-Object -ExpandProperty IDProcess)
    }
    foreach ($p in $list) {
        if ($p.IDProcess -in $ids -or $p.Name -like 'aw-*') {
            [pscustomobject]@{ at=$now; pid=$p.IDProcess; name=$p.Name; private=$p.WorkingSetPrivate
                commit=$p.PrivateBytes; cpu=$p.PercentProcessorTime; writes=$p.IOWriteBytesPersec }
        }
    }
    Start-Sleep -Milliseconds 180
}
$result | ConvertTo-Json -Compress
