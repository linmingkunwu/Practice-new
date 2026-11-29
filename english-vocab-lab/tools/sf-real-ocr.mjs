import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/* 真实硅基流动 OCR：只用本地代理（Key 不进浏览器/本脚本），保存原始响应与用量。
 * 用法：SF_MODEL=Qwen/Qwen3-VL-32B-Instruct PAGES=6,10,13,20,23 node tools/sf-real-ocr.mjs
 */

const PROXY = process.env.PROXY || 'http://127.0.0.1:8790';
const MODEL = process.env.SF_MODEL || 'Qwen/Qwen3-VL-32B-Instruct';
const PAGES = (process.env.PAGES || '6').split(',').map(s => +s).filter(Boolean);
const OUT = 'E:/Git/english-vocab-lab/test-shots/sf-real';
const PAD = n => String(n).padStart(3, '0');
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const prompt = fs.readFileSync(path.join(OUT, 'prompt.txt'), 'utf8');
const promptVersion = (() => {
  let h = 2166136261;
  for (let i = 0; i < prompt.length; i++) { h ^= prompt.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'p' + (h >>> 0).toString(16);
})();
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

const summary = { at: new Date().toISOString(), proxy: PROXY, model: MODEL, promptVersion, pages: [] };

for (const p of PAGES) {
  const file = path.join('E:/Git/english-vocab-lab/test-shots/batch20/pages', `p${PAD(p)}.jpg`);
  const b64 = fs.readFileSync(file).toString('base64');
  const dataUrl = 'data:image/jpeg;base64,' + b64;
  const attempts = [];
  let ok = false, out = null;
  for (let attempt = 0; attempt <= 2 && !ok; attempt++) {
    const t0 = Date.now();
    try {
      const r = await fetch(PROXY + '/v1/chat/completions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL, max_tokens: 8192, temperature: 0,
          messages: [{ role: 'user', content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: dataUrl } }
          ] }]
        })
      });
      const text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch (e) { }
      const content = json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content || '';
      attempts.push({ attempt, http: r.status, elapsedMs: Date.now() - t0, usage: json && json.usage || null, error: json && (json.message || json.error && json.error.message) || '' });
      if (r.ok && content) {
        ok = true;
        out = {
          page: p, pageFile: `p${PAD(p)}.jpg`, imageSha256: sha256(b64), model: MODEL,
          promptVersion, at: new Date().toISOString(), http: r.status,
          usage: json.usage || null, elapsedMs: Date.now() - t0,
          content, reasoning: json.choices[0].message.reasoning_content || '', attempts
        };
      } else if (r.status === 429 || r.status >= 500) {
        await sleep(1500 * (attempt + 1));
      } else { break; }
    } catch (e) {
      attempts.push({ attempt, http: 0, elapsedMs: Date.now() - t0, error: e.message });
      await sleep(800 * (attempt + 1));
    }
  }
  if (out) {
    fs.writeFileSync(path.join(OUT, `p${PAD(p)}.raw.json`), JSON.stringify(out, null, 1));
    fs.writeFileSync(path.join(OUT, `p${PAD(p)}.model-text.txt`), out.content);
    console.log(`p${p} OK http=${out.http} chars=${out.content.length} tokens=${out.usage && out.usage.total_tokens} ms=${out.elapsedMs}`);
  } else {
    console.log(`p${p} FAIL attempts=${JSON.stringify(attempts)}`);
  }
  summary.pages.push({ page: p, ok, attempts, usage: out && out.usage, elapsedMs: out && out.elapsedMs });
}
fs.writeFileSync(path.join(OUT, 'ocr-run-summary.json'), JSON.stringify(summary, null, 1));
console.log('summary:', summary.pages.map(x => `p${x.page}:${x.ok ? 'OK' : 'FAIL'}`).join(' '));
