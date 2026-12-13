import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9642, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-review-calibrate.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function CALIB() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const ps = await TB.pages(B.id, true);
  const pmap = new Map(ps.map(p => [p.pageNo, p]));
  const norm = s => String(s || '').toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
  const idx = new Map();
  for (const p of ps) {
    const raw = String(p.ocrRawFull || p.ocrText || p.text || '');
    const lower = norm(raw);
    const tokens = lower.replace(/[^a-z'\-]+/g, ' ').split(/\s+/).filter(Boolean);
    idx.set(p.pageNo, { lower, tokenSet: new Set(tokens), letters: lower.replace(/[^a-z]/g, ''), rawLen: raw.length });
  }
  const lev = (a, b) => {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (Math.abs(m - n) > 2) return 9;
    const dp = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      let prev = dp[0]; dp[0] = i;
      for (let j = 1; j <= n; j++) { const t = dp[j]; dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
    }
    return dp[n];
  };
  const variants = w => {
    const raw = norm(w); const out = new Set([raw]);
    const m = raw.match(/^([a-z'\- ]*)\(([a-z'\- ]+)\)([a-z'\- ]*)$/);
    if (m) { out.add((m[1] + m[2] + m[3]).trim()); out.add((m[1] + m[3]).trim()); }
    if (raw.includes('/')) { const [a, b] = raw.split('/'); out.add(a); if (b.startsWith('-')) out.add(a + b.slice(1)); else out.add(b); }
    out.add(raw.replace(/-/g, ' ')); out.add(raw.replace(/-/g, ''));
    return [...out].filter(Boolean);
  };
  const match = (e) => {
    const ix = idx.get(e.pageNo);
    if (!ix || !ix.rawLen) return 'no_page_text';
    const vs = variants(e.word);
    for (const v of vs) if (ix.tokenSet.has(v)) return 'exact_token';
    for (const v of vs) if (v.length >= 3 && ix.lower.includes(v)) return 'exact_sub';
    for (const v of vs) { const L = v.replace(/[^a-z]/g, ''); if (L.length >= 4 && ix.letters.includes(L)) return 'letters_sub'; }
    for (const v of vs) {
      const L = v.replace(/[^a-z]/g, ''); if (L.length < 4) continue;
      const tol = L.length <= 7 ? 1 : 2;
      for (const t of ix.tokenSet) { if (Math.abs(t.length - L.length) > tol) continue; if (lev(t.replace(/[^a-z]/g, ''), L) <= tol) return 'fuzzy'; }
    }
    return 'missing';
  };
  const tier = {}, tierSample = {};
  const posDist = {}, phonFlags = { cjk: 0, noVowel: 0, slashMissing: 0, digits: 0, upper: 0, other: [] };
  const engResidue = [];
  const dup = [];
  const byPageWord = new Map();
  for (const e of es) {
    const t = match(e); tier[t] = (tier[t] || 0) + 1;
    if (!tierSample[t]) tierSample[t] = [];
    if (tierSample[t].length < 12) tierSample[t].push({ w: e.word, p: e.pageNo });
    const p = String(e.pos || '').trim();
    posDist[p || '(empty)'] = (posDist[p || '(empty)'] || 0) + 1;
    const ph = String(e.phonetic || '').trim();
    if (ph) {
      if (/[\u4e00-\u9fa5]/.test(ph)) phonFlags.cjk++;
      const body = ph.replace(/^[\/\[]+/, '').replace(/[\/\]]+$/, '');
      if (!/[aeiouɑɒæɛəɜɪʊʌɔɐɞɘɵœø]/i.test(body)) phonFlags.noVowel++;
      if (!/^[\/\[].*[\/\]]$/.test(ph)) phonFlags.slashMissing++;
      if (/\d/.test(body)) phonFlags.digits++;
      if (/[A-Z]{2,}/.test(body)) phonFlags.upper++;
    }
    const mean = String(e.meaning || '');
    if (/[A-Za-z]{2,}[\s,;.]+[A-Za-z]{2,}[\s,;.]+[A-Za-z]{2,}/.test(mean)) engResidue.push({ w: e.word, p: e.pageNo, m: mean.slice(0, 100) });
    const k = e.pageNo + '|' + norm(e.word);
    byPageWord.set(k, (byPageWord.get(k) || 0) + 1);
  }
  for (const [k, n] of byPageWord) if (n > 1) dup.push({ k, n });
  const posTop = Object.entries(posDist).sort((a, b) => b[1] - a[1]);
  const phonSamples = es.filter(e => { const b = String(e.phonetic || '').replace(/^[\/\[]+/, '').replace(/[\/\]]+$/, ''); return String(e.phonetic || '') && (!/^[\/\[].*[\/\]]$/.test(String(e.phonetic).trim()) || !/[aeiouɑɒæɛəɜɪʊʌɔɐɞɘɵœø]/i.test(b)); }).slice(0, 30).map(e => ({ w: e.word, p: e.pageNo, ph: e.phonetic }));
  return { total: es.length, tier, tierSample, posTop: posTop.slice(0, 40), posKinds: posTop.length, phonFlags, phonSamples, engResidueCount: engResidue.length, engResidue: engResidue.slice(0, 40), dupCount: dup.length, dup: dup.slice(0, 30) };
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
    const out = await ev(`(${CALIB.toString()})()`, 300000);
    fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ ...out, tierSample: undefined, posTop: out.posTop.slice(0, 20), engResidue: out.engResidue.slice(0, 10), dup: out.dup.slice(0, 10) }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
