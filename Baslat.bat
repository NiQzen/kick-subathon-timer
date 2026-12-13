@echo off
chcp 65001 >nul
title Kick Subathon Timer
cd /d "%~dp0"
set "NODE=node"
if exist "%~dp0node\node.exe" set "NODE=%~dp0node\node.exe"
if "%NODE%"=="node" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kurun.
    pause
    exit /b
  )
)
start "" http://localhost:3737
"%NODE%" server.js
pause
