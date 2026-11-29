import { spawn } from 'child_process';
import fs from 'fs';

/* 修复字段跑偏：meaning 为空、definition 是中文释义时，搬回 meaning。
 * 保留原始值到 originalFields，便于追溯。只处理满足条件的条目。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9516);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const DRY = process.env.DRY === '1';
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
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };

  await send('Runtime.enable');
  await send('Page.navigate', { url: APP });
  await sleep(4000);
  for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }

  const res = await ev(`(async()=>{
    const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
    const es=await TB.entries(b.id,true);
    const cjk=/[\\u4e00-\\u9fa5]/;
    const todo=es.filter(e=>!String(e.meaning||'').trim() && cjk.test(String(e.definition||'')));
    const changed=[];
    if(${DRY}){
      return {dry:true,candidates:todo.length,sample:todo.slice(0,5).map(e=>({n:e.pageNo,w:e.word,d:e.definition}))};
    }
    for(const e of todo){
      e.originalFields = e.originalFields || {};
      if(!('meaning' in e.originalFields)) e.originalFields.meaning = e.meaning || '';
      if(!('definition' in e.originalFields)) e.originalFields.definition = e.definition || '';
      e.meaning = String(e.definition).trim();
      e.definition = '';
      e.updatedAt = Date.now();
      changed.push({n:e.pageNo,w:e.word,m:e.meaning});
    }
    if(changed.length){ await TB.saveEntries(todo); await TB.recount(b); }
    const after=es.filter(e=>!String(e.meaning||'').trim()).length;
    const byPage={}; changed.forEach(c=>{byPage[c.n]=(byPage[c.n]||0)+1});
    return {changed:changed.length, remainingMissing:after, byPage, sample:changed.slice(0,5)};
  })()`);

  console.log(JSON.stringify(res, null, 1));
  fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/full-import/repair-meaning.json', JSON.stringify({ at: new Date().toISOString(), dry: DRY, res }, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(0);
})().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
