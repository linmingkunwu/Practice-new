import { spawn } from 'child_process';
import fs from 'fs';

/* 超密页拆栏识别：把整页按左右两栏切开，分别调用硅基流动，再合并去重。
 * 适用于单页 60+ 词条、整页一次生成会超时/截断的页面。
 * 只在正式数据上写回「合并后的结果」，并保留两半的原始返回。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9512);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const PAGES = (process.env.PAGES || '379,380,381,382').split(',').map(Number).filter(Boolean);
const MODEL = process.env.SF_MODEL || 'Qwen/Qwen3-VL-32B-Instruct';
const OUT = 'test-shots/full-import/split-result.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });

(async () => {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { ready = true; break; } } catch (e) { }
    await sleep(300);
  }
  if (!ready) { console.error('CDP not ready'); chrome.kill(); process.exit(1); }
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || list.find(x => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map(); const errors = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: APP });
  await sleep(4000);
  for (let i = 0; i < 60; i++) {
    const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);
    if (ok) break;
    await sleep(500);
  }

  const setup = await ev(`(async()=>{
    saveSettings({ocrProvider:'siliconflow',siliconflowProxyUrl:'http://127.0.0.1:8790',siliconflowModel:${JSON.stringify(MODEL)},
      allowCloudUpload:true,localOnly:false,siliconflowTimeoutMs:600000,siliconflowRetries:1,siliconflowMaxSide:1600,siliconflowMaxTokens:16384});
    const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
    return {book:b.id, title:b.title};
  })()`);
  console.log('book', setup.title);

  const results = [];
  for (const n of PAGES) {
    const t0 = Date.now();
    let out = null, err = '';
    try {
      out = await ev(`(async()=>{
        const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(setup.book)});
        const ps=await TB.pages(b.id,true); const p=ps.find(x=>x.pageNo===${n});
        if(!p) throw new Error('page not found');
        const img=await TB.pageImage(p.id);
        /* 左右栏各切 53%，中间 6% 重叠，避免切掉书脊附近单词 */
        const cut=async(sx,sw)=>{
          const im=new Image(); im.src=img; await im.decode();
          const c=document.createElement('canvas'); c.width=Math.round(im.width*sw); c.height=im.height;
          c.getContext('2d').drawImage(im, Math.round(im.width*sx), 0, Math.round(im.width*sw), im.height, 0, 0, c.width, c.height);
          const url=c.toDataURL('image/jpeg',0.85);
          const scaled=await IMG.downscale(url,1600);
          c.width=0;c.height=0;
          return scaled;
        };
        const left=await cut(0,0.53), right=await cut(0.47,0.53);
        const parts=[];
        let usage={prompt_tokens:0,completion_tokens:0,total_tokens:0}, ms=0, attempts=0;
        for(const [i,url] of [left,right].entries()){
          const r=await tbSiliconFlowPage(p, b, url, {});
          parts.push(r);
          ms+=r.elapsedMs||0; attempts+=r.attempts||0;
          const u=r.usage||{};
          usage.prompt_tokens+=u.prompt_tokens||0; usage.completion_tokens+=u.completion_tokens||0; usage.total_tokens+=u.total_tokens||0;
        }
        const nw=s=>String(s||'').toLowerCase().replace(/[^a-z]/g,'');
        const score=e=>(e.meaning?2:0)+(e.phonetic?2:0)+(e.pos?1:0)+String(e.definition||'').length/500;
        const map=new Map();
        for(const r of parts) for(const e of (r.parsed.entries||[])){
          const k=nw(e.word); if(!k) continue;
          if(!map.has(k)||score(e)>score(map.get(k))) map.set(k,e);
        }
        const merged=[...map.values()].map((e,i)=>({...e,order:i+1}));
        await tbSavePageEntries(b,p,merged,'siliconflow-split',0.8);
        p.pageType='vocabulary_lesson'; p.ocrStatus='done'; p.ocrMethod='siliconflow-split';
        p.entriesCount=merged.length; p.error=''; p.updatedAt=Date.now();
        p.ocrRaw=parts.map(r=>r.raw).join('\\n---HALF---\\n').slice(0,200000);
        p.siliconflowMeta={engine:'siliconflow',model:${JSON.stringify(MODEL)},usage,attempts,elapsedMs:ms,pageType:'vocabulary_lesson',split:'left/right',parts:parts.length};
        p.continuationFragments=[];
        await TB.savePage(p); await tbRenumberEntries(b); await TB.recount(b);
        return {n,pageType:p.pageType,count:merged.length,halfCounts:parts.map(r=>r.parsed.entries.length),usage,ms,attempts};
      })()`);
    } catch (e) { err = e.message || String(e); }
    const rec = out || { n, error: err };
    rec.wallMs = Date.now() - t0;
    console.log(JSON.stringify(rec));
    results.push(rec);
    if (!out) {
      const p = await ev(`(async()=>{const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(setup.book)});const ps=await TB.pages(b.id,true);const p=ps.find(x=>x.pageNo===${n});if(p){p.ocrStatus='failed';p.error=${JSON.stringify('拆栏失败：')}+${JSON.stringify(err)};p.updatedAt=Date.now();await TB.savePage(p);}return true;})()`).catch(() => false);
    }
  }

  fs.mkdirSync('E:/Git/english-vocab-lab/test-shots/full-import', { recursive: true });
  fs.writeFileSync('E:/Git/english-vocab-lab/' + OUT, JSON.stringify({ at: new Date().toISOString(), model: MODEL, results, errors: errors.slice(0, 5) }, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(results.every(r => !r.error) ? 0 : 1);
})().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
