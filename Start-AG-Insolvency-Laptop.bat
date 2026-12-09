@echo off
REM ============================================================
REM  AG Insolvency - start on this laptop (Dell Inspiron)
REM  Double-click this file. No administrator rights needed.
REM  The database is the laptop's own PostgreSQL 16 (port 5432,
REM  database "agi"); Docker is not used here.
REM  Steps: check tools, check the database, install packages if
REM  needed, apply any new database changes, start the API and the
REM  web app, open the browser. Safe to run again.
REM  Progress is saved in start-log.txt next to this file.
REM  (Start-AG-Insolvency.bat is the VRC computer's Docker version.)
REM ============================================================
setlocal EnableExtensions
cd /d "%~dp0"
set LOG=%~dp0start-log.txt
echo AG Insolvency (laptop) start %date% %time% > "%LOG%"
set PATH=%APPDATA%\npm;%ProgramFiles%\nodejs;%PATH%

REM Already running? Then just open it.
powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing http://localhost:3100 -TimeoutSec 3) | Out-Null; exit 0 } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 (
  echo AG Insolvency is already running. Opening it...
  start "" http://localhost:3100
  timeout /t 3 /nobreak >nul
  exit /b
)

call :step "1/6 Checking Node.js and pnpm"
where node >nul 2>&1 || (call :fail "Node.js is not installed." & goto :end)
where pnpm >nul 2>&1 || (call npm install -g pnpm@9.15.0 >> "%LOG%" 2>&1)
where pnpm >nul 2>&1 || (call :fail "pnpm could not be installed. See start-log.txt." & goto :end)
for /f "delims=" %%v in ('node -v') do echo Node %%v>> "%LOG%"
call :ok

call :step "2/6 Checking the database (PostgreSQL 16 on this laptop)"
sc query postgresql-x64-16 | find "RUNNING" >nul
if errorlevel 1 (
  call :fail "The PostgreSQL service is not running. Open Services, start postgresql-x64-16, then run this file again." & goto :end
)
powershell -NoProfile -Command "$c = New-Object Net.Sockets.TcpClient; try { $c.Connect('127.0.0.1', 5432); exit 0 } catch { exit 1 } finally { $c.Dispose() }" >nul 2>&1 || (call :fail "PostgreSQL does not answer on port 5432." & goto :end)
findstr /c:"127.0.0.1:5432/agi" "apps\api\.env" >nul || (call :fail "apps\api\.env does not point to the laptop database (127.0.0.1:5432/agi)." & goto :end)
call :ok

call :step "3/6 Installing packages (only if something changed)"
call pnpm install --prefer-offline >> "%LOG%" 2>&1 || (call :fail "Package install failed. See start-log.txt." & goto :end)
call :ok

call :step "4/6 Applying new database changes (existing data is kept)"
pushd apps\api
call pnpm exec prisma migrate deploy >> "%LOG%" 2>&1 || (popd & call :fail "Applying database changes failed. See start-log.txt." & goto :end)
call pnpm db:protect >> "%LOG%" 2>&1 || (popd & call :fail "Applying database protections failed. See start-log.txt." & goto :end)
popd
call :ok

call :step "5/6 Starting the API (port 4100) and the web app (port 3100)"
start "AG Insolvency - API (keep open)" /min /d "%CD%" cmd /k pnpm dev:api
start "AG Insolvency - Web (keep open)" /min /d "%CD%" cmd /k pnpm dev:web
echo    Waiting for the web app (first start can take a minute)...
for /l %%i in (1,1,60) do (
  timeout /t 3 /nobreak >nul
  powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing http://localhost:3100 -TimeoutSec 3) | Out-Null; exit 0 } catch { exit 1 }" >nul 2>&1 && goto :webup
)
call :fail "The web app did not answer at http://localhost:3100. Check the two new windows (taskbar) for errors." & goto :end
:webup
call :ok

call :step "6/6 Opening AG Insolvency"
start "" http://localhost:3100
call :ok
echo ALL DONE >> "%LOG%"
echo.
echo ============================================================
echo  AG Insolvency is running at http://localhost:3100
echo  Keep the two windows "API" and "Web" (on the taskbar) open.
echo  To stop it, close those two windows.
echo ============================================================
timeout /t 10
exit /b

:end
echo.
pause
exit /b

:step
echo.
echo [%~1]
echo [%~1] %time% >> "%LOG%"
exit /b 0

:ok
echo    OK
echo    OK >> "%LOG%"
exit /b 0

:fail
echo.
echo    PROBLEM: %~1
echo    PROBLEM: %~1 >> "%LOG%"
exit /b 1
