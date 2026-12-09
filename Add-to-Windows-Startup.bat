@echo off
rem Makes AG Insolvency start by itself when you sign in to Windows.
rem It puts a small file named "AG Insolvency.cmd" in your Startup folder and then opens that folder.
rem To undo: delete "AG Insolvency.cmd" from the Startup folder.

set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "PROJECT=%~dp0"

(
  echo @echo off
  echo rem Starts AG Insolvency at sign-in. Delete this file to stop that.
  echo cd /d "%PROJECT%"
  echo call "Start-AG-Insolvency.bat"
) > "%STARTUP%\AG Insolvency.cmd"

if exist "%STARTUP%\AG Insolvency.cmd" (
  echo.
  echo Done. AG Insolvency will start by itself the next time you sign in to Windows.
  echo The Startup folder will now open so you can see the file "AG Insolvency.cmd".
  echo To undo, delete that file.
  explorer "%STARTUP%"
) else (
  echo.
  echo Sorry, the file could not be added to the Startup folder.
)
echo.
pause
