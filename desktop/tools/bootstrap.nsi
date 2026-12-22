Unicode true
RequestExecutionLevel user
Name "HourInk"
Icon "..\icons\hourink.ico"
OutFile "${DIST}\HourInk-Setup-${VERSION}-win-x64.exe"
SetCompress off
CRCCheck force
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "HourInk"
VIAddVersionKey "FileDescription" "HourInk 安装程序"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "EDboy-616"
VIAddVersionKey "LegalCopyright" "© EDboy-616"
!include "FileFunc.nsh"
Var mode
Function .onInit
  StrCpy $mode "interactive"
  IfSilent 0 +2
  StrCpy $mode "silent"
  ; NSIS consumes /D= before .onInit. Inspect the original command line instead.
  System::Call 'kernel32::GetCommandLineW() w.r0'
  StrCmp $mode "silent" 0 normalSetup
  ClearErrors
  ${GetOptions} $0 "/FTUPDATE" $1
  IfErrors normalSetup
  StrCpy $mode "update"
  normalSetup:
  ClearErrors
  ${GetOptions} $0 "/D=" $1
  IfErrors +4
  MessageBox MB_ICONSTOP "HourInk 使用 C 盘固定安装位置，不支持 /D 参数。" /SD IDOK
  SetErrorLevel 87
  Quit
  SetSilent silent
FunctionEnd

Section
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=SetupWindow.exe "${NATIVE}"
  File /oname=engine.exe "${DIST}\engine.exe"
  ClearErrors
  ExecWait '"$PLUGINSDIR\SetupWindow.exe" --setup-window $mode' $0
  IfErrors 0 +2
  StrCpy $0 1
  SetErrorLevel $0
SectionEnd
