import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9643, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-review-calibrate2.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function CALIB2() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const ps = await TB.pages(B.id, true);
  const pmap = new Map(ps.map(p => [p.pageNo, p]));
  const norm = s => String(s || '').toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
  const idxOf = p => { const raw = String(p.ocrRawFull || p.ocrText || p.text || ''); const lower = norm(raw); return { lower, tokenSet: new Set(lower.replace(/[^a-z'\-]+/g, ' ').split(/\s+/).filter(Boolean)), letters: lower.replace(/[^a-z]/g, ''), rawLen: raw.length }; };
  const tokensOfWord = w => { const raw = norm(w); const out = new Set([raw]); const m = raw.match(/^([a-z'\- ]*)\(([a-z'\- ]+)\)([a-z'\- ]*)$/); if (m) { out.add((m[1] + m[2] + m[3]).trim()); out.add((m[1] + m[3]).trim()); } if (raw.includes('/')) { const [a, b] = raw.split('/'); out.add(a); out.add(b.startsWith('-') ? a + b.slice(1) : b); } out.add(raw.replace(/-/g, ' ')); out.add(raw.replace(/-/g, '')); return [...out].filter(Boolean); };
  const miss = [];
  for (const e of es) {
    const p = pmap.get(e.pageNo); const ix = p ? idxOf(p) : null;
    if (!ix || !ix.rawLen) { miss.push({ w: e.word, p: e.pageNo, why: 'no_text', textLen: 0, pageType: p && p.pageType }); continue; }
    const vs = tokensOfWord(e.word);
    if (vs.some(v => ix.tokenSet.has(v) || (v.length >= 3 && ix.lower.includes(v)) || (v.replace(/[^a-z]/g, '').length >= 4 && ix.letters.includes(v.replace(/[^a-z]/g, ''))))) continue;
    miss.push({ w: e.word, p: e.pageNo, why: 'not_in_text', textLen: ix.rawLen, pageType: p && p.pageType });
  }
  const byPage = {};
  for (const m of miss) { byPage[m.p] = (byPage[m.p] || 0) + 1; }
  const pagesWithMost = Object.entries(byPage).sort((a, b) => b[1] - a[1]).slice(0, 25);
  const pageInfo = {};
  for (const [pn, n] of pagesWithMost) {
    const p = pmap.get(+pn); const t = String(p.ocrRawFull || p.ocrText || p.text || '');
    pageInfo[pn] = { missing: n, pageType: p && p.pageType, ocrStatus: p && p.ocrStatus, textLen: t.length, head: t.slice(0, 300), words: es.filter(e => e.pageNo === +pn).map(e => e.word).slice(0, 60) };
  }
  const p404 = es.filter(e => e.pageNo === 404).map(e => ({ w: e.word, pos: e.pos, m: String(e.meaning || '').slice(0, 40), order: e.order, col: e.column, bbox: e.bbox }));
  const p401 = String((pmap.get(401) || {}).text || '').slice(0, 800);
  return { missCount: miss.length, missSample: miss.slice(0, 40), byPage: pagesWithMost, pageInfo, p404, p401text: p401 };
}

(async () => {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg = l.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || l.find(x => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
    const send = (me, pa = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
    const ev = async (x, t = 300000) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4500);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }
    const out = await ev(`(${CALIB2.toString()})()`, 300000);
    fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ missCount: out.missCount, byPage: out.byPage, p404: out.p404, p401: out.p401text.slice(0, 200), page401info: out.pageInfo['401'] }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
