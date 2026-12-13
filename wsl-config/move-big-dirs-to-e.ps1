#Requires -Version 7.0
# ==============================================================================
#  把大目录搬到 E 盘，原位置用目录联接（junction）保留
#
#  用法：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\move-big-dirs-to-e.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\move-big-dirs-to-e.ps1 -DryRun
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\move-big-dirs-to-e.ps1 -Rollback
#
#  原理
#  ------------------------------------------
#    用 robocopy /MOVE 把目录搬到 E:\Archive，然后在原路径建 mklink /J 指向新位置。
#    对程序完全透明：路径不变、访问不变、游戏照样读存档。
#    删除 junction（rmdir）即可还原，不影响数据。
#
#  搬移清单
#  ------------------------------------------
#    Documents\Paradox Interactive        5692 MB   HOI4 / Stellaris / Victoria 3 存档
#    Desktop\MTool                        1365 MB
#    Desktop\绘画资料                     1020 MB
#    Desktop\铃兰花圃1.21.11整合包         788 MB
#    Desktop\Eagle                         281 MB
#    ------------------------------------------------------------------
#    合计                                 9146 MB
#
#  另附：清理 Downloads 里被新版取代的旧安装包（mCloud 8.9.1 / 8.9.2）
#
#  ⚠️ 前置条件
#  ------------------------------------------
#    · 相关程序不能正在运行
#    · 目标目录不能已经是 junction
#    · 源目录与目标目录必须在同一个卷上的判断不成立（跨卷移动是完整复制+删除）
# ==============================================================================

param([switch]$DryRun, [switch]$Rollback)

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'move-big-dirs.log'
$archive = 'E:\Archive'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }
function Get-FreeGB { return [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 3) }
function Test-Junction([string]$p) {
    if (-not (Test-Path -LiteralPath $p)) { return $false }
    $i = Get-Item -LiteralPath $p -Force
    return [bool]($i.Attributes -band [IO.FileAttributes]::ReparsePoint)
}

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null

$plan = @(
    @{ Src = 'C:\Users\琳珉琨珸\Documents\Paradox Interactive';        Dst = 'E:\Archive\Paradox Interactive';   Label = 'Paradox 游戏存档' },
    @{ Src = 'C:\Users\琳珉琨珸\Desktop\MTool';                          Dst = 'E:\Archive\Desktop\MTool';         Label = 'MTool' },
    @{ Src = 'C:\Users\琳珉琨珸\Desktop\绘画资料';                        Dst = 'E:\Archive\Desktop\绘画资料';      Label = '绘画资料' },
    @{ Src = 'C:\Users\琳珉琨珸\Desktop\铃兰花圃1.21.11整合包';            Dst = 'E:\Archive\Desktop\铃兰花圃1.21.11整合包'; Label = '铃兰花圃整合包' },
    @{ Src = 'C:\Users\琳珉琨珸\Desktop\Eagle';                          Dst = 'E:\Archive\Desktop\Eagle';         Label = 'Eagle' }
)

