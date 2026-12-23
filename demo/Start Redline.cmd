@echo off
title Redline
if not exist "%~dp0app\index.html" (
  echo.
  echo   Please extract the ZIP file first: right-click it, then "Extract All".
  echo   Then start this file again from the extracted folder.
  echo   In the source code: run "npm run demo" first and use the folder "Redline-Demo".
  echo.
  pause
  exit /b 1
)
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
if errorlevel 1 pause
