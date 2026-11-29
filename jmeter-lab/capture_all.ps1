# 一键重建：生成测试计划 → 逐阶段截图 → 统计 → 生成 docx 与最终 JMX
# 用法: pwsh -File capture_all.ps1 -Class "软件工程25-7班" -Name "易伯淳" -StudentId "202513024106"
param(
    [string]$Class = '软件工程25-7班',
    [string]$Name = '易伯淳',
    [string]$StudentId = '202513024106'
)

$ErrorActionPreference = 'Stop'
$BASE = 'E:\Git\jmeter-lab'
$PY = 'C:\Users\琳珉琨珸\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
. "$BASE\tools\gui.ps1"

$identity = "$Class-$Name"

Write-Host "== 0/6 确认本地模拟服务在跑" -ForegroundColor Cyan
$listening = Get-NetTCPConnection -State Listen -LocalPort 8088 -ErrorAction SilentlyContinue
if (-not $listening) {
    Start-Process -FilePath $PY -ArgumentList 'search_mock.py', '--port', '8088', '--delay', '0.25',
        '--concurrency', '4', '--log', "$BASE\logs\requests.log" `
        -WorkingDirectory "$BASE\mock" -WindowStyle Hidden `
        -RedirectStandardOutput "$BASE\logs\mock.out" -RedirectStandardError "$BASE\logs\mock.err"
    Start-Sleep -Seconds 2
    Write-Host "   started mock service on 127.0.0.1:8088"
} else {
    Write-Host "   mock service already listening on 8088"
}

Write-Host "== 1/6 生成各阶段测试计划（$identity）" -ForegroundColor Cyan
& $PY "$BASE\generate_plans.py" --identity $identity | Out-Null

Write-Host "== 2/6 清理旧截图与结果" -ForegroundColor Cyan
Get-ChildItem "$BASE\shots\*.png" -ErrorAction SilentlyContinue | Remove-Item -Force
Get-ChildItem "$BASE\results\*.jtl" -ErrorAction SilentlyContinue | Remove-Item -Force

function Wait-Jtl {
    param([string]$Path, [int]$Target, [int]$TimeoutSec = 240)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt $TimeoutSec) {
        if (Test-Path $Path) {
            $n = (Get-Content $Path | Measure-Object -Line).Lines
            if ($n -ge $Target) { return $n }
        }
        Start-Sleep -Milliseconds 500
    }
    return -1
}

function Save-Shot {
    param([string]$File, [int]$H = 700)
    Save-ShotClean -Path (Join-Path "$BASE\shots" $File) -H $H
    if (Test-NvidiaToast) { Write-Host "   WARN 截图仍带悬浮窗: $File" -ForegroundColor Yellow }
    Write-Host ("   capture " + $File)
}

Write-Host "== 3/6 任务 1-4：启动界面、测试计划、HTTP 请求、首次执行" -ForegroundColor Cyan
$null = Start-JMeterPlan -Plan $null
Start-Sleep -Seconds 2
Save-Shot -File 'fig01-startup.png' -H 900

$null = Start-JMeterPlan -Plan "$BASE\plans\s1-task234.jmx"
Expand-AllNodes
Select-TreeIndex -Index 1; Save-Shot -File 'fig02-threadgroup.png' -H 760
Select-TreeIndex -Index 2; Save-Shot -File 'fig03-httprequest.png' -H 760
Select-TreeIndex -Index 3
Invoke-Click -X 475 -Y 100
Start-Sleep -Seconds 6
Invoke-Click -X 745 -Y 503
Start-Sleep -Milliseconds 700
Invoke-Click -X 1100 -Y 470
Start-Sleep -Milliseconds 900
Save-Shot -File 'fig04-request.png' -H 1000
Invoke-Click -X 1165 -Y 470
Start-Sleep -Milliseconds 900
Save-Shot -File 'fig04-response.png' -H 1000

