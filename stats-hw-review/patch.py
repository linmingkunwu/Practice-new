# -*- coding: utf-8 -*-
"""Create corrected copies (原文件不动) with the verified fixes applied."""
import sys, shutil, os
from docx import Document

sys.stdout.reconfigure(encoding="utf-8")

SRC = r"E:\weixin conservation data\xwechat_files\wxid_8nv8jxoivdee22_55c9\msg\file\2026-12"
OUT = r"E:\Git\stats-hw-review\out"
os.makedirs(OUT, exist_ok=True)

EDITS_HW1 = [
    # (old substring, new text)  —— 整段替换，保留 run 格式
    ("差别比较明显的是轻食沙拉（男生 3 人、女生 12 人）和麻辣香锅（男生 9 人、女生 6 人），但其余窗口男女相差大多在 3～9 人之间。",
     "差别最明显的是轻食沙拉（男生 3 人、女生 12 人，差 9 人），其次是风味小吃（5 比 10，差 5 人）和麻辣香锅（9 比 6，差 3 人）；"
     "清真窗口两边几乎一样（8 比 7，只差 1 人），特色粉面和中式快餐各差 6 人。"),
    ("偏态：均值比中位数高一点点，偏度系数约 −0.10，直方图整体接近对称、略微左偏。",
     "偏态：均值 77.12 与中位数 77 几乎重合，偏度系数约 −0.10（很小的负值），直方图整体接近对称、只是略微左偏。"),
    ("75 分以上的占 60%，85 分以上有 10 人。",
     "75 分以上的占 62.5%（25 人），85 分以上有 10 人。"),
]

EDITS_STAT = [
    ("α/2 = 0.025，查标准正态分布表：第 D 列第 3 行（z = 1.9、小数位 0.06）对应 0.9750，所以 z(0.025) = 1.96。",
     "α/2 = 0.025，查标准正态分布表 1.9 行与 0.06 列的交叉处得 0.9750，所以 z(0.025) = 1.96。"),
    ("查标准正态分布表：第 B 列第 2 行是 0.9495（z = 1.64），第 C 列第 2 行是 0.9505（z = 1.65）",
     "查标准正态分布表：1.6 行 0.04 列是 0.9495（z = 1.64），1.6 行 0.05 列是 0.9505（z = 1.65）"),
    ("查 t 分布表：第 C 列（双侧 0.05）第 3 行（df = 14），得 2.145。",
     "查 t 分布表：双侧 0.05 列与 df = 14 行的交叉处，得 2.145。"),
    ("查 χ² 分布表：第 C 列（α = 0.025）第 2 行（df = 14）是 26.119，第 B 列（α = 0.975）第 2 行是 5.629。",
     "查 χ² 分布表：α = 0.025 列、df = 14 行是 26.119，α = 0.975 列、df = 14 行是 5.629。"),
    ("查标准正态分布表，还是第 D 列第 3 行，0.9750 对应 z(0.025) = 1.96",
     "查标准正态分布表，还是 1.9 行 0.06 列那个 0.9750，对应 z(0.025) = 1.96"),
    ("查 t 分布表：第 B 列（双侧 0.10，也就是单侧 0.05）第 2 行（df = 11）得 1.796",
     "查 t 分布表：双侧 0.10（也就是单侧 0.05）列、df = 11 行得 1.796"),
    ("查 χ² 分布表：第 D 列（α = 0.05）第 3 行（df = 15）得 24.996。",
     "查 χ² 分布表：α = 0.05 列、df = 15 行得 24.996。"),
    ("查 F 分布表：第 C 列（分母 df = 10）第 2 行（分子 df = 8）得 3.07。",
     "查 F 分布表（α = 0.05）：分子 df = 8 行、分母 df = 10 列的交叉处得 3.07。"),
    ("注：列是从表里最左边一列往右数，A 是第一列；行是从表头往下数，表头算第 1 行。",
     "注：查表时纵向先找到行（z 整数位 / df），横向再找到列（小数位 / α），行列交叉那一格就是查到的数值。"),
]

TABLE_EDITS = {
    "第D列（小数位0.06）": "小数位 0.06 列",
    "第B列（0.04）、第C列（0.05）": "0.04 列、0.05 列",
    "第C列（双侧0.05）": "双侧 0.05 列",
    "第B列（0.975）、第C列（0.025）": "0.975 列、0.025 列",
    "第B列（单侧0.05）": "单侧 0.05 列",
    "第D列（0.05）": "0.05 列",
    "第C列（分母df=10）": "分母 df = 10 列",
    "第3行（1.9）": "1.9 行",
    "第2行（1.6）": "1.6 行",
    "第3行（df=14）": "df = 14 行",
    "第2行（df=14）": "df = 14 行",
    "第2行（df=11）": "df = 11 行",
    "第3行（df=15）": "df = 15 行",
    "第2行（分子df=8）": "分子 df = 8 行",
}


def patch(path_in, path_out, edits, table_edits=None):
    doc = Document(path_in)
    done = []
    for old, new in edits:
        hit = False
        for p in doc.paragraphs:
            for r in p.runs:
                if old in r.text:
                    r.text = r.text.replace(old, new)
                    hit = True
                    done.append(old[:28])
                    break
            if hit:
                break
        if not hit:
            print(f"  !! NOT FOUND: {old[:40]}")
    if table_edits:
        for tbl in doc.tables:
            for row in tbl.rows:
                for cell in row.cells:
                    for p in cell.paragraphs:
                        for r in p.runs:
                            t = r.text
                            if t in table_edits:
                                r.text = table_edits[t]
                                done.append(t)
    doc.save(path_out)
    print(f"  applied {len(done)} edits -> {os.path.basename(path_out)}")
    return done


print("作业一：")
patch(os.path.join(SRC, "作业一-解答.docx"),
      os.path.join(OUT, "作业一-解答（校订版）.docx"), EDITS_HW1)

print("应用统计学练习题：")
patch(os.path.join(SRC, "应用统计学练习题-解答.docx"),
      os.path.join(OUT, "应用统计学练习题-解答（校订版）.docx"), EDITS_STAT, TABLE_EDITS)
