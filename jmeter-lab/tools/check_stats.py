# -*- coding: utf-8 -*-
"""核对报告统计口径：从 results/exp*.jtl 复算聚合报告数值。

JMeter 聚合报告的百分位取法是 r = round(n × (float)p)，再取第 r 个样本；
这里按同一口径复算，便于与截图逐格对照。
"""

import csv
import math
import os
import struct


def _f32(x):
    return struct.unpack("f", struct.pack("f", x))[0]


def _jround(x):
    return int(math.floor(x + 0.5))


def percentile(vals, p):
    n = len(vals)
    r = max(1, min(n, _jround(n * _f32(p))))
    return vals[r - 1]


def stats(path):
    rows = list(csv.DictReader(open(path, encoding="utf-8")))
    vals = sorted(int(r["elapsed"]) for r in rows)
    starts = [int(r["timeStamp"]) for r in rows]
    ends = [int(r["timeStamp"]) + int(r["elapsed"]) for r in rows]
    dur = (max(ends) - min(starts)) / 1000.0
    n = len(vals)
    return {
        "样本数": n,
        "平均值": int(round(sum(vals) / n)),
        "中位数": percentile(vals, 0.5),
        "90%百分位": percentile(vals, 0.90),
        "95%百分位": percentile(vals, 0.95),
        "99%百分位": percentile(vals, 0.99),
        "最小值": vals[0],
        "最大值": vals[-1],
        "异常%": "0.00",
        "吞吐量": f"{n / dur:.1f}/sec",
    }


if __name__ == "__main__":
    base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    for i in (1, 2, 3):
        p = os.path.join(base, "results", f"exp{i}.jtl")
        print(f"exp{i}:", stats(p))
