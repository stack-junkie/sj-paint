; Never let the installer or uninstaller force-close an unsaved drawing.
; A matching process name only blocks setup; it grants no process-control rights.
; An update started from the app (--updated) is run while the app is still closing, so wait up to
; about 15 seconds for it to exit before telling the user anything.
!macro customCheckAppRunning
  Push $R2
  StrCpy $R2 0
  sj_wait_for_paint:
    ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
    ${If} $R0 == 0
      ${If} ${isUpdated}
      ${AndIf} $R2 < 30
        IntOp $R2 $R2 + 1
        Sleep 500
        Goto sj_wait_for_paint
      ${EndIf}
      IfSilent sj_paint_running_abort
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Save your drawing and close SJ Paint before continuing. Setup will not close it for you." IDRETRY sj_wait_for_paint
      sj_paint_running_abort:
        SetErrorLevel 2
        Quit
    ${ElseIf} $R0 != 603
      ; nsProcess returns 603 only when no matching process exists.
      IfSilent sj_paint_check_abort
      MessageBox MB_OK|MB_ICONSTOP "Setup could not check whether SJ Paint is open. Close the app and try setup again."
      sj_paint_check_abort:
        SetErrorLevel 3
        Quit
    ${EndIf}
  Pop $R2
!macroend
