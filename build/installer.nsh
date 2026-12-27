; The Electron build's installer. Its settings are in %APPDATA%\hibiq-electron, apart from the Tauri app's own folders.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.hibiq.electron"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "app.hibiq.electron"
    MessageBox MB_YESNO|MB_ICONQUESTION "Remove HibiQ's settings and saved lyrics too?" /SD IDNO IDNO keep
      RMDir /r "$APPDATA\hibiq-electron"
    keep:
  ${endIf}
!macroend
