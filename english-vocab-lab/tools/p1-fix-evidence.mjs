import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9646, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TARGETS = JSON.parse(fs.readFileSync('E:/Git/english-vocab-lab/p1/review-targets.json', 'utf8'));

async function EVID(TARGETS) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const ps = await TB.pages(B.id, true);
  const out = [];
  for (const t of TARGETS) {
    const e = es.find(x => x.pageNo === t.p && String(x.word || '').toLowerCase() === String(t.w).toLowerCase());
    const p = ps.find(x => x.pageNo === t.p);
    const raw = [p && p.text, p && p.ocrText, p && p.ocrRaw].filter(Boolean).join('\n');
    let win = '';
    const low = raw.toLowerCase(); const key = String(t.w).toLowerCase();
    let at = low.indexOf(key);
    if (at < 0 && key.includes(' ')) at = low.indexOf(key.split(' ')[0]);
    if (at >= 0) win = raw.slice(Math.max(0, at - 120), at + 400);
    out.push({ w: t.w, p: t.p, entry: e ? { phonetic: e.phonetic, pos: e.pos, meaning: e.meaning, definition: e.definition, example: e.example } : null, win });
  }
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
    const ev = async (x, t = 300000) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4500);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }
    const out = await ev(`(${EVID.toString()})(${JSON.stringify(TARGETS)})`, 300000);
    fs.writeFileSync('E:/Git/english-vocab-lab/p1/p1-fix-evidence.json', JSON.stringify(out, null, 1));
    for (const x of out) { console.log('=== ' + x.w + ' P' + x.p + ' ==='); console.log(JSON.stringify(x.entry)); console.log('--- page window ---'); console.log(x.win.replace(/\n/g, ' | ')); }
    process.exit(0);
  } finally { chrome.kill(); }
})();
