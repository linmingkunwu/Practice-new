import { spawn } from 'child_process';
import fs from 'fs';

/* 复核后恢复：10 条认知词表音标修正条目。
 * 先写 reviewStatus=verified + 四核心字段 complete，再走 tbConfirmEntry（准入+确认+日志）。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9547);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const CSV = 'E:/Git/english-vocab-lab/p1/cog-review-queue.csv';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-cog-reconfirm-2026-11-26.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function readQueue() {
  const text = fs.readFileSync(CSV, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter(Boolean);
  return lines.slice(1).map(line => {
    const cells = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { cells.push(cur); cur = ''; } else cur += c;
    }
    cells.push(cur);
    return { page: +cells[0], order: +cells[1], word: cells[2] };
  });
}

async function RECONFIRM(items) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const out = [];
  for (const it of items) {
    const all = await TB.entries(B.id, true);
    const e = all.find(x => x.pageNo === it.page && x.order === it.order && x.word.toLowerCase() === it.word.toLowerCase());
    if (!e) { out.push({ ...it, status: 'not-found' }); continue; }
    if (e.confirmed) { out.push({ ...it, status: 'already' }); continue; }
    const now = Date.now();
    e.reviewStatus = 'verified';
    e.userVerified = true;
    e.verifiedAt = now;
    e.verifiedBy = 'user';
    e.review = { ...(e.review || {}), verifiedAt: now, verifiedBy: 'user', lastAction: 'verify', lastActionAt: now, reverifyRequired: false };
    e.contentCompleteness = { ...(e.contentCompleteness || {}) };
    [['word', 'complete'], ['phonetic', e.phonetic ? 'complete' : 'incomplete'],
     ['pos', e.pos ? 'complete' : 'incomplete'], ['meaning', e.meaning ? 'complete' : 'incomplete']].forEach(([f, st]) => {
      e.contentCompleteness[f] = { state: st, by: 'user', at: now, evidence: '音标复核后确认' };
    });
    e.updatedAt = now;
    await DB.put('bookentries', e);

    try {
      const r = await tbConfirmEntry(B, e, { note: '音标复核后恢复入库（用户已复核）' });
      out.push({ ...it, status: 'confirmed', actionId: r.log.actionId });
    } catch (err) {
      out.push({ ...it, status: 'blocked', error: err.message, reasons: err.reasons || [] });
    }
  }
  const after = await TB.entries(B.id, true);
  const cog = after.filter(x => x.vocabularyLayer === 'cognitive');
  return {
    results: out,
    after: {
      cogEntries: cog.length,
      cogConfirmed: cog.filter(x => x.confirmed).length,
      studyDefault: (await TB.studyEntries(B.id)).length,
      studyCog: (await TB.studyEntries(B.id, { includeCognitive: true })).length,
      words: (STATE.words || []).length
    }
  };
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
    const ev = async (expr, timeout = 300000) => {
      const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4000);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }
    const items = readQueue();
    const out = await ev(`(${RECONFIRM.toString()})(${JSON.stringify(items)})`, 600000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
    const ok = out.results.every(r => r.status === 'confirmed' || r.status === 'already') && out.after.cogConfirmed === out.after.cogEntries;
    process.exit(ok ? 0 : 1);
  } finally { chrome.kill(); }
})();
