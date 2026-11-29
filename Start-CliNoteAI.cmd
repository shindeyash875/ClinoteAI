@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Start-CliNoteDemo.ps1" -Live
if errorlevel 1 pause