@echo off
rem Grabber setup for PCs without PowerShell (setup.bat calls this when PowerShell is missing).
rem Needs curl.exe and tar.exe, built into Windows 10 1803 and later. Safe to run again: it repairs / updates.
setlocal EnableExtensions
cd /d "%~dp0"
set "ROOT=%~dp0"
set "ROOT=%ROOT:~0,-1%"
set "BIN=%ROOT%\bin"

set "PY_URL=https://www.python.org/ftp/python/3.12.10/python-3.12.10-amd64.exe"
set "FFMPEG_URL=https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-lgpl.zip"
set "ESRGAN_URL=https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip"
set "WEBVIEW2_URL=https://go.microsoft.com/fwlink/p/?LinkId=2124703"
rem Windows's own curl and tar: a Git or MSYS tar on PATH reads "C:\..." as a remote host
set "CURL=%SystemRoot%\System32\curl.exe"
set "TAR=%SystemRoot%\System32\tar.exe"
set "WEBVIEW2_KEY=Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

if not exist "%CURL%" (set "ERR=curl.exe not found. This needs Windows 10 version 1803 or later." & goto :fail)
if not exist "%TAR%" (set "ERR=tar.exe not found. This needs Windows 10 version 1803 or later." & goto :fail)

rem ---------- 1. Python ----------
echo.
echo ==^> Checking Python
call :find_python
if not defined PY (
    echo     Python 3.10-3.13 not found: downloading Python 3.12 from python.org ^(~27 MB^)...
    "%CURL%" -fL --retry 3 -o "%TEMP%\python-3.12-amd64.exe" "%PY_URL%" || (set "ERR=Could not download Python." & goto :fail)
    start "" /wait "%TEMP%\python-3.12-amd64.exe" /quiet InstallAllUsers=0 PrependPath=1 Include_launcher=1 Include_test=0
    if errorlevel 1 (set "ERR=Python installer failed." & goto :fail)
    del /q "%TEMP%\python-3.12-amd64.exe" 2>nul
    call :find_python
    if not defined PY (set "ERR=Python was installed but could not be found. Close this window and run setup again." & goto :fail)
)
echo     Using %PY%

rem ---------- 2. Virtual environment + packages ----------
echo.
echo ==^> Installing Python packages into .venv
set "VENV_PY=%ROOT%\.venv\Scripts\python.exe"
if not exist "%VENV_PY%" (
    %PY% -m venv .venv || (set "ERR=Could not create .venv." & goto :fail)
)
"%VENV_PY%" -m pip install --disable-pip-version-check --quiet --upgrade pip || (set "ERR=pip upgrade failed." & goto :fail)
"%VENV_PY%" -m pip install --disable-pip-version-check --quiet -r requirements.txt || (set "ERR=Installing requirements.txt failed." & goto :fail)
echo     Packages installed

rem ---------- 3. Chromium for Playwright ----------
echo.
echo ==^> Installing Chromium for Facebook / Douyin (first time ~150 MB)
"%VENV_PY%" -m playwright install chromium || (set "ERR=Installing Chromium failed." & goto :fail)
echo     Chromium ready

rem ---------- 4. ffmpeg and Real-ESRGAN ----------
echo.
echo ==^> Checking ffmpeg
if not exist "%BIN%" mkdir "%BIN%"
if exist "%BIN%\ffmpeg.exe" (
    echo     ffmpeg already in .\bin
) else (
    echo     Downloading portable ffmpeg ^(LGPL build, ~180 MB^)...
    "%CURL%" -fL --retry 3 -o "%TEMP%\grabber-ffmpeg.zip" "%FFMPEG_URL%" || (set "ERR=Could not download ffmpeg." & goto :fail)
    if exist "%TEMP%\grabber-ffmpeg" rmdir /s /q "%TEMP%\grabber-ffmpeg"
    mkdir "%TEMP%\grabber-ffmpeg"
    "%TAR%" -xf "%TEMP%\grabber-ffmpeg.zip" -C "%TEMP%\grabber-ffmpeg" || (set "ERR=Could not unpack ffmpeg." & goto :fail)
    for /r "%TEMP%\grabber-ffmpeg" %%F in (ffmpeg.exe ffprobe.exe) do if exist "%%F" copy /y "%%F" "%BIN%\" >nul
    rmdir /s /q "%TEMP%\grabber-ffmpeg"
    del /q "%TEMP%\grabber-ffmpeg.zip"
    if not exist "%BIN%\ffmpeg.exe" (set "ERR=ffmpeg.exe not found in the ffmpeg archive." & goto :fail)
    if not exist "%BIN%\ffprobe.exe" (set "ERR=ffprobe.exe not found in the ffmpeg archive." & goto :fail)
    echo     ffmpeg installed into .\bin
)
rem Real-ESRGAN: the Cast tab makes small photos bigger with it before the render, so they are not blurry
set "ESR=%BIN%\realesrgan"
if exist "%ESR%\realesrgan-ncnn-vulkan.exe" (
    echo     Real-ESRGAN already in .\bin\realesrgan
) else (
    echo     Downloading Real-ESRGAN ^(~45 MB^)...
    "%CURL%" -fL --retry 3 -o "%TEMP%\grabber-esrgan.zip" "%ESRGAN_URL%" || (set "ERR=Could not download Real-ESRGAN." & goto :fail)
    if exist "%TEMP%\grabber-esrgan" rmdir /s /q "%TEMP%\grabber-esrgan"
    mkdir "%TEMP%\grabber-esrgan"
    "%TAR%" -xf "%TEMP%\grabber-esrgan.zip" -C "%TEMP%\grabber-esrgan" || (set "ERR=Could not unpack Real-ESRGAN." & goto :fail)
    if not exist "%ESR%\models" mkdir "%ESR%\models"
    copy /y "%TEMP%\grabber-esrgan\realesrgan-ncnn-vulkan.exe" "%ESR%\" >nul
    copy /y "%TEMP%\grabber-esrgan\vcomp140.dll" "%ESR%\" >nul
    copy /y "%TEMP%\grabber-esrgan\models\realesrgan-x4plus.*" "%ESR%\models\" >nul
    rmdir /s /q "%TEMP%\grabber-esrgan"
    del /q "%TEMP%\grabber-esrgan.zip"
    if not exist "%ESR%\realesrgan-ncnn-vulkan.exe" (set "ERR=Real-ESRGAN was not unpacked." & goto :fail)
    echo     Real-ESRGAN installed into .\bin\realesrgan
)

