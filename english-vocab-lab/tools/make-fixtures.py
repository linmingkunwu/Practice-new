import os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

BASE = r"E:\Git\english-vocab-lab\test-fixtures"
os.makedirs(BASE, exist_ok=True)
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

html = r"""<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin:0; font-family: Arial, "Microsoft YaHei", sans-serif; color:#111; }
.page { width:210mm; height:296.8mm; padding:18mm 17mm 16mm; page-break-after:always; position:relative; overflow:hidden; background:#fff; }
.page:last-child { page-break-after:auto; }
h1 { font-size:27pt; margin:0 0 6mm; letter-spacing:.5px; }
h2 { font-size:16pt; margin:0 0 5mm; border-bottom:1.5px solid #222; padding-bottom:2mm; }
.meta { font-size:11pt; color:#333; line-height:1.8; }
.cover { padding-top:45mm; }
.cover .sub { font-size:13pt; color:#444; margin-top:4mm; }
.badge { display:inline-block; border:1px solid #333; padding:1mm 3mm; font-size:9pt; margin-top:8mm; }
.tocline { display:flex; font-size:11.5pt; line-height:2.05; }
.tocline .t { flex:1; }
.tocline .p { width:12mm; text-align:right; }
.tocline.part { font-weight:bold; margin-top:3mm; }
.lesson-head { font-size:12pt; font-weight:bold; margin:0 0 5mm; color:#222; }
.cols { display:grid; grid-template-columns:1fr 1fr; column-gap:13mm; }
.entry { font-size:10.8pt; line-height:1.55; margin-bottom:6.5mm; break-inside:avoid; }
.entry .w { font-weight:bold; font-size:12pt; }
.entry .ipa { color:#333; }
.entry .pos { font-style:italic; color:#333; }
.entry .zh { color:#111; }
.footer { position:absolute; bottom:8mm; right:17mm; font-size:9pt; color:#555; }
.pagehead { position:absolute; top:8mm; left:17mm; right:17mm; font-size:8.5pt; color:#777; display:flex; justify-content:space-between; }
</style></head><body>
<div class="page cover">
  <div class="meta">华研外语 · 考试词汇系列</div>
  <h1>英语专四词汇突破 8000</h1>
  <div class="sub">乱序版 · 2024 年版</div>
  <div class="meta" style="margin-top:18mm">出版社：华研外语<br>ISBN：978-7-0000-0000-0<br>版次：2024 年 1 月第 1 版</div>
  <div class="badge">个人扫描样张 · 仅用于功能测试</div>
</div>
<div class="page">
  <h2>Contents 目录</h2>
  <div class="tocline part"><span class="t">Part I 基础词汇</span><span class="p">3</span></div>
  <div class="tocline"><span class="t">Lesson 1 核心动词</span><span class="p">3</span></div>
  <div class="tocline"><span class="t">Lesson 2 核心名词</span><span class="p">4</span></div>
  <div class="tocline part"><span class="t">Part II 进阶词汇</span><span class="p">5</span></div>
  <div class="tocline"><span class="t">Lesson 3 学术表达</span><span class="p">5</span></div>
  <div class="footer">2</div>
</div>
<div class="page">
  <div class="pagehead"><span>英语专四词汇突破 8000</span><span>Part I 基础词汇</span></div>
  <h2>Part I 基础词汇</h2>
  <div class="lesson-head">Lesson 1 核心动词</div>
  <div class="cols">
    <div>
      <div class="entry"><span class="w">abandon</span> <span class="ipa">/əˈbændən/</span> <span class="pos">v.</span> <span class="zh">放弃；抛弃</span></div>
      <div class="entry"><span class="w">ability</span> <span class="ipa">/əˈbɪləti/</span> <span class="pos">n.</span> <span class="zh">能力；才能</span></div>
      <div class="entry"><span class="w">account for</span> <span class="zh">解释；说明</span></div>
      <div class="entry"><span class="w">adapt</span> <span class="ipa">/əˈdæpt/</span> <span class="pos">v.</span> <span class="zh">适应；改编</span></div>
    </div>
    <div>
      <div class="entry"><span class="w">achieve</span> <span class="ipa">/əˈtʃiːv/</span> <span class="pos">v.</span> <span class="zh">实现；达到</span></div>
      <div class="entry"><span class="w">acquire</span> <span class="ipa">/əˈkwaɪə(r)/</span> <span class="pos">v.</span> <span class="zh">获得；习得</span></div>
      <div class="entry"><span class="w">anticipate</span> <span class="ipa">/ænˈtɪsɪpeɪt/</span> <span class="pos">v.</span> <span class="zh">预期；预料</span></div>
      <div class="entry"><span class="w">approach</span> <span class="ipa">/əˈprəʊtʃ/</span> <span class="pos">n. / v.</span> <span class="zh">方法；接近</span></div>
    </div>
  </div>
  <div class="footer">3</div>
</div>
<div class="page">
  <div class="pagehead"><span>英语专四词汇突破 8000</span><span>Part I 基础词汇</span></div>
  <h2>Part I 基础词汇</h2>
  <div class="lesson-head">Lesson 2 核心名词</div>
  <div class="cols">
    <div>
      <div class="entry"><span class="w">analysis</span><br><span class="ipa">/əˈnæləsɪs/</span> <span class="pos">n.</span> <span class="zh">分析；解析</span></div>
      <div class="entry"><span class="w">benefit</span><br><span class="ipa">/ˈbenɪfɪt/</span> <span class="pos">n. / v.</span> <span class="zh">好处；利益</span></div>
      <div class="entry"><span class="w">consequence</span> <span class="ipa">/ˈkɒnsɪkwəns/</span> <span class="pos">n.</span> <span class="zh">后果；结果</span></div>
      <div class="entry"><span class="w">important</span> <span class="ipa">/ɪmˈpɔːtnt/</span> <span class="pos">adj.</span> <span class="zh">重要的；有重大影响的</span></div>
    </div>
    <div>
      <div class="entry"><span class="w">phenomenon</span><br><span class="ipa">/fəˈnɒmɪnən/</span> <span class="pos">n.</span> <span class="zh">现象</span></div>
      <div class="entry"><span class="w">significance</span> <span class="ipa">/sɪɡˈnɪfɪkəns/</span> <span class="pos">n.</span> <span class="zh">重要性；意义</span></div>
      <div class="entry"><span class="w">strategy</span> <span class="ipa">/ˈstrætədʒi/</span> <span class="pos">n.</span> <span class="zh">策略；战略</span></div>
    </div>
  </div>
  <div class="footer">4</div>
</div>
</body></html>"""

