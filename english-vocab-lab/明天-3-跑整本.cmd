@echo off
chcp 65001 >nul
cd /d E:\Git\english-vocab-lab

curl -s --max-time 5 http://127.0.0.1:8790/health >nul
if errorlevel 1 (
  echo [ERROR] Proxy is not running. Start 明天-1-启动代理.cmd first.
  pause
  exit /b 1
)

echo This will run the REMAINING pages through SiliconFlow.
echo It is slow: about 2 minutes per page. Keep the machine awake.
echo You can close this window at any time; progress is saved and can be resumed.
echo.

set PHASE=ocr-sf
set MAX_PAGES=0
set OCR_CHUNK=10
set SF_MODEL=Qwen/Qwen3-VL-30B-A3B-Instruct
rem Strongly recommended: cap the spend for this run
rem set SF_BUDGET=4000000
rem set SF_PRICE_IN=0
rem set SF_PRICE_OUT=0

node tools\full-import-run.mjs
echo.
echo Finished or stopped. See test-shots\full-import\status.json
pause
