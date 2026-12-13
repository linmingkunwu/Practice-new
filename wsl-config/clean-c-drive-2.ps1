#Requires -Version 7.0
# ==============================================================================
#  C 盘第二轮清理 + Acrobat 残留扫描
#
#  用法（不需管理员）：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-c-drive-2.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-c-drive-2.ps1 -DryRun
#
#  清理范围（用户已确认）
#  ------------------------------------------
#    1. .dsh-wallpaper-engine\cache   帧缓存（会随插件继续重新生成）
#    2. Chrome OptGuideOnDeviceModel  本地 AI 模型（约 4 GB）
#    3. CrashDumps                    崩溃转储
#    4. Windows 更新下载缓存
#
#  ⚠️ 不清理
#  ------------------------------------------
#    · Temp\dsh-workspace-changes-*   正在讨论是否移到 E 盘，本次不动
#    · C:\DrvPath                     2026-10-31 刚下载的驱动包，可能仍在安装
#
#  另附：Acrobat 卸载残留扫描（只列出，不删除）
# ==============================================================================

param([switch]$DryRun)

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'clean-c-drive-2.log'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }
function Get-FreeGB { return [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 2) }
function Get-SizeMB([string]$p) {
    if (-not (Test-Path -LiteralPath $p)) { return 0 }
    $s = (Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    if ($null -eq $s) { return 0 }
    return [math]::Round($s / 1MB, 0)
}

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
"==================== C 盘第二轮清理 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8

Write-Host "==================== C 盘第二轮清理 ====================" -ForegroundColor Cyan
W ("模式: " + $(if ($DryRun) { '预演' } else { '实际执行' }))

$free0 = Get-FreeGB
W ("清理前 C 盘可用: " + $free0 + " GB")

# ---------------------------------------------------------------- 1. 壁纸插件缓存
Sec "1. 壁纸插件帧缓存"
$wpCache = Join-Path $env:USERPROFILE '.dsh-wallpaper-engine\cache'
$wpSize0 = Get-SizeMB $wpCache
W ("路径: " + $wpCache)
W ("大小: " + $wpSize0 + " MB")
if ($wpSize0 -eq 0) {
    W "（已空或不存在，跳过）"
} elseif ($DryRun) {
    W "预演模式，未删除"
} else {
    $locked = 0
    Get-ChildItem -LiteralPath $wpCache -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch { $locked++ }
    }
    $wpSize1 = Get-SizeMB $wpCache
    W ("清理后: " + $wpSize1 + " MB   释放 " + ($wpSize0 - $wpSize1) + " MB" + $(if ($locked -gt 0) { "   (" + $locked + " 项被占用跳过)" } else { "" }))
}

# ---------------------------------------------------------------- 2. Chrome AI 模型
Sec "2. Chrome 本地 AI 模型"
$gm = Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data\OptGuideOnDeviceModel'
$gmSize0 = Get-SizeMB $gm
W ("路径: " + $gm)
W ("大小: " + $gmSize0 + " MB")
if (Test-Path -LiteralPath $gm) {
    W "子项:"
    Get-ChildItem -LiteralPath $gm -Force -ErrorAction SilentlyContinue | ForEach-Object {
        $s = if ($_.PSIsContainer) { Get-SizeMB $_.FullName } else { [math]::Round($_.Length / 1MB, 0) }
        W ("  " + $(if ($_.PSIsContainer) { '[D]' } else { '[F]' }) + " " + $_.Name + "  " + $s + " MB")
    }
}
$chromeProc = Get-Process chrome -ErrorAction SilentlyContinue
W ("Chrome 运行中: " + $(if ($chromeProc) { "是 (" + @($chromeProc).Count + " 个进程)" } else { "否" }))
if ($gmSize0 -eq 0) {
    W "（已空或不存在，跳过）"
} elseif ($DryRun) {
    W "预演模式，未删除"
} else {
    $locked = 0
    Get-ChildItem -LiteralPath $gm -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch { $locked++ }
    }
    $gmSize1 = Get-SizeMB $gm
    W ("清理后: " + $gmSize1 + " MB   释放 " + ($gmSize0 - $gmSize1) + " MB" + $(if ($locked -gt 0) { "   (" + $locked + " 项被占用 —— Chrome 运行中，关掉后可重试)" } else { "" }))
}

