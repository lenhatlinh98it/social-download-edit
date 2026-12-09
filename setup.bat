@echo off
rem Double-click to install everything Grabber needs (see setup.ps1).
rem A PC without PowerShell gets setup_cmd.bat instead (curl + tar, Windows 10 1803 and later).
cd /d "%~dp0"
where powershell >nul 2>&1
if errorlevel 1 (
    echo PowerShell not found: using setup_cmd.bat
    call "%~dp0setup_cmd.bat" %*
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
)
echo.
pause
