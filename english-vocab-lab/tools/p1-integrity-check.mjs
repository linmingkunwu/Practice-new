import { spawn } from 'child_process';
import fs from 'fs';

/* P1 全量兼容对照：p-restore-test 的测试书 vs P0 备份 data.json。
 * 只读，验证旧字段、原始 OCR、confirmed、originalFields 均未被改动。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9523);
const PROFILE = 'E:/Git/english-vocab-lab/p-restore-test';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/backup/p1-integrity-2026-11-26.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });

(async () => {
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || list.find(x => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });

  const ev = async (expr, timeout = 180000) => {
    const r = await Promise.race([
      send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))
    ]);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Page.navigate', { url: APP });
  await sleep(4000);
  for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }

  const res = await ev(`(async()=>{
    const bk=await (await fetch('file:///E:/Git/english-vocab-lab/backup/2026-11-26/data.json')).json();
    const b=STATE.textbooks.filter(x=>(x.title||'').includes('恢复验证')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
    const ps=await TB.pages(b.id,true); const es=await TB.entries(b.id,true);
    const eById=new Map(es.map(e=>[e.id,e]));
    const pByNo=new Map(ps.map(p=>[p.pageNo,p]));
    const fields=['word','phonetic','pos','meaning','definition','example'];
    const diffs={};
    let compared=0;
    for(const be of bk.entries){
      const e=eById.get(be.id); if(!e) continue; compared++;
      for(const f of fields){
        const a=String(be[f]==null?'':be[f]), c=String(e[f]==null?'':e[f]);
        if(a!==c){ if(!diffs[f])diffs[f]=[]; if(diffs[f].length<5) diffs[f].push({page:be.pageNo,word:be.word,backup:a,target:c}); }
      }
    }
    let rawMismatch=[],rawNonEmpty=0;
    for(const bp of bk.pages){const p=pByNo.get(bp.pageNo); if(!p)continue;
      if(String(p.ocrRaw||'').trim()) rawNonEmpty++;
      if((p.ocrRaw||'')!==(bp.ocrRaw||'')) rawMismatch.push(bp.pageNo);
    }
    return {pages:ps.length,entries:es.length,compared,
      fieldDiffs:diffs, rawNonEmpty, rawMismatch,
      confirmed:es.filter(e=>e.confirmed).length,
      repairs:es.filter(e=>e.originalFields&&e.originalFields.definition).length,
      phoneticSample:es.filter(e=>['accomplish','slash','yawn'].includes(e.word)).map(e=>({w:e.word,p:e.phonetic}))};
  })()`, 300000);

  console.log(JSON.stringify(res, null, 1));
  fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), profile: PROFILE, result: res }, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(0);
})().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
