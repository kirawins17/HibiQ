; The installer: a few plain pages (folder, installing, finished) under one dark banner with HibiQ's wordmark,
; whose Q lights up now and then. All of it hangs on Modern UI's own hooks, so /S, /P, /D=, /UPDATE and the
; uninstaller work as Tauri made them: a silent install never gets here. Pictures: tools/installer-art.py
!define BANNER 0x0B0708
!define MUI_WELCOMEFINISHPAGE_BITMAP "${TAURIDIR}\..\build\installer\side.bmp"
!define MUI_CUSTOMFUNCTION_GUIINIT HibiqBanner
!define MUI_DIRECTORYPAGE_TEXT_TOP "Every style, both films and both games are in this file. Choose where HibiQ goes, then press Install."
!define MUI_FINISHPAGE_TITLE "HibiQ is ready"
!define MUI_FINISHPAGE_TEXT "Play a song on this PC and its lyrics open."
ShowInstDetails nevershow

; no welcome page
!macroundef MUI_PAGE_WELCOME
!macro MUI_PAGE_WELCOME
  !undef MUI_PAGE_CUSTOMFUNCTION_PRE
!macroend

; the bar in HibiQ's red: Windows only colours a bar without its own theme
!define MUI_INSTFILESPAGE_COLORS "C8102E E6E1E1"
!define MUI_INSTFILESPAGE_PROGRESSBAR "colored smooth"
!macroundef MUI_PAGE_INSTFILES
!macro MUI_PAGE_INSTFILES
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW HibiqBar
  !insertmacro MUI_PAGE_INIT
  !insertmacro MUI_PAGEDECLARATION_INSTFILES
  Function HibiqBar
    System::Call 'uxtheme::SetWindowTheme(p$mui.InstFilesPage.ProgressBar,w" ",w" ")'
    SendMessage $mui.InstFilesPage.ProgressBar 0x409 0 0x2E10C8 ; PBM_SETBARCOLOR, blue green red
    SendMessage $mui.InstFilesPage.ProgressBar 0x2001 0 0xE1E1E6 ; PBM_SETBKCOLOR
  FunctionEnd
!macroend
; straight on to "ready" once everything is in place
!macro NSIS_HOOK_PREFINISHPAGE
  !undef MUI_FINISHPAGE_NOAUTOCLOSE
!macroend

; move control ID of the window down by $R3, and take $R4 off its height
!macro HibiqDown ID
  Push ${ID}
  Call HibiqDown
!macroend
Function HibiqDown
  Exch $0
  GetDlgItem $0 $HWNDPARENT $0
  ${If} $0 <> 0
    System::Call '*(i,i,i,i)p.R9'
    System::Call 'user32::GetWindowRect(pr0,pR9)'
    System::Call 'user32::MapWindowPoints(p0,p$HWNDPARENT,pR9,i2)'
    System::Call '*$R9(i.R5,i.R6,i.R7,i.R8)'
    System::Free $R9
    IntOp $R7 $R7 - $R5
    IntOp $R8 $R8 - $R6
    IntOp $R8 $R8 - $R4
    IntOp $R6 $R6 + $R3
    System::Call 'user32::SetWindowPos(pr0,p0,iR5,iR6,iR7,iR8,i0x14)'
  ${EndIf}
  Pop $0
FunctionEnd

