#Requires -Version 7.0
# 使用安装器的同一 NSIS 宏和真实 Windows Shell，所有输出均在隔离目录。
$ErrorActionPreference = 'Stop'
$desktop = Split-Path $PSScriptRoot
$package = Get-Content -LiteralPath "$desktop/package.json" -Raw | ConvertFrom-Json
$stage = if ($env:TIMETRACE_STAGE -eq '1') { 'dist/candidate' } else { 'dist' }
$program = (Resolve-Path -LiteralPath "$desktop/$stage/v$($package.version)/installer/win-unpacked/FocusTrace.exe").Path
$base = Join-Path $desktop "dist/shortcuts/$([Guid]::NewGuid().ToString('N'))"
$start = Join-Path $base '开始菜单'
$desk = Join-Path $base '桌面'
$target = Join-Path $base 'FocusTrace.exe'
foreach ($dir in $start,$desk) { [void](New-Item -ItemType Directory -Path $dir) }
Copy-Item -LiteralPath $program -Destination $target
Push-Location $desktop
try {
    $tools = node -e "const t=require('app-builder-lib/out/toolsets/windows'); Promise.all([t.getMakeNsisPath(),t.getNsisPluginsPath()]).then(x=>console.log(JSON.stringify(x)))" | ConvertFrom-Json
    if ($LASTEXITCODE) { throw '未找到 NSIS' }
} finally { Pop-Location }
$script = Join-Path $base 'check.nsi'
$check = Join-Path $base 'check.exe'
@'
Unicode true
RequestExecutionLevel user
SilentInstall silent
Name "FocusTrace shortcut QA"
OutFile "check.exe"
!include "LogicLib.nsh"
!addplugindir /x86-unicode "${PLUGINS}\x86-unicode"
!include "${HOOKS}"
Var appExe
Var keepShortcuts
Section
  SetOutPath "$EXEDIR"
  StrCpy $appExe "$EXEDIR\FocusTrace.exe"
  StrCpy $keepShortcuts "false"
  IfFileExists "$EXEDIR\开始菜单\FocusTrace.lnk" 0 +2
  StrCpy $keepShortcuts "true"
  !insertmacro ftRefreshShortcut "$EXEDIR\开始菜单\FocusTrace.lnk"
  !insertmacro ftRefreshShortcut "$EXEDIR\桌面\FocusTrace.lnk"
SectionEnd
'@ | Set-Content -LiteralPath $script -Encoding utf8
$old = $env:NSISDIR
try {
    $env:NSISDIR = $tools[0].env.NSISDIR
    & $tools[0].path '/V2' '/INPUTCHARSET' 'UTF8' "/DPLUGINS=$($tools[1])" "/DHOOKS=$PSScriptRoot\installer.nsh" '/DAPP_ID=local.focustrace' "/DAPP_DESCRIPTION=$($package.description)" $script
    if ($LASTEXITCODE) { throw '快捷方式测试编译失败' }
} finally { $env:NSISDIR = $old }
$wsh = New-Object -ComObject WScript.Shell
$shell = New-Object -ComObject Shell.Application
function Test-FocusTraceLinks {
    $process = Start-Process -FilePath $check -WindowStyle Hidden -PassThru -Wait
    if ($process.ExitCode) { throw "创建失败 $($process.ExitCode)" }
    foreach ($dir in $start,$desk) {
        $links = @(Get-ChildItem -LiteralPath $dir -Filter '*.lnk')
        if ($links.Count -ne 1 -or $links[0].Name -cne 'FocusTrace.lnk') { throw '入口名称或数量异常' }
        $link = $wsh.CreateShortcut($links[0].FullName)
        $item = $shell.NameSpace($dir).ParseName($links[0].Name)
        $id = $item.ExtendedProperty('System.AppUserModel.ID')
        if ($link.TargetPath -ne $target -or $link.Arguments -or $link.WorkingDirectory.TrimEnd('\') -ne $base -or
            $link.IconLocation.Split(',')[0] -ne $target -or $link.Description -ne $package.description -or
            $id -cne 'local.focustrace') { throw "快捷方式属性异常 $dir $id $($link.Description) $($link.IconLocation)" }
    }
}
Test-FocusTraceLinks
# 模拟一个被删除的桌面图标和一个仍指向旧入口的开始菜单项。
Remove-Item -LiteralPath "$desk\FocusTrace.lnk"
$link = $wsh.CreateShortcut("$start\FocusTrace.lnk")
$link.TargetPath = "$base\TimeTrace.exe"
$link.Arguments = '--tray'
$link.Save()
Test-FocusTraceLinks
Test-FocusTraceLinks
'通过：两个入口、缺失补建、旧目标修复、重复安装、图标、工作目录与 AppUserModelID'
