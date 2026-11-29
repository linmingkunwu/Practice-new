import fs from 'fs';
import { spawn } from 'child_process';

/* 从正在跑批的浏览器导出中间结果（只读，不改数据）。
 * 输出：interim-entries.csv（词条） + interim-summary.json（统计）
 */

const PORT = Number(process.env.CDP_PORT || 9501);
const OUTDIR = 'E:/Git/english-vocab-lab/test-shots/full-import';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const csvCell = v => {
  const s = String(v == null ? '' : v).replace(/\r?\n/g, ' ');
  return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

let chrome = null;
async function ensureBrowser() {
  try { await fetch(`http://127.0.0.1:${PORT}/json/version`); return; } catch (e) { }
  chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${PORT}`,
    '--user-data-dir=E:/Git/english-vocab-lab/p-full-import', '--no-first-run', '--no-default-browser-check',
    '--disable-gpu', '--allow-file-access-from-files', 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'], { stdio: 'ignore' });
  for (let i = 0; i < 90; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) return; } catch (e) { } await sleep(300); }
  throw new Error('CDP not ready');
}

(async () => {
  await ensureBrowser();
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || list.find(x => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };

  /* 应用初始化是异步的：STATE.textbooks 还没加载完就查，会拿到 undefined */
  for (let i = 0; i < 60; i++) {
    const ok = await ev(`(()=>{try{return !!(window.STATE && STATE.textbooks && STATE.textbooks.length)}catch(e){return false}})()`);
    if (ok) break;
    await sleep(500);
  }

  const data = await ev(`(async()=>{
    const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
    const ps=await TB.pages(b.id,true);
    const es=await TB.entries(b.id,true);
    const by={}; ps.forEach(p=>{by[p.ocrStatus]=(by[p.ocrStatus]||0)+1});
    const done=ps.filter(p=>p.ocrStatus==='done');
    const per=done.map(p=>({n:p.pageNo,t:p.pageType||'',c:p.entriesCount||0}));
    const zero=per.filter(x=>x.t==='vocabulary_lesson'&&x.c===0).map(x=>x.n);
    const low=per.filter(x=>x.t==='vocabulary_lesson'&&x.c>0&&x.c<3).map(x=>({n:x.n,c:x.c}));
    const failed=ps.filter(p=>p.ocrStatus==='failed').map(p=>({n:p.pageNo,e:(p.error||'').slice(0,120)}));
    const models={}; done.forEach(p=>{const m=(p.siliconflowMeta&&p.siliconflowMeta.model)||(p.ocrMethod==='gemini'?'gemini':p.ocrMethod||'?');models[m]=(models[m]||0)+1});
    const budget=(()=>{try{return OcrBudget.status();}catch(e){return null}})();
    return {book:b.title,pages:ps.length,byStatus:by,entries:es.length,models,budget,zero,low,failed,
      rows:es.map(e=>({p:e.pageNo,w:e.word,ipa:e.phonetic||'',pos:e.pos||'',m:e.meaning||'',d:(e.definition||'').slice(0,300),c:e.confirmed?1:0,st:e.reviewAction||'',model:(e.siliconflowMeta&&e.siliconflowMeta.model)||''}))};
  })()`);

  fs.mkdirSync(OUTDIR, { recursive: true });
  const header = ['page', 'word', 'phonetic', 'pos', 'meaning', 'definition', 'confirmed', 'reviewAction', 'model'];
  const lines = [header.join(',')];
  data.rows.forEach(r => lines.push([r.p, r.w, r.ipa, r.pos, r.m, r.d, r.c, r.st, r.model].map(csvCell).join(',')));
  fs.writeFileSync(OUTDIR + '/interim-entries.csv', '\ufeff' + lines.join('\n'), 'utf8');

  const summary = {
    at: new Date().toISOString(),
    note: '中间结果：OCR 尚未全部完成，所有词条 confirmed=false，未经人工确认。',
    book: data.book, pages: data.pages, byStatus: data.byStatus, entries: data.entries,
    models: data.models, budget: data.budget,
    vocabularyPagesWithZeroEntries: data.zero,
    vocabularyPagesWithLessThan3: data.low,
    failed: data.failed
  };
  fs.writeFileSync(OUTDIR + '/interim-summary.json', JSON.stringify(summary, null, 1), 'utf8');
  console.log(JSON.stringify(summary, null, 1));
  try { ws.close(); } catch (e) { }
  if (chrome) { try { chrome.kill(); } catch (e) { } }
  process.exit(0);
})();
