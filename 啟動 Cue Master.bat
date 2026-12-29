@echo off
chcp 65001 > nul
cd /d "%~dp0"
cls
echo ========================================================
echo   Cue Master - 劇場影音播放控制台
echo ========================================================
echo.

if not exist "node_modules\ws\package.json" goto :nomodules
if exist "node_modules\electron\dist\electron.exe" goto :electron
if exist "node_modules\.bin\electron.cmd" goto :electroncmd
if exist "dist\win-unpacked\Cue Master.exe" goto :packed
goto :browser

:electron
echo [OK] 正在啟動 Cue Master...
start "" "node_modules\electron\dist\electron.exe" .
goto :eof

:electroncmd
echo [OK] 正在啟動 Cue Master...
call "node_modules\.bin\electron.cmd" .
goto :eof

:packed
echo [OK] 正在啟動 Cue Master 原生版...
start "" "dist\win-unpacked\Cue Master.exe"
goto :eof

:browser
echo [OK] 沒有找到 Electron，改用瀏覽器開控制台...
start "" http://localhost:8080
node server.js
pause
goto :eof

:nomodules
echo [!] 這個資料夾裡沒有 node_modules (播放程式需要的元件)。
echo     目前位置: %CD%
echo     請確認是在原本能跑的那個 cuemaster 資料夾裡按這個檔，
echo     新版 zip 要解開後「覆蓋」到原本的 cuemaster 資料夾，不要放到新資料夾。
echo.
pause
goto :eof
