@echo off
cd /d "%~dp0"
echo ========================================================
echo   Cue Master
echo ========================================================
echo.
echo Folder: %CD%
echo.

if not exist "node_modules\ws\package.json" goto nomodules
if exist "node_modules\electron\dist\electron.exe" goto electron
if exist "node_modules\.bin\electron.cmd" goto electroncmd
goto browser

:electron
echo [OK] Starting Cue Master ...
start "" "node_modules\electron\dist\electron.exe" .
goto end

:electroncmd
echo [OK] Starting Cue Master ...
call "node_modules\.bin\electron.cmd" .
goto end

:browser
echo [OK] Electron not found. Opening the console in the browser ...
start "" http://localhost:8080
node server.js
pause
goto end

:nomodules
echo [!] node_modules is missing or incomplete in this folder.
echo     Cue Master needs the node_modules folder (electron and ws).
echo     Unzip the new version ON TOP OF the old cuemaster folder
echo     that has node_modules, choose Replace, and run this file there.
echo.
pause
goto end

:end
