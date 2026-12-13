import { spawn } from 'child_process';
import fs from 'fs';

/* 恢复重建测试：在独立 Chrome 配置里，用备份 JSON + 页面图重建教材。
 * 不接触正式配置 p-full-import。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9521);
const PROFILE = 'E:/Git/english-vocab-lab/p-restore-test';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const BK = 'E:/Git/english-vocab-lab/backup/2026-11-26';
const OUT = 'E:/Git/english-vocab-lab/backup/restore-build-2026-11-26.json';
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
  for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!window.STATE}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }

  /* 载入备份 JSON（页面内 fetch file://） */
  const head = await ev(`(async()=>{const d=await (await fetch('file:///${BK}/data.json')).json();
    window.__BK=d;
    return {pages:d.pages.length,entries:d.entries.length,book:d.book.title};})()`);
  console.log('loaded backup', JSON.stringify(head));

  /* 建书 + 逐页写回（图像按页读取） */
  const res = await ev(`(async()=>{
    const d=window.__BK;
    const b=await TB.createBook({title:d.book.title+'（恢复验证）',publisher:d.book.publisher||'',level:d.book.level||''});
    let imgOk=0,imgFail=[];
    for(const p of d.pages){
      const rec={...p, id:b.id+':p'+p.pageNo, bookId:b.id};
      await TB.savePage(rec);
      try{
        const r=await fetch('file:///${BK}/pages/p'+String(p.pageNo).padStart(3,'0')+'.jpg');
        const blob=await r.blob();
        const dataUrl=await new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>res(fr.result);fr.onerror=rej;fr.readAsDataURL(blob);});
        await TB.pageImage(rec.id,dataUrl); imgOk++;
      }catch(e){ imgFail.push(p.pageNo); }
    }
    const es=d.entries.map(e=>({...e, bookId:b.id}));
    await TB.saveEntries(es);
    b.pageCount=d.pages.length; await TB.saveBook(b);
    await TB.recount(b);
    const ps=await TB.pages(b.id,true); const got=await TB.entries(b.id,true);
    /* 抽查 3 页原始 OCR 与备份一致 */
    const sample=[6,209,384].map(n=>{const a=d.pages.find(x=>x.pageNo===n);const c=ps.find(x=>x.pageNo===n);
      return {n,rawEqual:!!a&&!!c&&a.ocrRaw===c.ocrRaw,rawLen:c?(c.ocrRaw||'').length:0};});
    const imgLen=[]; for(const n of [6,209,384]){const c=ps.find(x=>x.pageNo===n); const u=c?await TB.pageImage(c.id):''; imgLen.push({n,bytes:u.length});}
    return {bookId:b.id,pages:ps.length,entries:got.length,images:imgOk,imageFails:imgFail,sample,imgLen,
      confirmed:got.filter(e=>e.confirmed).length,repairs:got.filter(e=>e.originalFields&&e.originalFields.definition).length};
  })()`, 900000);

  console.log(JSON.stringify(res, null, 1));
  fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), profile: PROFILE, result: res }, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(res.pages === 430 && res.entries === 4156 && res.imageFails.length === 0 ? 0 : 1);
})().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
