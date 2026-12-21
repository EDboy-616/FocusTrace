; FocusTrace 当前用户安装。仅交互式明确选择才允许连接、安装或启动采集。
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customInit
  Var /GLOBAL ftRestore
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "FocusTrace"
  StrCmp $0 '$\"$INSTDIR\TimeTrace.exe$\" --tray' 0 +2
  StrCpy $ftRestore "yes"
!macroend

!macro customPageAfterChangeDir
  Var ftAction
  Var ftLogin
  Var ftCheck
  Var ftNext
  Var ftBack
  Page custom ftChoose ftAccept
  Function ftSample
    Pop $0
    StrCpy $ftAction "sample"
    SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
  FunctionEnd
  Function ftChoose
    !insertmacro MUI_HEADER_TEXT "在这台电脑上开始记录" "FocusTrace 0.8.0  ·  ActivityWatch 0.14.4  ·  仅保存在本机"
    nsDialogs::Create 1018
    Pop $0
    StrCpy $ftAction "install"
    StrCpy $ftLogin "no"
    StrCpy $ftCheck ""
    StrCpy $1 "安装并开始记录"
    StrCpy $2 "将安装官方 ActivityWatch，记录前台应用、窗口标题和空闲状态。FocusTrace 会读取这些记录并保存在本机。退出 FocusTrace 后仍会记录。"
    IfFileExists "$LOCALAPPDATA\TimeTrace\config\access.json" ftUpgrade
    IfFileExists "$LOCALAPPDATA\TimeTrace\data\events.db" ftUpgrade
    IfFileExists "$LOCALAPPDATA\TimeTrace-Prototype041\data\events.db" ftUpgrade
    InitPluginsDir
    File /oname=$PLUGINSDIR\ft-check.exe "${PROJECT_DIR}\..\native\windows\target\release\timetrace-resident.exe"
    nsExec::ExecToStack /TIMEOUT=4500 '"$PLUGINSDIR\ft-check.exe" --probe-service'
    Pop $3
    Pop $4
    StrCmp $3 "0" ftConnect
    StrCmp $3 "1" 0 ftUnknown
    SetRegView 32
    ReadRegStr $5 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\{F226B8F4-3244-46E6-901D-0CE8035423E4}_is1" "InstallLocation"
    ReadRegStr $6 HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\{F226B8F4-3244-46E6-901D-0CE8035423E4}_is1" "InstallLocation"
    SetRegView 64
    StrCmp $5 "" 0 ftUser
    StrCmp $6 "" ftNew
    StrCpy $5 "$6"
    Goto ftStart
    ftUser:
    StrCmp $6 "" ftStart ftUnknown
    ftStart:
    IfFileExists "$5\aw-qt.exe" 0 ftUnknown
    StrCpy $ftAction "start"
    StrCpy $1 "安装并启动记录"
    StrCpy $2 "将启动已有 ActivityWatch 记录前台应用、窗口标题和空闲状态。FocusTrace 会读取最近 48 小时的已有记录，保存在本机。退出 FocusTrace 后仍会记录。"
    Goto ftDisplay
    ftNew:
    IfFileExists "$LOCALAPPDATA\Programs\ActivityWatch\aw-qt.exe" ftUnknown
    IfFileExists "$PROGRAMFILES64\ActivityWatch\aw-qt.exe" ftUnknown
    ${NSD_CreateCheckbox} 0 61u 100% 14u "登录 Windows 后继续记录"
    Pop $ftCheck
    ${NSD_CreateLabel} 0 80u 100% 20u "不勾选时本次立即开始，下次登录需重新启动记录。"
    Pop $0
    Goto ftDisplay
    ftUnknown:
    StrCpy $ftAction "sample"
    StrCpy $1 "安装 FocusTrace"
    StrCpy $2 "无法确认本机服务或安装位置。保留现有组件，先查看示例。请在设置 → 数据与同步中切换至本机记录，授权后重新检测。"
    Goto ftDisplay
    ftConnect:
    StrCpy $ftAction "connect"
    StrCpy $1 "安装并连接"
    StrCpy $2 "将使用已有 ActivityWatch，首次读取最近 48 小时内已有的应用、窗口标题和空闲记录，保存在本机。退出 FocusTrace 后仍会记录。"
    Goto ftDisplay
    ftUpgrade:
    StrCpy $ftAction "keep"
    StrCpy $1 "更新 FocusTrace"
    StrCpy $2 "保留本机记录、同步偏好和读取权限，不重装 ActivityWatch，不改变登录设置。卸载 FocusTrace 后，ActivityWatch 仍可能继续记录。"
    ftDisplay:
    ${NSD_CreateLabel} 0 10u 100% 46u "$2"
    Pop $0
    StrCmp $ftAction "keep" ftShow
    StrCmp $ftAction "sample" ftShow
    ${NSD_CreateButton} 0 108u 88u 19u "先看示例"
    Pop $0
    ${NSD_OnClick} $0 ftSample
    ftShow:
    GetDlgItem $ftNext $HWNDPARENT 1
    ; 同时使用原后退按钮的位置，以适应中文和高 DPI。
    GetDlgItem $ftBack $HWNDPARENT 3
    ShowWindow $ftBack 0
    StrCpy $8 $ftNext
    StrCpy $9 $ftBack
    System::Alloc 16
    Pop $3
    System::Alloc 16
    Pop $4
    System::Call 'user32::GetWindowRect(p r8, p r3)'
    System::Call 'user32::GetWindowRect(p r9, p r4)'
    System::Call 'user32::MapWindowPoints(p 0,p $HWNDPARENT,p r3,i 2)'
    System::Call 'user32::MapWindowPoints(p 0,p $HWNDPARENT,p r4,i 2)'
    System::Call '*$3(i,i.r5,i.r6,i.r7)'
    System::Call '*$4(i.r9)'
    System::Free $3
    System::Free $4
    IntOp $6 $6 - $9
    IntOp $7 $7 - $5
    System::Call 'user32::MoveWindow(p r8,i r9,i r5,i r6,i r7,i 1)'
    SendMessage $ftNext ${WM_SETTEXT} 0 "STR:$1"
    nsDialogs::Show
  FunctionEnd
  Function ftAccept
    StrCmp $ftCheck "" ftDone
    ${NSD_GetState} $ftCheck $0
    StrCmp $0 "1" 0 ftDone
    StrCpy $ftLogin "yes"
    ftDone:
  FunctionEnd
