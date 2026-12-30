@echo off
chcp 65001 >nul
title 나만의 공부방
cd /d "%~dp0"
set "NODE=%~dp0runtime\node.exe"
if not exist "%NODE%" set "NODE=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODE%" (
  echo 필요한 프로그램을 받고 있어요. 1~3분쯤 걸려요...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\setup-node.ps1"
  set "NODE=%~dp0runtime\node.exe"
)
"%NODE%" server\replace.js
echo 공부하는 동안 이 창을 닫지 마세요.
start "" cmd /c "timeout /t 3 >nul & start http://127.0.0.1:8800/start"
"%NODE%" server\index.js
pause
