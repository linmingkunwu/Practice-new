#Requires -Version 7.0
# ==============================================================================
#  取得所有权后删除 Defender 的两个禁用标志
#
#  用法（需管理员）：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\fix-defender-flags.ps1
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\fix-defender-flags.ps1 -Restore
#
#  为什么需要这个脚本
#  ------------------------------------------
#  HKLM\SOFTWARE\Microsoft\Windows Defender 的所有者是 NT SERVICE\TrustedInstaller，
#  管理员对其只有读取权限，直接 Remove-ItemProperty 会报
#  "Requested registry access is not allowed"（不是篡改防护拦截）。
#
#  做法
#  ------------------------------------------
#    1. 保存原始所有者与 SDDL 到 D:\Backups
#    2. 取得所有权 → 授予 Administrators 完全控制
#    3. 删除 DisableAntiSpyware / DisableAntiVirus
#    4. 恢复原始所有者与 SDDL
#    5. 启动 WinDefend 并验证
#
#  安全性
#  ------------------------------------------
#    只动 HKLM\SOFTWARE\Microsoft\Windows Defender 这一个键的 ACL，
#    并且改完立即恢复。Defender 服务自身在启动时也会重设该键的 ACL。
#    用 -Restore 可单独把 ACL 还原。
# ==============================================================================

param([switch]$Restore)

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'fix-defender-flags.log'
$aclBak = Join-Path $logDir 'defender-key-acl-backup.txt'
$subKey = 'SOFTWARE\Microsoft\Windows Defender'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
"==================== Defender 禁用标志修复 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Write-Host "==================== Defender 禁用标志修复 ====================" -ForegroundColor Cyan
W ("管理员: " + $isAdmin)
if (-not $isAdmin) { W "❌ 需管理员权限"; exit 1 }

$hklm = [Microsoft.Win32.Registry]::LocalMachine

# ---------------------------------------------------------------- 只恢复 ACL
if ($Restore) {
    Sec "恢复原始 ACL"
    if (-not (Test-Path -LiteralPath $aclBak)) {
        W "找不到备份文件 " + $aclBak + "，无法恢复"
        exit 1
    }
    $saved = Get-Content -LiteralPath $aclBak -Raw -Encoding UTF8
    $ownerMatch = [regex]::Match($saved, 'Owner=(.+)')
    $sddlMatch = [regex]::Match($saved, 'Sddl=(.+)')
    if ($ownerMatch.Success) {
        try {
            $k = $hklm.OpenSubKey($subKey, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree, [System.Security.AccessControl.RegistryRights]::TakeOwnership)
            $a = $k.GetAccessControl([System.Security.AccessControl.AccessControlSections]::None)
            $a.SetOwner([System.Security.Principal.NTAccount]$ownerMatch.Groups[1].Value.Trim())
            $k.SetAccessControl($a)
            $k.Close()
            W ("所有者已恢复为: " + $ownerMatch.Groups[1].Value.Trim())
        } catch { W ("恢复所有者失败: " + $_.Exception.Message) }
    }
    if ($sddlMatch.Success) {
        try {
            $k = $hklm.OpenSubKey($subKey, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree, [System.Security.AccessControl.RegistryRights]::ChangePermissions)
            $a = $k.GetAccessControl()
            $a.SetSecurityDescriptorSddlForm($sddlMatch.Groups[1].Value.Trim())
            $k.SetAccessControl($a)
            $k.Close()
            W "SDDL 已恢复"
        } catch { W ("恢复 SDDL 失败: " + $_.Exception.Message) }
    }
    exit 0
}

