; HibiQ (formerly Glow). The appId stays app.glowlyrics.desktop, so electron-builder's uninstall key
; (a GUID made from the appId) and the install folder (%LOCALAPPDATA%\Programs\glow-lyrics, from the
; package name) stay the same: an update replaces the old "Glow" entry instead of adding a second one.
; The old Glow.lnk shortcuts are removed by the old uninstaller (Glow.exe no longer exists, so
; shortcuts are not kept) and HibiQ.lnk is created. Settings live in %APPDATA%\glow-lyrics and stay.

!macro customInit
  ; the stock "app is running" check looks for HibiQ.exe; a running Glow.exe (the same app before the
  ; rename) would keep its files busy, so close it, but only the copy running from Glow's own install
  ; folder (%LOCALAPPDATA%\Programs\glow-lyrics), never another program that happens to be called Glow.exe
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "Get-Process -Name Glow -ErrorAction SilentlyContinue | Where-Object { $$_.Path -like ($$env:LOCALAPPDATA + '\Programs\glow-lyrics\*') } | Stop-Process -Force"`
  Pop $0
  Sleep 300
!macroend

!macro customInstall
  ; "Launch at startup" pointed at Glow.exe; point it at HibiQ.exe so it keeps working after the rename
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.glowlyrics.desktop"
  ${if} $0 != ""
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.glowlyrics.desktop" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --tray'
  ${endIf}
  ; belt and braces: no leftover Glow shortcut next to the new HibiQ one
  ${if} ${FileExists} "$SMPROGRAMS\Glow.lnk"
    Delete "$SMPROGRAMS\Glow.lnk"
  ${endIf}
  ${if} ${FileExists} "$DESKTOP\Glow.lnk"
  ${andIf} ${FileExists} "$DESKTOP\HibiQ.lnk"
    Delete "$DESKTOP\Glow.lnk"
  ${endIf}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.glowlyrics.desktop"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.Glow"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.HibiQ"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "app.glowlyrics.desktop"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "electron.app.Glow"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "electron.app.HibiQ"
    MessageBox MB_YESNO|MB_ICONQUESTION "Remove HibiQ's settings and saved lyrics too?" /SD IDNO IDNO keep
      RMDir /r "$APPDATA\glow-lyrics"
    keep:
  ${endIf}
!macroend
