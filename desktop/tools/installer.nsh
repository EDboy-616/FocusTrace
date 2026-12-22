; HourInk 当前用户安装。仅交互式明确选择才允许新增读取授权。
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customInit
  Var /GLOBAL ftRestore
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\FocusTrace"
  StrCpy $0 $INSTDIR 3
  StrCmp $0 "C:\" +3
  SetErrorLevel 87
  Quit
  ReadRegStr $1 HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  StrCmp $1 $INSTDIR 0 ftNoLogin
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "FocusTrace"
  StrCmp $0 '$\"$1\TimeTrace.exe$\" --tray' +2
  StrCmp $0 '$\"$1\FocusTrace.exe$\" --tray' 0 ftNoLogin
  StrCpy $ftRestore $0
  ClearErrors
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "HourInk"
  IfErrors ftNoLogin
  StrCmp $0 '$\"$1\HourInk.exe$\" --tray' ftNoLogin
  MessageBox MB_ICONSTOP "已有其他 HourInk 登录项，未覆盖。请先检查启动应用。" /SD IDOK
  SetErrorLevel 32
  Quit
  ftNoLogin:
!macroend

!macro customFinishPage
  AutoCloseWindow true
!macroend

; electron-builder 的 KeepShortcuts 可能留下旧目标或缺失的入口。
; 复用标准卸载器登记的两个路径，保持单一的 Windows 应用标识。
!macro ftRefreshShortcut link
  StrCpy $8 0x00002000
  ${IfNot} ${FileExists} "${link}"
    StrCpy $8 0x00000002
  ${EndIf}
  ${If} $keepShortcuts == "true"
  ${OrIf} $8 == 0x00000002
    ClearErrors
    CreateShortCut "${link}" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ${If} ${Errors}
      SetErrorLevel 31
      Quit
    ${EndIf}
    WinShell::SetLnkAUMI "${link}" "${APP_ID}"
  ${EndIf}
  System::Call 'shell32::SHChangeNotify(i r8, i 0x0005, w "${link}", p 0)'
!macroend

!macro customInstall
  SetOutPath "$INSTDIR"
  !insertmacro ftRefreshShortcut "$newStartMenuLink"
  !insertmacro ftRefreshShortcut "$newDesktopLink"
  ; Preserve only the precisely matched legacy login command, including on /FTUPDATE.
  StrCmp $ftRestore "" ftContinue
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "HourInk"
  StrCmp $0 "" ftWriteLogin
  StrCmp $0 '$\"$INSTDIR\HourInk.exe$\" --tray' ftRemoveLegacy ftContinue
  ftWriteLogin:
  ClearErrors
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "HourInk" '$\"$INSTDIR\HourInk.exe$\" --tray'
  IfErrors ftContinue
  ftRemoveLegacy:
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "FocusTrace"
  StrCmp $0 $ftRestore 0 ftContinue
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "FocusTrace"
  ftContinue:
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
    MessageBox MB_ICONEXCLAMATION|MB_OK "HourInk 正在收尾，请稍后重试。" /SD IDOK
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
    ExecWait '"$INSTDIR\HourInk.exe" --activitywatch-state' $0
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
    !insertmacro MUI_HEADER_TEXT "卸载 HourInk" "默认保留本机数据和独立安装的应用"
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
    ${NSD_CreateLabel} 11u 27u 92% 29u "卸载 HourInk 将清理登录项并停止它管理的记录。独立运行的 ActivityWatch 可能继续记录。卸载组件会保留历史。"
    Pop $0
    Goto ftData
    ftOther:
    ${NSD_CreateLabel} 0 8u 100% 36u "将清理登录项并停止 HourInk 管理的记录。独立运行的 ActivityWatch 仍可能继续记录。"
    Pop $0
    ftData:
    ${NSD_CreateCheckbox} 0 62u 100% 15u "删除 HourInk 个人数据"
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
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "永久删除 HourInk 的本机记录、备份和偏好？此操作无法撤销。" IDYES ftReady
    Abort
    ftReady:
  FunctionEnd
!macroend

!macro customUnInstall
  ${if} ${isUpdated}
    Goto tt_delete_end
  ${endIf}
  ClearErrors
  ExecWait '"$INSTDIR\win-unpacked\resources\Recording.exe" off' $0
  IfErrors ftCleanupWarning
  StrCmp $0 0 ftCleanupDone
  ftCleanupWarning:
    MessageBox MB_OK|MB_ICONEXCLAMATION "未能清理登录任务，请在任务计划程序中检查 HourInk。ActivityWatch 可能继续记录。" /SD IDOK
  ftCleanupDone:
  ; 卸载时只清掉指向本安装目录的登录启动项，不碰用户或其他程序写入的同名值。
  ReadRegStr $R2 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "HourInk"
  StrCmp $R2 "" tt_login_done
  StrCpy $R3 "$\"$INSTDIR\HourInk.exe$\" --tray"
  StrCmp $R2 $R3 tt_login_delete tt_login_done
  tt_login_delete:
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "HourInk"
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
  ExecWait '"$INSTDIR\HourInk.exe" --stop-activitywatch' $0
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
    RMDir /r "$LOCALAPPDATA\FocusTrace"
  tt_delete_end:
!macroend