# ---------------------------------------------------------------- 1. 备份 ACL
Sec "1. 备份当前 ACL"
$k0 = $hklm.OpenSubKey($subKey, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadSubTree)
if (-not $k0) { W "❌ 注册表键不存在: HKLM\" + $subKey; exit 1 }
$acl0 = $k0.GetAccessControl()
$origOwner = $acl0.Owner
$origSddl = $acl0.GetSecurityDescriptorSddlForm([System.Security.AccessControl.AccessControlSections]::All)
$k0.Close()
W ("所有者: " + $origOwner)
W ("SDDL  : " + $origSddl)
@(
    "Owner=" + $origOwner,
    "Sddl=" + $origSddl,
    "SavedAt=" + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
) | Set-Content -LiteralPath $aclBak -Encoding UTF8
W ("已备份到: " + $aclBak)

# ---------------------------------------------------------------- 2. 当前标志
Sec "2. 当前标志值"
foreach ($n in @('DisableAntiSpyware', 'DisableAntiVirus')) {
    $v = (Get-ItemProperty -Path ('HKLM:\' + $subKey) -Name $n -ErrorAction SilentlyContinue).$n
    W ($n + " = " + $(if ($null -eq $v) { "(未设置)" } else { $v }))
}

# ---------------------------------------------------------------- 3. 取得所有权
Sec "3. 取得所有权并授权"
try {
    $k1 = $hklm.OpenSubKey($subKey, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree, [System.Security.AccessControl.RegistryRights]::TakeOwnership)
    $a1 = $k1.GetAccessControl([System.Security.AccessControl.AccessControlSections]::None)
    $a1.SetOwner([System.Security.Principal.NTAccount]'BUILTIN\Administrators')
    $k1.SetAccessControl($a1)
    $k1.Close()
    W "[OK] 所有者已改为 BUILTIN\Administrators"
} catch {
    W ("[失败] 取得所有权: " + $_.Exception.Message)
    exit 1
}

try {
    $k2 = $hklm.OpenSubKey($subKey, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree, [System.Security.AccessControl.RegistryRights]::ChangePermissions)
    $a2 = $k2.GetAccessControl()
    $rule = New-Object System.Security.AccessControl.RegistryAccessRule(
        'BUILTIN\Administrators',
        [System.Security.AccessControl.RegistryRights]::FullControl,
        [System.Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit',
        [System.Security.AccessControl.PropagationFlags]::None,
        [System.Security.AccessControl.AccessControlType]::Allow
    )
    $a2.AddAccessRule($rule)
    $k2.SetAccessControl($a2)
    $k2.Close()
    W "[OK] 已授予 Administrators 完全控制"
} catch {
    W ("[失败] 授权: " + $_.Exception.Message)
}

# ---------------------------------------------------------------- 4. 删除标志
Sec "4. 删除禁用标志"
$deletedOk = 0
foreach ($n in @('DisableAntiSpyware', 'DisableAntiVirus')) {
    try {
        Remove-ItemProperty -Path ('HKLM:\' + $subKey) -Name $n -ErrorAction Stop
        $after = (Get-ItemProperty -Path ('HKLM:\' + $subKey) -Name $n -ErrorAction SilentlyContinue).$n
        if ($null -eq $after) { W ("[OK] " + $n + " 已删除"); $deletedOk++ }
        else { W ("[!!] " + $n + " 仍为 " + $after) }
    } catch {
        W ("[失败] " + $n + " -> " + $_.Exception.Message)
        # 退回 .NET API
        try {
            $k3 = $hklm.OpenSubKey($subKey, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree)
            $k3.DeleteValue($n, $false)
            $k3.Close()
            $after = (Get-ItemProperty -Path ('HKLM:\' + $subKey) -Name $n -ErrorAction SilentlyContinue).$n
            if ($null -eq $after) { W ("[OK] " + $n + " 已删除（.NET API）"); $deletedOk++ }
        } catch {
            W ("[失败] .NET API: " + $_.Exception.Message)
        }
    }
}
W ("成功删除 " + $deletedOk + " / 2")

# ---------------------------------------------------------------- 5. 恢复 ACL
Sec "5. 恢复原始 ACL"
try {
    $k4 = $hklm.OpenSubKey($subKey, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree, [System.Security.AccessControl.RegistryRights]::ChangePermissions)
    $a4 = $k4.GetAccessControl()
    $a4.SetSecurityDescriptorSddlForm($origSddl)
    $k4.SetAccessControl($a4)
    $k4.Close()
    W "[OK] SDDL 已恢复"
} catch {
    W ("[失败] 恢复 SDDL: " + $_.Exception.Message)
}
try {
    $k5 = $hklm.OpenSubKey($subKey, [Microsoft.Win32.RegistryKeyPermissionCheck]::ReadWriteSubTree, [System.Security.AccessControl.RegistryRights]::TakeOwnership)
    $a5 = $k5.GetAccessControl([System.Security.AccessControl.AccessControlSections]::None)
    $a5.SetOwner([System.Security.Principal.NTAccount]$origOwner)
    $k5.SetAccessControl($a5)
    $k5.Close()
    W ("[OK] 所有者已恢复为 " + $origOwner)
} catch {
    W ("[失败] 恢复所有者: " + $_.Exception.Message)
}

# ---------------------------------------------------------------- 6. 启动并验证
Sec "6. 启动 WinDefend 并验证"
$svc = Get-Service -Name 'WinDefend' -ErrorAction SilentlyContinue
W ("启动前: " + $svc.Status + " / " + $svc.StartType)
if ($svc.Status -ne 'Running') {
    Write-Host "  正在启动 WinDefend（可能需要 10~30 秒）..." -ForegroundColor Yellow
    $null = & sc.exe start WinDefend 2>&1
    for ($i = 1; $i -le 15; $i++) {
        Start-Sleep -Seconds 2
        $svc2 = Get-Service -Name 'WinDefend' -ErrorAction SilentlyContinue
        if ($svc2.Status -eq 'Running') { break }
    }
}
Start-Sleep -Seconds 5
$svc3 = Get-Service -Name 'WinDefend' -ErrorAction SilentlyContinue
W ("启动后: " + $svc3.Status + " / " + $svc3.StartType)

W ""
W "标志复查:"
$bad = @()
foreach ($n in @('DisableAntiSpyware', 'DisableAntiVirus')) {
    $v = (Get-ItemProperty -Path ('HKLM:\' + $subKey) -Name $n -ErrorAction SilentlyContinue).$n
    if ($null -ne $v) { $bad += ($n + " = " + $v) }
}
if ($bad.Count -eq 0) { W "  ✓ 两个禁用标志均已清除" } else { foreach ($b in $bad) { W ("  ✗ " + $b) } }

W ""
W "Defender 状态:"
$mp = Get-MpComputerStatus -ErrorAction SilentlyContinue
if ($mp) {
    W ("  反病毒启用 : " + $mp.AntivirusEnabled)
    W ("  实时保护   : " + $mp.RealTimeProtectionEnabled)
    W ("  运行模式   : " + $mp.AMRunningMode)
    W ("  引擎版本   : " + $mp.AMEngineVersion)
    W ("  签名版本   : " + $mp.AntivirusSignatureVersion)
    W ("  篡改防护   : " + $mp.IsTamperProtected)
}

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  ACL 备份: " + $aclBak) -ForegroundColor Gray
Write-Host ("  如需还原 ACL: pwsh -File " + $PSCommandPath + " -Restore") -ForegroundColor Gray
