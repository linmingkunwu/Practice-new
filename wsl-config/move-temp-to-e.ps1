#Requires -Version 7.0
# ==============================================================================
#  把 DSH 工作区快照迁到 E 盘 + 收尾清理
#
#  用法（不需管理员）：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\move-temp-to-e.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\move-temp-to-e.ps1 -DryRun
#
#  做的事
#  ------------------------------------------
#    1. 创建 E:\Temp
#    2. 把 C:\...\Temp 下 40 个 dsh-workspace-changes-* 迁到 E:\Temp（保留回退能力）
#       —— 跳过正在使用的（2 小时内修改过的），当前 DSH 会话还在写它
#    3. 设置用户级 TEMP / TMP = E:\Temp
#       —— 之后新启动的进程（含重启后的 DSH）都会用 E 盘
#    4. 删除失效的 AdobeGCInvoker 自启动项（指向不存在的 exe）
#    5. 删除 C:\DrvPath 驱动包（用户确认驱动已装好）
#
#  ⚠️ 不动的
#  ------------------------------------------
#    · C:\ProgramData\Adobe\CameraRaw（Photoshop 需要）
#    · C:\Windows\Installer（卸载/修复需要）
#    · 当前活跃的 DSH 快照
#
#  生效说明
#  ------------------------------------------
#    · 环境变量：新进程立即生效，已有进程（含当前 DSH）仍用旧路径
#    · 要让 DSH 改用 E 盘，需重启 DSH
# ==============================================================================

