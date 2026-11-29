@echo off
chcp 65001 >nul
cd /d E:\Git\english-vocab-lab

echo Checking proxy at http://127.0.0.1:8790/health ...
curl -s --max-time 5 http://127.0.0.1:8790/health
if errorlevel 1 (
  echo.
  echo [ERROR] Proxy is not running. Start 明天-1-启动代理.cmd first.
  pause
  exit /b 1
)
echo.

set PHASE=ocr-sf
set MAX_PAGES=3
set OCR_CHUNK=3
set SF_MODEL=Qwen/Qwen3-VL-30B-A3B-Instruct
rem Optional: cap spend and let cost be estimated
rem set SF_BUDGET=4000000
rem set SF_PRICE_IN=0
rem set SF_PRICE_OUT=0

node tools\full-import-run.mjs
echo.
echo Pilot finished. Check test-shots\full-import\status.json
pause
