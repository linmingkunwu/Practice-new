import { spawn } from 'child_process';
import fs from 'fs';

/* 认知词表音标专项校对 第一步：只重读音标，不改数据。
 * 输出逐条对比：same / minor(记音体系) / diff(实质差异) / missing。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9539);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-cog-ipa-diff.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function IPA_AUDIT(PAGES) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const PROMPT = `这是《HY新版专四词汇8000》书后认知词表页。只提取本页每个词条的**音标**，不要释义、不要词性。
输出 JSON：{"items":[{"word":"","phonetic":""}]}
规则：
1. 按页面顺序，覆盖本页所有词条。
2. phonetic 必须照抄页面上斜杠内的字符，包含重音符、长音符、括号；不要标准化、不要改写、不要补全。
3. 页面没有音标的词，phonetic 填空字符串。
4. 只输出 JSON，不要代码块。`;

  const pages = await TB.pages(B.id, true);
  const entries = await TB.entries(B.id, true);
  const norm = s => String(s || '').replace(/[\/\[\]\sˈˌ'.]/g, '').replace(/ː/g, ':').toLowerCase();
  const minorKey = s => norm(s).replace(/r/g, '').replace(/:/g, '').replace(/əu/g, 'o').replace(/au/g, 'a').replace(/ɒ/g, 'o').replace(/ɔ/g, 'o');

  const out = [];
  for (const n of PAGES) {
    const p = pages.find(x => x.pageNo === n);
    const list = entries.filter(e => e.pageNo === n).sort((a, b) => (a.order || 0) - (b.order || 0));
    const img = await TB.pageImage(p.id);
    const scaled = await IMG.downscale(img, 1800);
    let pageItems = null, err = '';
    for (let attempt = 1; attempt <= 3 && !pageItems; attempt++) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 600000);
        const r = await fetch('http://127.0.0.1:8790/v1/chat/completions', {
          method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'Qwen/Qwen3-VL-30B-A3B-Instruct', temperature: 0, max_tokens: 12000,
            messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, { type: 'image_url', image_url: { url: scaled } }] }] })
        });
        clearTimeout(timer);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        const raw = String(j.choices?.[0]?.message?.content || '');
        let t = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
        const a = t.indexOf('{'), b2 = t.lastIndexOf('}');
        if (a >= 0) t = t.slice(a, b2 + 1);
        pageItems = (JSON.parse(t).items || []);
      } catch (e) { err = e.message; if (attempt < 3) await new Promise(res => setTimeout(res, 15000)); }
    }
    if (!pageItems) { out.push({ n, error: err, total: list.length }); continue; }
    const map = new Map(pageItems.map(x => [String(x.word || '').toLowerCase().replace(/\s+/g, ''), String(x.phonetic || '').trim()]));
    const rows = list.map(e => {
      const key = String(e.word || '').toLowerCase().replace(/\s+/g, '');
      const book = map.get(key) ?? null;
      let status = 'missing-page';
      if (book != null) {
        if (!book) status = 'missing-book';
        else if (norm(book) === norm(e.phonetic)) status = 'same';
        else if (minorKey(book) === minorKey(e.phonetic)) status = 'minor';
        else status = 'diff';
      }
      return { order: e.order, word: e.word, db: e.phonetic, page: book, status };
    });
    out.push({ n, total: list.length, matched: rows.filter(r => r.page != null).length, rows });
    console.log('page', n, 'items', pageItems.length, 'matched', rows.filter(r => r.page != null).length);
  }
  return out;
}

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg = l.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || l.find(x => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
    const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr, timeout = 1800000) => {
      const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4000);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }
    const out = await ev(`(${IPA_AUDIT.toString()})([401,404,407,408])`, 1800000);
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), pages: out }, null, 1));
    const flat = out.flatMap(p => p.rows || []);
    const stat = flat.reduce((m, r) => (m[r.status] = (m[r.status] || 0) + 1, m), {});
    console.log(JSON.stringify({ stat, total: flat.length, perPage: out.map(p => ({ n: p.n, total: p.total, matched: p.matched })) }, null, 1));
    try { await send('Browser.close'); } catch (e) { }
    process.exit(0);
  } finally { chrome.kill(); }
})();
