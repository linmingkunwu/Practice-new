import { spawn } from 'child_process';

/* 诊断：单页 Gemini 调用的每次请求状态、耗时、请求体大小。
 * 不改产品代码，只在页面里包一层 fetch。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9504, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const KEY_FILE = 'C:/Users/琳珉琨琸/Desktop/重要/google dictation.txt'.replace('琳珉琨琸', '琳珉琨珸');
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const PAGE = Number(process.env.PAGE || 4);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const c = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });

(async () => {
  for (let i = 0; i < 90; i++) { try { const r = await fetch('http://127.0.0.1:' + PORT + '/json/version'); if (r.ok) break; } catch (e) { } await sleep(250); }
  const t = await (await fetch('http://127.0.0.1:' + PORT + '/json/list')).json();
  const pg = t.find(x => x.type === 'page');
  const ws = new WebSocket(pg.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0, pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
  const send = (me, pa = {}) => new Promise((r, j) => { const i = ++id; pend.set(i, { resolve: r, reject: j }); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };

  await send('Runtime.enable');
  await send('Page.navigate', { url: APP });
  await sleep(3600);

  const out = await ev(`(async()=>{
    const kt=await (await fetch('file:///'+encodeURI(${JSON.stringify(KEY_FILE)}))).text();
    const m=kt.match(/[A-Za-z0-9._-]{30,}/); if(!m) return {error:'no key'};
    KeyStore.set('gemini', m[0]);
    saveSettings({geminiModel:${JSON.stringify(MODEL)},allowCloudUpload:true,localOnly:false});
    const logs=[];
    const real=window.fetch;
    window.fetch=async function(url,opt){
      const u=String(url&&url.url||url); const t0=Date.now();
      try{
        const r=await real.apply(this,arguments);
        const len=opt&&opt.body?String(opt.body).length:0;
        logs.push({u:u.slice(0,90),status:r.status,ms:Date.now()-t0,reqChars:len});
        return r;
      }catch(e){ logs.push({u:u.slice(0,90),status:0,ms:Date.now()-t0,err:e.message}); throw e; }
    };
    const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
    const ps=await TB.pages(b.id,true);
    const page=ps.find(p=>p.pageNo===${PAGE})||ps.find(p=>p.ocrStatus==='pending');
    const img=await TB.pageImage(page.id);
    let res=null,err='';
    try{ res=await tbRecognizePage(b,page,'gemini',{}); }catch(e){ err=e.message; }
    window.fetch=real;
    return {page:page.pageNo, imgChars:img.length, pageW:page.width, pageH:page.height,
      err, type:res&&res.pageType, entries:res&&res.parsed&&res.parsed.entries.length,
      attempts:res&&res.attempts, ms:res&&res.elapsedMs, tokens:res&&res.usage&&res.usage.totalTokenCount, logs};
  })()`);
  console.log(JSON.stringify(out, null, 1));
  try { await send('Browser.close'); } catch (e) { } c.kill(); process.exit(0);
})();
