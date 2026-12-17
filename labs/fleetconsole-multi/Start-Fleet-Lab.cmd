@echo off
cd /d "%~dp0"
if not exist "node_modules\qrcode\package.json" (call npm.cmd ci --ignore-scripts --no-audit --no-fund || exit /b 1)
node server.mjs
pause
