import fs from 'fs';

/* 把中间结果 CSV 生成一个自包含的静态预览页，不依赖 IndexedDB，
 * 因此不会与跑批的 Chrome 配置目录冲突。 */

const CSV = 'E:/Git/english-vocab-lab/test-shots/full-import/interim-entries.csv';
const SUMMARY = 'E:/Git/english-vocab-lab/test-shots/full-import/interim-summary.json';
const OUT = 'E:/Git/english-vocab-lab/词条预览.html';

const text = fs.readFileSync(CSV, 'utf8').replace(/^\uFEFF/, '');
const lines = text.split(/\r?\n/).filter(Boolean);
const header = lines.shift().split(',');
const rows = [];
for (const line of lines) {
  const cells = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { cells.push(cur); cur = ''; }
    else cur += c;
  }
  cells.push(cur);
  const o = {}; header.forEach((h, i) => o[h] = cells[i] || '');
  rows.push(o);
}

let summary = {};
try { summary = JSON.parse(fs.readFileSync(SUMMARY, 'utf8')); } catch (e) { }

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const done = summary.byStatus ? summary.byStatus.done : '?';
const total = summary.pages || 430;
const pending = summary.byStatus ? summary.byStatus.pending : '?';
const failed = summary.byStatus ? summary.byStatus.failed : '?';

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>词条预览 · HY新版专四词汇8000</title>
<style>
:root{--bg:#f7f8fa;--surface:#fff;--text:#1a1d21;--muted:#6b7280;--border:#e5e7eb;--accent:#2f6fed;--warn:#b45309;--warnbg:#fffbeb}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.55 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:24px 20px 60px}
h1{font-size:20px;margin:0 0 6px}.sub{color:var(--muted);font-size:13px;margin-bottom:16px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:12px 14px}
.card b{display:block;font-size:20px;line-height:1.2}.card span{color:var(--muted);font-size:12px}
.notice{background:var(--warnbg);border:1px solid #fde68a;color:#92400e;border-radius:10px;padding:10px 12px;font-size:12.5px;margin-bottom:14px}
.bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px}
input,select{font:inherit;padding:7px 10px;border:1px solid var(--border);border-radius:8px;background:#fff;color:var(--text)}
input[type=search]{flex:1;min-width:220px}
.count{color:var(--muted);font-size:12.5px;margin-left:auto}
table{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--border);border-radius:10px;overflow:hidden}
thead th{position:sticky;top:0;background:#f3f5f8;text-align:left;font-size:12px;color:#374151;padding:9px 10px;border-bottom:1px solid var(--border);z-index:1}
td{padding:8px 10px;border-bottom:1px solid #f1f3f5;vertical-align:top;font-size:13px}
tr:hover td{background:#fafbff}
.w{font-weight:600}.ipa{color:#0f766e;font-family:ui-monospace,Consolas,monospace;font-size:12.5px}.pos{color:#6b7280;font-size:12px}
.pg{color:var(--muted);font-size:12px;text-align:right;white-space:nowrap}
.empty{padding:40px;text-align:center;color:var(--muted)}
@media(max-width:640px){.def,.model{display:none}}
</style></head><body><div class="wrap">
<h1>词条预览 · HY新版专四词汇8000</h1>
<div class="sub">生成时间 ${esc(new Date().toLocaleString('zh-CN'))} · 数据来自整本 OCR 的中间结果</div>
<div class="cards">
  <div class="card"><b>${done} / ${total}</b><span>已完成页数</span></div>
  <div class="card"><b>${rows.length}</b><span>候选词条</span></div>
  <div class="card"><b>${pending}</b><span>待识别页</span></div>
  <div class="card"><b>${failed}</b><span>失败页（待重试）</span></div>
</div>
<div class="notice">这是 OCR 中间结果：全部词条 <b>未人工确认</b>，音标与释义需对照原书核对；OCR 尚未跑完，后续还会增加。</div>
<div class="bar">
  <input id="q" type="search" placeholder="搜索单词或释义，例如 abandon / 放弃">
  <select id="pg"><option value="">全部页</option></select>
  <span class="count" id="count"></span>
</div>
<table><thead><tr><th style="width:150px">单词</th><th style="width:150px">音标</th><th style="width:60px">词性</th><th>中文释义</th><th class="def" style="width:34%">英文释义/例句</th><th class="pg">页</th></tr></thead>
<tbody id="tb"></tbody></table>
<div class="empty" id="empty" style="display:none">没有匹配的词条</div>
<script>
const DATA = ${JSON.stringify(rows.map(r => ({ p: +r.page, w: r.word, i: r.phonetic, o: r.pos, m: r.meaning, d: r.definition })))};
const q = document.getElementById('q'), pg = document.getElementById('pg'), tb = document.getElementById('tb'),
      cnt = document.getElementById('count'), empty = document.getElementById('empty');
const pages = [...new Set(DATA.map(r => r.p))].sort((a, b) => a - b);
pages.forEach(p => { const o = document.createElement('option'); o.value = p; o.textContent = '第 ' + p + ' 页'; pg.appendChild(o); });
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function render() {
  const kw = q.value.trim().toLowerCase(), pv = pg.value;
  const list = DATA.filter(r => (!pv || String(r.p) === pv) && (!kw || (r.w + ' ' + r.m + ' ' + r.d).toLowerCase().includes(kw)));
  cnt.textContent = '显示 ' + list.length + ' / ' + DATA.length + ' 条';
  empty.style.display = list.length ? 'none' : 'block';
  tb.innerHTML = list.slice(0, 800).map(r => '<tr><td class="w">' + esc(r.w) + '</td><td class="ipa">' + esc(r.i) + '</td><td class="pos">' + esc(r.o) + '</td><td>' + esc(r.m) + '</td><td class="def" style="color:#4b5563">' + esc((r.d || '').slice(0, 160)) + '</td><td class="pg">' + r.p + '</td></tr>').join('');
}
q.addEventListener('input', render); pg.addEventListener('change', render); render();
</script></div></body></html>`;

fs.writeFileSync(OUT, html, 'utf8');
console.log(JSON.stringify({ ok: true, file: OUT, rows: rows.length, bytes: Buffer.byteLength(html) }));
