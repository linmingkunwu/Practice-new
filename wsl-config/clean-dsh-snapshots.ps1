#Requires -Version 7.0
# ==============================================================================
#  删除 DSH 7 天以上的工作区快照
#
#  用法：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-dsh-snapshots.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-dsh-snapshots.ps1 -DryRun
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-dsh-snapshots.ps1 -Days 30
#
#  背景
#  --------------------------------------------------------------------------
#  E:\Temp\dsh-workspace-changes-* 是 DSH 在会话期间改过文件的 git 对象快照
#  （objects/xx/<sha1>，zlib 压缩，tree 记录文件名，blob 存文件内容）。
#  用户已确认「没有回退需求」，可删除历史快照。
#
#  安全边界
#  --------------------------------------------------------------------------
#    · 只删 LastWriteTime 早于 (-Days) 天的目录（默认 7 天）
#    · 保留最近 N 天的：当前会话的活跃快照必须在其中
#    · 删除前打印每一条，并统计总量
#    · 被占用的文件跳过并计数
#    · 不碰 .dsh\sessions（聊天记录）与任何项目目录
# ==============================================================================

param(
    [switch]$DryRun,
    [int]$Days = 7
)

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'clean-dsh-snapshots.log'
$tmpRoot = 'E:\Temp'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }
function GetMB([string]$p) {
    if (-not (Test-Path -LiteralPath $p)) { return 0 }
    $x = (Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    if ($null -eq $x) { return 0 }
    return [math]::Round($x / 1MB, 0)
}
function EFree { return [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='E:'").FreeSpace / 1GB, 3) }

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
"==================== 删除 DSH 旧快照 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8

Write-Host "==================== 删除 DSH 旧快照 ====================" -ForegroundColor Cyan
W ("模式: " + $(if ($DryRun) { '预演' } else { '实际执行' }) + "    阈值: " + $Days + " 天")
$e0 = EFree
W ("E 盘可用(前): " + $e0 + " GB    E:\Temp 大小: " + (GetMB $tmpRoot) + " MB")

$cutoff = (Get-Date).AddDays(-$Days)

# ---------------------------------------------------------------- 分类
Sec "1. 扫描与分类"
$snaps = @(Get-ChildItem $tmpRoot -Directory -Force -ErrorAction SilentlyContinue |
           Where-Object { $_.Name -like 'dsh-workspace-changes-*' })

$toDelete = @()
$toKeep = @()
foreach ($s in $snaps) {
    $mb = GetMB $s.FullName
    $item = [PSCustomObject]@{ Name = $s.Name; Path = $s.FullName; MB = $mb; Last = $s.LastWriteTime }
    if ($s.LastWriteTime -lt $cutoff) { $toDelete += $item } else { $toKeep += $item }
}

$delMB = 0; foreach ($d in $toDelete) { $delMB += $d.MB }
$keepMB = 0; foreach ($k in $toKeep) { $keepMB += $k.MB }

W ("总快照: " + $snaps.Count)
W ("将删除: " + $toDelete.Count + " 个 / " + $delMB + " MB  （早于 " + $cutoff.ToString('yyyy-MM-dd HH:mm') + "）")
W ("将保留: " + $toKeep.Count + " 个 / " + $keepMB + " MB")
W ""
W "保留的（当前会话必须在其内）:"
$toKeep | Sort-Object Last -Descending | ForEach-Object {
    W ("  {0}  {1,6} MB  {2}" -f $_.Last.ToString('MM-dd HH:mm:ss'), $_.MB, $_.Name)
}

# 安全检查：若最近 1 小时内没有活跃快照，提示可能正在中断
$recent = $toKeep | Where-Object { $_.Last -gt (Get-Date).AddHours(-1) }
if ($recent.Count -eq 0) {
    W ""
    W "⚠️ 注意：最近 1 小时内没有活跃快照。若当前会话正在编辑文件，建议稍后再跑。"
}

W ""
W "待删清单:"
$toDelete | Sort-Object Last | ForEach-Object {
    W ("  {0}  {1,6} MB  {2}" -f $_.Last.ToString('yyyy-MM-dd HH:mm'), $_.MB, $_.Name)
}

if ($DryRun) {
    W ""
    W "预演结束，未删除任何内容"
    exit 0
}

# ---------------------------------------------------------------- 删除
Sec "2. 删除"
$okCount = 0
$failCount = 0
$lockedTotal = 0
$freedTotal = 0

foreach ($d in $toDelete) {
    $before = $d.MB
    try {
        Remove-Item -LiteralPath $d.Path -Recurse -Force -ErrorAction Stop
    } catch {
        # 逐项删除，统计锁定
        Get-ChildItem -LiteralPath $d.Path -Force -ErrorAction SilentlyContinue | ForEach-Object {
            try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch { $script:lockedTotal++ }
        }
        if (Test-Path -LiteralPath $d.Path) {
            try { Remove-Item -LiteralPath $d.Path -Recurse -Force -ErrorAction SilentlyContinue } catch {}
        }
    }
    if (Test-Path -LiteralPath $d.Path) {
        $after = GetMB $d.Path
        $failCount++
        W ("  [部分] {0,-42} 剩 {1} MB" -f $d.Name, $after)
        $freedTotal += ($before - $after)
    } else {
        $okCount++
        $freedTotal += $before
    }
}

W ""
W ("删除完成: 成功 " + $okCount + " 个，未删净 " + $failCount + " 个，锁定 " + $lockedTotal + " 项")
W ("已释放约 " + $freedTotal + " MB")

# ---------------------------------------------------------------- 复查
Sec "3. 复查"
$snapsAfter = @(Get-ChildItem $tmpRoot -Directory -Force -ErrorAction SilentlyContinue |
                Where-Object { $_.Name -like 'dsh-workspace-changes-*' })
$afterMB = 0; foreach ($s in $snapsAfter) { $afterMB += (GetMB $s.FullName) }
W ("剩余快照: " + $snapsAfter.Count + " 个 / " + $afterMB + " MB")
$snapsAfter | Sort-Object LastWriteTime -Descending | ForEach-Object {
    W ("  {0}  {1,6} MB  {2}" -f $_.LastWriteTime.ToString('MM-dd HH:mm:ss'), (GetMB $_.FullName), $_.Name)
}
W ""
W ("E:\Temp 现在: " + (GetMB $tmpRoot) + " MB")
$e1 = EFree
W ("E 盘可用: " + $e0 + " GB -> " + $e1 + " GB   （+" + [math]::Round(($e1-$e0)*1024,0) + " MB）")

# ---------------------------------------------------------------- 未触碰
Sec "4. 未触碰的"
W ("C:\Users\琳珉琨珸\.dsh    " + (GetMB 'C:\Users\琳珉琨珸\.dsh') + " MB   （profile：sessions/storages/plugins）")
W ("E:\Git                   " + (GetMB 'E:\Git') + " MB   （工作目录）")

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  E: " + $e1 + " GB") -ForegroundColor Green
