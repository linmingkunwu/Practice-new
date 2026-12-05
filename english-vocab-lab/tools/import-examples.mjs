import { spawn } from 'child_process';
import fs from 'fs';

/* 把教材词条的 example（英文+中文译文连写）拆成 {en, zh} 挂到词库 words.examples。
 * - 只新增，不改 entry.example / originalFields
 * - 英文含中文、过短、异常符号的句子过滤
 * - 全局按英文句子去重；每词最多保留 5 条
 * - 写批次日志，可按 before 快照回滚
 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9560);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-example-import-2026-12-05.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function IMPORT() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const es = await TB.entries(B.id, true);
  const EN = /([A-Z][A-Za-z0-9'’\-,;:()\s]*?[.?!])(?=\s|$)/g;
  const ZH = /([\u4e00-\u9fa5][^A-Za-z]*?[。！？])/g;
  const normEn = s => String(s || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

  const byWord = new Map();
  const seen = new Set();
  let scanned = 0, sentences = 0, withZh = 0, dup = 0, rejected = 0;
  const rejectedSamples = [];

  for (const e of es) {
    const raw = String(e.example || '').trim();
    if (!raw) continue;
    scanned++;
    const s = raw.replace(/\s+/g, ' ');
    EN.lastIndex = 0; ZH.lastIndex = 0;
    const ens = [...s.matchAll(EN)].map(m => m[1].trim());
    const zhs = [...s.matchAll(ZH)].map(m => m[1].trim());
    ens.forEach((en, i) => {
      const zh = zhs[i] || '';
      const bad = /[\u4e00-\u9fa5。！？；：]/.test(en) || /[①-⑳]/.test(en) || /[=→]/.test(en);
      const words = (en.match(/[A-Za-z][A-Za-z'’-]*/g) || []).length;
      if (bad || words < 3 || en.length < 15 || en.length > 260) {
        rejected++;
        if (rejectedSamples.length < 8) rejectedSamples.push({ w: e.word, en: en.slice(0, 80), bad, words });
        return;
      }
      const key = normEn(en);
      if (!key || seen.has(key)) { dup++; return; }
      seen.add(key);
      sentences++; if (zh) withZh++;
      const arr = byWord.get(e.masterWordId) || [];
      arr.push({ en, zh });
      byWord.set(e.masterWordId, arr);
    });
  }

  const batchId = 'ex-' + Date.now().toString(36);
  const log = { id: 'examplesimport:' + batchId, batchId, at: Date.now(), bookId: B.id, words: [], added: 0, undone: false };
  let updatedWords = 0, addedTotal = 0;
  const samples = [];

  for (const [wordId, items] of byWord) {
    const w = (STATE.words || []).find(x => x.id === wordId);
    if (!w) continue;
    const before = JSON.parse(JSON.stringify(w.examples || []));
    const have = new Set((w.examples || []).map(x => normEn(x.en)));
    let added = 0;
    for (const it of items) {
      if (have.has(normEn(it.en))) continue;
      if ((w.examples || []).length >= 5) break;
      w.examples = w.examples || [];
      w.examples.push({ en: it.en, zh: it.zh || '', source: 'textbook' });
      have.add(normEn(it.en));
      added++;
    }
    if (added) {
      w.exampleSource = 'textbook';
      await DB.put('words', w);
      updatedWords++; addedTotal += added;
      log.words.push({ wordId, word: w.word, before, added });
      if (samples.length < 3) samples.push({ word: w.word, examples: w.examples.slice(-added) });
    }
  }
  await DB.put('meta', log);

  const allWords = STATE.words || [];
  return {
    batchId, scanned, sentences, withZh, dup, rejected, rejectedSamples,
    updatedWords, addedTotal,
    wordsWithExamples: allWords.filter(w => (w.examples || []).length).length,
    textbookWordsWithExamples: allWords.filter(w => w.origin === 'textbook' && (w.examples || []).length).length,
    samples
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
    const ev = async (expr, timeout = 600000) => {
      const r = await Promise.race([send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4000);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }
    const out = await ev(`(${IMPORT.toString()})()`, 900000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
