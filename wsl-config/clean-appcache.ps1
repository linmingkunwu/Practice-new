#Requires -Version 7.0
# ==============================================================================
#  应用缓存清理 + 两个应用目录 junction（第 4 步）
#
#  用法：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-appcache.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-appcache.ps1 -DryRun
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-appcache.ps1 -Rollback
#
#  A. 删除纯缓存（约 1797 MB）
#  --------------------------------------------------------------------------
#    剪映 User Data\Cache            607 MB   AITextTemplate/effect/GeckoCpp 等素材模板
#    网易云 TempD                    303 MB   临时文件
#    网盘 Cache                      262 MB
#    网易云 update                   159 MB   已装过的更新包
#    网盘 Code Cache                 152 MB
#    夸克 Default\Cache               62 MB
#    夸克 component_crx_cache         61 MB
#    网易云 Log                       53 MB
#    微信 log                         43 MB
#    剪映 User Data\CEF               31 MB
#    网易云 ad                        31 MB   广告缓存
#    网易云 cacheresource             22 MB
#    夸克 GrShaderCache               11 MB
#    Discord app-1.0.9266              0 MB   空残留目录
#
#  B. 两个 junction（约 1531 MB）
#  --------------------------------------------------------------------------
#    夸克 User Data\quark-agent\resources        1089 MB  ->  E:\AppCache\Quark
#    QQ   Partitions\qq-browser-2560044056        442 MB  ->  E:\AppCache\QQ
#
#  ⚠️ 不动的
#  --------------------------------------------------------------------------
#    · 微信 XPlugin\Plugins 810 MB —— 微信对插件目录可能有完整性校验
#    · 剪映 Apps\11.5.3.14501 2942 MB —— 程序本体，不是缓存
#    · 网易云 Library\webdb.dat 476 MB —— 歌曲索引数据库
#    · QQ Partitions\qqnt_* / qzone-view-* —— 结构复杂，保留
#
#  网易云会被优雅关闭（CloseMainWindow），清理后不自动重启。
# ==============================================================================