# ---------------------------------------------------------------- 回滚模式
if ($Rollback) {
    "==================== 回滚 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8
    Write-Host "==================== 回滚 junction ====================" -ForegroundColor Cyan
    foreach ($p in $plan) {
        if (-not (Test-Path -LiteralPath $p.Src)) { W ("[跳过] 不存在: " + $p.Src); continue }
        if (-not (Test-Junction $p.Src)) { W ("[跳过] 不是 junction: " + $p.Src); continue }
        if (-not (Test-Path -LiteralPath $p.Dst)) { W ("[跳过] 目标不存在: " + $p.Dst); continue }
        if ($DryRun) { W ("预演回滚: " + $p.Label); continue }
        # 删除 junction（rmdir 不会删目标内容）
        & cmd.exe /c rmdir "`"$($p.Src)`"" 2>&1 | Out-Null
        if (Test-Path -LiteralPath $p.Src) { W ("[失败] 无法删除 junction: " + $p.Src); continue }
        $o = & robocopy.exe $p.Dst $p.Src /MOVE /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NC /NS 2>&1
        if ($LASTEXITCODE -lt 8 -and (Test-Path -LiteralPath $p.Src)) {
            W ("[OK] 已还原 " + $p.Label + " -> " + $p.Src)
        } else {
            W ("[失败] 还原 " + $p.Label + "  rc=" + $LASTEXITCODE)
        }
    }
    W ("C 盘可用: " + (Get-FreeGB) + " GB")
    exit 0
}

"==================== 搬移大目录到 E 盘 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8
Write-Host "==================== 搬移大目录到 E 盘 ====================" -ForegroundColor Cyan
W ("模式: " + $(if ($DryRun) { '预演' } else { '实际执行' }))
$free0 = Get-FreeGB
W ("C 盘可用(前): " + $free0 + " GB   E 盘可用(前): " + [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='E:'").FreeSpace/1GB,2) + " GB")

# ---------------------------------------------------------------- 预检
Sec "1. 预检"
$blocked = $false
foreach ($p in $plan) {
    $leaf = Split-Path $p.Src -Leaf
    if (-not (Test-Path -LiteralPath $p.Src)) {
        W ("[缺失] " + $p.Label + "  " + $p.Src)
        continue
    }
    if (Test-Junction $p.Src) {
        W ("[已是 junction，跳过] " + $p.Label)
        $blocked = $true
        continue
    }
    $s = (Get-ChildItem -LiteralPath $p.Src -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    if ($null -eq $s) { $s = 0 }
    W ("[就绪] {0,-22} {1,7} MB  {2}" -f $p.Label, [math]::Round($s/1MB,0), $p.Src)
}
foreach ($pn in @('hoi4','paradox','stellaris','eu4','victoria3','DSPGAME','MTool','Eagle')) {
    $x = Get-Process -Name $pn -ErrorAction SilentlyContinue
    if ($x) { W ("[占用] 进程 " + $pn + " 正在运行 —— 请先关闭"); $blocked = $true }
}

if ($DryRun) {
    W ""
    W "预演结束，未做任何改动"
    exit 0
}

# ---------------------------------------------------------------- 执行
Sec "2. 搬移并建 junction"
if (-not (Test-Path -LiteralPath $archive)) {
    New-Item -ItemType Directory -Path $archive -Force | Out-Null
    W ("已创建 " + $archive)
}

$done = 0; $failed = 0
foreach ($p in $plan) {
    if (-not (Test-Path -LiteralPath $p.Src)) { continue }
    if (Test-Junction $p.Src) { W ("[跳过] " + $p.Label + " 已是 junction"); continue }

    Write-Host ("  处理 " + $p.Label + " ...") -ForegroundColor Yellow
    $parent = Split-Path $p.Dst -Parent
    if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }

    # robocopy /MOVE：复制全部成功后删除源
    $out = & robocopy.exe $p.Src $p.Dst /MOVE /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NC /NS 2>&1
    $rc = $LASTEXITCODE
    if ($rc -ge 8) {
        W ("  [失败] robocopy rc=" + $rc + "  " + $p.Label)
        $failed++
        continue
    }
    if (Test-Path -LiteralPath $p.Src) {
        # 源目录还在（可能残留空目录），尝试删除
        try { Remove-Item -LiteralPath $p.Src -Recurse -Force -ErrorAction Stop } catch {
            W ("  [警告] 源目录残留未删净: " + $p.Src)
        }
    }
    if (Test-Path -LiteralPath $p.Src) {
        W ("  [失败] 源目录仍存在，跳过建 junction: " + $p.Label)
        $failed++
        continue
    }
    # 建 junction
    $mk = & cmd.exe /c mklink /J "`"$($p.Src)`"" "`"$($p.Dst)`"" 2>&1
    if ((Test-Path -LiteralPath $p.Src) -and (Test-Junction $p.Src)) {
        W ("  [OK] " + $p.Label + "  ->  " + $p.Dst)
        $done++
    } else {
        W ("  [失败] 建 junction: " + (($mk -join ' ')).Trim())
        $failed++
    }
}
W ("完成: 成功 " + $done + "，失败 " + $failed)

# ---------------------------------------------------------------- Downloads 清理
Sec "3. 清理 Downloads 里被新版取代的安装包"
$dl = 'C:\Users\琳珉琨珸\Downloads'
$superseded = @(
    (Join-Path $dl 'mCloud-8.9.1-000.exe'),
    (Join-Path $dl 'mCloud-8.9.2-000.exe')
)
foreach ($f in $superseded) {
    if (Test-Path -LiteralPath $f) {
        $sz = (Get-Item -LiteralPath $f).Length
        try {
            Remove-Item -LiteralPath $f -Force -ErrorAction Stop
            W ("  [OK] 已删除 " + (Split-Path $f -Leaf) + "  " + [math]::Round($sz/1MB,0) + " MB  （已有 8.10.0）")
        } catch { W ("  [失败] " + (Split-Path $f -Leaf)) }
    }
}

# ---------------------------------------------------------------- 验证
Sec "4. 验证"
foreach ($p in $plan) {
    if (-not (Test-Path -LiteralPath $p.Src)) { W ("[缺失] " + $p.Label); continue }
    $isJ = Test-Junction $p.Src
    $n = @(Get-ChildItem -LiteralPath $p.Src -Recurse -File -Force -ErrorAction SilentlyContinue).Count
    W ("[{0}] {1,-22} junction={2,-5} 可访问文件={3}" -f $(if ($isJ -and $n -gt 0) { 'OK' } else { '!!' }), $p.Label, $isJ, $n)
}

Sec "5. 结果"
$free1 = Get-FreeGB
W ("C 盘可用: " + $free0 + " GB -> " + $free1 + " GB")
$delta = [math]::Round(($free1 - $free0) * 1024, 0)
W ("释放: " + $(if ($delta -ge 0) { '+' } else { '' }) + $delta + " MB")
$d = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
W ("C 盘: 可用 " + [math]::Round($d.FreeSpace/1GB,2) + " GB / " + [math]::Round($d.Size/1GB,0) + " GB  (" + [math]::Round(100*$d.FreeSpace/$d.Size,1) + "%)")

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  C 盘可用: " + $free1 + " GB") -ForegroundColor Green
Write-Host ("  撤销: pwsh -File " + $PSCommandPath + " -Rollback") -ForegroundColor Gray