# ---------------------------------------------------------------- 3. 其它小项
Sec "3. CrashDumps 与更新缓存"
foreach ($item in @(
    @{ Name = 'CrashDumps';               Path = (Join-Path $env:LOCALAPPDATA 'CrashDumps') },
    @{ Name = 'Windows 更新下载缓存';      Path = 'C:\Windows\SoftwareDistribution\Download' }
)) {
    $s0 = Get-SizeMB $item.Path
    if ($s0 -eq 0) { W ($item.Name + ": 已是空的"); continue }
    if ($DryRun) { W ($item.Name + ": " + $s0 + " MB（预演，未删除）"); continue }
    Get-ChildItem -LiteralPath $item.Path -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch {}
    }
    $s1 = Get-SizeMB $item.Path
    W ($item.Name + ": 释放 " + ($s0 - $s1) + " MB")
}

# ---------------------------------------------------------------- 4. Acrobat 残留扫描
Sec "4. Acrobat 卸载残留扫描（只列出，不删除）"
W "文件残留 —— 常见位置:"
$acrRoots = @(
    'C:\Program Files\Adobe',
    'C:\Program Files (x86)\Adobe',
    'C:\ProgramData\Adobe',
    (Join-Path $env:LOCALAPPDATA 'Adobe'),
    (Join-Path $env:APPDATA 'Adobe')
)
foreach ($p in $acrRoots) {
    if (Test-Path -LiteralPath $p) {
        $s = Get-SizeMB $p
        $n = @(Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue).Count
        W ("  [有] " + $p + "   " + $s + " MB  " + $n + " 个文件")
        Get-ChildItem -LiteralPath $p -Directory -Force -ErrorAction SilentlyContinue | Select-Object -First 6 | ForEach-Object {
            W ("       └ " + $_.Name + "  " + (Get-SizeMB $_.FullName) + " MB")
        }
    } else {
        W ("  [无] " + $p)
    }
}

W ""
W "按名字搜索 Acrobat 相关文件/目录:"
$acrHits = @()
foreach ($root in @('C:\Program Files', 'C:\Program Files (x86)', 'C:\ProgramData', $env:LOCALAPPDATA, $env:APPDATA)) {
    if (Test-Path -LiteralPath $root) {
        $acrHits += Get-ChildItem -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue -Filter '*Acrobat*' -Depth 5
    }
}
$acrHits = $acrHits | Sort-Object FullName -Unique
if ($acrHits) {
    W ("  找到 " + @($acrHits).Count + " 项:")
    $acrHits | Select-Object -First 20 | ForEach-Object {
        $sz = if ($_.PSIsContainer) { Get-SizeMB $_.FullName } else { [math]::Round($_.Length / 1MB, 1) }
        W ("    " + $(if ($_.PSIsContainer) { '[D]' } else { '[F]' }) + " " + $_.FullName + "   " + $sz + " MB")
    }
} else {
    W "  无 Acrobat 文件残留"
}

W ""
W "注册表卸载项:"
$regAcr = @()
foreach ($k in @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)) {
    $regAcr += Get-ItemProperty $k -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'Acrobat|Adobe Reader' }
}
if ($regAcr) {
    foreach ($r in $regAcr) {
        W ("  " + $r.DisplayName + "  v" + $r.DisplayVersion + "  [" + ($r.PSPath -split '\\')[-1] + "]")
    }
} else {
    W "  卸载项无残留"
}

W ""
W "自启动项:"
$runHits = @()
foreach ($rk in @('HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run', 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run')) {
    $props = Get-ItemProperty $rk -ErrorAction SilentlyContinue
    if ($props) {
        $props.PSObject.Properties | Where-Object {
            $_.Name -notmatch '^PS' -and ($_.Name -match 'Adobe|Acrobat' -or "$($_.Value)" -match 'Adobe|Acrobat')
        } | ForEach-Object { $runHits += ($_.Name + " = " + $_.Value) }
    }
}
if ($runHits) { $runHits | ForEach-Object { W ("  " + $_) } } else { W "  无自启动残留" }

W ""
W "计划任务:"
$taskHits = Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -match 'Adobe|Acrobat' }
if ($taskHits) { $taskHits | ForEach-Object { W ("  " + $_.TaskName + "  " + $_.State) } } else { W "  无" }

# ---------------------------------------------------------------- 5. 结果
Sec "5. 结果"
$free1 = Get-FreeGB
W ("C 盘可用: " + $free0 + " GB -> " + $free1 + " GB")
$deltaMB = [math]::Round(($free1 - $free0) * 1024, 0)
W ("本次释放: " + $(if ($deltaMB -ge 0) { '+' } else { '' }) + $deltaMB + " MB")

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  C 盘可用: " + $free1 + " GB / 230 GB") -ForegroundColor Green
