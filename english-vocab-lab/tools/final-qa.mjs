import { spawn } from 'child_process';
import fs from 'fs';

/* 终检：页状态、词条完整性、可疑页、重复词、p26 修正情况。只读。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9513);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/test-shots/full-import/final-qa.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });

(async () => {
  let ready = false;
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { ready = true; break; } } catch (e) { } await sleep(300); }
  if (!ready) throw new Error('CDP not ready');
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || list.find(x => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };

  await send('Runtime.enable');
  await send('Page.navigate', { url: APP });
  await sleep(4000);
  for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }

  const qa = await ev(`(async()=>{
    const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
    const ps=await TB.pages(b.id,true); const es=await TB.entries(b.id,true);
    const byStatus={}; ps.forEach(p=>{byStatus[p.ocrStatus]=(byStatus[p.ocrStatus]||0)+1});
    const byType={}; ps.forEach(p=>{const k=p.pageType||'(空)';byType[k]=(byType[k]||0)+1});
    const vocab=ps.filter(p=>p.pageType==='vocabulary_lesson');
    const zero=vocab.filter(p=>!p.entriesCount).map(p=>p.pageNo);
    const low=vocab.filter(p=>p.entriesCount>0&&p.entriesCount<3).map(p=>({n:p.pageNo,c:p.entriesCount}));
    const noMean=es.filter(e=>!String(e.meaning||'').trim());
    const noIpa=es.filter(e=>!String(e.phonetic||'').trim());
    const noPos=es.filter(e=>!String(e.pos||'').trim());
    const p26=es.filter(e=>e.pageNo===26);
    const dupInPage={}; const seen=new Set();
    es.forEach(e=>{const k=e.pageNo+'|'+String(e.word||'').toLowerCase(); if(seen.has(k)) dupInPage[e.pageNo]=(dupInPage[e.pageNo]||0)+1; seen.add(k);});
    return {pages:ps.length, entries:es.length, byStatus, byType,
      vocabPages:vocab.length, zeroVocabPages:zero, lowVocabPages:low,
      missing:{meaning:noMean.length, phonetic:noIpa.length, pos:noPos.length},
      confirmed:es.filter(e=>e.confirmed).length,
      duplicatesInSamePage:Object.entries(dupInPage).slice(0,10),
      p26:p26.slice(0,4).map(e=>({w:e.word,m:e.meaning,i:e.phonetic,o:e.pos,method:e.ocrMethod}))};
  })()`);

  console.log(JSON.stringify(qa, null, 1));
  fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), qa }, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(0);
})().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