Function HibiqBanner
  System::Store S
  InitPluginsDir
  System::Call 'user32::GetDpiForWindow(p$HWNDPARENT)i.R0'
  ${IfThen} $R0 < 96 ${|} StrCpy $R0 96 ${|}
  IntOp $R1 $R0 * 132
  IntOp $R1 $R1 / 96 ; the banner's height
  GetDlgItem $0 $HWNDPARENT 1034 ; Modern UI's own white header
  System::Call '*(i,i,i,i)p.R9'
  System::Call 'user32::GetClientRect(pr0,pR9)'
  System::Call '*$R9(i,i,i,i.R2)' ; its height
  System::Call 'user32::GetClientRect(p$HWNDPARENT,pR9)'
  System::Call '*$R9(i,i,i.R7,i)' ; and the window's width
  System::Free $R9
  IntOp $R3 $R1 - $R2 ; everything goes down by what the banner is taller
  ; the window grows by the same, and stays in the middle
  System::Call '*(i,i,i,i)p.R9'
  System::Call 'user32::GetWindowRect(p$HWNDPARENT,pR9)'
  System::Call '*$R9(i.r1,i.r2,i.r3,i.r4)'
  System::Free $R9
  IntOp $3 $3 - $1
  IntOp $4 $4 - $2
  IntOp $4 $4 + $R3
  IntOp $5 $R3 / 2
  IntOp $2 $2 - $5
  System::Call 'user32::SetWindowPos(p$HWNDPARENT,p0,ir1,ir2,ir3,ir4,i0x14)'
  Push $R7
  StrCpy $R4 0
  !insertmacro HibiqDown 1
  !insertmacro HibiqDown 2
  !insertmacro HibiqDown 3
  !insertmacro HibiqDown 1018
  !insertmacro HibiqDown 1028
  !insertmacro HibiqDown 1035
  !insertmacro HibiqDown 1045
  !insertmacro HibiqDown 1256
  ; the finished page fills the window from its top: it starts under the banner instead
  StrCpy $R3 $R1
  StrCpy $R4 $R2
  !insertmacro HibiqDown 1044
  ; Modern UI shows its titles again after a page, so they go out of the window instead of away
  StrCpy $R3 -4000
  StrCpy $R4 0
  !insertmacro HibiqDown 1034
  !insertmacro HibiqDown 1036
  !insertmacro HibiqDown 1037
  !insertmacro HibiqDown 1038
  !insertmacro HibiqDown 1039
  !insertmacro HibiqDown 1046
  Pop $R7
  ; the banner, and the clip in its middle. Windows plays it by itself (SysAnimate32: centred, starts, repeats)
  System::Call 'user32::CreateWindowEx(i0,t"STATIC",t"",i0x56000000,i0,i0,iR7,iR1,p$HWNDPARENT,p0,p0,p0)p.R8'
  SetCtlColors $R8 "" ${BANNER}
  StrCpy $7 340
  StrCpy $8 120
  ${If} $R0 >= 144
    StrCpy $7 508
    StrCpy $8 180
    File "/oname=$PLUGINSDIR\q.avi" "${TAURIDIR}\..\build\installer\q-150.avi"
  ${Else}
    File "/oname=$PLUGINSDIR\q.avi" "${TAURIDIR}\..\build\installer\q-100.avi"
  ${EndIf}
  IntOp $9 $R7 - $7
  IntOp $9 $9 / 2
  IntOp $5 $R1 - $8
  IntOp $5 $5 / 2
  System::Call 'comctl32::InitCommonControls()'
  System::Call 'user32::CreateWindowEx(i0,t"SysAnimate32",t"HibiQ",i0x54000005,ir9,ir5,ir7,ir8,pR8,p0,p0,p0)p.r6'
  SendMessage $6 1127 0 "STR:$PLUGINSDIR\q.avi" ; ACM_OPENW
  System::Call 'user32::SetWindowPos(pR8,p0,i0,i0,i0,i0,i0x13)'
  System::Store L
FunctionEnd

; HibiQ's own "Uninstall" runs this uninstaller silently with /DELETEAPPDATA as the app closes. The page's
; helper processes hold their files a moment longer, so give them time, then make sure both folders went.
!macro NSIS_HOOK_PREUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
    Sleep 2500
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    StrCpy $R9 0
    ${DoWhile} $R9 < 20
      ${IfNot} ${FileExists} "$LOCALAPPDATA\${BUNDLEID}\*.*"
      ${AndIfNot} ${FileExists} "$APPDATA\${BUNDLEID}\*.*"
        ${ExitDo}
      ${EndIf}
      Sleep 500
      RmDir /r "$APPDATA\${BUNDLEID}"
      RmDir /r "$LOCALAPPDATA\${BUNDLEID}"
      IntOp $R9 $R9 + 1
    ${Loop}
  ${EndIf}
!macroend
