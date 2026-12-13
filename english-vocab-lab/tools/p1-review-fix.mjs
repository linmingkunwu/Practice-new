import { spawn } from 'child_process';
import fs from 'fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9647, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DIR = 'E:/Git/english-vocab-lab/p1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MODE = (process.argv.find(x => x.startsWith('--mode=')) || '--mode=dry').split('=')[1];

/* 音标里的 OCR 数字：3:=ɜː, 3=ɜ, d3=dʒ（原书/OCR 的写法，逐条对照原页确认） */
const PHON = {
  '39|burglar': '/bɜːgle/',
  '95|curse': '/kɜːs/',
  '95|worthy': "/wɜːθɪ/",
  '95|worthwhile': "/wɜːθ'wai/",
  '100|excerpt': '/eksɜːpt/',
  '109|swerve': '/swɜːv/',
  '218|survey': '/sɜːvei/',
  '219|agenda': "/e'dʒenda/",
  '302|merge': '/mɜːdʒ/',
  '372|skirmish': '/skɜːmif/',
  '372|dodge': '/dodʒ/'
};
/* 释义里的整句英文：按原页的英文定义/中文义项重写为纯中文，英文留在 definition 字段 */
const MEAN = {
  '15|sue': 'vi. ①控告，起诉 ②请求，要求 vt. 控告，起诉',
  '110|slim': '①苗条的【同 slender】②薄的 ③（机会、希望等）微小的，少的',
  '353|phase': '①阶段；方面 ②（月亮、行星等的）相位'
};

async function FIX(payload) {
  const { phon, mean, apply } = payload;
  const B = STATE.textbooks.filter(x => (x.title || '').includes('整本导入'))[0] || STATE.textbooks[0];
  const es = await TB.entries(B.id, true);
  const key = e => e.pageNo + '|' + String(e.word || '').trim().toLowerCase();
  const rows = [], changed = [];
  const now = Date.now();

  const POS_TOK = 'vt|vi|v|n|adj|adv|ad|a|prep|pron|conj|int|num|art|aux|pl|abbr|phr';
  const splitPhoneticPos = (ph, pos) => {
    /* 用扫描器按出现顺序取「音标段」与「词性」，避免把 n./a. 里的斜杠当成音标分隔 */
    const re = new RegExp(`(?<!\\.)\\/([^\\/]+)\\/|\\b(${POS_TOK})\\.`, 'g');
    const events = []; let m;
    while ((m = re.exec(ph))) {
      if (m[1] !== undefined) events.push({ type: 'ipa', value: '/' + m[1] + '/' });
      else events.push({ type: 'pos', value: m[2] + '.' });
    }
    if (!events.some(x => x.type === 'ipa') || !events.some(x => x.type === 'pos')) return null;
    /* 残差只能是空白，否则说明有解析不了的内容 */
    let residual = ph;
    for (const x of events) residual = residual.replace(x.value, ' ');
    residual = residual.replace(/[\s\/.,]+/g, '');
    if (residual) return null;
    const merged = [];
    for (const ev of events) {
      if (ev.type === 'ipa') {
        const last = merged[merged.length - 1];
        if (last && last.phonetic === ev.value) continue;
        merged.push({ phonetic: ev.value, pos: [] });
      } else {
        const cur = merged[merged.length - 1];
        if (!cur) return null;
        if (!cur.pos.includes(ev.value)) cur.pos.push(ev.value);
      }
    }
    const allPos = [];
    for (const v of merged) for (const p of v.pos) if (!allPos.includes(p)) allPos.push(p);
    for (const p of String(pos || '').split('/').map(x => x.trim()).filter(Boolean)) if (!allPos.includes(p)) allPos.push(p);
    return { phonetic: merged.map(v => v.phonetic).join('; '), pos: allPos.join(' / '), variants: merged };
  };

  for (const e of es) {
    const k = key(e);
    if (phon[k] && String(e.phonetic || '').trim() !== phon[k]) {
      rows.push({ word: e.word, pageNo: e.pageNo, field: 'phonetic', before: e.phonetic, after: phon[k], reason: 'OCR 把 ɜ/ə 识别成 3/9、dʒ 识别成 d3', evidence: `原页 P${e.pageNo} 印刷音标` });
      if (apply) { e.phonetic = phon[k]; changed.push(e); }
      continue;
    }
    if (mean[k] && String(e.meaning || '').trim() !== mean[k]) {
      rows.push({ word: e.word, pageNo: e.pageNo, field: 'meaning', before: e.meaning, after: mean[k], reason: '释义混入整句英文/英文小句', evidence: `原页 P${e.pageNo} 英文定义与中文义项` });
      if (apply) { e.meaning = mean[k]; changed.push(e); }
      continue;
    }
    const ph = String(e.phonetic || '').trim();
    const hasPos = ph && /(?:^|[\s\/])(vt|vi|v|n|adj|adv|ad|a|prep|pron|conj|int|num|art|aux|pl|abbr|phr)\.(?=[\s\/]|$)/.test(ph);
    if (hasPos) {
      const r = splitPhoneticPos(ph, e.pos);
      if (!r) { rows.push({ word: e.word, pageNo: e.pageNo, field: 'phonetic+pos', before: `phonetic=${ph}`, after: '(未自动拆分)', reason: '音标混入词性但无法安全解析', evidence: `原页 P${e.pageNo}` }); }
      if (r && r.phonetic !== ph) {
        rows.push({ word: e.word, pageNo: e.pageNo, field: 'phonetic+pos', before: `phonetic=${ph} | pos=${e.pos || ''}`, after: `phonetic=${r.phonetic} | pos=${r.pos}`, reason: '音标字段混入词性，按原书“音标/词性”分段拆开', evidence: `原页 P${e.pageNo} 一词多音多词性` });
        if (apply) {
          e.phonetic = r.phonetic; e.pos = r.pos; e.phoneticByPos = r.variants.map(v => ({ pos: v.pos.join(' '), phonetic: v.phonetic }));
          changed.push(e);
        }
      }
    }
  }
  if (apply && changed.length) {
    for (let i = 0; i < changed.length; i += 200) await TB.saveEntries(changed.slice(i, i + 200));
    await DB.put('meta', { id: 'prfix:' + Date.now().toString(36), at: now, by: 'assistant', note: '核对前修复：音标 OCR 数字、音标混词性、释义英文残留', rows });
  }
  return { apply: !!apply, rows: rows.length, changed: apply ? changed.length : 0, detail: rows };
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
    const apply = MODE === 'apply';
    const out = await ev(`(${FIX.toString()})(${JSON.stringify({ phon: PHON, mean: MEAN, apply })})`, 600000);
    const stamp = '2026-12-05';
    fs.writeFileSync(`${DIR}/p1-review-fix-${apply ? 'apply' : 'dry'}-${stamp}.json`, JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ apply: out.apply, rows: out.rows, changed: out.changed, sample: out.detail.slice(0, 40) }, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
