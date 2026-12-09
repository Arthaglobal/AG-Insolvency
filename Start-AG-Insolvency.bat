@echo off
REM ============================================================
REM  AG Insolvency - first-time setup and start (local test data only)
REM  Double-click this file. No administrator rights needed.
REM  Steps: check tools, start Docker, install packages, create the
REM  database tables and test data, start the API and web app, open
REM  the browser. Safe to run again: steps already done are skipped.
REM  Progress is saved in start-log.txt next to this file.
REM ============================================================
setlocal EnableExtensions
cd /d "%~dp0"
set LOG=%~dp0start-log.txt
echo AG Insolvency start %date% %time% > "%LOG%"
set PATH=%APPDATA%\npm;%ProgramFiles%\nodejs;%ProgramFiles%\Docker\Docker\resources\bin;%PATH%

call :step "1/8 Checking Node.js and Git"
where node >nul 2>&1 || (call :fail "Node.js is not installed. Run Install-Dev-Tools.bat first." & goto :end)
where git >nul 2>&1 || (call :fail "Git is not installed. Run Install-Dev-Tools.bat first." & goto :end)
for /f "delims=" %%v in ('node -v') do echo Node %%v>> "%LOG%"
call :ok

call :step "2/8 Starting Docker (the local database runs in it)"
docker info >nul 2>&1
if errorlevel 1 (
  if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" (
    start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
  ) else (
    call :fail "Docker Desktop is not installed. Run Install-Dev-Tools.bat first." & goto :end
  )
  echo    Waiting for Docker to start ^(up to 4 minutes^). If Docker asks you to accept terms or update WSL, do that now.
  for /l %%i in (1,1,48) do (
    timeout /t 5 /nobreak >nul
    docker info >nul 2>&1 && goto :dockerup
  )
  call :fail "Docker did not start. Open Docker Desktop, finish its setup, then run this file again." & goto :end
)
:dockerup
call :ok

call :step "3/8 Installing pnpm (package manager)"
where pnpm >nul 2>&1
if errorlevel 1 call npm install -g pnpm@9.15.0 >> "%LOG%" 2>&1
where pnpm >nul 2>&1 || (call :fail "pnpm could not be installed. See start-log.txt." & goto :end)
call :ok

call :step "4/8 Preparing settings files"
if not exist "apps\api\.env" copy /y "apps\api\.env.example" "apps\api\.env" >nul
if not exist "apps\web\.env.local" (
  copy /y "apps\web\env.local.example" "apps\web\.env.local" >nul
  powershell -NoProfile -Command "(Get-Content 'apps\web\.env.local') -replace '^DEV_PASSWORD=.*','DEV_PASSWORD=agi-local-test' | Set-Content 'apps\web\.env.local'"
)
call :ok

REM Older settings files said localhost; 127.0.0.1 is more reliable with Docker Desktop on Windows.
powershell -NoProfile -Command "$f='apps\api\.env'; if (Test-Path $f) { (Get-Content $f -Raw) -replace '@localhost:5433','@127.0.0.1:5433' | Set-Content $f -NoNewline }" >nul 2>&1
call :step "5/8 Installing packages (first time takes several minutes)"
call pnpm install >> "%LOG%" 2>&1 || (call :fail "Package install failed. See start-log.txt." & goto :end)
call :ok

call :step "6/8 Starting the database"
docker compose up -d db >> "%LOG%" 2>&1 || (call :fail "The database container did not start. See start-log.txt." & goto :end)
for /l %%i in (1,1,30) do (
  docker compose exec -T db pg_isready -U postgres -d agi >nul 2>&1 && goto :dbup
  timeout /t 2 /nobreak >nul
)
call :fail "The database did not become ready." & goto :end
:dbup
REM The container answers; now wait until Docker Desktop has opened port 5433 on this PC too.
for /l %%i in (1,1,30) do (
  powershell -NoProfile -Command "$c = New-Object Net.Sockets.TcpClient; try { $c.Connect('127.0.0.1', 5433); exit 0 } catch { exit 1 } finally { $c.Dispose() }" >nul 2>&1 && goto :portup
  timeout /t 2 /nobreak >nul
)
call :fail "Port 5433 did not open on this PC. In Docker Desktop, check the aginsolvency db container, then run this file again." & goto :end
:portup
call :ok

call :step "7/8 Creating tables, protections and test data"
pushd apps\api
REM Development PC: Prisma creates or updates the tables from the schema (a new migration when it changed).
REM Not redirected: this Prisma step refuses to run without a console window.
for /f "tokens=1-3 delims=/- " %%a in ("%DATE%") do set "STAMP=%%c%%b%%a"
call pnpm exec prisma migrate dev --name update_%STAMP%%RANDOM% --skip-seed || (popd & call :fail "Creating or updating the tables failed. See the messages above." & goto :end)
call pnpm db:protect >> "%LOG%" 2>&1 || (popd & call :fail "Applying database protections failed. See start-log.txt." & goto :end)
call pnpm db:seed >> "%LOG%" 2>&1 || (popd & call :fail "Loading test data failed. See start-log.txt." & goto :end)
popd
call :ok

call :step "8/8 Starting the API and the web app"
start "AG Insolvency - API (keep open)" /d "%CD%" cmd /k pnpm dev:api
start "AG Insolvency - Web (keep open)" /d "%CD%" cmd /k pnpm dev:web
echo    Waiting for the web app...
for /l %%i in (1,1,60) do (
  timeout /t 3 /nobreak >nul
  powershell -NoProfile -Command "try { (Invoke-WebRequest -UseBasicParsing http://localhost:3100 -TimeoutSec 3) | Out-Null; exit 0 } catch { exit 1 }" && goto :webup
)
call :fail "The web app did not answer at http://localhost:3100. Check the two new windows for errors." & goto :end
:webup
call :ok
start "" http://localhost:3100
echo ALL DONE >> "%LOG%"
echo.
echo ============================================================
echo  AG Insolvency is running at http://localhost:3100
echo  Use a "Sign in as ..." button. Test data only.
echo  Keep the two windows "API" and "Web" open while you use it.
echo  Next time, just run this file again.
echo ============================================================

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
