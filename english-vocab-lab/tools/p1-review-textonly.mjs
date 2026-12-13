import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9648, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-review-textonly.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function TXT() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const ps = await TB.pages(B.id, true);
  const norm = s => String(s || '').toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
  const isJson = t => /^\s*\{\s*"pageNumber"/.test(t) || (/"entries"\s*:/.test(t) && /"word"\s*:/.test(t));
  const pmap = new Map();
  for (const p of ps) {
    const text = String(p.ocrText || p.text || '');
    const structured = isJson(text);
    const raw = structured ? String(p.ocrRawFull || '') : [p.ocrText, p.text].filter(Boolean).join('\n');
    const lower = norm(raw);
    pmap.set(p.pageNo, {
      structured, len: raw.length, lower,
      tokens: new Set(lower.replace(/[^a-z'\-]+/g, ' ').split(/\s+/).filter(Boolean)),
      letters: lower.replace(/[^a-z]/g, '')
    });
  }
  const variants = w => { const raw = norm(w); const out = new Set([raw]); const m = raw.match(/^([a-z'\- ]*)\(([a-z'\- ]+)\)([a-z'\- ]*)$/); if (m) { out.add((m[1] + m[2] + m[3]).trim()); out.add((m[1] + m[3]).trim()); } out.add(raw.replace(/-/g, ' ')); out.add(raw.replace(/-/g, '')); return [...out].filter(Boolean); };
  const tier = {}; const jsPages = new Set(); const samples = { missing: [], weak: [] };
  const exHit = { total: 0, hit: 0, miss: 0 }; const exMissSample = [];
  for (const e of es) {
    const ix = pmap.get(e.pageNo);
    if (!ix) { tier.no_page = (tier.no_page || 0) + 1; continue; }
    if (ix.structured) jsPages.add(e.pageNo);
    let t;
    if (!ix.len) t = 'no_text';
    else {
      const vs = variants(e.word);
      if (vs.some(v => ix.tokens.has(v))) t = 'exact_token';
      else if (vs.some(v => v.length >= 3 && ix.lower.includes(v))) t = 'exact_sub';
      else if (vs.some(v => v.replace(/[^a-z]/g, '').length >= 4 && ix.letters.includes(v.replace(/[^a-z]/g, '')))) t = 'letters_sub';
      else t = 'missing';
    }
    tier[t] = (tier[t] || 0) + 1;
    if (t === 'missing' || t === 'no_text' || t === 'letters_sub') {
      (samples[t] = samples[t] || []).length < 15 && samples[t].push({ w: e.word, p: e.pageNo, structured: ix.structured });
    }
    const ex = String(e.example || '').split(/[.\n]/)[0].trim();
    if (ex.length > 12 && !ix.structured && ix.len) {
      exHit.total++;
      const words = norm(ex).replace(/[^a-z'\- ]/g, ' ').split(/\s+/).filter(w => w.length > 2).slice(0, 5);
      if (words.length >= 3) {
        const joined = words.join(' ');
        if (ix.lower.includes(joined)) exHit.hit++;
        else {
          const loose = words.filter(w => ix.tokens.has(w)).length;
          if (loose >= Math.ceil(words.length * 0.8)) exHit.hit++;
          else { exHit.miss++; exMissSample.length < 15 && exMissSample.push({ w: e.word, p: e.pageNo, ex: ex.slice(0, 70) }); }
        }
      }
    }
  }
  return { total: es.length, tier, structuredPages: jsPages.size, pageCount: ps.length, samples, exHit, exMissSample };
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
    const ev = async (x, t = 600000) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4500);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }
    const out = await ev(`(${TXT.toString()})()`, 600000);
    fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
    console.log(JSON.stringify(out, null, 1).slice(0, 6000));
    process.exit(0);
  } finally { chrome.kill(); }
})();