param([switch]$DryRun, [switch]$Rollback)

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'clean-appcache.log'
$appRoot = 'E:\AppCache'
$U = 'C:\Users\琳珉琨珸'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }
function GetFreeGB { return [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 3) }
function GetMB([string]$p) {
    if (-not (Test-Path -LiteralPath $p)) { return 0 }
    $x = (Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    if ($null -eq $x) { return 0 }
    return [math]::Round($x / 1MB, 0)
}
function IsJunction([string]$p) {
    if (-not (Test-Path -LiteralPath $p)) { return $false }
    $i = Get-Item -LiteralPath $p -Force
    return [bool]($i.Attributes -band [IO.FileAttributes]::ReparsePoint)
}

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null

# ---------------------------------------------------------------- 清单
$caches = @(
    @{ N = '剪映 Cache';            P = "$U\AppData\Local\JianyingPro\User Data\Cache" },
    @{ N = '网易云 TempD';          P = "$U\AppData\Local\NetEase\CloudMusic\TempD" },
    @{ N = '网盘 Cache';            P = "$U\AppData\Roaming\baidunetdisk\Cache" },
    @{ N = '网易云 update';         P = "$U\AppData\Local\NetEase\CloudMusic\update" },
    @{ N = '网盘 Code Cache';       P = "$U\AppData\Roaming\baidunetdisk\Code Cache" },
    @{ N = '夸克 Default\Cache';     P = "$U\AppData\Local\Quark\User Data\Default\Cache" },
    @{ N = '夸克 component_crx_cache'; P = "$U\AppData\Local\Quark\User Data\component_crx_cache" },
    @{ N = '网易云 Log';            P = "$U\AppData\Local\NetEase\CloudMusic\Log" },
    @{ N = '微信 log';              P = "$U\AppData\Roaming\Tencent\xwechat\log" },
    @{ N = '剪映 CEF';              P = "$U\AppData\Local\JianyingPro\User Data\CEF" },
    @{ N = '网易云 ad';             P = "$U\AppData\Local\NetEase\CloudMusic\ad" },
    @{ N = '网易云 cacheresource';  P = "$U\AppData\Local\NetEase\CloudMusic\cacheresource" },
    @{ N = '夸克 GrShaderCache';    P = "$U\AppData\Local\Quark\User Data\GrShaderCache" },
    @{ N = 'Discord app-1.0.9266';  P = "$U\AppData\Local\Discord\app-1.0.9266" }
)

$junctions = @(
    @{ Label = '夸克 quark-agent\resources'; Src = "$U\AppData\Local\Quark\User Data\quark-agent\resources"; Dst = "$appRoot\Quark\quark-agent-resources" },
    @{ Label = 'QQ qq-browser';              Src = "$U\AppData\Roaming\QQ\Partitions\qq-browser-2560044056";  Dst = "$appRoot\QQ\qq-browser" }
)

# ---------------------------------------------------------------- 回滚
if ($Rollback) {
    "==================== 回滚 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8
    Write-Host "==================== 回滚 junction ====================" -ForegroundColor Cyan
    foreach ($j in $junctions) {
        if (-not (Test-Path -LiteralPath $j.Src)) { W ("[跳过] 不存在: " + $j.Src); continue }
        if (-not (IsJunction $j.Src)) { W ("[跳过] 非 junction: " + $j.Label); continue }
        if ($DryRun) { W ("预演回滚: " + $j.Label); continue }
        & cmd.exe /c rmdir "`"$($j.Src)`"" 2>&1 | Out-Null
        if (Test-Path -LiteralPath $j.Src) { W ("[失败] 删 junction: " + $j.Label); continue }
        $null = & robocopy.exe $j.Dst $j.Src /MOVE /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NC /NS 2>&1
        W ("[OK] 还原 " + $j.Label)
    }
    W ("C 盘可用: " + (GetFreeGB) + " GB")
    exit 0
}

"==================== 应用缓存清理 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8
Write-Host "==================== 应用缓存清理 ====================" -ForegroundColor Cyan
W ("模式: " + $(if ($DryRun) { '预演' } else { '实际执行' }))
$free0 = GetFreeGB
W ("C 盘可用(前): " + $free0 + " GB")

# ---------------------------------------------------------------- 关闭网易云
Sec "0. 关闭占用缓存的程序"
$cm = Get-Process -Name 'CloudMusic','cloudmusic' -ErrorAction SilentlyContinue
if ($cm) {
    W ("网易云在运行（" + @($cm).Count + " 个进程），准备优雅关闭")
    if ($DryRun) {
        W "预演：将关闭网易云"
    } else {
        foreach ($p in $cm) {
            try { if ($p.MainWindowHandle -ne 0) { $null = $p.CloseMainWindow() } } catch {}
        }
        $waited = 0
        while ((Get-Process -Name 'CloudMusic','cloudmusic' -ErrorAction SilentlyContinue) -and $waited -lt 15) {
            Start-Sleep -Seconds 1
            $waited++
        }
        $left = Get-Process -Name 'CloudMusic','cloudmusic' -ErrorAction SilentlyContinue
        if ($left) {
            W ("尚未退出（等了 " + $waited + " 秒），对其余进程用 Stop-Process")
            $left | ForEach-Object { try { Stop-Process -Id $_.Id -Force -ErrorAction Stop } catch {} }
            Start-Sleep -Seconds 2
        }
        W ("网易云已关闭: " + $(if (Get-Process -Name 'CloudMusic','cloudmusic' -ErrorAction SilentlyContinue) { '仍有残留进程' } else { '是' }))
    }
} else {
    W "网易云未运行"
}
foreach ($n in @('JianyingPro','Quark','QQ','BaiduNetdisk')) {
    $p = Get-Process -Name $n -ErrorAction SilentlyContinue
    if ($p) { W ("⚠️ " + $n + " 正在运行（" + @($p).Count + " 进程），相关文件可能删不掉 / 搬不动") }
}

# ---------------------------------------------------------------- A. 删缓存
Sec "A. 删除纯缓存"
$totalFreed = 0
foreach ($c in $caches) {
    $sz0 = GetMB $c.P
    if ($sz0 -eq 0) { W ("{0,-26} 已空/不存在" -f $c.N); continue }
    if ($DryRun) { W ("{0,-26} {1,6} MB  (预演不删)" -f $c.N, $sz0); continue }
    $locked = 0
    $items = Get-ChildItem -LiteralPath $c.P -Force -ErrorAction SilentlyContinue
    foreach ($it in $items) {
        try { Remove-Item -LiteralPath $it.FullName -Recurse -Force -ErrorAction Stop } catch { $locked++ }
    }
    $sz1 = GetMB $c.P
    $freed = $sz0 - $sz1
    $totalFreed += $freed
    W ("{0,-26} 释放 {1,6} MB{2}" -f $c.N, $freed, $(if ($locked -gt 0) { "   (" + $locked + " 项被占用)" } else { "" }))
}
if (-not $DryRun) { W ("A 步合计释放: " + $totalFreed + " MB") }

# ---------------------------------------------------------------- B. junction
Sec "B. 建立 junction"
foreach ($j in $junctions) {
    if (-not (Test-Path -LiteralPath $j.Src)) { W ("[跳过] 源不存在: " + $j.Label); continue }
    if (IsJunction $j.Src) { W ("[跳过] 已是 junction: " + $j.Label); continue }
    $sz = GetMB $j.Src
    if ($DryRun) { W ("[预演] {0,-30} {1,6} MB -> {2}" -f $j.Label, $sz, $j.Dst); continue }

    Write-Host ("  搬移 " + $j.Label + " (" + $sz + " MB) ...") -ForegroundColor Yellow
    $parent = Split-Path $j.Dst -Parent
    if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }

    $null = & robocopy.exe $j.Src $j.Dst /MOVE /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NC /NS 2>&1
    $rc = $LASTEXITCODE
    if (Test-Path -LiteralPath $j.Src) {
        try { Remove-Item -LiteralPath $j.Src -Recurse -Force -ErrorAction Stop } catch {}
    }
    if (Test-Path -LiteralPath $j.Src) {
        W ("  [失败] 源目录仍存在（被占用？）robocopy rc=" + $rc)
        continue
    }
    if (-not (Test-Path -LiteralPath $j.Dst)) {
        W ("  [失败] 目标不存在，数据可能丢失！robocopy rc=" + $rc)
        continue
    }
    $null = & cmd.exe /c mklink /J "`"$($j.Src)`"" "`"$($j.Dst)`"" 2>&1
    if ((Test-Path -LiteralPath $j.Src) -and (IsJunction $j.Src)) {
        W ("  [OK] " + $j.Label + " -> " + $j.Dst + "  (" + $sz + " MB)")
    } else {
        W ("  [失败] 建 junction: " + $j.Label)
    }
}

# ---------------------------------------------------------------- 验证
Sec "C. 验证"
W "缓存目录剩余:"
foreach ($c in $caches) {
    $mb = GetMB $c.P
    W ("  {0,-26} {1,6} MB  {2}" -f $c.N, $mb, $(if ($mb -eq 0) { '已清空 ✓' } else { '仍有残留' }))
}
W ""
W "junction:"
foreach ($j in $junctions) {
    if (Test-Path -LiteralPath $j.Src) {
        $isJ = IsJunction $j.Src
        $n = @(Get-ChildItem -LiteralPath $j.Src -Recurse -File -Force -ErrorAction SilentlyContinue).Count
        W ("  [{0}] {1,-30} junction={2,-5} 文件={3}" -f $(if ($isJ -and $n -gt 0) { 'OK' } else { '!!' }), $j.Label, $isJ, $n)
    } else {
        W ("  [缺失] " + $j.Label)
    }
}

# ---------------------------------------------------------------- 结果
Sec "D. 结果"
$free1 = GetFreeGB
W ("C 盘可用: " + $free0 + " GB -> " + $free1 + " GB")
$delta = [math]::Round(($free1 - $free0) * 1024, 0)
W ("释放: " + $(if ($delta -ge 0) { '+' } else { '' }) + $delta + " MB")
W ("E:\AppCache 大小: " + (GetMB $appRoot) + " MB")
$d = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
W ("C 盘: 可用 " + [math]::Round($d.FreeSpace/1GB,2) + " GB / " + [math]::Round($d.Size/1GB,0) + " GB  (" + [math]::Round(100*$d.FreeSpace/$d.Size,1) + "%)")

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  C 盘可用: " + $free1 + " GB") -ForegroundColor Green
Write-Host ("  回滚: pwsh -File " + $PSCommandPath + " -Rollback") -ForegroundColor Gray
