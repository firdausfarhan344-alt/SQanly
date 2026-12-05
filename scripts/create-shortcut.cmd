@echo off
rem Creates a desktop shortcut to STanly.exe with the STanly logo.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d='%~dp0'; $s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\STanly.lnk'); $s.TargetPath=$d+'STanly.exe'; $s.WorkingDirectory=$d; $s.IconLocation=$d+'STanly.ico,0'; $s.Description='STanly - Structural Analysis and RC Design'; $s.Save()"
echo Shortcut "STanly" created on your desktop.
pause
