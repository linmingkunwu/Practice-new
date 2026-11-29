import { spawn } from 'child_process';
import fs from 'fs';

/* 质量对照：把整本书第 20 页的原图复制到临时书，用指定模型识别，
 * 再与该页人工参照（11 个词）逐项比对。不修改正式数据。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9508);
const PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const MODEL = process.env.SF_MODEL || 'Qwen/Qwen3-VL-8B-Instruct';
const PAGE = Number(process.env.PAGE || 20);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ref = JSON.parse(fs.readFileSync('E:/Git/english-vocab-lab/test-shots/sf-real/reference-pages.json', 'utf8'));
const expected = ref.pages[String(PAGE)].entries;

const nw = w => String(w || '').toLowerCase().replace(/[^a-z]/g, '');
const nipa = s => String(s || '').replace(/[\[\]\/ˈˌː'’\s]/g, '').toLowerCase();
const npos = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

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
  await sleep(3500);

  const out = await ev(`(async()=>{
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    saveSettings({ocrProvider:'siliconflow',siliconflowProxyUrl:'http://127.0.0.1:8790',siliconflowModel:${JSON.stringify(MODEL)},
      allowCloudUpload:true,localOnly:false,siliconflowTimeoutMs:300000,siliconflowRetries:1});
    const src=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
    const sps=await TB.pages(src.id,true); const sp=sps.find(p=>p.pageNo===${PAGE});
    const img=await TB.pageImage(sp.id);
    const tb=await TB.createBook({title:'对照-'+${JSON.stringify(MODEL)}+'-p${PAGE}'});
    const p={id:TB.newId('page'),bookId:tb.id,pageNo:1,printedPage:${PAGE},width:sp.width,height:sp.height,hasText:false,hasImage:true,
      ocrStatus:'pending',ocrMethod:'',ocrRaw:'',entriesCount:0,createdAt:Date.now(),updatedAt:Date.now()};
    await TB.savePage(p); await TB.pageImage(p.id,img);
    const t0=Date.now();
    const job=await tbStartJob(tb,[1],{provider:'siliconflow',batchSize:1,force:true});
    let j=null;
    for(let k=0;k<1200;k++){ j=await DB.get('bookjobs',job.id); if(j&&j.status!=='running') break; await sleep(1000); }
    const pages=await TB.pages(tb.id,true); const rp=pages.find(x=>x.pageNo===1);
    const es=(await TB.entries(tb.id,true)).filter(e=>e.pageNo===1).sort((a,b)=>(a.order||0)-(b.order||0));
    const res={ms:Date.now()-t0, job:{status:j.status,success:j.success,failed:j.failed,errors:(j.errors||[]).slice(-2)},
      page:{type:rp.pageType,count:rp.entriesCount,meta:rp.siliconflowMeta||null,error:rp.error||''},
      entries:es.map(e=>({word:e.word,ipa:e.phonetic,pos:e.pos,meaning:e.meaning,definition:e.definition}))};
    await TB.deleteBook(tb.id,{keepMaster:true});
    return res;
  })()`);

  const got = out.entries.map(e => nw(e.word));
  const exp = expected.map(e => nw(e.word));
  const matched = exp.filter(w => got.includes(w));
  const missing = exp.filter(w => !got.includes(w));
  const extra = got.filter(w => !exp.includes(w));

  let ipaOk = 0, posOk = 0, meaningOk = 0;
  const ipaErr = [], posErr = [], meanErr = [];
  expected.forEach(e => {
    const a = out.entries.find(x => nw(x.word) === nw(e.word));
    if (!a) return;
    if (nipa(a.ipa) === nipa(e.ipa)) ipaOk++; else ipaErr.push({ w: e.word, exp: e.ipa, got: a.ipa });
    if (npos(a.pos) === npos(e.pos)) posOk++; else posErr.push({ w: e.word, exp: e.pos, got: a.pos });
    const fa = String(a.meaning || '').replace(/\s/g, '');
    const fe = String(e.meaning || '').replace(/\s/g, '');
    const first = fe.split(/[；;，,、/]/)[0];
    if (first && fa.includes(first)) meaningOk++; else meanErr.push({ w: e.word, exp: e.meaning, got: a.meaning });
  });

  const summary = {
    model: MODEL, page: PAGE, ms: out.ms, job: out.job, pageInfo: out.page,
    expected: exp.length, got: got.length, matched: matched.length,
    missing, extra,
    ipaAccuracy: matched.length ? +(ipaOk / matched.length).toFixed(3) : 0,
    posAccuracy: matched.length ? +(posOk / matched.length).toFixed(3) : 0,
    meaningFirstSense: matched.length ? +(meaningOk / matched.length).toFixed(3) : 0,
    ipaErrors: ipaErr, posErrors: posErr, meaningErrors: meanErr,
    sample: out.entries.slice(0, 4)
  };
  console.log(JSON.stringify(summary, null, 1));
  fs.mkdirSync('E:/Git/english-vocab-lab/test-shots/full-import', { recursive: true });
  fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/full-import/quality-' + MODEL.split('/').pop() + '-p' + PAGE + '.json', JSON.stringify(summary, null, 1));
  try { await send('Browser.close'); } catch (e) { } c.kill(); process.exit(0);
})();
