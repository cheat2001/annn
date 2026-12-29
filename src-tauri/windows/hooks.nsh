; An update starts this installer just before the old ANNN ends. Asking Windows to close a program
; that is already closing can fail, which would leave the reader with an error and the old version.
; Windows does not let a running program's file be opened for writing, so that shows when it is gone.
!macro NSIS_HOOK_PREINSTALL
  ${If} $UpdateMode = 1
    Push $R0
    Push $R1
    ; At most 15 seconds. After that, the installer closes ANNN itself, as it always does.
    ${For} $R0 1 60
      ${IfNot} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
        ${ExitFor}
      ${EndIf}
      ClearErrors
      FileOpen $R1 "$INSTDIR\${MAINBINARYNAME}.exe" a
      ${IfNot} ${Errors}
        FileClose $R1
        ${ExitFor}
      ${EndIf}
      Sleep 250
    ${Next}
    ClearErrors
    Pop $R1
    Pop $R0
  ${EndIf}
!macroend
