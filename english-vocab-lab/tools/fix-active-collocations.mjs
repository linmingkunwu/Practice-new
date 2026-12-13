import { spawn } from 'child_process';
import fs from 'fs';

/* 主动搭配补全：仅对及物动词，按原句宾语判断加 sb./sth./oneself。
 * 不及物、名词、形容词保持原样。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9567);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-active-collocations-2026-12-05.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function FIX() {
  const PERSON = new Set('him her them us me you himself herself themselves ourselves yourself myself sb somebody someone people person student students kid kids child children crowd boarders patient patients worker workers refugee refugees candidate candidates applicant applicants consumer consumers user users customer customers reader readers passenger passengers driver drivers man woman men women boy girl aunt parents neighbors neighbours'.split(/\s+/));
  const SKIP_OBJ = /^(to|of|for|from|with|about|at|in|on|into|against|upon|by|as|that|whether)\b/i;
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入')).sort((a, c) => (c.createdAt || 0) - (a.createdAt || 0))[0];
  const es = await TB.entries(B.id, true);
  const posMap = new Map(es.map(e => [String(e.word || '').toLowerCase(), String(e.pos || '')]));
  const rows = (STATE.phrases || []).filter(p => p.source === 'ai_supplement' && !/^be\s+/i.test(p.phrase));
  const changes = [], skipped = [];
  for (const p of rows) {
    const pos = String(p.pos || posMap.get(String(p.word || '').toLowerCase()) || '');
    if (!/v/i.test(pos)) { skipped.push({ w: p.word, why: '非动词' }); continue; }
    if (/^vi\.?$/i.test(pos.trim())) { skipped.push({ w: p.word, why: '不及物' }); continue; }
    const w = String(p.word || '').toLowerCase();
    const stem = w.slice(0, Math.max(4, w.length - 2));
    const re = new RegExp('\\b' + stem + '[a-z]*\\b\\s+([a-z\' -]{0,35}?)\\s+\\b' + p.prep + '\\b', 'i');
    const m = String(p.example || '').match(re);
    if (!m) { skipped.push({ w: p.word, why: '原句无可识别宾语' }); continue; }
    let obj = m[1].trim().replace(/\s+/g, ' ');
    if (!obj || SKIP_OBJ.test(obj) || /\b(?:to|of|for|from|with)\b/i.test(obj)) { skipped.push({ w: p.word, why: '宾语为空/含介词' }); continue; }
    obj = obj.split(/\s+/).slice(0, 3).join(' ');
    if (/\w+ly$/i.test(obj)) { skipped.push({ w: p.word, why: '宾语是副词' }); continue; }
    let ph = 'sth.';
    const toks = obj.toLowerCase().split(/[^a-z]+/).filter(Boolean);
    if (toks.some(t => ['oneself','yourself','himself','herself','themselves','ourselves','myself'].includes(t))) ph = 'oneself';
    else if (toks.some(t => PERSON.has(t))) ph = 'sb.';
    const old = p.phrase;
    p.phrase = p.word + ' ' + ph + ' ' + p.prep;
    p.structure = '主动搭配：' + p.word + ' + ' + ph + ' + ' + p.prep;
    p.activeObject = obj;
    p.updatedAt = Date.now();
    await DB.put('phrases', p);
    changes.push({ word: p.word, prep: p.prep, obj, ph, from: old, to: p.phrase, example: (p.example || '').slice(0, 80) });
  }
  return { checked: rows.length, changed: changes.length, skipped: skipped.length, changes };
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
    const out = await ev(`(${FIX.toString()})()`, 300000);
    console.log(JSON.stringify(out, null, 1));
    fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
