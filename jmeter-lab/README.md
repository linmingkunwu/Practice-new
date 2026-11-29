# JMeter 接口性能测试实验（软件工程25-7班 - 易伯淳）

软件测试课程第 5 章性能测试实验的完整工作目录：测试计划、本地模拟被测服务、逐阶段截图、
三组负载实测数据与实验报告。

## 目录

| 路径 | 内容 |
| --- | --- |
| `deliverable/` | **交付物**：实验报告 docx、最终测试计划 jmx、三份原始 JTL、模拟服务脚本 |
| `plans/` | 各阶段 JMX（任务 2-4、参数化三组、断言正常/失败、三组负载），由 `generate_plans.py` 生成 |
| `mock/search_mock.py` | 本地模拟搜索服务：单请求 250 ms，最多 4 个并发处理，其余排队；响应回显搜索词 |
| `results/exp{1,2,3}.jtl` | 三组负载实验聚合报告写入的原始样本明细 |
| `shots/` | 20 张报告用截图（fig01…fig16，含 fig04/fig07/fig08 的拆分图） |
| `tools/gui.ps1` | 截图辅助：DPI 感知、窗口定位、区域截图、鼠标键盘控制 |
| `tools/check_stats.py` | 从 JTL 复算聚合报告数值（与界面同一套取百分位的算法），用于核对报告表格 |
| `capture_all.ps1` | 一键重建：生成计划 → 逐阶段截图 → 跑三组负载 → 生成 docx 与最终 JMX |
| `generate_plans.py` | 生成 9 份阶段 JMX（结构完整，只差线程组参数与开关） |
| `build_report.py` | 生成实验报告 docx（python-docx） |
| `make_final_jmx.py` | 生成递交用最终 JMX（实验三参数、断言正确、查看结果树禁用） |

## 一键重建（换成真实班级/姓名/学号）

测试计划名与报告文件名里带实名，截图中的树结构也会显示计划名。改实名后需要重跑一遍截图：

```powershell
cd E:\Git\jmeter-lab
pwsh -NoProfile -File .\capture_all.ps1 -Class "软件工程25-7班" -Name "易伯淳" -StudentId "202513024106"
```

脚本会自己确认 8088 端口上的模拟服务是否在跑（没跑就启动），全过程约 3—4 分钟，
结束后 `deliverable/` 下就是新的 docx + jmx + JTL。

只改报告里的姓名、不重截图（不推荐，截图与报告会对不上）：

```powershell
python build_report.py --class-name "软件工程25-7班" --name "易伯淳" --student-id "202513024106"
```

## 环境

- JDK 21（脚本默认 `JAVA_HOME` 指向 Eclipse Temurin 21）
- Apache JMeter 5.6.3 解压在 `apache-jmeter-5.6.3/`
- Python 3.14（模拟服务只用标准库；报告生成需要 python-docx、Pillow）
- 屏幕 2560×1600、缩放 150%（截图脚本按该几何布局定位，换分辨率需调整 `gui.ps1` 与 `capture_all.ps1` 中的坐标常量）

## 被测地址说明

任务书表 3 的地址是 `http://www.baidu.com/s?wd=JMeter`，但实测该地址对非浏览器请求一律 302 跳到
「百度安全验证」，拿不到 HTTP 200 与搜索结果页，断言必然整片失败。任务书任务 7 又写明本地教学服务
「约 250ms 处理、最多 4 个请求同时处理」，因此按该行为实现了等价的本地搜索服务
（`http://127.0.0.1:8088/s`，参数 `wd`），协议、路径、参数名与任务书一致。报告中的数据全部来自该服务实测。

