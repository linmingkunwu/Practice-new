import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9641, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-review-probe.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function PROBE() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const ps = await TB.pages(B.id, true);
  const dist = (arr, f) => arr.reduce((m, x) => { const k = String(f(x)); m[k] = (m[k] || 0) + 1; return m; }, {});
  const out = {
    book: { id: B.id, title: B.title, pages: ps.length, entries: es.length },
    bookFields: Object.keys(B),
    pageFields: ps[0] ? Object.keys(ps[0]) : [],
    pageSample: ps[0] ? JSON.parse(JSON.stringify(ps[0], (k, v) => k === 'text' || k === 'ocrText' ? String(v || '').slice(0, 600) : v)) : null,
    entryFields: es[0] ? Object.keys(es[0]) : [],
    confirmedBy: dist(es, e => e.confirmedBy || '(none)'),
    reviewStatus: dist(es, e => e.reviewStatus || '(none)'),
    schemaVersion: dist(es, e => e.schemaVersion || '(none)'),
    hasCC: es.filter(e => e.contentCompleteness).length,
    hasFS: es.filter(e => e.fieldSources).length,
    hasIssues: es.filter(e => (e.issues || []).length).length,
    empty: {
      word: es.filter(e => !String(e.word || '').trim()).length,
      phonetic: es.filter(e => !String(e.phonetic || '').trim()).length,
      pos: es.filter(e => !String(e.pos || '').trim()).length,
      meaning: es.filter(e => !String(e.meaning || '').trim()).length,
      example: es.filter(e => !String(e.example || '').trim()).length,
      pageNo: es.filter(e => !(+e.pageNo > 0)).length
    },
    samples: es.slice(0, 3).map(e => JSON.parse(JSON.stringify(e))),
    withPageText: ps.filter(p => String(p.ocrText || p.text || '').trim()).length
  };
  return out;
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
    const ev = async (x, t = 120000) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4500);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }
    const out = await ev(`(${PROBE.toString()})()`, 300000);
    fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ ...out, samples: out.samples.map(s => ({ word: s.word, fields: Object.keys(s) })) }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
