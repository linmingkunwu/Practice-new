#Requires -Version 7.0
# ==============================================================================
#  恢复 Defender + 删除卡巴斯基 MITM 根证书
#
#  用法（需管理员）：
#      pwsh -NoProfile -ExecutionPolicy Bypass -File E:\Git\wsl-config\fix-defender-and-certs.ps1
#
#  背景（2026-10-31）
#  ------------------------------------------
#  卡巴斯基已卸载，但留下：
#    1. HKLM\SOFTWARE\Microsoft\Windows Defender\DisableAntiSpyware = 1
#       HKLM\SOFTWARE\Microsoft\Windows Defender\DisableAntiVirus   = 1
#       → 这两个值直接禁用 Defender，卸载后未清理，导致重启后仍无防护
#    2. Cert:\LocalMachine\Root 里残留
#       "CN=Kaspersky Anti-Virus Personal Root Certificate"
#       → MITM 根证书，是中间人解密的前提，卸载后应删除
#
#  做的事
#  ------------------------------------------
#    1. 备份卡巴斯基根证书到 D:\Backups（可恢复）
#    2. 删除 Root 与 CA 存储里的卡巴斯基证书
#    3. 删除 DisableAntiSpyware / DisableAntiVirus
#    4. 确保 WinDefend 服务运行
#    5. 验证
#
#  ⚠️ 篡改防护（TamperProtection=1）可能阻止第 3 步
#  ------------------------------------------
#  若报"拒绝访问"，需先在「Windows 安全中心 → 病毒和威胁防护 → 管理设置」
#  临时关闭「篡改防护」，再重跑本脚本。
# ==============================================================================

$ErrorActionPreference = 'Continue'
$logDir = 'D:\Backups'
$logFile = Join-Path $logDir 'fix-defender.log'
$certBakDir = Join-Path $logDir 'kaspersky-mitm-cert-backup'

function W([string]$m) {
    Write-Host ("  " + $m)
    $m | Add-Content -LiteralPath $logFile -Encoding UTF8
}
function Sec([string]$t) { Write-Host ""; Write-Host ("########## " + $t + " ##########") -ForegroundColor Cyan }

New-Item -ItemType Directory -Path $logDir -Force -ErrorAction SilentlyContinue | Out-Null
New-Item -ItemType Directory -Path $certBakDir -Force -ErrorAction SilentlyContinue | Out-Null
"==================== 恢复 Defender + 清理卡巴斯基证书 ====================" | Set-Content -LiteralPath $logFile -Encoding UTF8

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Write-Host "==================== 恢复 Defender + 清理卡巴斯基证书 ====================" -ForegroundColor Cyan
W ("管理员: " + $isAdmin)
if (-not $isAdmin) {
    W "❌ 必须以管理员运行，否则无法修改 HKLM 与证书存储"
    exit 1
}

# ---------------------------------------------------------------- 1. 备份证书
Sec "1. 备份卡巴斯基证书"
$found = @()
foreach ($store in @('Root', 'CA', 'TrustedPublisher')) {
    foreach ($loc in @('LocalMachine', 'CurrentUser')) {
        $path = "Cert:\$loc\$store"
        if (-not (Test-Path $path)) { continue }
        Get-ChildItem $path -ErrorAction SilentlyContinue | Where-Object {
            $_.Subject -match 'Kaspersky' -or $_.Issuer -match 'Kaspersky'
        } | ForEach-Object {
            $found += [PSCustomObject]@{ Store = "$loc\$store"; Cert = $_ }
        }
    }
}

if ($found.Count -eq 0) {
    W "未找到卡巴斯基证书（可能已清理）"
} else {
    W ("找到 " + $found.Count + " 个证书:")
    foreach ($f in $found) {
        $c = $f.Cert
        W ("  存储: " + $f.Store)
        W ("    Subject   : " + $c.Subject)
        W ("    Issuer    : " + $c.Issuer)
        W ("    Thumbprint: " + $c.Thumbprint)
        W ("    NotAfter  : " + $c.NotAfter)
        # 导出备份（DER 格式，可双击导入恢复）
        try {
            $bytes = $c.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert)
            $out = Join-Path $certBakDir ($c.Thumbprint + '.cer')
            [System.IO.File]::WriteAllBytes($out, $bytes)
            W ("    已备份: " + (Split-Path $out -Leaf))
        } catch {
            W ("    备份失败: " + $_.Exception.Message)
        }
    }
}

# ---------------------------------------------------------------- 2. 删除证书
Sec "2. 删除卡巴斯基证书"
if ($found.Count -eq 0) {
    W "无需删除"
} else {
    $deleted = 0
    $failed = 0
    foreach ($f in $found) {
        $thumb = $f.Cert.Thumbprint
        # 用 certutil 更可靠（能处理受保护存储）
        $storeName = if ($f.Store -like '*Root*') { 'Root' } elseif ($f.Store -like '*CA*') { 'CA' } else { 'TrustedPublisher' }
        $scope = if ($f.Store -like 'LocalMachine*') { 'LocalMachine' } else { 'CurrentUser' }
        $out = & certutil.exe -$scope -delstore $storeName $thumb 2>&1
        $ok = $LASTEXITCODE -eq 0
        if ($ok) {
            $deleted++
            W ("[OK] 已删除 " + $storeName + " / " + $thumb)
        } else {
            # 退回 PowerShell API
            try {
                $store = New-Object System.Security.Cryptography.X509Certificates.X509Store($storeName, $scope)
                $store.Open('ReadWrite')
                $c2 = $store.Certificates | Where-Object { $_.Thumbprint -eq $thumb } | Select-Object -First 1
                if ($c2) { $store.Remove($c2) }
                $store.Close()
                $deleted++
                W ("[OK] 已删除（PowerShell API） " + $storeName + " / " + $thumb)
            } catch {
                $failed++
                W ("[失败] " + $storeName + " / " + $thumb)
                W ("       certutil: " + (($out | Select-Object -Last 1) -join ' '))
                W ("       PS: " + $_.Exception.Message)
            }
        }
    }
    W ("删除完成: 成功 " + $deleted + "，失败 " + $failed)
}

