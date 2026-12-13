import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9644, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/p1/p1-review-calibrate3.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function CALIB3() {
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const ps = await TB.pages(B.id, true);
  const pmap = new Map(ps.map(p => [p.pageNo, p]));
  const norm = s => String(s || '').toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
  const idxOf = p => {
    const raw = [p.ocrRawFull, p.ocrRaw, p.ocrText, p.text].filter(Boolean).join('\n');
    const lower = norm(raw);
    return { lower, tokenSet: new Set(lower.replace(/[^a-z'\-]+/g, ' ').split(/\s+/).filter(Boolean)), letters: lower.replace(/[^a-z]/g, ''), rawLen: raw.length };
  };
  const variants = w => { const raw = norm(w); const out = new Set([raw]); const m = raw.match(/^([a-z'\- ]*)\(([a-z'\- ]+)\)([a-z'\- ]*)$/); if (m) { out.add((m[1] + m[2] + m[3]).trim()); out.add((m[1] + m[3]).trim()); } out.add(raw.replace(/-/g, ' ')); out.add(raw.replace(/-/g, '')); return [...out].filter(Boolean); };
  const tier = {}, missing = [];
  for (const e of es) {
    const p = pmap.get(e.pageNo); const ix = p ? idxOf(p) : null;
    let t = 'no_page_text';
    if (ix && ix.rawLen) {
      const vs = variants(e.word);
      if (vs.some(v => ix.tokenSet.has(v))) t = 'exact_token';
      else if (vs.some(v => v.length >= 3 && ix.lower.includes(v))) t = 'exact_sub';
      else if (vs.some(v => v.replace(/[^a-z]/g, '').length >= 4 && ix.letters.includes(v.replace(/[^a-z]/g, '')))) t = 'letters_sub';
      else t = 'missing';
    }
    tier[t] = (tier[t] || 0) + 1;
    if (t === 'missing') missing.push({ w: e.word, p: e.pageNo, pageType: p && p.pageType, textLen: ix && ix.rawLen });
  }
  const posRe = /(^|[\s\/])(n|v|vt|vi|a|ad|adj|adv|prep|pron|conj|int|num|art|aux|pl|abbr|phr)\.(\s|$|\/)/i;
  const phonPos = [], phonBad = [], phonEmptyNA = [];
  for (const e of es) {
    const ph = String(e.phonetic || '').trim();
    if (!ph) { if (e.contentCompleteness && e.contentCompleteness.phonetic && e.contentCompleteness.phonetic.state === 'not_applicable') phonEmptyNA.push(e.word); continue; }
    if (posRe.test(ph)) { phonPos.push({ w: e.word, p: e.pageNo, ph, pos: e.pos }); continue; }
    const body = ph.replace(/^[\/\[]+/, '').replace(/[\/\]]+$/, '');
    if (/3/.test(body) || /[A-Za-z]{2,}/.test(body) || !/[aeiouɑɒæɛəɜɪʊʌɔɐɞɘɵœø]/i.test(body)) phonBad.push({ w: e.word, p: e.pageNo, ph, pos: e.pos });
  }
  const engRes = es.filter(e => /[A-Za-z]{2,}[\s,;.()]+[A-Za-z]{2,}[\s,;.()]+[A-Za-z]{2,}/.test(String(e.meaning || ''))).map(e => ({ w: e.word, p: e.pageNo, m: e.meaning }));
  const key = e => e.pageNo + '|' + norm(e.word) + '|' + String(e.pos || '').trim();
  const m = new Map(); for (const e of es) { const k = key(e); (m.get(k) || m.set(k, []).get(k)).push(e); }
  const dupSame = [...m.entries()].filter(([, v]) => v.length > 1).map(([k, v]) => ({ k, n: v.length, ids: v.map(x => x.id), meanings: v.map(x => String(x.meaning || '').slice(0, 30)) }));
  const pageNoText = ps.filter(p => !String([p.ocrRawFull, p.ocrRaw, p.ocrText, p.text].filter(Boolean).join('')).trim()).map(p => p.pageNo);
  return { total: es.length, tier, missingSample: missing.slice(0, 30), missingCount: missing.length, phonPos, phonBad, phonEmptyNA, engRes, dupSame, pageNoText };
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
    const out = await ev(`(${CALIB3.toString()})()`, 300000);
    fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ total: out.total, tier: out.tier, missingCount: out.missingCount, missingSample: out.missingSample.slice(0, 12), phonPosCount: out.phonPos.length, phonPos: out.phonPos.slice(0, 40), phonBadCount: out.phonBad.length, phonBad: out.phonBad.slice(0, 30), phonEmptyNA: out.phonEmptyNA, engRes: out.engRes, dupSame: out.dupSame, pageNoText: out.pageNoText }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