!macroend

!macro customFinishPage
  AutoCloseWindow true
!macroend

!macro customInstall
  ; v0.7 的卸载器会在升级期间删除自有启动项，仅恢复升级前精确匹配的值。
  StrCmp $ftRestore "yes" 0 ftContinue
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "FocusTrace"
  StrCmp $0 "" 0 ftContinue
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "FocusTrace" '$\"$INSTDIR\TimeTrace.exe$\" --tray'
  ftContinue:
  IfSilent ftSilent
  StrCmp $ftAction "keep" ftOpen
  ftPrepare:
  System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE",t "1")'
  ClearErrors
  ExecWait '"$INSTDIR\win-unpacked\TimeTrace.exe" "$INSTDIR\win-unpacked\resources\app.asar\workers\component.cjs" "$ftAction" "$ftLogin"' $0
  System::Call 'Kernel32::SetEnvironmentVariable(t "ELECTRON_RUN_AS_NODE",p 0)'
  IfErrors ftFailed
  StrCmp $0 "0" ftOpen
  ftFailed:
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "FocusTrace 已安装，未能确认 ActivityWatch 启动。可重试或取消后先看示例。若已启动，请在其托盘菜单退出，或通过 Windows 单独卸载。" IDRETRY ftPrepare
  ftOpen:
  ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" ""
  ftSilent:
!macroend
!macro customUnInstall
  ${if} ${isUpdated}
    Goto tt_delete_end
  ${endIf}
  ; 卸载时只清掉指向本安装目录的登录启动项，不碰用户或其他程序写入的同名值。
  ReadRegStr $R2 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "FocusTrace"
  StrCmp $R2 "" tt_login_done
  StrCpy $R3 "$\"$INSTDIR\TimeTrace.exe$\" --tray"
  StrCmp $R2 $R3 tt_login_delete tt_login_done
  tt_login_delete:
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "FocusTrace"
  tt_login_done:
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "--delete-app-data" $R1
  IfErrors 0 tt_delete_go
  IfSilent tt_delete_end
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "卸载 FocusTrace 后，ActivityWatch 可能仍在记录，需单独退出或卸载。$\r$\n是否同时删除 FocusTrace 个人数据？$\r$\n$\r$\n个人数据保存在：$\r$\n$LOCALAPPDATA\TimeTrace$\r$\n包含本机活动记录、窗口标题、备份和偏好。$\r$\n$\r$\n选择“否”将保留这些数据，重新安装后可继续使用。" IDYES tt_delete_go
  Goto tt_delete_end
  tt_delete_go:
    RMDir /r "$LOCALAPPDATA\TimeTrace"
  tt_delete_end:
!macroend