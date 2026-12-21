; v0.7 卸载扩展：默认保留个人数据；彻底删除需在卸载界面明确选择，或静默卸载显式传入 --delete-app-data。
; 绝不触碰 ActivityWatch 的程序、配置和数据目录。
; 不用顶层 Var：安装包脚本不展开 customUnInstall，声明了会触发 “never referenced” 警告并被当作错误。
!macro customUnInstall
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
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "卸载 FocusTrace 时是否同时删除个人数据？$\r$\n$\r$\n个人数据保存在：$\r$\n$LOCALAPPDATA\TimeTrace$\r$\n包含本机活动记录、窗口标题、备份和偏好。$\r$\n$\r$\n选择“否”将保留这些数据，重新安装后可继续使用。" IDYES tt_delete_go
  Goto tt_delete_end
  tt_delete_go:
    RMDir /r "$LOCALAPPDATA\TimeTrace"
  tt_delete_end:
!macroend