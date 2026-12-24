@echo off
chcp 65001 >nul
title OCS Desktop 一键修补 3.14.1-ai.1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0patch-ocs.ps1" %*
exit /b %ERRORLEVEL%