text_html = os.path.join(BASE, "text-book.html")
with open(text_html, "w", encoding="utf-8") as f:
    f.write(html)
text_pdf = os.path.join(BASE, "text-book.pdf")
subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                f"--print-to-pdf={text_pdf}", "file:///" + text_html.replace("\\", "/")],
               check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)

# ---------------- image-only PDF ----------------
W, H = 1240, 1754
FONT = r"C:\Windows\Fonts\msyh.ttc"
FONTB = r"C:\Windows\Fonts\msyhbd.ttc"
def font(size, bold=False):
    return ImageFont.truetype(FONTB if bold else FONT, size)
def draw_text(d, xy, text, size=26, bold=False, fill=(20,20,20)):
    d.text(xy, text, font=font(size, bold), fill=fill)

pages = []

def new_page():
    img = Image.new("RGB", (W, H), (250, 249, 246))
    d = ImageDraw.Draw(img)
    # subtle scan edge
    d.rectangle([18, 18, W-19, H-19], outline=(210, 208, 202), width=2)
    return img, d

def footer(d, n):
    draw_text(d, (W-150, H-90), str(n), 26, False, (90,90,90))
    draw_text(d, (80, H-90), "英语专四词汇突破 8000", 20, False, (120,120,120))

# cover
img, d = new_page()
draw_text(d, (110, 210), "华研外语 · 考试词汇系列", 28, False, (70,70,70))
draw_text(d, (110, 280), "英语专四词汇", 64, True)
draw_text(d, (110, 370), "突破 8000", 72, True)
draw_text(d, (110, 480), "乱序版 · 2024 年版", 32)
draw_text(d, (110, 620), "出版社：华研外语", 28)
draw_text(d, (110, 670), "ISBN：978-7-0000-0000-0", 28)
draw_text(d, (110, 720), "版次：2024 年 1 月第 1 版", 28)
draw_text(d, (110, 850), "个人扫描样张 · 仅用于功能测试", 24, False, (90,90,90))
footer(d, 1)
pages.append(img)

