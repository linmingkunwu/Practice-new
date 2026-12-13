# -*- coding: utf-8 -*-
"""Independent re-verification of every number in the two answer docs."""
import sys, math
sys.stdout.reconfigure(encoding="utf-8")

def pct(x, n): return 100.0 * x / n

print("=" * 70)
print("A. 作业一 —— 分类数据")
print("=" * 70)
win = {"特色粉面": (12, 18), "中式快餐": (18, 12), "清真窗口": (8, 7),
       "轻食沙拉": (3, 12), "麻辣香锅": (9, 6), "风味小吃": (5, 10)}
tot = sum(a + b for a, b in win.values())
print(f"总人数 = {tot}")
male = sum(a for a, b in win.values()); female = sum(b for a, b in win.values())
print(f"男生 {male}, 女生 {female}")
cum = 0
for k, (a, b) in sorted(win.items(), key=lambda kv: -sum(kv[1])):
    n = a + b; cum += n
    print(f"  {k:6s} {n:3d}  {pct(n,tot):5.1f}%  累积 {pct(cum,tot):5.1f}%   男{a:2d} 女{b:2d} 差{abs(a-b)}")
print(f"  男生占比: 中式快餐 {pct(18,male):.1f}%, 特色粉面 {pct(12,male):.1f}%")
print(f"  女生占比: 特色粉面 {pct(18,female):.1f}%")
print(f"  非前二类的男女差: " + ", ".join(f"{k}={abs(a-b)}" for k, (a, b) in win.items()))

print()
print("=" * 70)
print("B. 作业一 —— 40 个成绩的频数表")
print("=" * 70)
freq = [("55~60", 1), ("60~65", 3), ("65~70", 5), ("70~75", 6),
        ("75~80", 9), ("80~85", 6), ("85~90", 6), ("90~95", 4)]
N = sum(f for _, f in freq)
print(f"总频数 = {N}")
cumf = 0
midsum = 0
for lab, f in freq:
    cumf += f
    lo, hi = map(float, lab.split("~"))
    midsum += (lo + hi) / 2 * f
    print(f"  {lab}  f={f:2d}  {pct(f,N):5.1f}%  累积f={cumf:2d}  累积%={pct(cumf,N):5.1f}%")
print(f"组中值法均值 ≈ {midsum/N:.2f}  (文档称 77.12)")
print(f"60分以上占比（上限不在本组内 ⇒ 60 归入 60~65）= {(N-freq[0][1])}/{N} = {pct(N-freq[0][1],N):.1f}%  (文档称 97.5%)")
lt75 = sum(f for lab, f in freq if float(lab.split("~")[1]) <= 75)
ge75 = N - lt75
print(f"累积到 70~75 组 = {lt75} 人 ⇒ 低于 75 分 {lt75} 人（{pct(lt75,N):.1f}%）")
print(f"75 分及以上 = {ge75} 人 = {pct(ge75,N):.1f}%   （文档称 '75 分以上的占 60%'）")
lt80 = sum(f for lab, f in freq if float(lab.split("~")[1]) <= 80)
print(f"低于 80 分 = {lt80} 人 = {pct(lt80,N):.1f}%  ← 文档的 60% 实际对的是这一行")
lt85 = sum(f for lab, f in freq if float(lab.split("~")[1]) <= 85)
print(f"85 分及以上 = {N-lt85} 人 = {N-lt85} 人 （文档称 10 人）")
print(f"CV = 9.15/77.12 = {9.15/77.12*100:.2f}%")

print()
print("=" * 70)
print("C. 作业一 —— 四专业箱线图五数概括")
print("=" * 70)
box = {"经济学": (65, 71.0, 77.0, 80.5, 85),
       "金融学": (70, 74.0, 79.0, 83.5, 88),
       "计算机": (60, 67.0, 72.0, 75.5, 80),
       "汉语言文学": (53, 59.0, 64.0, 69.0, 73)}
