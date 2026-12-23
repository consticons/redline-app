@echo off
title Redline
if not exist "%~dp0app\index.html" (
  echo.
  echo   Please extract the ZIP file first: right-click it, then "Extract All".
  echo   Then start this file again from the extracted folder.
  echo.
  pause
  exit /b 1
)
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
if errorlevel 1 pause