Write-Host "== 4/6 任务 5：参数化与三组数据" -ForegroundColor Cyan
function Capture-Param {
    param([string]$Plan, [string]$File)
    $null = Start-JMeterPlan -Plan $Plan
    Expand-AllNodes
    Select-TreeIndex -Index 4
    Invoke-Click -X 475 -Y 100
    Start-Sleep -Seconds 6
    Invoke-Click -X 745 -Y 503
    Start-Sleep -Milliseconds 700
    Invoke-Click -X 1165 -Y 470
    Start-Sleep -Milliseconds 900
    Save-Shot -File $File -H 1000
}
$null = Start-JMeterPlan -Plan "$BASE\plans\s2-param-jmeter.jmx"
Expand-AllNodes
Select-TreeIndex -Index 2; Save-Shot -File 'fig05-udv.png' -H 620
Select-TreeIndex -Index 3; Save-Shot -File 'fig06-http-param.png' -H 760
Select-TreeIndex -Index 4
Invoke-Click -X 475 -Y 100
Start-Sleep -Seconds 6
Invoke-Click -X 745 -Y 503
Start-Sleep -Milliseconds 700
Invoke-Click -X 1165 -Y 470
Start-Sleep -Milliseconds 900
Save-Shot -File 'fig07a-param-jmeter.png' -H 1000
Capture-Param -Plan "$BASE\plans\s2-param-postman.jmx"  -File 'fig07b-param-postman.png'
Capture-Param -Plan "$BASE\plans\s2-param-selenium.jmx" -File 'fig07c-param-selenium.png'

Write-Host "== 5/6 任务 6：断言正常/失败" -ForegroundColor Cyan
$null = Start-JMeterPlan -Plan "$BASE\plans\s3-assert-ok.jmx"
Expand-AllNodes
Select-TreeIndex -Index 4; Save-Shot -File 'fig08a-assert-code.png' -H 900
Select-TreeIndex -Index 5; Save-Shot -File 'fig08b-assert-text.png' -H 900
Select-TreeIndex -Index 6
Invoke-Click -X 475 -Y 100
Start-Sleep -Seconds 6
Select-TreeIndex -Index 7; Save-Shot -File 'fig09-assert-pass.png' -H 800

$null = Start-JMeterPlan -Plan "$BASE\plans\s4-assert-fail.jmx"
Expand-AllNodes
Select-TreeIndex -Index 7
Invoke-Click -X 475 -Y 100
Start-Sleep -Seconds 6
Select-TreeIndex -Index 7; Save-Shot -File 'fig10-assert-fail.png' -H 800

# 裁剪断言结果图，便于在报告中看清失败信息
& $PY -c @"
from PIL import Image
import os
s = r'$BASE\shots'
for src, dst in [('fig09-assert-pass.png','fig09-crop.png'), ('fig10-assert-fail.png','fig10-crop.png')]:
    Image.open(os.path.join(s, src)).crop((0,0,1560,530)).save(os.path.join(s, dst))
print('cropped')
"@

Write-Host "== 6/6 任务 7：三组负载 + 报告" -ForegroundColor Cyan
$exps = @(
    @{ plan = 's5-exp1'; tg = 'fig11-exp1-threadgroup.png'; rep = 'fig12-exp1-aggregate.png'; jtl = 'exp1.jtl'; n = 11 },
    @{ plan = 's6-exp2'; tg = 'fig13-exp2-threadgroup.png'; rep = 'fig14-exp2-aggregate.png'; jtl = 'exp2.jtl'; n = 101 },
    @{ plan = 's7-exp3'; tg = 'fig15-exp3-threadgroup.png'; rep = 'fig16-exp3-aggregate.png'; jtl = 'exp3.jtl'; n = 201 }
)
foreach ($e in $exps) {
    $null = Start-JMeterPlan -Plan ("$BASE\plans\{0}.jmx" -f $e.plan)
    Expand-AllNodes
    Select-TreeIndex -Index 1
    Start-Sleep -Seconds 7            # 等悬浮提示消失，保证截图干净
    Save-Shot -File $e.tg -H 700
    Invoke-Click -X 475 -Y 100
    $lines = Wait-Jtl -Path ("$BASE\results\{0}" -f $e.jtl) -Target $e.n
    if ($lines -lt 0) { throw ("{0} 未在超时内完成" -f $e.jtl) }
    Start-Sleep -Seconds 2
    Select-TreeIndex -Index 8
    Save-Shot -File $e.rep -H 700
}

Get-Process java, javaw -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowTitle -like '*Apache JMeter*' } | Stop-Process -Force

Write-Host "== 生成 docx 与最终 JMX" -ForegroundColor Cyan
& $PY "$BASE\build_report.py" --class-name $Class --name $Name --student-id $StudentId
& $PY "$BASE\make_final_jmx.py" --class-name $Class --name $Name
Copy-Item "$BASE\results\exp1.jtl", "$BASE\results\exp2.jtl", "$BASE\results\exp3.jtl" "$BASE\deliverable\" -Force
Copy-Item "$BASE\mock\search_mock.py" "$BASE\deliverable\" -Force
Write-Host "完成，产物在 $BASE\deliverable" -ForegroundColor Green
Get-ChildItem "$BASE\deliverable" | Select-Object Name, Length | Format-Table -AutoSize
