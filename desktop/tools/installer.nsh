; FocusTrace 当前用户安装。仅交互式明确选择才允许连接、安装或启动采集。
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customInit
  Var /GLOBAL ftRestore
  ; /D= 迁移时 $INSTDIR 已是新位置。只接受原安装登记中完全匹配的启动命令。
  ReadRegStr $1 HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  StrCmp $1 "" ftNoLogin
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "FocusTrace"
  StrCmp $0 '$\"$1\TimeTrace.exe$\" --tray' 0 ftNoLogin
  StrCpy $ftRestore $0
  ftNoLogin:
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
  Var ftRestoreBox
  Function ftProbe
    InitPluginsDir
    File /oname=$PLUGINSDIR\ft-check.exe "${PROJECT_DIR}\..\native\windows\target\release\timetrace-resident.exe"
    nsExec::ExecToStack /TIMEOUT=6500 '"$PLUGINSDIR\ft-check.exe" --probe-service'
    Pop $3
    Pop $4
  FunctionEnd
  Function ftRestoreChanged
    Pop $0
    ${NSD_GetState} $ftRestoreBox $0
    EnableWindow $ftCheck $0
  FunctionEnd
  Function ftChoose
    !insertmacro MUI_HEADER_TEXT "在这台电脑上开始记录" "FocusTrace 0.8.4  ·  ActivityWatch 0.14.4  ·  仅保存在本机"
    nsDialogs::Create 1018
    Pop $0
    StrCpy $ftAction "install"
    StrCpy $ftLogin "no"
    StrCpy $ftCheck ""
    StrCpy $ftRestoreBox ""
    StrCpy $1 "安装并开始记录"
    StrCpy $2 "将安装官方 ActivityWatch，记录前台应用、窗口标题和空闲状态。FocusTrace 会读取这些记录并保存在本机。退出 FocusTrace 时可选择停止记录。"
    IfFileExists "$LOCALAPPDATA\TimeTrace\config\access.json" ftUpgrade
    IfFileExists "$LOCALAPPDATA\TimeTrace\data\events.db" ftUpgrade
    IfFileExists "$LOCALAPPDATA\TimeTrace-Prototype041\data\events.db" ftUpgrade
    Call ftProbe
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
    StrCpy $2 "将启动已有 ActivityWatch 记录前台应用、窗口标题和空闲状态。FocusTrace 会读取最近 48 小时的已有记录，保存在本机。退出 FocusTrace 时可选择停止记录。"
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
    StrCpy $2 "将使用已有 ActivityWatch，首次读取最近 48 小时内已有的应用、窗口标题和空闲记录，保存在本机。退出 FocusTrace 时可选择停止记录。"
    Goto ftDisplay
    ftUpgrade:
    StrCpy $ftAction "keep"
    StrCpy $1 "更新 FocusTrace"
    StrCpy $2 "保留本机记录、同步偏好、读取权限和登录设置。"
    IfFileExists "$INSTDIR\TimeTrace.exe" ftDisplay
    IfFileExists "$LOCALAPPDATA\Programs\ActivityWatch\aw-qt.exe" ftDisplay
    IfFileExists "$PROGRAMFILES64\ActivityWatch\aw-qt.exe" ftDisplay
    Call ftProbe
    StrCmp $3 "1" 0 ftDisplay
    StrCpy $1 "重新安装"
    ${NSD_CreateCheckbox} 0 60u 100% 14u "一并安装并启动 ActivityWatch"
    Pop $ftRestoreBox
    ${NSD_OnClick} $ftRestoreBox ftRestoreChanged
    ${NSD_CreateLabel} 11u 78u 92% 25u "记录应用、标题和空闲状态。退出 FocusTrace 时可选择停止记录。"
    Pop $0
    ${NSD_CreateCheckbox} 11u 107u 92% 15u "登录 Windows 后继续记录"
    Pop $ftCheck
    EnableWindow $ftCheck 0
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
    StrCmp $ftRestoreBox "" ftNewOptions
    ${NSD_GetState} $ftRestoreBox $0
    StrCmp $0 "1" 0 ftDone
    StrCpy $ftAction "restore"
    ftNewOptions:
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
  StrCmp $ftRestore "" ftContinue
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "FocusTrace"
  StrCmp $0 "" ftWriteLogin
  StrCmp $0 $ftRestore 0 ftContinue
  StrCmp $0 '$\"$INSTDIR\TimeTrace.exe$\" --tray' ftContinue
  ftWriteLogin:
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
; 仅关闭本产品的单实例托盘。安装维护不触发用户的退出选择。
!macro customCheckAppRunning
  FindWindow $0 "TimeTrace.Resident.041.Prototype" "TimeTrace.Resident.041.Prototype"
  StrCmp $0 0 ftIdle
  SendMessage $0 0x0010 0 0 /TIMEOUT=2000
  StrCpy $1 0
  ftClosing:
    Sleep 250
    FindWindow $0 "TimeTrace.Resident.041.Prototype" "TimeTrace.Resident.041.Prototype"
    StrCmp $0 0 ftIdle
    IntOp $1 $1 + 1
    IntCmp $1 120 0 ftClosing 0
    MessageBox MB_ICONEXCLAMATION|MB_OK "FocusTrace 正在收尾，请稍后重试。" /SD IDOK
    SetErrorLevel 1
    Quit
  ftIdle:
!macroend

!macro customUnWelcomePage
  Var ftRemoveWatch
  Var ftRemoveData
  Var ftWatchBox
  Var ftDataBox
  UninstPage custom un.ftOptions un.ftSelected
  Function un.ftCanRemove
    ; 只允许官方当前用户安装器的固定路径。绝不执行任意注册表命令。
    SetRegView 32
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\{F226B8F4-3244-46E6-901D-0CE8035423E4}_is1" "UninstallString"
    SetRegView 64
    StrCmp $0 '$\"$LOCALAPPDATA\Programs\ActivityWatch\unins000.exe$\"' 0 ftNo
    IfFileExists "$LOCALAPPDATA\Programs\ActivityWatch\unins000.exe" 0 ftNo
    ClearErrors
    ExecWait '"$INSTDIR\TimeTrace.exe" --activitywatch-state' $0
    IfErrors ftNo
    StrCmp $0 1 ftYes
    StrCmp $0 0 ftYes
    ftNo:
      Push "no"
      Return
    ftYes:
      Push "yes"
  FunctionEnd
  Function un.ftOptions
    !insertmacro MUI_HEADER_TEXT "卸载 FocusTrace" "默认保留本机数据和独立安装的应用"
    nsDialogs::Create 1018
    Pop $0
    StrCmp $0 error 0 +2
    Quit
    StrCpy $ftWatchBox ""
    Call un.ftCanRemove
    Pop $0
    StrCmp $0 "yes" 0 ftOther
    ${NSD_CreateCheckbox} 0 8u 100% 15u "同时卸载 ActivityWatch"
    Pop $ftWatchBox
    ${NSD_CreateLabel} 11u 27u 92% 29u "不勾选时它可能继续记录。卸载将停止采集，保留其历史数据。"
    Pop $0
    Goto ftData
    ftOther:
    ${NSD_CreateLabel} 0 8u 100% 36u "若另有 ActivityWatch 在运行，它可能继续记录。可在其托盘菜单退出，或在 Windows 中单独卸载。"
    Pop $0
    ftData:
    ${NSD_CreateCheckbox} 0 62u 100% 15u "删除 FocusTrace 个人数据"
    Pop $ftDataBox
    ${NSD_CreateLabel} 11u 81u 92% 29u "包括活动记录、偏好和备份。保留后，重装可继续使用。"
    Pop $0
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:卸载"
    nsDialogs::Show
  FunctionEnd
  Function un.ftSelected
    StrCpy $ftRemoveWatch 0
    StrCmp $ftWatchBox "" ftNoWatch
    ${NSD_GetState} $ftWatchBox $ftRemoveWatch
    ftNoWatch:
    ${NSD_GetState} $ftDataBox $ftRemoveData
    StrCmp $ftRemoveData 1 0 ftReady
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "永久删除 FocusTrace 的本机记录、备份和偏好？此操作无法撤销。" IDYES ftReady
    Abort
    ftReady:
  FunctionEnd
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
  StrCmp $ftRemoveWatch 1 0 tt_data
  Call un.ftCanRemove
  Pop $0
  StrCmp $0 "yes" 0 tt_failed
  ClearErrors
  ExecWait '"$INSTDIR\TimeTrace.exe" --stop-activitywatch' $0
  IfErrors tt_failed
  StrCmp $0 0 0 tt_failed
  ClearErrors
  ExecWait '"$LOCALAPPDATA\Programs\ActivityWatch\unins000.exe" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART' $0
  IfErrors tt_failed
  StrCmp $0 0 0 tt_failed
  IfFileExists "$LOCALAPPDATA\Programs\ActivityWatch\aw-qt.exe" tt_failed tt_data
  tt_failed:
    MessageBox MB_OK|MB_ICONEXCLAMATION "未能确认 ActivityWatch 已卸载。它可能仍在记录，请在 Windows 的已安装应用中检查。"
  tt_data:
    StrCmp $ftRemoveData 1 tt_delete_go tt_delete_end
  tt_delete_go:
    RMDir /r "$LOCALAPPDATA\TimeTrace"
  tt_delete_end:
!macroend