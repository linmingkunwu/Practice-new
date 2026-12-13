import fs from 'fs';

/* 方案 1：AI 逐条校验 774 条「词 + 介词」候选。
 * 只读 CSV，输出 collocation-validated-ai.csv；不写词库。 */

const IN = 'E:/Git/english-vocab-lab/p1/collocation-candidates.csv';
const OUT = 'E:/Git/english-vocab-lab/p1/collocation-validated-ai.csv';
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
    rows.push({ word: cells[0], pos: cells[1], prep: cells[2], phrase: cells[3], example: cells[4], risk: cells[5] || '' });
  }
  return rows;
}

const PROMPT = `你是英语词典编辑。判断每条 "word + prep" 是否真的是这个词的固定/依赖搭配。
判为 valid=true 的情况：
- 介词由该词决定（depend on, refrain from, resistant to, accuse of）
- 名词 + of 表示数量/构成/所属的固定结构（a loaf of bread, a colony of ants, a sketch of the room）
判为 valid=false 的情况：
- 介词属于后面的名词（a study of..., the side of..., the canals of...）
- to 是不定式（reluctant to go, obliged to resign）
- 地点/时间/方式状语（expand in Asia, cruise in France）
- 介词属于其他词（add interest to, flatter with an exception）
- 多词介词被截断（out of 被截成 of）
- 句子中该词后并没有这个介词
输入是 JSON 数组，每条 {id,word,pos,prep,sentence}。
只输出 JSON 数组，每条 {id, valid: boolean, confidence: 0-1, reason: "中文短理由(<=20字)", fixed_prep: "若不是该词搭配但另有正确介词，填正确介词，否则空"}。
不要输出代码块或解释。`;

async function callBatch(items) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 180000);
      const r = await fetch('http://127.0.0.1:8790/v1/chat/completions', {
        method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL, temperature: 0, max_tokens: 4096,
          messages: [{ role: 'user', content: PROMPT + '\n\n' + JSON.stringify(items) }]
        })
      });
      clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      let t = String(j.choices?.[0]?.message?.content || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
      const a = t.indexOf('['), b = t.lastIndexOf(']');
      if (a >= 0) t = t.slice(a, b + 1);
      const arr = JSON.parse(t);
      if (!Array.isArray(arr)) throw new Error('not array');
      return arr;
    } catch (e) {
      if (attempt === 3) throw e;
      await sleep(3000);
    }
  }
}

(async () => {
  const rows = parseCsv(fs.readFileSync(IN, 'utf8'));
  const results = [];
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH).map((r, k) => ({ id: i + k, word: r.word, pos: r.pos, prep: r.prep, sentence: r.example }));
    let arr = [];
    try { arr = await callBatch(chunk); } catch (e) { console.error('batch fail', i, e.message); arr = []; }
    const byId = new Map(arr.filter(x => x && typeof x.id === 'number').map(x => [x.id, x]));
    for (const it of chunk) {
      const d = byId.get(it.id) || {};
      const src = rows[it.id];
      results.push({ ...src, valid: d.valid === true ? 'true' : 'false', confidence: d.confidence ?? '', reason: String(d.reason || 'AI 未返回').slice(0, 40), fixed_prep: d.fixed_prep || '' });
    }
    process.stdout.write(`batch ${Math.min(i + BATCH, rows.length)}/${rows.length}\r`);
    await sleep(300);
  }
  const head = ['word', 'pos', 'prep', 'phrase', 'example', 'risk', 'valid', 'confidence', 'reason', 'fixed_prep'];
  const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  fs.writeFileSync(OUT, '\uFEFF' + [head.join(',')].concat(results.map(r => head.map(h => esc(r[h])).join(','))).join('\n'), 'utf8');
  const ok = results.filter(r => r.valid === 'true');
  console.log(JSON.stringify({
    total: results.length, valid: ok.length, invalid: results.length - ok.length,
    rate: +(ok.length / results.length * 100).toFixed(1),
    fixed: results.filter(r => r.fixed_prep).length,
    sampleValid: ok.slice(0, 8).map(r => ({ w: r.word, p: r.prep, s: r.example.slice(0, 70), why: r.reason })),
    sampleInvalid: results.filter(r => r.valid === 'false').slice(0, 8).map(r => ({ w: r.word, p: r.prep, why: r.reason }))
  }, null, 1));
})();