for k, (mn, q1, md, q3, mx) in box.items():
    iqr = q3 - q1
    lo = q1 - 1.5 * iqr; hi = q3 + 1.5 * iqr
    out = [x for x in (mn, mx) if x < lo or x > hi]
    print(f"  {k:6s} IQR={iqr:4.1f}  内限[{lo:6.2f},{hi:6.2f}]  异常值={out or '无'}  "
          f"中位-下四分={md-q1:.1f}  上四分-中位={q3-md:.1f}  极差={mx-mn}")

print()
print("=" * 70)
print("D. 作业一 —— 雷达图三个班")
print("=" * 70)
cls = {"甲班": [85, 75, 82, 78, 80], "乙班": [90, 70, 72, 68, 85], "丙班": [78, 88, 85, 90, 76]}
for k, v in cls.items():
    m = sum(v) / len(v)
    var = sum((x - m) ** 2 for x in v) / (len(v) - 1)
    print(f"  {k}: 均值={m:.1f}  样本标准差={math.sqrt(var):.2f}  极差={max(v)-min(v)}  "
          f"最大={max(v)}(维度{['学业','社会实践','文体活动','志愿服务','团队协作'][v.index(max(v))]})  "
          f"最小={min(v)}(维度{['学业','社会实践','文体活动','志愿服务','团队协作'][v.index(min(v))]})")

print()
print("=" * 70)
print("E. 应用统计学第 1~4 题（区间估计）")
print("=" * 70)
# Q1
sigma, n, xbar, z = 12, 16, 502, 1.96
me = z * sigma / math.sqrt(n)
print(f"Q1: SE={sigma/math.sqrt(n):.4f}  ME={me:.4f}  CI=({xbar-me:.2f}, {xbar+me:.2f})")
# Q2
p, n, z = 128 / 200, 200, 1.6449
se = math.sqrt(p * (1 - p) / n); me = z * se
print(f"Q2: p={p:.4f} np={n*p:.0f} n(1-p)={n*(1-p):.0f}  SE={se:.6f}  ME(z=1.645)={1.645*se:.6f}")
print(f"    CI=({p-me:.6f}, {p+me:.6f}) -> ({p-me:.4f},{p+me:.4f})  文档 (0.5842, 0.6958)")
print(f"    z=1.645 时 ME={1.645*se:.6f}  ⇒ 上下限 {p-1.645*se:.4f}, {p+1.645*se:.4f}")
# Q3
n, xbar, s = 15, 48.2, 5.1
t = 2.1448
se = s / math.sqrt(n); me = t * se
print(f"Q3: df={n-1} SE={se:.5f} ME={me:.4f} CI=({xbar-me:.4f}, {xbar+me:.4f})")
# Q4
s2 = 5.1 ** 2
lo = (n - 1) * s2 / 26.119; hi = (n - 1) * s2 / 5.629
print(f"Q4: s^2={s2} (n-1)s^2={(n-1)*s2:.2f} lo={lo:.4f} hi={hi:.4f} -> sigma=({math.sqrt(lo):.3f},{math.sqrt(hi):.3f})")
print(f"    chi2(0.025,14)=26.119, chi2(0.975,14)=5.629")

print()
print("=" * 70)
print("F. 应用统计学第 5~8 题（假设检验）")
print("=" * 70)
# Q5
zstat = (19.8 - 20) / (1.2 / math.sqrt(49))
p5 = 2 * (1 - 0.5 * (1 + math.erf(abs(zstat) / math.sqrt(2))))
print(f"Q5: SE={1.2/math.sqrt(49):.6f}  z={zstat:.6f}  双侧 p={p5:.4f}  (文档 -1.167, p≈0.243)")
# Q6
tt = (6.6 - 7) / (0.9 / math.sqrt(12))
print(f"Q6: SE={0.9/math.sqrt(12):.6f}  t={tt:.6f}  df=11  (文档 -1.540)")

