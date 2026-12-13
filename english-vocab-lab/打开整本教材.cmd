@echo off
chcp 65001 >nul
rem 用独立配置打开《HY新版专四词汇8000（整本导入）》所在的应用。
rem 该配置目录保存着 430 页导入结果与 OCR 进度，请不要删除。
start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" ^
  --user-data-dir="E:\Git\english-vocab-lab\p-full-import" ^
  --allow-file-access-from-files ^
  --no-first-run --no-default-browser-check ^
  "file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html"
