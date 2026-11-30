@echo off
title Gym app
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is not installed. Opening nodejs.org - install the LTS version,
  echo  then double-click this file again.
  start "" https://nodejs.org
  pause
  exit /b
)

if not exist node_modules (
  echo  Installing - first time only, takes a minute...
  call npm install --no-audit --no-fund
  if errorlevel 1 ( pause & exit /b )
)

echo  Getting the app ready...
call npm run build
if errorlevel 1 ( pause & exit /b )

cls
echo.
echo  ============================================
echo    GYM APP IS RUNNING - keep this window open
echo  ============================================
echo.
echo    On this PC:       http://localhost:3000
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
  for /f "tokens=*" %%b in ("%%a") do echo    On your iPhone:   http://%%b:3000
)
echo.
echo    iPhone must be on the same Wi-Fi as this PC.
echo    If Windows Firewall asks, allow Node.js on Private networks.
echo    Close this window to stop the app.
echo.

start "" cmd /c "timeout /t 4 >nul & start http://localhost:3000"
call npx next start -H 0.0.0.0 -p 3000
pause
