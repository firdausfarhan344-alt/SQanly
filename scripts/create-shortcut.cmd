@echo off
rem Creates a desktop shortcut to STAnly.exe with the STAnly logo.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d='%~dp0'; $s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\STAnly.lnk'); $s.TargetPath=$d+'STAnly.exe'; $s.WorkingDirectory=$d; $s.IconLocation=$d+'STAnly.ico,0'; $s.Description='STAnly - Structural Analysis and RC Design'; $s.Save()"
echo Shortcut "STAnly" created on your desktop.
pause