rem ---------- 5. WebView2 runtime ----------
echo.
echo ==^> Checking Microsoft Edge WebView2 runtime
set "HAS_WV2="
for %%K in ("HKLM\SOFTWARE\WOW6432Node\%WEBVIEW2_KEY%" "HKLM\SOFTWARE\%WEBVIEW2_KEY%" "HKCU\SOFTWARE\%WEBVIEW2_KEY%") do (
    for /f "tokens=3" %%V in ('reg query %%K /v pv 2^>nul ^| findstr /i "pv"') do (
        if not "%%V"=="0.0.0.0" set "HAS_WV2=1"
    )
)
if defined HAS_WV2 (
    echo     WebView2 already installed
) else (
    echo     Installing WebView2 runtime...
    "%CURL%" -fL --retry 3 -o "%TEMP%\MicrosoftEdgeWebview2Setup.exe" "%WEBVIEW2_URL%" || (set "ERR=Could not download WebView2." & goto :fail)
    start "" /wait "%TEMP%\MicrosoftEdgeWebview2Setup.exe" /silent /install
    echo     WebView2 installed
)

rem ---------- 6. Desktop shortcut (VBScript, no PowerShell) ----------
if /i "%~1"=="-NoShortcut" goto :done
echo.
echo ==^> Creating Desktop shortcut
set "VBS=%TEMP%\grabber-shortcut.vbs"
> "%VBS%" echo Set sh = CreateObject("WScript.Shell")
>> "%VBS%" echo Set s = sh.CreateShortcut(sh.SpecialFolders("Desktop") ^& "\Grabber.lnk")
>> "%VBS%" echo s.TargetPath = "%ROOT%\.venv\Scripts\pythonw.exe"
>> "%VBS%" echo s.Arguments = """%ROOT%\app.py"""
>> "%VBS%" echo s.WorkingDirectory = "%ROOT%"
>> "%VBS%" echo s.IconLocation = "%ROOT%\assets\icon.ico,0"
>> "%VBS%" echo s.Description = "Shorts & Reels Downloader"
>> "%VBS%" echo s.Save
cscript //nologo "%VBS%" && (echo     Desktop\Grabber.lnk) || echo     Could not create the shortcut: open Grabber with run.bat instead.
del /q "%VBS%" 2>nul

:done
echo.
echo Setup complete. Open 'Grabber' from your Desktop (or run.bat).
exit /b 0

:fail
echo.
echo Setup failed: %ERR%
exit /b 1

rem ---------- helpers ----------
:find_python
rem py launcher first, then python on PATH (skips the Microsoft Store stub), then the default per-user install
set "PY="
set "CHECK=import sys; sys.exit(0 if (3,10) <= sys.version_info[:2] <= (3,13) else 1)"
py -3 -c "%CHECK%" >nul 2>&1 && (set "PY=py -3" & exit /b 0)
python -c "%CHECK%" >nul 2>&1 && (set "PY=python" & exit /b 0)
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" (
    "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" -c "%CHECK%" >nul 2>&1 && (set PY="%LOCALAPPDATA%\Programs\Python\Python312\python.exe" & exit /b 0)
)
exit /b 0
