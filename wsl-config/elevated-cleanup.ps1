#Requires -Version 7.0
# ==============================================================================
#  提权清理：DISM 组件清理 + 删除 HKLM 里的失效自启动项
#
#  用法（需管理员）：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\elevated-cleanup.ps1
#
#  做的事
#  ------------------------------------------
#    1. DISM /StartComponentCleanup —— 清理 WinSxS 里的旧组件版本
#       （不带 /ResetBase，保留卸载更新的能力，更安全）
#    2. 删除 HKLM Run 里失效的 AdobeGCInvoker-1.0（目标 exe 已不存在）
#
#  为什么不用 /ResetBase
#  ------------------------------------------
#    /ResetBase 会把所有被取代的组件都删掉，之后无法卸载任何已安装的更新。
#    这里选保守做法；若之后确定不需要回滚更新，可再手动跑一次带 /ResetBase。
# ==============================================================================

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'elevated-cleanup.log'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
"==================== 提权清理 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Write-Host "==================== 提权清理 ====================" -ForegroundColor Cyan
W ("管理员: " + $isAdmin)
if (-not $isAdmin) {
    W "⚠️ 未以管理员运行，部分步骤会失败"
}

$free0 = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2)
W ("C 盘可用(前): " + $free0 + " GB")

# ---------------------------------------------------------------- 1. Adobe 自启动项
Sec "1. 删除 HKLM 里的失效 AdobeGCInvoker 自启动项"
$agcTarget = 'C:\Program Files (x86)\Common Files\Adobe\AdobeGCClient\AGCInvokerUtility.exe'
W ("目标文件存在: " + (Test-Path -LiteralPath $agcTarget))

$keys = @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run',
    'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run'
)
foreach ($k in $keys) {
    $val = (Get-ItemProperty -Path $k -Name 'AdobeGCInvoker-1.0' -ErrorAction SilentlyContinue).'AdobeGCInvoker-1.0'
    if (-not $val) { continue }
    W ("找到: " + $k)
    W ("  值: " + $val)
    if (Test-Path -LiteralPath $agcTarget) {
        W "  目标文件存在，跳过不删"
        continue
    }
    try {
        Remove-ItemProperty -Path $k -Name 'AdobeGCInvoker-1.0' -ErrorAction Stop
        $after = (Get-ItemProperty -Path $k -Name 'AdobeGCInvoker-1.0' -ErrorAction SilentlyContinue).'AdobeGCInvoker-1.0'
        W ("  [OK] 已删除（复查: " + $(if ($null -eq $after) { '已不存在 ✓' } else { '仍存在 ✗' }) + "）")
    } catch {
        W ("  [失败] " + $_.Exception.Message)
    }
}

# ---------------------------------------------------------------- 2. DISM
Sec "2. DISM 组件清理（可能耗时 5~15 分钟）"
Write-Host "  正在分析组件存储..." -ForegroundColor Yellow
$analyze = & dism.exe /Online /Cleanup-Image /AnalyzeComponentStore 2>&1
$analyze | Where-Object { $_ -match 'Windows 资源管理器|组件存储|可回收|建议|Component Store|Reclaimable|Recommend|实际大小|共享|备份|缓存' } | ForEach-Object {
    W ("  " + $_.Trim())
}
W ""
Write-Host "  开始清理（请耐心等待，不要中断）..." -ForegroundColor Yellow
$sw = [System.Diagnostics.Stopwatch]::StartNew()
$dism = & dism.exe /Online /Cleanup-Image /StartComponentCleanup 2>&1
$sw.Stop()
W ("清理耗时: " + [math]::Round($sw.Elapsed.TotalMinutes, 1) + " 分钟")
W ("DISM 输出尾部:")
$dism | Select-Object -Last 12 | ForEach-Object { W ("  " + $_.Trim()) }
$rc = $LASTEXITCODE
W ("DISM 退出码: " + $rc + "   " + $(if ($rc -eq 0) { '(成功)' } else { '(非 0，见上方输出)' }))

# ---------------------------------------------------------------- 3. 结果
Sec "3. 结果"
$free1 = [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2)
W ("C 盘可用: " + $free0 + " GB -> " + $free1 + " GB")
$delta = [math]::Round(($free1 - $free0) * 1024, 0)
W ("释放: " + $(if ($delta -ge 0) { '+' } else { '' }) + $delta + " MB")

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  C 盘可用: " + $free1 + " GB") -ForegroundColor Green
