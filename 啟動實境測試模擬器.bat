@echo off
cd /d "%~dp0"
echo ========================================================
echo   Cue Master - Simulator
echo ========================================================
echo.
if not exist "node_modules\ws\package.json" goto nomodules
start "" "http://localhost:8080/simulator"
node server.js
pause
goto end

:nomodules
echo [!] node_modules is missing or incomplete in this folder.
echo     Run this file inside the cuemaster folder that has node_modules.
echo.
pause

:end
