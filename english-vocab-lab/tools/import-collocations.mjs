import { spawn } from 'child_process';
import fs from 'fs';

/* 把人工筛过的 267 条搭配写入 phrases，标 source='ai_supplement'，并接入词组/介词练习。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9562);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const CSV = 'E:/Git/english-vocab-lab/p1/collocation-curated.csv';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-collocation-import-2026-12-05.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function readCsv(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter(Boolean);
  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { cells.push(cur); cur = ''; } else cur += c;
    }
    cells.push(cur);
    rows.push({ word: cells[0], pos: cells[1], prep: cells[2], phrase: cells[3], example: cells[4], confidence: cells[5] });
  }
  return rows;
}

async function IMPORT(rows) {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const words = STATE.words || [];
  const before = STATE.phrases.length;
  const batchId = 'col-' + Date.now().toString(36);
  const log = { id: 'collocimport:' + batchId, batchId, at: Date.now(), ids: [], skipped: [], undone: false };
  const seen = new Set((STATE.phrases || []).map(p => String(p.phrase || '').toLowerCase().trim()));
  let added = 0, skippedCognitive = 0, skippedMissing = 0, skippedDup = 0;

  for (const r of rows) {
    const w = words.find(x => String(x.word || '').toLowerCase() === r.word.toLowerCase());
    if (!w) { skippedMissing++; continue; }
    if (w.vocabularyLayer === 'cognitive') { skippedCognitive++; continue; }
    const phrase = String(r.phrase || '').trim();
    const key = phrase.toLowerCase();
    if (seen.has(key)) { skippedDup++; continue; }
    const id = 'col-' + (w.id || 'w') + '-' + r.prep + '-' + added;
    const obj = {
      id, phrase, zh: w.meaning || '', word: w.word,
      structure: '教材例句搭配：' + phrase,
      prep: r.prep === 'to' ? 'to（介词或不定式）' : r.prep,
      scene: '教材例句',
      example: r.example || '', exampleZh: '',
      errors: '来源：教材例句（AI 提取 + 人工筛选）',
      cloze: '',
      category: '教材例句搭配',
      source: 'ai_supplement', reviewed: 'assistant_manual',
      entryId: w.sourceEntryId || '', bookId: B.id, confidence: r.confidence || ''
    };
    await DB.put('phrases', obj);
    STATE.phrases.push(obj);
    seen.add(key); log.ids.push(id); added++;
  }
  await DB.put('meta', log);
  return { batchId, added, before, after: STATE.phrases.length, skippedCognitive, skippedMissing, skippedDup, sample: STATE.phrases.slice(-3).map(p => ({ phrase: p.phrase, zh: p.zh, source: p.source })) };
}

(async () => {
  const rows = readCsv(CSV);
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
    const ev = async (expr, timeout = 600000) => {
      const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4000);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }
    const out = await ev(`(${IMPORT.toString()})(${JSON.stringify(rows)})`, 600000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