def t_sf(t, df):
    """P(T > t) via numerical integration of the t pdf from t to +inf."""
    import numpy as np
    from math import lgamma, log, exp
    def f(x):
        c = exp(lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * log(df * math.pi))
        return c * (1 + x * x / df) ** (-(df + 1) / 2)
    # integrate up to a large bound
    xs = np.linspace(max(t, 0) if t > 0 else 0, abs(t) + 40, 400001)
    ys = np.array([f(x) for x in xs])
    val = np.trapezoid(ys, xs) if hasattr(np, "trapezoid") else np.trapz(ys, xs)
    return 0.5 + val if t > 0 else 0.5 - val

def chi2_cdf(x, df):
    """P(chi2_df <= x) = P(df/2, x/2) lower regularized incomplete gamma."""
    from math import lgamma, log, exp
    a = df / 2.0; zz = x / 2.0
    # series for P(a,z)
    term = 1.0 / a; s = term; k = 0
    while True:
        k += 1
        term *= zz / (a + k)
        s += term
        if term < 1e-16 * abs(s) or k > 100000:
            break
    return s * math.exp(-zz + a * math.log(zz) - lgamma(a))

def f_sf(x, d1, d2):
    return 1.0 - chi2_cdf(d2 * x / (d1 * x + d2), d2) if False else None

# F survival: P(F>x) = I_{d2/(d2+d1 x)}(d2/2, d1/2)... use identity via beta
def betacf(a, b, x):
    MAXIT, EPS, FPMIN = 300, 3e-16, 1e-300
    qab, qap, qam = a + b, a + 1.0, a - 1.0
    c = 1.0; d = 1.0 - qab * x / qap
    if abs(d) < FPMIN: d = FPMIN
    d = 1.0 / d; h = d
    for m in range(1, MAXIT):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < FPMIN: d = FPMIN
        c = 1.0 + aa / c
        if abs(c) < FPMIN: c = FPMIN
        d = 1.0 / d; h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < FPMIN: d = FPMIN
        c = 1.0 + aa / c
        if abs(c) < FPMIN: c = FPMIN
        d = 1.0 / d
        de = d * c; h *= de
        if abs(de - 1.0) < EPS: break
    return h

def betai(a, b, x):
    if x <= 0: return 0.0
    if x >= 1: return 1.0
    lbeta = math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b)
    bt = math.exp(lbeta + a * math.log(x) + b * math.log(1 - x))
    if x < (a + 1) / (a + b + 2):
        return bt * betacf(a, b, x) / a
    return 1.0 - bt * betacf(b, a, 1 - x) / b

def f_sf(x, d1, d2):
    # P(F > x) = I_{d2/(d2+d1 x)}(d2/2, d1/2)
    return betai(d2 / 2.0, d1 / 2.0, d2 / (d2 + d1 * x))

# Q7
n7, s2_7 = 16, 0.72
chi = (n7 - 1) * s2_7 / 0.5
print(f"Q7: chi2 = {chi:.4f} (doc 21.60)  df=15  P(chi2>21.6)={1-chi2_cdf(chi,15):.4f} (doc p≈0.119)")
# Q8
F = 5.6 / 2.0
print(f"Q8: F = {F:.4f} (doc 2.80) df1=8 df2=10  P(F>2.8)={f_sf(F,8,10):.4f} (doc p≈0.065)")

# critical values sanity table check
print()
print("查表临界值核对（标准分布）:")
print(f"  z(0.025) = 1.959964   z(0.05)=1.644854")
print(f"  chi2(0.05,15) P=0.05 对应值: 用反解近似 {24.9958}")
print(f"  F(0.05,8,10) = 3.0717")
print(f"  P(F>3.07,8,10) = {f_sf(3.07,8,10):.4f}")
print(f"  P(chi2>24.996,15) = {1-chi2_cdf(24.996,15):.4f}")
