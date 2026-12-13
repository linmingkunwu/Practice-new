# 个人代码仓库

个人学习、实验、工具与文档项目集合。

## 项目索引

| 目录 | 内容 |
| --- | --- |
| `learning-python/` | Python 基础语法、高级语法、AI 相关练习与作业 |
| `csharp-practice/` | C# 独立练习工作区；使用方法见目录内 README |
| `dice-game/` | 三骰子游戏、大数定律验证与统计分析 |
| `blackjack/` | 二十一点游戏实验项目 |
| `WorkerService1/` | .NET Worker Service 后台服务模板 |
| `barcode-study/` | 条码学习资料、打印手册、校验码计算与练习工具 |
| `chaoxing-helper/` | 超星相关辅助项目 |
| `docgen/` | PowerShell 文档生成与处理脚本集合 |
| `pcl-patch/` | PCL 本机补丁工具、日志与验证记录 |
| `wsl-config/` | WSL 配置文件、维护脚本与调整记录 |
| `plugins/` | 插件工作区；其中 `dsh-startup-secret/` 是独立 Git 仓库 |
| `hoi4-lfb-zh/` | HOI4 TNO: 2WRW Continued + Light From Lake Baikal 简体中文补丁 |
| `rimworld/` | RimWorld 诊断、备份、模组与维护工具；本地大型目录 |
| `bilibili-transcripts/` | B 站视频文字稿、Word/PPT 成品与分析报告；本地大型目录 |
| `zhongdi-class-talk/` | 课堂展示 Word/PPT 成品与生成脚本（**仅本地**，已 gitignore） |
| `english-vocab-lab/` | 英语词汇学习、教材导入、OCR 与数据校订工具 |
| `jmeter-lab/` | JMeter 性能测试计划、实测数据、截图与实验报告 |
| `mayuan-survivorship/` | 幸存者偏差课堂分享大纲与生成脚本（**仅本地**，已 gitignore） |
| `stats-hw-review/` | 统计作业复核脚本、图片提取与验证输出 |

> 标注「仅本地」的目录只存在于本机工作区，不随仓库发布；其余目录均已入库。
> 另有 `_gcc16/`、`_pwsh-msi/`、`node_modules/`、`english-vocab-lab/audit/review/`（约 768 MB 裁切图）
> 等内容同样被 `.gitignore` 排除，详见该文件。

## 根目录辅助目录

| 目录 | 用途 |
| --- | --- |
| `_organize_review/` | 根目录整理隔离区（2026-11-20、2026-12-13）；仅移动待复核文件，不代表可以删除 |
| `_gcc16/` | GCC 16.2.0 离线重装归档；详见目录内 README |
| `_pwsh-msi/` | PowerShell 7.6.6 离线修复与重装包；详见目录内 README |
| `.venv/` | 本地 Python 虚拟环境 |

## 环境要求

### Dice Game（Python）

- Python 3.10+
- 安装依赖：`pip install -r dice-game/requirements.txt`
- 运行：`cd dice-game && python main.py`

### Worker Service（.NET）

- .NET 10.0 SDK
- 运行：`cd WorkerService1 && dotnet run`

## 许可证

本仓库为公开仓库，但未附带开源许可证，保留所有权利。
