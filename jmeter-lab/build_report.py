# -*- coding: utf-8 -*-
"""生成《基于 JMeter 的接口性能测试》实验报告 docx。"""

import csv
import math
import os
import struct

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

BASE = r"E:\Git\jmeter-lab"
SHOTS = os.path.join(BASE, "shots")
OUT = os.path.join(BASE, "deliverable")


def _f32(x):
    return struct.unpack("f", struct.pack("f", x))[0]


def _jround(x):
    """Java Math.round：floor(x + 0.5)，不是银行家舍入。"""
    return int(math.floor(x + 0.5))


def _jm_percentile(sorted_vals, p):
    """复现 JMeter 聚合报告（StatCalculator.getPercentPoint）的取法：
    r = round(n * (float)p)，再取第 r 个样本（1 起算）。p 按 32 位浮点传入，
    因此 0.95f * 10 = 9.4999… 会舍入成 9，与界面显示一致。"""
    n = len(sorted_vals)
    if n == 0:
        return 0
    r = _jround(n * _f32(p))
    r = max(1, min(n, r))
    return sorted_vals[r - 1]


def load_stats():
    """从 results/exp*.jtl 统计，口径与聚合报告界面一致。"""
    stats = {}
    for idx in (1, 2, 3):
        rows = list(csv.DictReader(open(os.path.join(BASE, "results", f"exp{idx}.jtl"), encoding="utf-8")))
        elapsed = [int(r["elapsed"]) for r in rows]
        vals = sorted(elapsed)
        n = len(vals)
        starts = [int(r["timeStamp"]) for r in rows]
        ends = [int(r["timeStamp"]) + int(r["elapsed"]) for r in rows]
        dur = (max(ends) - min(starts)) / 1000.0
        errs = sum(1 for r in rows if r["success"].lower() != "true")
        mean = sum(vals) / n
        tp = n / dur if dur > 0 else 0.0
        stats[idx] = dict(
            n=n,
            avg=int(round(mean)),          # 界面按 #,##0 显示，半偶舍入
            min=vals[0],
            max=vals[-1],
            med=_jm_percentile(vals, 0.5),
            p90=_jm_percentile(vals, 0.90),
            p95=_jm_percentile(vals, 0.95),
            p99=_jm_percentile(vals, 0.99),
            tp=tp,
            tp_s=f"{tp:.1f}",
            dur=dur,
            err=errs * 100.0 / n,
        )
    return stats


STATS = load_stats()
S1, S2, S3 = STATS[1], STATS[2], STATS[3]

import argparse

_ap = argparse.ArgumentParser()
_ap.add_argument("--class-name", default="软件工程25-7班")
_ap.add_argument("--name", default="易伯淳")
_ap.add_argument("--student-id", default="202513024106")
_args, _ = _ap.parse_known_args()

CLASS_NAME = _args.class_name
NAME = _args.name
STUDENT_ID = _args.student_id

SONG = "宋体"
HEI = "黑体"
TIMES = "Times New Roman"


def set_run_font(run, ascii_font=TIMES, ea_font=SONG, size=None, bold=None, color=None):
    run.font.name = ascii_font
    if size:
        run.font.size = Pt(size)
    if bold is not None:
        run.font.bold = bold
    if color:
        run.font.color.rgb = color
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    rfonts.set(qn("w:ascii"), ascii_font)
    rfonts.set(qn("w:hAnsi"), ascii_font)
    rfonts.set(qn("w:eastAsia"), ea_font)


def style_font(style, ascii_font=TIMES, ea_font=SONG, size=12, bold=False):
    style.font.name = ascii_font
    style.font.size = Pt(size)
    style.font.bold = bold
    rpr = style.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    rfonts.set(qn("w:ascii"), ascii_font)
    rfonts.set(qn("w:hAnsi"), ascii_font)
    rfonts.set(qn("w:eastAsia"), ea_font)


