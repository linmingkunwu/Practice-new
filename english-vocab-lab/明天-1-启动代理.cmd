@echo off
chcp 65001 >nul
cd /d E:\Git\english-vocab-lab

if "%SILICONFLOW_API_KEY%"=="" (
  echo.
  echo [ERROR] SILICONFLOW_API_KEY is not set.
  echo.
  echo   1^) Rotate the key first if it was ever pasted into a chat.
  echo   2^) In THIS window run:  set SILICONFLOW_API_KEY=sk-your-key
  echo   3^) Then run this file again.
  echo.
  pause
  exit /b 1
)

set PROXY_PORT=8790
set PROXY_TIMEOUT_MS=300000
set PROXY_RATE_PER_MIN=30
set SILICONFLOW_ALLOWED_MODELS=Qwen/Qwen3-VL-30B-A3B-Instruct,Qwen/Qwen3-VL-32B-Instruct,Qwen/Qwen3-VL-8B-Instruct

echo Starting local proxy on http://127.0.0.1:8790
echo Key stays in this process environment only. Keep this window open.
echo.
node tools\siliconflow-proxy.mjs
pause