# ---------------------------------------------------------------- 3. Defender 禁用标志
Sec "3. 删除 Defender 禁用标志"
$defKey = 'HKLM:\SOFTWARE\Microsoft\Windows Defender'
foreach ($name in @('DisableAntiSpyware', 'DisableAntiVirus')) {
    $cur = (Get-ItemProperty -Path $defKey -Name $name -ErrorAction SilentlyContinue).$name
    if ($null -eq $cur) {
        W ($name + ": 不存在（已清理）")
        continue
    }
    W ($name + ": 当前 = " + $cur + "  （1 = 禁用，需删除）")
    try {
        Remove-ItemProperty -Path $defKey -Name $name -ErrorAction Stop
        $after = (Get-ItemProperty -Path $defKey -Name $name -ErrorAction SilentlyContinue).$name
        W ("  [OK] 已删除（复查: " + $(if ($null -eq $after) { '已不存在 ✓' } else { '仍存在 = ' + $after }) + "）")
    } catch {
        W ("  [失败] " + $_.Exception.Message)
        W ("        可能被篡改防护拦截。请先关闭「篡改防护」再重试：")
        W ("        Windows 安全中心 → 病毒和威胁防护 → 管理设置 → 篡改防护 → 关")
    }
}

# ---------------------------------------------------------------- 4. 确保 WinDefend 运行
Sec "4. 确保 WinDefend 服务运行"
$wd = Get-Service -Name 'WinDefend' -ErrorAction SilentlyContinue
W ("当前状态: " + $(if ($wd) { $wd.Status + " / " + $wd.StartType } else { '不存在' }))
if ($wd -and $wd.Status -ne 'Running') {
    Write-Host "  正在启动 WinDefend ..." -ForegroundColor Yellow
    $null = & sc.exe start WinDefend 2>&1
    Start-Sleep -Seconds 4
    $wd2 = Get-Service -Name 'WinDefend' -ErrorAction SilentlyContinue
    W ("启动后: " + $wd2.Status)
} elseif ($wd) {
    W "已在运行"
}

# ---------------------------------------------------------------- 5. 验证
Sec "5. 验证"
W "证书存储复查:"
$still = @()
foreach ($store in @('Root', 'CA', 'TrustedPublisher')) {
    foreach ($loc in @('LocalMachine', 'CurrentUser')) {
        $path = "Cert:\$loc\$store"
        if (Test-Path $path) {
            Get-ChildItem $path -ErrorAction SilentlyContinue | Where-Object {
                $_.Subject -match 'Kaspersky' -or $_.Issuer -match 'Kaspersky'
            } | ForEach-Object { $still += [PSCustomObject]@{ Store = "$loc\$store"; Subject = $_.Subject } }
        }
    }
}
if ($still.Count -eq 0) {
    W "  ✓ 已无卡巴斯基证书残留"
} else {
    foreach ($s in $still) { W ("  ✗ 仍存在: " + $s.Store + "  " + $s.Subject) }
}

W ""
W "Defender 禁用标志复查:"
$bad = @()
foreach ($name in @('DisableAntiSpyware', 'DisableAntiVirus')) {
    $v = (Get-ItemProperty -Path $defKey -Name $name -ErrorAction SilentlyContinue).$name
    if ($null -ne $v) { $bad += ($name + " = " + $v) }
}
if ($bad.Count -eq 0) { W "  ✓ 两个禁用标志均已清除" } else { foreach ($b in $bad) { W ("  ✗ " + $b) } }

W ""
W "Defender 实际状态:"
Start-Sleep -Seconds 3
$mp = Get-MpComputerStatus -ErrorAction SilentlyContinue
if ($mp) {
    W ("  反病毒启用: " + $mp.AntivirusEnabled)
    W ("  实时保护  : " + $mp.RealTimeProtectionEnabled)
    W ("  运行模式  : " + $mp.AMRunningMode)
    W ("  引擎版本  : " + $mp.AMEngineVersion)
    W ("  签名版本  : " + $mp.AntivirusSignatureVersion + "  (" + $mp.AntivirusSignatureLastUpdated + ")")
    W ("  篡改防护  : " + $mp.IsTamperProtected)
}
$svc = Get-Service -Name 'WinDefend' -ErrorAction SilentlyContinue
W ("  WinDefend 服务: " + $svc.Status + " / " + $svc.StartType)

Write-Host ""
Write-Host "==================== 完成 ====================" -ForegroundColor Cyan
Write-Host ("  证书备份: " + $certBakDir) -ForegroundColor Gray
Write-Host ("  日志: " + $logFile) -ForegroundColor Gray
