@echo off
title Propio Tracker Auto-Bridge
where node >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    node "%~dp0propio-bridge.mjs"
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\public\Start-PropioAutoBridge.ps1"
)
pause
