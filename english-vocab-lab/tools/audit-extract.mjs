import { spawn } from 'child_process';
import fs from 'fs';

/* 只读抽取：把 430 页与全部词条原样导出，供后续审计脚本计算。
 * 不修改任何数据。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9518);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/audit/audit-raw.json';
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

  const data = await ev(`(async()=>{
    const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
    const ps=await TB.pages(b.id,true);
    const es=await TB.entries(b.id,true);
    return {
      book:{id:b.id,title:b.title,pageCount:b.pageCount,createdAt:b.createdAt,updatedAt:b.updatedAt,files:(b.files||[]).map(f=>({id:f.id,name:f.name,size:f.size,from:f.from,addedAt:f.addedAt})),textLayerStatus:b.textLayerStatus||''},
      pages:ps.map(p=>({n:p.pageNo,printed:p.printedPage||'',type:p.pageType||'',method:p.ocrMethod||'',status:p.ocrStatus||'',
        count:p.entriesCount||0,rawLen:(p.ocrRaw||'').length,thumbLen:(p.thumb||'').length,hasText:!!p.hasText,
        srcFile:p.sourceFileId||'',srcPage:p.sourcePageNo||null,createdAt:p.createdAt||0,updatedAt:p.updatedAt||0,error:p.error||'',
        w:p.width||0,h:p.height||0,
        sf:p.siliconflowMeta?{model:p.siliconflowMeta.model,ms:p.siliconflowMeta.elapsedMs,tok:p.siliconflowMeta.usage&&p.siliconflowMeta.usage.total_tokens,attempts:p.siliconflowMeta.attempts,split:p.siliconflowMeta.split||''}:null,
        gm:p.geminiMeta?{model:p.geminiMeta.model,ms:p.geminiMeta.elapsedMs,tok:p.geminiMeta.usage&&(p.geminiMeta.usage.totalTokenCount||p.geminiMeta.usage.total_tokens),attempts:p.geminiMeta.attempts}:null,
        cont:Array.isArray(p.continuationFragments)?p.continuationFragments.length:0})),
      entries:es.map(e=>({id:e.id,page:e.pageNo,order:e.order||0,word:e.word||'',phonetic:e.phonetic||'',pos:e.pos||'',meaning:e.meaning||'',definition:e.definition||'',
        example:e.example||'',provenance:e.provenance||'',confirmed:!!e.confirmed,reviewAction:e.reviewAction||'',confidence:e.confidence,
        updatedAt:e.updatedAt||0,originalFields:e.originalFields||null,sourceText:(e.sourceText||'').slice(0,200)}))
    };
  })()`);

  fs.mkdirSync('E:/Git/english-vocab-lab/audit', { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(data));
  console.log(JSON.stringify({ ok: true, book: data.book.title, pages: data.pages.length, entries: data.entries.length, files: data.book.files.length, bytes: fs.statSync(OUT).size }));
  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(0);
})().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
