import fs from 'fs';

/* AI 判定 366 组中文释义候选是否属于同一语义场，适合同义辨析。只读 CSV，输出 validated。 */

const IN = 'E:/Git/english-vocab-lab/p1/synonym-gloss-candidates.csv';
const OUT = 'E:/Git/english-vocab-lab/p1/synonym-gloss-validated.csv';
const BATCH = 20;
const MODEL = 'Qwen/Qwen3-VL-30B-A3B-Instruct';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { cells.push(cur); cur = ''; } else cur += c;
    }
    cells.push(cur);
    rows.push({ id: +cells[0], pos: cells[1], gloss: cells[2], words: cells[3], meanings: cells[4], defs: cells[5], examples: cells[6] });
  }
  return rows;
}

const PROMPT = `你是英语词汇教师。判断每组词是否属于同一语义场的近义/同义组，适合同义辨析练习。
valid=true：词性一致，核心义接近，差异能在语境中辨析（如 quit/resign、decent/respectable、holy/sacred）。
valid=false：
- 只是中文释义字面相同但语义不同（refrain/strangle、resistant/proof）
- 上下位/整体部分（animal/dog、car/wheel）
- 形近或同根但意义不同（historic/historical 可算近义，需谨慎）
- 词性混用或只是同一话题词（strategy/precaution/religion）
输入 JSON 数组，每条 {id,pos,gloss,words,meanings,defs}。
只输出 JSON 数组：{id, valid:boolean, confidence:0-1, reason:"中文<=20字", remove:["组内应剔除的词"]}。
不要代码块。`;

async function call(items) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 180000);
      const r = await fetch('http://127.0.0.1:8790/v1/chat/completions', {
        method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: MODEL, temperature: 0, max_tokens: 4096, messages: [{ role: 'user', content: PROMPT + '\n\n' + JSON.stringify(items) }] })
      });
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      let t = String(j.choices?.[0]?.message?.content || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
      const a = t.indexOf('['), b = t.lastIndexOf(']'); if (a >= 0) t = t.slice(a, b + 1);
      const arr = JSON.parse(t); if (!Array.isArray(arr)) throw new Error('not array');
      return arr;
    } catch (e) { if (attempt === 3) throw e; await sleep(3000); }
  }
}

(async () => {
  const rows = parseCsv(fs.readFileSync(IN, 'utf8'));
  const out = [];
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH).map(r => ({ id: r.id, pos: r.pos, gloss: r.gloss, words: r.words, meanings: r.meanings, defs: r.defs }));
    let arr = [];
    try { arr = await call(chunk); } catch (e) { console.error('batch fail', i, e.message); }
    const m = new Map(arr.filter(x => x && typeof x.id === 'number').map(x => [x.id, x]));
    for (const it of chunk) {
      const d = m.get(it.id) || {};
      out.push({ ...rows.find(r => r.id === it.id), valid: d.valid === true ? 'true' : 'false', confidence: d.confidence ?? '', reason: String(d.reason || 'AI 未返回').slice(0, 40), remove: Array.isArray(d.remove) ? d.remove.join('|') : '' });
    }
    process.stdout.write(`batch ${Math.min(i + BATCH, rows.length)}/${rows.length}\r`);
    await sleep(250);
  }
  const head = ['id', 'pos', 'gloss', 'words', 'meanings', 'defs', 'examples', 'valid', 'confidence', 'reason', 'remove'];
  const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  fs.writeFileSync(OUT, '\uFEFF' + [head.join(',')].concat(out.map(r => head.map(h => esc(r[h])).join(','))).join('\n'), 'utf8');
  const ok = out.filter(r => r.valid === 'true');
  console.log(JSON.stringify({ total: out.length, valid: ok.length, rate: +(ok.length / out.length * 100).toFixed(1), sample: ok.slice(0, 10).map(r => ({ w: r.words, why: r.reason })) }, null, 1));
})();
