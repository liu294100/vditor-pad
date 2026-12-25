@echo off
setlocal
for %%I in ("%~dp0\..\..") do set "ROOT=%%~fI"

cd /d "%ROOT%"
rem Optional mirrors for slow networks (e.g. mainland China):
rem   set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
rem   set ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
if not exist "node_modules\electron\dist" (
    call npm ci --no-audit --no-fund
    if errorlevel 1 exit /b %ERRORLEVEL%
)
call npm run check
if errorlevel 1 exit /b %ERRORLEVEL%
call npx electron-builder --win --x64 --publish never
if errorlevel 1 exit /b %ERRORLEVEL%
echo Build completed in: %ROOT%\dist
exit /b 0
