#Requires -Version 7.0
# ==============================================================================
#  C 盘清理第二步：AMD 旧驱动包 + WinSxS 组件清理
#
#  用法（需管理员）：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-c-drive-4.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-c-drive-4.ps1 -DryRun
#
#  第一步（clean-c-drive-3.ps1）已做
#  ------------------------------------------
#    NVIDIA 旧驱动包 18 个、NVIDIA App 缓存、Chrome AI 模型、Temp 旧残留、CrashDumps
#    C 盘 0.13 GB -> 21.27 GB
#
#  本步做
#  ------------------------------------------
#    1. AMD 旧驱动包：每组保留最新，删除其余
#       amdocl / u0416417 / u0418637 / amdfdans / amdfendr / amdgpio2 / amdi2c / amdpsp
#    2. DISM /StartComponentCleanup（WinSxS 组件清理，不带 /ResetBase）
#
#  ⚠️ 不用 /ResetBase
#  ------------------------------------------
#    /ResetBase 会永久删除所有被取代的组件，之后无法卸载任何已安装的更新。
#    这里用保守做法。
# ==============================================================================

param([switch]$DryRun)

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'clean-c-drive-4.log'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }
function Get-FreeGB { return [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 3) }

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
"==================== C 盘清理第二步（AMD + WinSxS） ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8

Write-Host "==================== C 盘清理第二步 ====================" -ForegroundColor Cyan
W ("模式: " + $(if ($DryRun) { '预演' } else { '实际执行' }))
$free0 = Get-FreeGB
W ("清理前 C 盘可用: " + $free0 + " GB")

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ("管理员: " + $isAdmin)

# ---------------------------------------------------------------- 1. AMD 旧驱动包
Sec "1. AMD 旧驱动包"
if (-not $isAdmin) {
    W "跳过（需管理员）"
} else {
    Write-Host "  枚举驱动包..." -ForegroundColor DarkGray
    $raw = & pnputil.exe /enum-drivers 2>&1
    $entries = @(); $cur = @{}
    foreach ($line in $raw) {
        $l = $line.Trim()
        if ($l -match '^Published Name\s*:\s*(\S+)') { $cur = @{ oem = $Matches[1] } }
        elseif ($l -match '^Original Name\s*:\s*(\S+)') { $cur.original = $Matches[1] }
        elseif ($l -match '^Driver Version\s*:\s*(.+)$') {
            $cur.version = $Matches[1].Trim()
            if ($cur.oem -and $cur.original) { $entries += [PSCustomObject]$cur }
            $cur = @{}
        }
    }

    $amdFamilies = @('amdocl.inf','u0416417.inf','u0418637.inf','amdfdans.inf','amdfendr.inf',
                     'amdgpio2.inf','amdi2c.inf','amdpsp.inf','amdppm.inf','amdkmdap.inf',
                     'amduw23g.inf','amdacpbus.inf')
    $amd = $entries | Where-Object { $amdFamilies -contains $_.original }
    W ("AMD 相关驱动包: " + @($amd).Count + " 个")

    $candidates = @()
    foreach ($g in ($amd | Group-Object original)) {
        # 解析版本里的数字段做比较
        $sorted = $g.Group | Sort-Object -Property @{
            Expression = {
                $v = $_.version
                if ($v -match '^\d{2}/\d{2}/\d{4}\s+(.+)$') { $v = $Matches[1] }
                $nums = [regex]::Matches($v, '\d+') | ForEach-Object { [int]$_.Value }
                ($nums | ForEach-Object { $_.ToString('D6') }) -join '.'
            }
        } -Descending
        $keep = $sorted | Select-Object -First 1
        $drop = @($sorted | Select-Object -Skip 1)
        if ($drop.Count -eq 0) { continue }
        W ("  组 " + $g.Name + " (" + @($g.Group).Count + " 个): 保留 " + $keep.oem + " " + $keep.version)
        foreach ($d in $drop) {
            W ("      待删 " + $d.oem + "  " + $d.version)
            $candidates += $d
        }
    }

    if ($candidates.Count -eq 0) {
        W "没有可删的旧 AMD 驱动包"
    } elseif ($DryRun) {
        W ("预演：将删除 " + $candidates.Count + " 个")
    } else {
        $ok = 0; $skip = 0
        foreach ($c in $candidates) {
            $out = & pnputil.exe /delete-driver $c.oem 2>&1
            if ($LASTEXITCODE -eq 0) {
                $ok++
                W ("  [OK] " + $c.oem + "  " + $c.original + "  " + $c.version)
            } else {
                $skip++
                $r = (($out | Where-Object { $_ -match '正在使用|in use|无法|failed' } | Select-Object -First 1) -join ' ').Trim()
                W ("  [跳过] " + $c.oem + "  " + $c.version + "  " + $(if ($r) { $r.Substring(0,[Math]::Min(70,$r.Length)) } else { 'rc=' + $LASTEXITCODE }))
            }
        }
        W ("删除完成: 成功 " + $ok + "，跳过 " + $skip)
    }
}