# toc
img, d = new_page()
draw_text(d, (90, 110), "Contents 目录", 42, True)
toc = [("Part I 基础词汇", "3", True), ("Lesson 1 核心动词", "3", False), ("Lesson 2 核心名词", "4", False),
       ("Part II 进阶词汇", "5", True), ("Lesson 3 学术表达", "5", False)]
y = 220
for t, p, bold in toc:
    draw_text(d, (110, y), t, 30, bold)
    draw_text(d, (W-180, y), p, 30, bold)
    d.line([(110, y+46), (W-180, y+46)], fill=(210,210,210), width=1)
    y += 100
footer(d, 2)
pages.append(img)

def body_page(page_no, lesson, left, right, part="Part I 基础词汇"):
    img, d = new_page()
    draw_text(d, (90, 70), "英语专四词汇突破 8000", 19, False, (120,120,120))
    draw_text(d, (W-360, 70), part, 19, False, (120,120,120))
    draw_text(d, (90, 130), part, 34, True)
    draw_text(d, (90, 190), lesson, 28, True, (50,50,50))
    d.line([(90, 245), (W-90, 245)], fill=(40,40,40), width=2)
    col_x = [80, W//2 + 30]
    for ci, entries in enumerate([left, right]):
        y = 285
        for w, ipa, pos, zh in entries:
            draw_text(d, (col_x[ci], y), w, 30, True)
            x = col_x[ci] + d.textlength(w, font=font(30, True)) + 12
            if ipa:
                draw_text(d, (x, y+2), ipa, 22, False, (60,60,60))
                x += d.textlength(ipa, font=font(22)) + 10
            if pos:
                draw_text(d, (x, y+2), pos, 22, False, (80,80,80))
                x += d.textlength(pos, font=font(22)) + 10
            draw_text(d, (col_x[ci], y+42), zh, 24, False, (30,30,30))
            y += 135
    footer(d, page_no)
    return img

p3 = body_page(3, "Lesson 1 核心动词",
    [("abandon", "/əˈbændən/", "v.", "放弃；抛弃"), ("ability", "/əˈbɪləti/", "n.", "能力；才能"),
     ("account for", "", "", "解释；说明"), ("adapt", "/əˈdæpt/", "v.", "适应；改编")],
    [("achieve", "/əˈtʃiːv/", "v.", "实现；达到"), ("acquire", "/əˈkwaɪə(r)/", "v.", "获得；习得"),
     ("anticipate", "/ænˈtɪsɪpeɪt/", "v.", "预期；预料"), ("approach", "/əˈprəʊtʃ/", "n. / v.", "方法；接近")])
p4 = body_page(4, "Lesson 2 核心名词",
    [("analysis", "/əˈnæləsɪs/", "n.", "分析；解析"), ("benefit", "/ˈbenɪfɪt/", "n. / v.", "好处；利益"),
     ("consequence", "/ˈkɒnsɪkwəns/", "n.", "后果；结果"), ("important", "/ɪmˈpɔːtnt/", "adj.", "重要的；有重大影响的")],
    [("phenomenon", "/fəˈnɒmɪnən/", "n.", "现象"), ("significance", "/sɪɡˈnɪfɪkəns/", "n.", "重要性；意义"),
     ("strategy", "/ˈstrætədʒi/", "n.", "策略；战略")])
pages += [p3, p4]
image_pdf = os.path.join(BASE, "image-book.pdf")
pages[0].save(image_pdf, save_all=True, append_images=pages[1:], resolution=150.0)
print("text pdf", text_pdf, os.path.getsize(text_pdf))
print("image pdf", image_pdf, os.path.getsize(image_pdf))
