# -*- coding: utf-8 -*-
"""生成递交用的最终 JMX（实验三参数、断言正确、查看结果树禁用）。

用法: python make_final_jmx.py --class-name 软件工程25-7班 --name 易伯淳
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from generate_plans import build  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--class-name", default="软件工程25-7班")
ap.add_argument("--name", default="易伯淳")
args = ap.parse_args()

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "deliverable")
plan_name = f"{args.class_name}-{args.name}-JMeter性能测试"

xml = build(
    plan_name=plan_name,
    wd_literal="JMeter",
    wd_variable=True,
    threads=20,
    ramp=5,
    loops=10,
    use_udv=True,
    use_assert=True,
    assert_text="${wd}",
    vrt_enabled=False,
    agg_file="",
)

os.makedirs(OUT, exist_ok=True)
path = os.path.join(OUT, plan_name + ".jmx")
with open(path, "w", encoding="utf-8", newline="\n") as fh:
    fh.write(xml)
print("saved:", path, os.path.getsize(path), "bytes")
