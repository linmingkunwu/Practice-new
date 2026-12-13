#Requires -Version 7.0
# ==============================================================================
#  C 盘紧急清理（2026-12-02）
#
#  用法（需管理员）：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-c-drive-3.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\clean-c-drive-3.ps1 -DryRun
#
#  清理项（用户已确认）
#  ------------------------------------------
#    1. DriverStore 里的旧 NVIDIA 驱动包（保留每组最新的一个）
#       —— 用 pnputil /delete-driver，正在使用的包 pnputil 会拒绝，安全
#    2. NVIDIA App 的 UpdateFramework 更新缓存（已装过的驱动安装包）
#    3. Chrome 本地 AI 模型 OptGuideOnDeviceModel
#    4. AppData\Local\Temp 里 7 天以上未动的旧残留
#    5. CrashDumps
#
#  不清理（用户选择暂不处理）
#  ------------------------------------------
#    · ProgramData\Package Cache（VS 安装器缓存，删后修复需重下）
#    · WinSxS（DISM）
#
#  ⚠️ 关于 /force
#  ------------------------------------------
#  不使用 /force。pnputil 遇到正在被设备使用的驱动包会直接拒绝，
#  这正是我们想要的安全边界。
# ==============================================================================

param([switch]$DryRun)

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'clean-c-drive-3.log'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }
function Get-FreeGB { return [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'").FreeSpace / 1GB, 3) }
function Get-SizeMB([string]$p) {
    if (-not (Test-Path -LiteralPath $p)) { return 0 }
    $s = (Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    if ($null -eq $s) { return 0 }
    return [math]::Round($s / 1MB, 0)
}

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
"==================== C 盘紧急清理 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8

Write-Host "==================== C 盘紧急清理 ====================" -ForegroundColor Cyan
W ("模式: " + $(if ($DryRun) { '预演' } else { '实际执行' }))
$free0 = Get-FreeGB
W ("清理前 C 盘可用: " + $free0 + " GB")

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
W ("管理员: " + $isAdmin)

# ---------------------------------------------------------------- 1. 旧驱动包
Sec "1. DriverStore 旧 NVIDIA 驱动包"
if (-not $isAdmin) {
    W "跳过（需要管理员权限）"
} else {
    Write-Host "  正在枚举驱动包..." -ForegroundColor DarkGray
    $raw = & pnputil.exe /enum-drivers 2>&1
    $entries = @()
    $cur = @{}
    foreach ($line in $raw) {
        $l = $line.Trim()
        if ($l -match '^Published Name\s*:\s*(\S+)') { $cur = @{ oem = $Matches[1] } }
        elseif ($l -match '^Original Name\s*:\s*(\S+)') { $cur.original = $Matches[1] }
        elseif ($l -match '^Class Name\s*:\s*(.+)$') { $cur.class = $Matches[1].Trim() }
        elseif ($l -match '^Driver Version\s*:\s*(.+)$') {
            $cur.version = $Matches[1].Trim()
            if ($cur.oem -and $cur.original) { $entries += [PSCustomObject]$cur }
            $cur = @{}
        }
    }
    W ("枚举到 " + @($entries).Count + " 个驱动包")

    # 只处理 NVIDIA 的这几类，按 Original Name 分组，保留每组"最新"的
    $families = @('nvtfi.inf', 'nvhda.inf', 'nvpcf.inf', 'nvvad.inf', 'nvam.inf', 'nvaci.inf')
    $nv = $entries | Where-Object { $families -contains $_.original }
    W ("NVIDIA 相关: " + @($nv).Count + " 个")

    $candidates = @()
    foreach ($g in ($nv | Group-Object original)) {
        # 按版本号排序（取版本字符串里的数字段比较）
        $sorted = $g.Group | Sort-Object -Property @{ Expression = {
            $v = $_.version
            if ($v -match '^\d+/\d+/\d+\s+(.+)$') { $v = $Matches[1] }
            $nums = [regex]::Matches($v, '\d+') | ForEach-Object { [int]$_.Value }
            ($nums | ForEach-Object { $_.ToString('D5') }) -join '.'
        } } -Descending
        $keep = $sorted | Select-Object -First 1
        $drop = $sorted | Select-Object -Skip 1
        W ("  组 " + $g.Name + ": 保留 " + $keep.oem + " (" + $keep.version + ")，待删 " + @($drop).Count + " 个")
        foreach ($d in $drop) {
            Write-Host ("    删除 " + $d.oem + "  " + $d.version) -ForegroundColor DarkGray
            $candidates += $d
        }
    }

    if ($candidates.Count -eq 0) {
        W "没有可删的旧驱动包"
    } elseif ($DryRun) {
        W ("预演：将删除 " + $candidates.Count + " 个驱动包")
        $candidates | ForEach-Object { W ("  " + $_.oem + "  " + $_.original + "  " + $_.version) }
    } else {
        $ok = 0; $skip = 0
        foreach ($c in $candidates) {
            $out = & pnputil.exe /delete-driver $c.oem 2>&1
            $rc = $LASTEXITCODE
            if ($rc -eq 0) {
                $ok++
                W ("  [OK] " + $c.oem + "  " + $c.original + "  " + $c.version)
            } else {
                $skip++
                $reason = (($out | Where-Object { $_ -match 'in use|正在使用|无法|failed|错误' } | Select-Object -First 1) -join ' ').Trim()
                W ("  [跳过] " + $c.oem + "  " + $c.version + "   " + $(if ($reason) { $reason.Substring(0,[Math]::Min(80,$reason.Length)) } else { 'rc=' + $rc }))
            }
        }
        W ("删除完成: 成功 " + $ok + "，跳过 " + $skip)
    }
}

# ---------------------------------------------------------------- 2. NVIDIA App 缓存
Sec "2. NVIDIA App UpdateFramework 缓存"
$nf = 'C:\ProgramData\NVIDIA Corporation\NVIDIA App\UpdateFramework'
$nfSize0 = Get-SizeMB $nf
W ("路径: " + $nf)
W ("大小: " + $nfSize0 + " MB")
if ($nfSize0 -eq 0) {
    W "已空或不存在"
} elseif ($DryRun) {
    W "预演：将删除"
} else {
    $locked = 0
    Get-ChildItem -LiteralPath $nf -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch { $locked++ }
    }
    $nfSize1 = Get-SizeMB $nf
    W ("释放 " + ($nfSize0 - $nfSize1) + " MB" + $(if ($locked -gt 0) { "   (" + $locked + " 项被占用)" } else { "" }))
}

# ---------------------------------------------------------------- 3. Chrome AI 模型
Sec "3. Chrome 本地 AI 模型"
$gm = 'C:\Users\琳珉琨珸\AppData\Local\Google\Chrome\User Data\OptGuideOnDeviceModel'
$gmSize0 = Get-SizeMB $gm
W ("路径: " + $gm)
W ("大小: " + $gmSize0 + " MB")
$chrome = Get-Process chrome -ErrorAction SilentlyContinue
W ("Chrome 运行中: " + $(if ($chrome) { "是 (" + @($chrome).Count + " 进程)" } else { "否" }))
if ($gmSize0 -eq 0) {
    W "已空或不存在"
} elseif ($DryRun) {
    W "预演：将删除"
} else {
    $locked = 0
    Get-ChildItem -LiteralPath $gm -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch { $locked++ }
    }
    $gmSize1 = Get-SizeMB $gm
    W ("释放 " + ($gmSize0 - $gmSize1) + " MB" + $(if ($locked -gt 0) { "   (" + $locked + " 项被占用 — Chrome 运行中，关掉后可重试)" } else { "" }))
}

# ---------------------------------------------------------------- 4. Temp 旧残留
Sec "4. AppData\Local\Temp 旧残留"
$tmp = 'C:\Users\琳珉琨珸\AppData\Local\Temp'
$cutoff = (Get-Date).AddDays(-7)
if (Test-Path -LiteralPath $tmp) {
    $all = Get-ChildItem -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
    $old = $all | Where-Object { $_.LastWriteTime -lt $cutoff }
    $oldSize = 0
    foreach ($o in $old) {
        $s = if ($o.PSIsContainer) { (Get-ChildItem $o.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum } else { $o.Length }
        if ($null -eq $s) { $s = 0 }
        $oldSize += $s
    }
    W ("总项数: " + @($all).Count)
    W ("7 天以上未动的: " + @($old).Count + " 项  " + [math]::Round($oldSize/1MB,0) + " MB")
    if ($DryRun) {
        W "预演：将删除上述旧项"
        $old | Sort-Object { $_.Length } -Descending | Select-Object -First 10 | ForEach-Object {
            W ("  " + $_.Name)
        }
    } else {
        $ok = 0; $locked = 0
        foreach ($o in $old) {
            try { Remove-Item -LiteralPath $o.FullName -Recurse -Force -ErrorAction Stop; $ok++ } catch { $locked++ }
        }
        W ("删除 " + $ok + " 项，跳过 " + $locked + " 项（被占用）")
    }
}

# ---------------------------------------------------------------- 5. CrashDumps
Sec "5. CrashDumps"
$cd = 'C:\Users\琳珉琨珸\AppData\Local\CrashDumps'
$cdSize0 = Get-SizeMB $cd
W ("大小: " + $cdSize0 + " MB")
if ($cdSize0 -eq 0) {
    W "已空"
} elseif ($DryRun) {
    W "预演：将删除"
} else {
    Get-ChildItem -LiteralPath $cd -Force -ErrorAction SilentlyContinue | ForEach-Object {
        try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch {}
    }
    $cdSize1 = Get-SizeMB $cd
    W ("释放 " + ($cdSize0 - $cdSize1) + " MB")
}

# ---------------------------------------------------------------- 结果
Sec "6. 结果"
$free1 = Get-FreeGB
W ("C 盘可用: " + $free0 + " GB -> " + $free1 + " GB")
$delta = [math]::Round(($free1 - $free0) * 1024, 0)
W ("本次释放: " + $(if ($delta -ge 0) { '+' } else { '' }) + $delta + " MB")

$d = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
W ("C 盘: 可用 " + [math]::Round($d.FreeSpace/1GB,2) + " GB / " + [math]::Round($d.Size/1GB,0) + " GB  (" + [math]::Round(100*$d.FreeSpace/$d.Size,1) + "%)")

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  C 盘可用: " + $free1 + " GB") -ForegroundColor Green
