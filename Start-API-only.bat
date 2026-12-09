@echo off
REM Starts only the AG Insolvency API (port 4100). Use when the web window is already running.
REM Keeps this window open so the compile messages can be read.
title AG Insolvency - API (keep open)
cd /d "%~dp0"
echo Starting the API from %CD% ...
pnpm dev:api
echo.
echo The API stopped. Read the messages above.
pause