# ---------------------------------------------------------------- 2. WinSxS
Sec "2. WinSxS 组件清理（DISM）"
if (-not $isAdmin) {
    W "跳过（需管理员）"
} elseif ($DryRun) {
    W "预演：将执行 DISM /Online /Cleanup-Image /StartComponentCleanup"
} else {
    Write-Host "  分析组件存储..." -ForegroundColor DarkGray
    $an = & dism.exe /Online /Cleanup-Image /AnalyzeComponentStore 2>&1
    $an | Where-Object { $_ -match '组件存储|实际大小|共享|备份|缓存|可回收|建议|Component Store|Actual|Shared|Backups|Cache|Reclaimable|Recommend' } |
        ForEach-Object { W ("  " + $_.Trim()) }

    W ""
    Write-Host "  开始清理（通常 5~20 分钟，请勿中断）..." -ForegroundColor Yellow
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $dism = & dism.exe /Online /Cleanup-Image /StartComponentCleanup 2>&1
    $sw.Stop()
    $rc = $LASTEXITCODE
    W ("耗时: " + [math]::Round($sw.Elapsed.TotalMinutes, 1) + " 分钟   退出码: " + $rc)
    $dism | Select-Object -Last 10 | ForEach-Object { W ("  " + $_.Trim()) }
    if ($rc -ne 0) {
        W "  非 0 退出码 —— 清理可能部分完成，稍后可再跑一次"
    }
}

# ---------------------------------------------------------------- 3. 结果
Sec "3. 结果"
$free1 = Get-FreeGB
W ("C 盘可用: " + $free0 + " GB -> " + $free1 + " GB")
$delta = [math]::Round(($free1 - $free0) * 1024, 0)
W ("本次释放: " + $(if ($delta -ge 0) { '+' } else { '' }) + $delta + " MB")

$winsxs = 0
if (Test-Path 'C:\Windows\WinSxS') {
    $winsxs = (Get-ChildItem 'C:\Windows\WinSxS' -Recurse -File -Force -EA SilentlyContinue | Measure-Object Length -Sum).Sum
}
W ("WinSxS: " + [math]::Round($winsxs/1GB,2) + " GB")

$ds = 0
if (Test-Path 'C:\Windows\System32\DriverStore\FileRepository') {
    $ds = (Get-ChildItem 'C:\Windows\System32\DriverStore\FileRepository' -Recurse -File -Force -EA SilentlyContinue | Measure-Object Length -Sum).Sum
}
W ("DriverStore: " + [math]::Round($ds/1GB,2) + " GB")

$d = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
W ("C 盘: 可用 " + [math]::Round($d.FreeSpace/1GB,2) + " GB / " + [math]::Round($d.Size/1GB,0) + " GB  (" + [math]::Round(100*$d.FreeSpace/$d.Size,1) + "%)")

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  C 盘可用: " + $free1 + " GB") -ForegroundColor Green
