@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Hanmo Balance Viz - Live Dashboard

echo ============================================================
echo    Hanmo Balance Viz  -  Live Numbers Dashboard
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js first.
  echo          Download: https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules\echarts" (
  echo [SETUP] First run - installing dependencies...
  call npm install --registry=https://registry.npmmirror.com
  echo.
)

echo [START] Launching live watch server...
echo [URL]   http://localhost:8777
echo.
echo   - Keep this window OPEN while using the dashboard.
echo   - Close this window to stop the tool.
echo   - Edit any .js under the game's src/ folder -> charts auto-refresh.
echo.

start "" http://localhost:8777
node src/watch.mjs

echo.
echo [STOPPED] Server exited.
pause
