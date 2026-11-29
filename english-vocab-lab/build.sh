#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

OUT="English-Vocabulary-Lab.html"
FILES=(
  src/data.js
  src/core.js
  src/views-learn.js
  src/views-content.js
  src/views-dictation.js
  src/views-exercises.js
  src/ocr-engine.js
  src/views-ocr.js
  src/views-manage.js
  src/views-misc.js
  src/textbook-core.js
  src/textbook-engine.js
  src/views-textbooks.js
  src/app.js
)

{
  cat <<'HEAD'
<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="description" content="English Vocabulary Lab — 个人英语词汇学习、纸笔听写、OCR 识别与智能批改系统。单文件本地运行。">
<title>English Vocabulary Lab</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%232f6bff'/%3E%3Ctext x='32' y='43' font-family='Arial,sans-serif' font-size='26' font-weight='bold' fill='white' text-anchor='middle'%3EEV%3C/text%3E%3C/svg%3E">
<style>
HEAD
  cat src/styles.css
  cat <<'MID'
</style>
</head>
<body>
<div class="app" id="app"></div>
<noscript><div style="max-width:620px;margin:60px auto;padding:24px;font-family:sans-serif;line-height:1.7"><h1>需要启用 JavaScript</h1><p>English Vocabulary Lab 的全部功能（词库、听写、判分、复习、OCR 调用）都在浏览器本地运行，请在浏览器设置中允许 JavaScript 后刷新页面。</p></div></noscript>
<script>
MID
  cat src/vendor/pdf.min.js
  printf '\n</script>\n<script>window.__PDF_WORKER_B64="'
  node -e "process.stdout.write(require('fs').readFileSync('src/vendor/pdf.worker.min.js').toString('base64'))"
  printf '";</script>\n<script>\n'
  for f in "${FILES[@]}"; do
    echo "/* ==================== ${f} ==================== */"
    cat "$f"
    echo
  done
  cat <<'TAIL'
</script>
</body>
</html>
TAIL
} > "$OUT"

BYTES=$(wc -c < "$OUT")
LINES=$(wc -l < "$OUT")
echo "Built $OUT — ${BYTES} bytes, ${LINES} lines"