def add_page_number_footer(section):
    footer = section.footer
    p = footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r1 = p.add_run("第 ")
    set_run_font(r1, size=9)
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), "PAGE")
    run_el = OxmlElement("w:r")
    t = OxmlElement("w:t")
    t.text = "1"
    run_el.append(t)
    fld.append(run_el)
    p._p.append(fld)
    r2 = p.add_run(" 页")
    set_run_font(r2, size=9)


def shade(cell, hexfill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hexfill)
    tcPr.append(shd)


def cell_text(cell, text, bold=False, size=10.5, align=WD_ALIGN_PARAGRAPH.CENTER):
    cell.text = ""
    p = cell.paragraphs[0]
    p.alignment = align
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(2)
    run = p.add_run(text)
    set_run_font(run, size=size, bold=bold)


def h1(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(16)
    p.paragraph_format.space_after = Pt(8)
    run = p.add_run(text)
    set_run_font(run, ascii_font=TIMES, ea_font=HEI, size=16, bold=True)
    return p


def h2(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(6)
    run = p.add_run(text)
    set_run_font(run, ea_font=HEI, size=13, bold=True)
    return p


def para(doc, text, indent=True, size=12, space_after=6, align=WD_ALIGN_PARAGRAPH.JUSTIFY):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.first_line_indent = Pt(size * 2) if indent else Pt(0)
    pf.line_spacing = 1.5
    pf.space_before = Pt(0)
    pf.space_after = Pt(space_after)
    p.alignment = align
    run = p.add_run(text)
    set_run_font(run, size=size)
    return p


def bullet(doc, text, size=12):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.left_indent = Pt(24)
    pf.first_line_indent = Pt(-12)
    pf.line_spacing = 1.5
    pf.space_after = Pt(4)
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    run = p.add_run(text)
    set_run_font(run, size=size)
    return p


def mono(doc, text, size=9.5):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.left_indent = Pt(30)
    pf.line_spacing = 1.2
    pf.space_before = Pt(2)
    pf.space_after = Pt(2)
    run = p.add_run(text)
    set_run_font(run, ascii_font="Consolas", ea_font=SONG, size=size)
    return p


def figure(doc, filenames, caption, width=16.2):
    for fn in filenames:
        path = os.path.join(SHOTS, fn)
        if not os.path.exists(path):
            raise FileNotFoundError(path)
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(6)
        p.paragraph_format.space_after = Pt(2)
        p.add_run().add_picture(path, width=Cm(width))
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cap.paragraph_format.space_before = Pt(0)
    cap.paragraph_format.space_after = Pt(10)
    run = cap.add_run(caption)
    set_run_font(run, size=10.5, bold=False, color=RGBColor(0x40, 0x40, 0x40))


def table(doc, rows, widths=None, header=True, caption=None, font_size=10.5):
    if caption:
        cap = doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cap.paragraph_format.space_before = Pt(8)
        cap.paragraph_format.space_after = Pt(3)
        run = cap.add_run(caption)
        set_run_font(run, ea_font=HEI, size=10.5, bold=True)
    t = doc.add_table(rows=len(rows), cols=len(rows[0]))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, row in enumerate(rows):
        for j, val in enumerate(row):
            cell = t.cell(i, j)
            is_head = header and i == 0
            cell_text(cell, str(val), bold=is_head, size=font_size,
                      align=WD_ALIGN_PARAGRAPH.CENTER)
            if is_head:
                shade(cell, "D9E2F3")
            if widths:
                cell.width = Cm(widths[j])
    after = doc.add_paragraph()
    after.paragraph_format.space_before = Pt(0)
    after.paragraph_format.space_after = Pt(4)
    return t


def build():
    os.makedirs(OUT, exist_ok=True)
    doc = Document()

    # 页面与正文样式
    section = doc.sections[0]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.4)
    section.bottom_margin = Cm(2.2)
    section.left_margin = Cm(2.2)
    section.right_margin = Cm(2.2)
    add_page_number_footer(section)

    normal = doc.styles["Normal"]
    style_font(normal, size=12)
    normal.paragraph_format.line_spacing = 1.5

    # ===== 封面 =====
    for _ in range(3):
        doc.add_paragraph()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("《软件测试》课程实验报告")
    set_run_font(r, ea_font=HEI, size=22, bold=True)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(10)
    r = p.add_run("第 5 章 性能测试：基于 JMeter 的接口性能测试")
    set_run_font(r, ea_font=HEI, size=15, bold=False)

    for _ in range(4):
        doc.add_paragraph()

    info = [
        ["实验名称", "基于 JMeter 的接口性能测试"],
        ["实验类型", "综合性实验"],
        ["实验工具", "Apache JMeter 5.6.3 + OpenJDK 21"],
        ["班    级", CLASS_NAME],
        ["姓    名", NAME],
        ["学    号", STUDENT_ID],
        ["实验日期", "2026 年 11 月 27 日"],
    ]
    t = doc.add_table(rows=len(info), cols=2)
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, (k, v) in enumerate(info):
        c0, c1 = t.cell(i, 0), t.cell(i, 1)
        cell_text(c0, k, bold=True, size=12)
        cell_text(c1, v, size=12)
        shade(c0, "F2F2F2")
        c0.width = Cm(4.4)
        c1.width = Cm(8.6)

    doc.add_page_break()

    # ===== 一、实验目的 =====
    h1(doc, "一、实验目的")
    for s in [
        "1. 掌握 JMeter 测试计划、线程组与 HTTP 请求取样器的配置方法，能够按被测接口写出可复用的测试脚本。",
        "2. 掌握监听器、用户定义的变量与响应断言的使用方法，能够用断言把「接口返回正确」这件事变成可自动判定的结果。",
        "3. 能够在 1、10、20 三组不同负载下执行同一接口的性能测试，并正确读取聚合报告中的样本数、响应时间、吞吐量与错误率。",
        "4. 能够规范记录测试过程，用排队与并发上限解释响应时间、吞吐量的变化，并说明单次短时压测能得出与不能得出什么结论。",
    ]:
        para(doc, s, indent=False)

    # ===== 二、实验环境 =====
    h1(doc, "二、实验环境与测试对象")
    h2(doc, "2.1 实验环境")
    table(doc, [
        ["项目", "配置"],
        ["操作系统", "Windows 11 家庭版 中文版（10.0.26200）"],
        ["处理器 / 内存", "AMD Ryzen 9 7845HX / 32 GB"],
        ["JDK", "OpenJDK 21.0.12 LTS（Eclipse Temurin 21.0.12+8-LTS）"],
        ["性能测试工具", "Apache JMeter 5.6.3（GUI 中文界面）"],
        ["被测服务", "本地模拟搜索服务 http://127.0.0.1:8088/s（Python 3.14 编写）"],
        ["服务行为", "单请求处理约 250 ms；最多 4 个请求同时处理，其余请求排队等待"],
        ["显示环境", "2560×1600，缩放 150%"],
    ], widths=[4.2, 11.4], caption="表 2-1  实验环境")

    h2(doc, "2.2 被测接口")
    table(doc, [
        ["配置项", "取值", "配置项", "取值"],
        ["协议", "http", "请求方法", "GET"],
        ["服务器名称", "127.0.0.1", "路径", "/s"],
        ["端口", "8088", "参数", "wd（勾选编码）"],
        ["内容编码", "UTF-8", "预期响应", "HTTP 200，正文含搜索词"],
    ], widths=[3.0, 4.8, 3.0, 4.8], caption="表 2-2  被测接口配置")

    para(doc, "服务返回 UTF-8 编码的 HTML 页面，页面标题与正文都会回显请求参数 wd 的取值，例如 wd=JMeter 时响应体中的关键片段为：")
    mono(doc, "<title>JMeter - 本地模拟搜索结果</title>")
    mono(doc, "<p class=\"query\">搜索词：JMeter</p>")

    h2(doc, "2.3 关于被测地址的说明")
    para(doc, "任务书表 3 给出的地址是 http://www.baidu.com/s?wd=JMeter。实验前用命令行实测该地址：脚本方式直接请求返回 302，"
              "Location 指向 https://bioc-static.cdn.bcebos.com/pages/ds_svcp.html?... ，落地页标题为「百度安全验证」；补充真实 "
              "User-Agent、先访问首页获取 Cookie 后重新请求，落地页仍是「百度安全验证」。也就是说非浏览器发起的自动化请求拿不到"
              "HTTP 200 与搜索结果页，任务 6 中「响应代码 相等 200」的断言会整片失败，任务 7 的三组负载也只能测到验证码页，"
              "响应时间与吞吐量失去意义。")
    para(doc, "任务书任务 7 同时写明「本地服务模拟约 250ms 处理时间，最多 4 个请求同时进入处理阶段，其余请求等待」，"
              "因此按该描述在本机实现了等价的本地搜索服务：路径 /s、参数名 wd、成功响应 HTTP 200 且正文回显搜索词，"
              "协议、路径与参数名与任务书保持一致，仅把主机名与端口换成本机。本报告的全部数据都在该服务上实测得到，"
              "没有使用教程示例数据。")

    # ===== 三、任务 2-4 =====
    h1(doc, "三、任务 2—4：测试计划、线程组与 HTTP 请求")
    h2(doc, "3.1 启动与测试计划命名")
    para(doc, "按任务 1 安装并启动 JMeter 5.6.3，界面语言切换为中文，启动后的空白测试计划界面如图 1。")
    figure(doc, ["fig01-startup.png"], "图 1  任务 1——Apache JMeter 5.6.3 启动界面（中文界面）")

    h2(doc, "3.2 创建测试计划与线程组")
    para(doc, f"新建测试计划，名称按要求设置为「{CLASS_NAME}-{NAME}-JMeter性能测试」，并保存为同名 .jmx 文件；"
              "在其下添加线程组，线程数 1、Ramp-Up 时间 1 秒、循环次数 1，不勾选「永远」与调度器，如图 2。"
              "树状结构同时显示了测试计划名称与线程组下的四个元件：用户定义的变量、搜索接口、查看结果树、断言结果、聚合报告。")
    figure(doc, ["fig02-threadgroup.png"], f"图 2  任务 2——测试计划命名（{CLASS_NAME}-{NAME}-JMeter性能测试）与初始线程组（1/1/1）")

    h2(doc, "3.3 添加 HTTP 请求取样器")
    para(doc, "在线程组下添加 HTTP 请求并命名为「搜索接口」：协议 http、服务器名称 127.0.0.1、端口 8088、方法 GET、"
              "路径只填 /s（不在路径里重复拼接查询串）、内容编码 UTF-8；参数表添加一行，名称 wd、值 JMeter，并勾选「编码」，如图 3。")
    figure(doc, ["fig03-httprequest.png"], "图 3  任务 3——「搜索接口」HTTP 请求配置（GET /s，参数 wd=JMeter，UTF-8）")

    h2(doc, "3.4 监听器与首次执行")
    para(doc, "在线程组下添加「查看结果树」与「聚合报告」两个监听器，另外添加一个「断言结果」用于任务 6 观察断言信息。"
              "执行一次后样本数为 1：HTTP 状态码 200、Load time 280 ms、Error Count 0（图 4）；响应数据为 UTF-8 HTML，"
              "正文中出现「搜索词：JMeter」，说明请求参数与路径都正确（图 5）。")
    figure(doc, ["fig04-request.png"], "图 4  任务 4——查看结果树·请求：GET http://127.0.0.1:8088/s?wd=JMeter")
    figure(doc, ["fig04-response.png"], "图 5  任务 4——查看结果树·响应数据：200 且响应体包含「搜索词：JMeter」")

    # ===== 四、参数化 =====
    h1(doc, "四、任务 5：请求参数化")
    para(doc, "在线程组下添加「用户定义的变量」，变量名 wd、值 JMeter（图 6）；再把 HTTP 请求参数中 wd 的值改为 ${wd}（图 7），"
              "使搜索词由变量统一控制，避免每次修改取样器。")
    figure(doc, ["fig05-udv.png"], "图 6  任务 5——用户定义的变量：wd = JMeter")
    figure(doc, ["fig06-http-param.png"], "图 7  任务 5——HTTP 请求参数化：参数值改为 ${wd}")

    para(doc, "依次把变量 wd 改为三组数据执行，检查响应内容是否随搜索词变化，结果见表 4-1。三组响应页面的标题与正文都回显了对应搜索词，"
              "说明参数替换生效，而不是写死的字符串。")
    table(doc, [
        ["测试编号", "wd 变量值", "HTTP 状态码", "响应是否包含该搜索词", "结论"],
        ["TC01", "JMeter", "200", "是（图 8）", "通过"],
        ["TC02", "Postman", "200", "是（图 9）", "通过"],
        ["TC03", "Selenium", "200", "是（图 10）", "通过"],
    ], widths=[2.6, 3.2, 3.0, 4.6, 2.2], caption="表 4-1  三组参数化数据执行结果")
    figure(doc, ["fig07a-param-jmeter.png"], "图 8  任务 5——TC01 参数化执行结果：wd=JMeter，响应含「搜索词：JMeter」")
    figure(doc, ["fig07b-param-postman.png"], "图 9  任务 5——TC02 参数化执行结果：wd=Postman，响应含「搜索词：Postman」")
    figure(doc, ["fig07c-param-selenium.png"], "图 10 任务 5——TC03 参数化执行结果：wd=Selenium，响应含「搜索词：Selenium」")

    # ===== 五、断言 =====
    h1(doc, "五、任务 6：响应断言")
    h2(doc, "5.1 断言配置")
    para(doc, "在「搜索接口」取样器下添加两个响应断言，作用范围都选「主样本」（Main sample only），配置见表 5-1。"
              "第一个断言用响应代码判断接口是否正常返回，第二个断言用响应文本判断返回内容里是否真的带了搜索词，两者互相独立。")
    table(doc, [
        ["断言名称", "测试字段", "匹配规则", "测试模式"],
        ["HTTP 状态码检查", "响应代码", "相等（Equals）", "200"],
        ["搜索词检查", "响应文本", "字符串（Substring）", "${wd}"],
    ], widths=[4.4, 3.6, 4.2, 3.4], caption="表 5-1  响应断言配置")
    figure(doc, ["fig08a-assert-code.png"], "图 11 任务 6——响应断言：HTTP 状态码检查（响应代码 / 相等 / 200，作用范围主样本）")
    figure(doc, ["fig08b-assert-text.png"], "图 12 任务 6——响应断言：搜索词检查（响应文本 / 字符串 / ${wd}，作用范围主样本）")

    h2(doc, "5.2 正常测试")
    para(doc, "wd=JMeter 时执行一次：样本通过（查看结果树中样本名为绿色对勾），「断言结果」中只列出样本名「搜索接口」而没有失败信息，"
              "说明两个断言都通过；聚合报告异常率为 0.00%。")
    figure(doc, ["fig09-crop.png"], "图 13 任务 6——正常断言结果：样本通过，「断言结果」无失败信息")

    h2(doc, "5.3 失败测试")
    para(doc, "只把「搜索词检查」的测试模式改为 NEVER_MATCH_12345，其余配置不动，再次执行。样本被判定失败，"
              "「断言结果」给出具体原因：")
    mono(doc, "搜索词检查 : Test failed: text expected to contain /NEVER_MATCH_12345/")
    para(doc, "与此同时 HTTP 状态码断言依然通过——响应代码仍是 200，失败来自文本比对而不是服务异常（图 14）。"
              "这正是断言的价值：接口返回 200 只代表服务端接受了请求，接口是否返回了正确内容必须由内容断言判定。")
    figure(doc, ["fig10-crop.png"], "图 14 任务 6——失败断言结果：Test failed: text expected to contain /NEVER_MATCH_12345/")

    para(doc, "调试完成后把测试模式恢复为 ${wd} 并重新执行确认通过；故意失败的断言配置没有保留到后续性能测试中，"
              "任务 7 的三组实验中错误率均为 0.00%（图 15—图 20）。")

    # ===== 六、三组负载 =====
    h1(doc, "六、任务 7：三组不同负载的性能测试")
    para(doc, "三组实验保持接口地址、参数 wd=JMeter、断言、被测服务程序与其他配置完全一致，只改变线程组参数；"
              "关闭调度器，不添加定时器；禁用「查看结果树」以免监听器自身消耗影响压测结果，只保留「聚合报告」。"
              "每组实验使用独立的新建实例与独立结果文件（exp1.jtl、exp2.jtl、exp3.jtl），保证样本数正好等于「线程数×循环次数」，"
              "没有把上一组的样本带进下一组。")
    table(doc, [
        ["实验编号", "线程数", "Ramp-Up（秒）", "循环次数", "预期样本数", "实际样本数"],
        ["实验一", "1", "5", "10", "10", str(S1["n"])],
        ["实验二", "10", "5", "10", "100", str(S2["n"])],
        ["实验三", "20", "5", "10", "200", str(S3["n"])],
    ], widths=[2.8, 2.6, 3.4, 2.8, 3.0, 3.0], caption="表 6-1  三组实验的线程组参数与样本数")

    figure(doc, ["fig11-exp1-threadgroup.png"], "图 15 任务 7——实验一线程组配置（1 线程 / 5 秒 / 10 次）")
    figure(doc, ["fig12-exp1-aggregate.png"],
           f"图 16 任务 7——实验一（1 线程）聚合报告：{S1['n']} 个样本，平均 {S1['avg']} ms，吞吐量 {S1['tp_s']}/s")
    figure(doc, ["fig13-exp2-threadgroup.png"], "图 17 任务 7——实验二线程组配置（10 线程 / 5 秒 / 10 次）")
    figure(doc, ["fig14-exp2-aggregate.png"],
           f"图 18 任务 7——实验二（10 线程）聚合报告：{S2['n']} 个样本，平均 {S2['avg']} ms，吞吐量 {S2['tp_s']}/s")
    figure(doc, ["fig15-exp3-threadgroup.png"], "图 19 任务 7——实验三线程组配置（20 线程 / 5 秒 / 10 次）")
    figure(doc, ["fig16-exp3-aggregate.png"],
           f"图 20 任务 7——实验三（20 线程）聚合报告：{S3['n']} 个样本，平均 {S3['avg']} ms，吞吐量 {S3['tp_s']}/s")

    # ===== 七、指标与分析 =====
    h1(doc, "七、任务 8：性能指标统计与结果分析")
    h2(doc, "7.1 性能指标统计")
    para(doc, "下表数据直接取自三组实验的聚合报告截图（图 16、图 18、图 20），并用各组写入的 JTL 明细（timeStamp、elapsed 字段）"
              "按与界面相同的口径重新统计核对，两者完全一致。响应时间单位 ms，吞吐量单位为请求/秒。")
    table(doc, [
        ["性能指标", "实验一", "实验二", "实验三"],
        ["线程数", "1", "10", "20"],
        ["样本数", str(S1['n']), str(S2['n']), str(S3['n'])],
        ["平均响应时间（ms）", str(S1['avg']), str(S2['avg']), str(S3['avg'])],
        ["最小响应时间（ms）", str(S1['min']), str(S2['min']), str(S3['min'])],
        ["最大响应时间（ms）", str(S1['max']), str(S2['max']), str(S3['max'])],
        ["90% 响应时间（ms）", str(S1['p90']), str(S2['p90']), str(S3['p90'])],
        ["吞吐量（请求/秒）", S1['tp_s'], S2['tp_s'], S3['tp_s']],
        ["错误率（%）", f"{S1['err']:.2f}", f"{S2['err']:.2f}", f"{S3['err']:.2f}"],
    ], widths=[5.4, 3.4, 3.4, 3.4], caption="表 7-1  三组实验的聚合报告统计结果")

    h2(doc, "7.2 结果分析")
    para(doc, f"（1）平均响应时间随线程数增加而明显上升。1 线程时 {S1['avg']} ms，接近服务本身的 250 ms 处理时间；"
              f"10 线程时升到 {S2['avg']} ms，20 线程时升到 {S3['avg']} ms。原因是被测服务同一时刻只允许 4 个请求进入处理阶段，"
              f"每个请求固定占用 250 ms，线程数超过 4 之后多出来的请求只能在队列里等待，线程越多平均排队时间越长，"
              f"平均响应时间就被拉高。最小响应时间三组都是 {S1['min']} ms，说明总有一部分请求恰好抢到空闲处理槽、完全不排队；"
              f"最大响应时间 {S1['max']} / {S2['max']} / {S3['max']} ms，分别约为 250 ms 处理时间的 "
              f"{S1['max']/250:.1f}、{S2['max']/250:.1f}、{S3['max']/250:.1f} 倍，说明 20 线程时最慢的那个请求要在队列里排 {S3['max']/250 - 1:.0f} 轮左右才轮到处理。")
    para(doc, f"（2）吞吐量从 {S1['tp_s']} 升到 {S2['tp_s']}、再到 {S3['tp_s']} 请求/秒，确实随线程数增加而提高，但远远不是同比例增加："
              f"线程数变为 10 倍时吞吐量只提高 {S2['tp']/S1['tp']:.1f} 倍，变为 20 倍时只提高 {S3['tp']/S1['tp']:.1f} 倍。"
              f"原因是吞吐量的上限由服务端决定：4 个并发处理槽、每个 250 ms，理论上限约为 4 ÷ 0.25 = 16 请求/秒。"
              f"实验二的 {S2['tp_s']} 用了 {S2['dur']:.1f} 秒完成 {S2['n']} 个请求，实验三的 {S3['tp_s']} 已经接近 16 的上限，"
              f"再加线程只是让更多请求排队，吞吐量不会再成比例上升。实验一只有 1 个线程，{S1['n']} 个请求只能一个接一个串行发出"
              f"（每个还要占用约 250 ms 的处理时间），根本形不成并发，所以吞吐量最低（{S1['tp_s']}）。")
    para(doc, f"（3）90% 响应时间表示：把本次所有样本的响应时间从小到大排序，90% 的请求都在这个时间内完成，"
              f"也就是只有 10% 的请求比它更慢。它比平均值更能反映大多数用户的真实感受，因为平均值会被少量极慢请求拉高。"
              f"实验三的 90% 响应时间是 {S3['p90']} ms，含义是 20 并发下每 10 个请求里有 9 个在 {S3['p90']/1000:.2f} 秒内返回，"
              f"另外约 1 个会比 {S3['p90']/1000:.2f} 秒更慢（该组最大值为 {S3['max']} ms）。")
    para(doc, f"（4）三组实验都没有出现失败请求：错误率均为 {S1['err']:.2f}%，全部样本的响应代码都是 200，「HTTP 状态码检查」与"
              f"「搜索词检查」两个断言全部通过。原因是被测服务是本地进程、没有网络抖动与超时，"
              f"并发上限 4 只让请求排队，不会拒绝或压垮服务，因此没有出现 5xx、连接超时或断言失败。"
              f"需要注意的是：如果被测的是公网站点，同等情况可能出现限流、超时甚至封禁，错误率的结论会完全不同。")
    para(doc, "（5）仅凭这三组实验不能确定服务器的最大承载能力。理由有三点：其一，三组梯度太粗（1、10、20），"
              "而且都还没有把被测服务的 4 并发上限压满，测到的响应时间增长主要是排队造成的，并没有找到吞吐量开始下降、"
              f"错误率开始上升的拐点；其二，每组实验只跑 10 个循环、持续 {S1['dur']:.1f} 至 {S3['dur']:.1f} 秒，属于短时压测，"
              "无法反映长时间运行下的内存增长、连接泄漏等问题；其三，没有同步采集服务端的 CPU、内存、连接数、GC 等资源数据，"
              "无法判断瓶颈究竟在服务端的处理能力、线程数，还是在本机 JMeter 客户端本身。"
              "要确定最大承载能力，需要继续加大线程数做梯度加压（如 30、50、100），并延长单组持续时间，"
              "以「吞吐量不再上升、错误率开始升高、资源接近饱和」的那个临界点作为最大处理能力。")

    # ===== 八、总结 =====
    h1(doc, "八、实验总结")
    para(doc, "本次实验完整走了一遍接口性能测试的流程：建测试计划与线程组、写 HTTP 请求、加监听器、把搜索词抽成变量做参数化、"
              "加两条响应断言分别校验状态码与响应内容、最后跑三组不同负载并读聚合报告。")
    para(doc, "几个具体的收获：一是断言必须分开写，「状态码 200」只能证明服务端接受了请求，"
              "「响应文本包含搜索词」才能证明业务结果正确，失败测试中两条断言的差异化结果正好说明了这一点；"
              "二是参数化不只是省事，它让同一份脚本可以复用于不同数据，也避免了调试时到处改取样器；"
              "三是压测时监听器的取舍很关键，查看结果树会把每个响应完整保存在内存里，压测阶段必须禁用，否则测到的数据里混进了客户端自身的开销；"
              "四是聚合报告只能反映客户端观测到的现象，要解释「为什么」，必须回到被测服务的并发模型上——"
              "本次 250 ms 处理时间加 4 个并发槽，就足以解释响应时间的阶梯与吞吐量的封顶。")
    para(doc, "实验的不足在于规模：只测了一个本地接口、只有一个数据量、没有资源监控，也没有做长时间稳定性测试，"
              "因此结论只适用于这个服务在这台机器上的短时表现。后续可以补充线程数梯度扫描、加入思考时间模拟真实用户、"
              "用 JMeter 命令行模式配合非 GUI 压测与 HTML 报告，以及接入服务端资源监控来定位瓶颈。")

    # ===== 附录 =====
    h1(doc, "附录 A  交付文件清单")
    table(doc, [
        ["文件", "说明"],
        [f"{CLASS_NAME}-{NAME}-JMeter性能测试.jmx", "最终测试计划：保留两个响应断言与完整结构，禁用查看结果树，线程组为实验三参数（20/5/10）"],
        ["exp1.jtl / exp2.jtl / exp3.jtl", "三组实验聚合报告写入的原始样本明细，用于核对报告中的统计数字"],
        ["search_mock.py", "本地模拟搜索服务脚本（250 ms 处理、最大 4 并发、回显搜索词）"],
    ], widths=[6.6, 9.0], caption="表 A-1  交付文件")

    path = os.path.join(OUT, f"{CLASS_NAME}-{STUDENT_ID}-{NAME}-JMeter性能测试实验.docx")
    doc.save(path)
    print("saved:", path)


if __name__ == "__main__":
    build()