param([switch]$DryRun)

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'move-temp-to-e.log'
$oldTemp = $env:TEMP
$newTemp = 'E:\Temp'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }
function Get-FreeGB([string]$drive) {
    return [math]::Round((Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='$drive'").FreeSpace / 1GB, 2)
}

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
"==================== 迁移 TEMP 到 E 盘 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8

Write-Host "==================== 迁移 TEMP 到 E 盘 ====================" -ForegroundColor Cyan
W ("模式: " + $(if ($DryRun) { '预演' } else { '实际执行' }))
W ("旧 TEMP: " + $oldTemp)
W ("新 TEMP: " + $newTemp)
W ("C 盘可用(前): " + (Get-FreeGB 'C:') + " GB    E 盘可用(前): " + (Get-FreeGB 'E:') + " GB")

# ---------------------------------------------------------------- 1. 建目录
Sec "1. 创建 E:\Temp"
if (Test-Path -LiteralPath $newTemp) {
    W "已存在"
} elseif ($DryRun) {
    W "预演：将创建 E:\Temp"
} else {
    New-Item -ItemType Directory -Path $newTemp -Force | Out-Null
    W ("已创建 " + $newTemp)
}

# ---------------------------------------------------------------- 2. 识别快照
Sec "2. 识别 DSH 工作区快照"
$snaps = Get-ChildItem -LiteralPath $oldTemp -Directory -Force -ErrorAction SilentlyContinue |
         Where-Object { $_.Name -like 'dsh-workspace-changes-*' }
$now = Get-Date
$active = @()
$movable = @()
foreach ($s in $snaps) {
    $sz = (Get-ChildItem -LiteralPath $s.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    $ageMin = ($now - $s.LastWriteTime).TotalMinutes
    $obj = [PSCustomObject]@{ Name = $s.Name; Path = $s.FullName; MB = [math]::Round($sz / 1MB, 0); AgeMin = [math]::Round($ageMin, 0) }
    if ($ageMin -lt 120) { $active += $obj } else { $movable += $obj }
}
W ("总数: " + @($snaps).Count)
W ("活跃（2 小时内修改，跳过）: " + @($active).Count)
foreach ($a in $active) { W ("  [活跃] " + $a.Name + "  " + $a.MB + " MB  " + $a.AgeMin + " 分钟前") }
W ("可迁移: " + @($movable).Count)
$movableMB = ($movable | Measure-Object MB -Sum).Sum
if ($null -eq $movableMB) { $movableMB = 0 }
W ("可迁移合计: " + $movableMB + " MB")

# ---------------------------------------------------------------- 3. 迁移
Sec "3. 迁移快照到 E:\Temp"
if ($movable.Count -eq 0) {
    W "没有可迁移的"
} elseif ($DryRun) {
    W ("预演：将迁移 " + $movable.Count + " 个目录")
} else {
    $moved = 0
    $failed = 0
    foreach ($m in $movable) {
        $dest = Join-Path $newTemp $m.Name
        # 用 robocopy /MOVE 保证完整搬移（大目录比 Move-Item 稳）
        $out = & robocopy.exe $m.Path $dest /MOVE /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NC /NS 2>&1
        $rc = $LASTEXITCODE
        # robocopy 退出码 < 8 表示成功
        if ($rc -lt 8 -and -not (Test-Path -LiteralPath $m.Path)) {
            $moved++
            if ($moved % 10 -eq 0) { Write-Host ("    已迁移 " + $moved + " / " + $movable.Count + " ...") -ForegroundColor DarkGray }
        } else {
            $failed++
            W ("  [失败] " + $m.Name + "  robocopy 退出码 " + $rc)
        }
    }
    W ("迁移完成: 成功 " + $moved + " 个，失败 " + $failed + " 个")
    $leftMB = 0
    foreach ($m in $movable) {
        if (Test-Path -LiteralPath $m.Path) {
            $leftMB += (Get-ChildItem -LiteralPath $m.Path -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
        }
    }
    W ("C 盘残留: " + [math]::Round($leftMB / 1MB, 0) + " MB")
}

# ---------------------------------------------------------------- 4. 环境变量
Sec "4. 设置用户级 TEMP / TMP"
if ($DryRun) {
    W ("预演：将设置 HKCU\Environment\TEMP = " + $newTemp)
} else {
    foreach ($v in @('TEMP', 'TMP')) {
        $cur = [Environment]::GetEnvironmentVariable($v, 'User')
        try {
            [Environment]::SetEnvironmentVariable($v, $newTemp, 'User')
            $new = [Environment]::GetEnvironmentVariable($v, 'User')
            W ("[" + $(if ($new -eq $newTemp) { 'OK' } else { '!!' }) + "] " + $v + ": " + $(if ($cur) { $cur } else { '(未设置)' }) + "  ->  " + $new)
        } catch {
            W ("[失败] " + $v + " -> " + $_.Exception.Message)
        }
    }
    # 广播环境变量变更，让新启动的进程（含 explorer 派生的）读到新值
    $sig = @'
using System;
using System.Runtime.InteropServices;
public class EnvBroadcast {
    [DllImport("user32.dll", SetLastError=true, CharSet=CharSet.Auto)]
    public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);
}
'@
    try {
        Add-Type -TypeDefinition $sig -ErrorAction Stop
        $r = [UIntPtr]::Zero
        $null = [EnvBroadcast]::SendMessageTimeout([IntPtr]0xffff, 0x001A, [UIntPtr]::Zero, 'Environment', 2, 5000, [ref]$r)
        W "已广播 WM_SETTINGCHANGE"
    } catch {
        W ("广播失败（不影响新进程读取注册表）: " + $_.Exception.Message)
    }
}

# ---------------------------------------------------------------- 5. Adobe 自启动项
Sec "5. 删除失效的 AdobeGCInvoker 自启动项"
$agcTarget = 'C:\Program Files (x86)\Common Files\Adobe\AdobeGCClient\AGCInvokerUtility.exe'
$agcExists = Test-Path -LiteralPath $agcTarget
W ("目标文件存在: " + $agcExists)

# 该项实际位于 HKLM，HKCU 也一并检查
$runKeys = @(
    @{ Path = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run';      Name = 'HKLM'; Admin = $true  },
    @{ Path = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run'; Name = 'HKLM(WOW64)'; Admin = $true },
    @{ Path = 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run';      Name = 'HKCU'; Admin = $false }
)

$foundAny = $false
foreach ($rk in $runKeys) {
    $val = (Get-ItemProperty -Path $rk.Path -Name 'AdobeGCInvoker-1.0' -ErrorAction SilentlyContinue).'AdobeGCInvoker-1.0'
    if (-not $val) { continue }
    $foundAny = $true
    W ("找到于 " + $rk.Name + ": " + $val + $(if ($rk.Admin) { '   （需管理员权限）' } else { '' }))

    if ($agcExists) {
        W "  目标文件仍存在，保留不删"
        continue
    }
    if ($DryRun) {
        W "  预演：将删除"
        continue
    }
    if ($rk.Admin) {
        $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
        if (-not $isAdmin) {
            W "  跳过（当前非管理员，稍后统一提权处理）"
            continue
        }
    }
    try {
        Remove-ItemProperty -Path $rk.Path -Name 'AdobeGCInvoker-1.0' -ErrorAction Stop
        $after = (Get-ItemProperty -Path $rk.Path -Name 'AdobeGCInvoker-1.0' -ErrorAction SilentlyContinue).'AdobeGCInvoker-1.0'
        W ("  [OK] 已删除（复查: " + $(if ($null -eq $after) { '已不存在' } else { '仍存在' }) + "）")
    } catch {
        W ("  [失败] " + $_.Exception.Message)
    }
}
if (-not $foundAny) { W "两处均无此项" }

# 相关服务状态（Acrobat 卸载后通常已被禁用）
$agss = Get-Service -Name 'AGSService' -ErrorAction SilentlyContinue
if ($agss) { W ("AGSService: " + $agss.Status + " / " + $agss.StartType) } else { W "AGSService: 不存在" }

# ---------------------------------------------------------------- 6. DrvPath
Sec "6. 删除 C:\DrvPath 驱动包"
$drv = 'C:\DrvPath'
if (-not (Test-Path -LiteralPath $drv)) {
    W "不存在"
} else {
    $sz = (Get-ChildItem -LiteralPath $drv -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
    W ("大小: " + [math]::Round($sz / 1MB, 0) + " MB")
    W ("内容确认（应只有驱动包）:")
    Get-ChildItem -LiteralPath $drv -File -Force -ErrorAction SilentlyContinue | Select-Object -First 15 | ForEach-Object {
        W ("  " + $_.Name + "  " + [math]::Round($_.Length / 1MB, 0) + " MB")
    }
    if ($DryRun) {
        W "预演：将删除整个目录"
    } else {
        try {
            Remove-Item -LiteralPath $drv -Recurse -Force -ErrorAction Stop
            W ("[OK] 已删除")
        } catch {
            W ("[部分失败] " + $_.Exception.Message)
            # 逐项删，统计锁定项
            $locked = 0
            Get-ChildItem -LiteralPath $drv -Force -ErrorAction SilentlyContinue | ForEach-Object {
                try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop } catch { $locked++ }
            }
            if (Test-Path -LiteralPath $drv) {
                $left = (Get-ChildItem -LiteralPath $drv -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
                W ("剩余: " + [math]::Round($left / 1MB, 0) + " MB  锁定 " + $locked + " 项")
            } else {
                W "已清理完毕"
            }
        }
    }
}

# ---------------------------------------------------------------- 7. 结果
Sec "7. 结果"
$cFree = Get-FreeGB 'C:'
$eFree = Get-FreeGB 'E:'
W ("C 盘可用: " + $cFree + " GB")
W ("E 盘可用: " + $eFree + " GB")
Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  C 盘可用: " + $cFree + " GB") -ForegroundColor Green
Write-Host ("  E 盘可用: " + $eFree + " GB") -ForegroundColor Green
Write-Host ""
Write-Host "  后续：" -ForegroundColor Yellow
Write-Host "    · 新启动的程序会用 E:\Temp 作为临时目录"
Write-Host "    · 当前 DSH 会话仍写旧路径，重启 DSH 后切换"
Write-Host "    · DSH 重启后，新的 dsh-workspace-changes-* 会出现在 E:\Temp"
Write-Host "    · 历史快照已在 E:\Temp，回退能力保留"
