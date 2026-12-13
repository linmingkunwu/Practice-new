import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9645, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const arg = (k, d = '') => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.split('=').slice(1).join('=') : d; };
const MODE = arg('mode', 'dry');
const UNDO = arg('undo', '');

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
    const ev = async (x, t = 600000) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4500);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }
    const bookId = await ev(`STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0].id`);

    if (UNDO) {
      const out = await ev(`p1AssistedReviewUndo(${JSON.stringify(UNDO)})`);
      console.log('UNDO', JSON.stringify(out));
      process.exit(0);
    }

    const dry = MODE !== 'apply';
    const out = await ev(`p1AssistedReview(STATE.textbooks.find(b=>b.id===${JSON.stringify(bookId)}),{dryRun:${dry}})`, 600000);
    const stamp = new Date().toISOString().slice(0, 10);
    if (dry) {
      fs.writeFileSync(`${DIR}/p1-assisted-review-dry-${stamp}.json`, JSON.stringify(out, null, 1));
      const rows = out.rows || [];
      const csv = ['word,pageNo,ok,tier,reasons,warnings'].concat(rows.map(r => [r.word, r.pageNo, r.ok ? 'pass' : 'hold', r.tier, r.reasons.join('|'), r.warnings.join('|')].map(x => `"${String(x).replace(/"/g, '""')}"`).join(','))).join('\n');
      fs.writeFileSync(`${DIR}/p1-assisted-review-dry-${stamp}.csv`, csv);
      console.log(JSON.stringify({ batchId: out.batchId, total: out.total, pass: out.pass, hold: out.hold, skipped: out.skipped, byReason: out.byReason, byCodeSamples: out.byCodeSamples }, null, 1));
    } else {
      console.log(JSON.stringify(out, null, 1));
    }
    process.exit(0);
  } finally { chrome.kill(); }
})();
