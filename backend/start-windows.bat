@echo off
title Passion for Fashion - Local Studio Server
where node >nul 2>nul
if %errorlevel%==0 (
  echo Starting Passion for Fashion with Node.js...
  node "%~dp0server.js"
) else (
  echo Node.js not found - starting zero-install Windows PowerShell backend server...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
)
pause
