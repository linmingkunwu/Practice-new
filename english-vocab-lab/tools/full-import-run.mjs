import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

/* 整本导入：430 页，分块写入 IndexedDB，每块都落状态文件，可断点续跑。
 * 用法：
 *   PHASE=import node tools/full-import-run.mjs
 *   PHASE=ocr    node tools/full-import-run.mjs
 *   PHASE=status node tools/full-import-run.mjs
 */

const ROOT = 'E:/Git/english-vocab-lab';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9501);
const PROFILE = process.env.PROFILE || 'E:/Git/english-vocab-lab/p-full-import';
const APP_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const PDF_URL = 'file:///D:/qqdownloads/' + encodeURIComponent('HY新版专四词汇8000.pdf');
const BOOK_TITLE = process.env.BOOK_TITLE || 'HY新版专四词汇8000（整本导入）';
const KEY_FILE = 'C:/Users/琳珉琨琸/Desktop/重要/google dictation.txt'.replace('琳珉琨琸', '琳珉琨珸');
const PHASE = process.env.PHASE || 'import';
const PROVIDER = process.env.PROVIDER || (PHASE === 'ocr-sf' ? 'siliconflow' : 'gemini');
const SF_PROXY = process.env.SF_PROXY || 'http://127.0.0.1:8790';
const SF_MODEL = process.env.SF_MODEL || 'Qwen/Qwen3-VL-32B-Instruct';
const SF_TIMEOUT = Number(process.env.SF_TIMEOUT || 300000);
const SF_MAX_SIDE = Number(process.env.SF_MAX_SIDE || 0);
const SF_MAX_TOKENS = Number(process.env.SF_MAX_TOKENS || 0);
const SF_COMPACT = process.env.SF_COMPACT === '1';
const EXCLUDE = (process.env.EXCLUDE || '').split(',').map(x => +x).filter(Boolean);
const CHUNK = Number(process.env.CHUNK || 40);
const OCR_CHUNK = Number(process.env.OCR_CHUNK || 30);
const MAX_PAGES = Number(process.env.MAX_PAGES || 0);
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const OUTDIR = path.join(ROOT, 'test-shots/full-import');
const STATUS = path.join(OUTDIR, 'status.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });
const writeStatus = (obj) => {
  let prev = {};
  try { prev = JSON.parse(fs.readFileSync(STATUS, 'utf8')); } catch (e) { }
  fs.writeFileSync(STATUS, JSON.stringify({ ...prev, ...obj, at: new Date().toISOString() }, null, 1));
};

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP_URL], { stdio: 'ignore' });

(async () => {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { ready = true; break; } } catch (e) { }
    await sleep(250);
  }
  if (!ready) { console.error('CDP not ready'); chrome.kill(); process.exit(1); }
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((x) => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map(); const errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id; pend.set(i, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: APP_URL });
  await sleep(3800);

  /* ---------- 打开书 + 缓存 PDF Blob ---------- */
  const ctx = await ev(`(async()=>{
    let b=STATE.textbooks.find(x=>x.title===${JSON.stringify(BOOK_TITLE)});
    if(!b) b=await TB.createBook({title:${JSON.stringify(BOOK_TITLE)},publisher:'华研外语',level:'专四'});
    if(!window.__FULL_PDF){
      const blob=await (await fetch(${JSON.stringify(PDF_URL)})).blob();
      const file=new File([blob], 'HY新版专四词汇8000.pdf', {type:'application/pdf'});
      window.__FULL_PDF={file, size:blob.size, rec:null};
    }
    return {bookId:b.id, size:window.__FULL_PDF.size, pages:(await TB.pages(b.id,true)).length};
  })()`);
  console.log('book', ctx.bookId, 'pdf bytes', ctx.size, 'existing pages', ctx.pages);
  writeStatus({ bookId: ctx.bookId, pdfBytes: ctx.size, phase: PHASE, startedPhaseAt: Date.now() });

  if (PHASE === 'status') {
    const st = await ev(`(async()=>{
      const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(ctx.bookId)});
      const ps=await TB.pages(b.id,true); const es=await TB.entries(b.id,true);
      const byStatus={}; ps.forEach(p=>{byStatus[p.ocrStatus]=(byStatus[p.ocrStatus]||0)+1});
      return {title:b.title,pages:ps.length,entries:es.length,byStatus,pageCount:b.pageCount,textLayerStatus:b.textLayerStatus||'',files:(b.files||[]).length};
    })()`);
    console.log(JSON.stringify(st, null, 1));
    writeStatus({ status: st });
    try { await send('Browser.close'); } catch (e) { }
    chrome.kill(); process.exit(0);
  }

  if (PHASE === 'import') {
    /* 文件记录只存一次，后续分块复用 */
    await ev(`(async()=>{
      const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(ctx.bookId)});
      if(!b.files || !b.files.length){
        const rec=await TB.saveFile(b.id, window.__FULL_PDF.file);
        b.files=[{id:rec.id,name:window.__FULL_PDF.file.name,size:window.__FULL_PDF.file.size,addedAt:rec.addedAt,from:1}];
        await TB.saveBook(b); window.__FULL_PDF.rec=rec;
      } else {
        window.__FULL_PDF.rec={id:b.files[0].id};
      }
      return true;
    })()`);

    const pdf = await ev(`(async()=>{const p=await tbOpenPdf(window.__FULL_PDF.file);return {numPages:p.numPages};})()`);
    const total = pdf.numPages;
    console.log('total pages', total);
    const existing = await ev(`(async()=>{const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(ctx.bookId)});return (await TB.pages(b.id,true)).length;})()`);
    const chunks = [];
    for (let from = existing + 1; from <= total; from += CHUNK) chunks.push([from, Math.min(total, from + CHUNK - 1)]);
    console.log('chunks', chunks.length, chunks[0], chunks[chunks.length - 1]);

    for (const [from, to] of chunks) {
      const t0 = Date.now();
      const r = await ev(`(async()=>{
        const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(ctx.bookId)});
        const res=await tbImportPdf(b, window.__FULL_PDF.file, {from:${from}, to:${to}, fileRecord:window.__FULL_PDF.rec});
        const ps=await TB.pages(b.id,true);
        return {imported:res&&res.imported, entries:(res&&res.entries)||0, pages:ps.length, ms:${Date.now()} };
      })()`);
      const line = { phase: 'import', from, to, pages: r.pages, entries: r.entries, ms: Date.now() - t0 };
      console.log('chunk', from, '-', to, 'pages', r.pages, 'entries', r.entries, (Date.now() - t0) + 'ms');
      writeStatus({ import: line, importDone: r.pages >= total });
    }
    const st = await ev(`(async()=>{const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(ctx.bookId)});const ps=await TB.pages(b.id,true);const by={};ps.forEach(p=>{by[p.ocrStatus]=(by[p.ocrStatus]||0)+1});return {pages:ps.length,byStatus:by,textLayerStatus:b.textLayerStatus||''};})()`);
    console.log('IMPORT DONE', JSON.stringify(st));
    writeStatus({ importResult: st });
    try { await send('Browser.close'); } catch (e) { }
    chrome.kill(); process.exit(0);
  }

  if (PHASE === 'repair') {
    /* 用修好的质量判定，按整本重算文字层；误判为可信的页一律退回 pending 等 OCR。 */
    const r = await ev(`(async()=>{
      const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(ctx.bookId)});
      const ps=await TB.pages(b.id,true);
      const flip=[];
      for(const p of ps){
        if(p.ocrStatus!=='text') continue;
        const q=tbTextQuality(p.text||'');
        p.textQuality={ok:q.ok,reason:q.reason,words:q.words,weirdRatio:+q.weirdRatio.toFixed(3),latinRatio:+q.latinRatio.toFixed(3),slashLead:+(q.slashLead||0),spacedRatio:+(q.spacedRatio||0),cjkCommonRatio:+(q.cjkCommonRatio||0)};
        if(!q.ok){ p.hasText=false; p.ocrStatus='pending'; p.ocrMethod=''; p.confidence=0; p.entriesCount=0; flip.push({n:p.pageNo,reason:q.reason,head:(p.text||'').slice(0,40)}); }
        await TB.savePage(p);
      }
      const by={}; ps.forEach(p=>{by[p.ocrStatus]=(by[p.ocrStatus]||0)+1});
      return {flipped:flip.length, byStatus:by, sample:flip.slice(0,6)};
    })()`);
    console.log('REPAIR', JSON.stringify(r, null, 1));
    writeStatus({ repair: r });
    try { await send('Browser.close'); } catch (e) { }
    chrome.kill(); process.exit(0);
  }

  if (PHASE === 'ocr' || PHASE === 'ocr-sf') {
    let effectiveModel = MODEL;
    if (PROVIDER === 'siliconflow') {
      /* 预检代理：不可达 / 没 Key 就立刻退出，避免把 388 页跑成一片失败 */
      let health = null;
      try { health = await (await fetch(SF_PROXY.replace(/\/+$/, '') + '/health')).json(); }
      catch (e) { console.error('代理不可达：' + SF_PROXY + '（先启动 tools/siliconflow-proxy.mjs）'); chrome.kill(); process.exit(1); }
      if (!health || (!health.hasKey && !health.mock)) { console.error('代理没有 Key：请用 SILICONFLOW_API_KEY 环境变量启动代理'); chrome.kill(); process.exit(1); }
      const cfg = await ev(`(async()=>{
        saveSettings({ocrProvider:'siliconflow',siliconflowProxyUrl:${JSON.stringify(SF_PROXY)},siliconflowModel:${JSON.stringify(SF_MODEL)},
          allowCloudUpload:true,localOnly:false,siliconflowTimeoutMs:${JSON.stringify(SF_TIMEOUT)},siliconflowRetries:1,
          ...(${JSON.stringify(SF_MAX_SIDE)} ? {siliconflowMaxSide:+${JSON.stringify(SF_MAX_SIDE)}} : {}),
          ...(${JSON.stringify(SF_MAX_TOKENS)} ? {siliconflowMaxTokens:+${JSON.stringify(SF_MAX_TOKENS)}} : {}),
          ...(${JSON.stringify(SF_COMPACT)} ? {siliconflowCompact:true} : {}),
          ...(${JSON.stringify(process.env.SF_BUDGET || '')} ? {siliconflowBudgetTokens:+${JSON.stringify(process.env.SF_BUDGET || '0')}} : {}),
          ...(${JSON.stringify(process.env.SF_PRICE_IN || '')} ? {siliconflowPriceIn:+${JSON.stringify(process.env.SF_PRICE_IN || '0')}} : {}),
          ...(${JSON.stringify(process.env.SF_PRICE_OUT || '')} ? {siliconflowPriceOut:+${JSON.stringify(process.env.SF_PRICE_OUT || '0')}} : {})});
        return {model:SETTINGS.siliconflowModel,proxy:SETTINGS.siliconflowProxyUrl};
      })()`);
      effectiveModel = cfg.model;
      console.log('SF health', JSON.stringify({ mock: !!health.mock, hasKey: !!health.hasKey, stats: health.stats || {} }));
      console.log('SF config', JSON.stringify(cfg));
      writeStatus({ sfProxy: SF_PROXY, sfModel: cfg.model, sfMock: !!health.mock });
    } else {
      const keyOk = await ev(`(async()=>{
        const kt=await (await fetch('file:///'+encodeURI(${JSON.stringify(KEY_FILE)}))).text();
        const m=kt.match(/[A-Za-z0-9._-]{30,}/); if(!m) return false;
        KeyStore.set('gemini', m[0]);
        saveSettings({geminiModel:${JSON.stringify(MODEL)},allowCloudUpload:true,localOnly:false,ocrProvider:'gemini'});
        return true;
      })()`);
      if (!keyOk) { console.error('no local Gemini key'); chrome.kill(); process.exit(1); }
    }

    const pending = await ev(`(async()=>{
      const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(ctx.bookId)});
      const ps=await TB.pages(b.id,true);
      return ps.filter(p=>p.ocrStatus!=='done'&&p.ocrStatus!=='text').map(p=>p.pageNo);
    })()`);
    console.log('pending', pending.length);
    writeStatus({ ocrPending: pending.length, provider: PROVIDER, model: effectiveModel });

    const forced = (process.env.PAGES || '').split(',').map(x => +x).filter(Boolean);
    let queue = forced.length ? forced : (MAX_PAGES > 0 ? pending.slice(0, MAX_PAGES) : pending);
    if (EXCLUDE.length) queue = queue.filter(n => !EXCLUDE.includes(n));
    console.log('this run will process', queue.length, 'pages');
    let badStreak = 0;
    for (let i = 0; i < queue.length; i += OCR_CHUNK) {
      const chunk = queue.slice(i, i + OCR_CHUNK);
      const t0 = Date.now();
      /* 上一块 job 标 done 与 TB_RUNTIME.busy 释放之间有收尾窗口（重排+统计）。
         不等它释放就启动下一块，会被应用拦下并让整个跑批退出（已实际踩到）。 */
      for (let k = 0; k < 180; k++) {
        const busy = await ev(`(()=>{try{return !!TB_RUNTIME.busy}catch(e){return false}})()`);
        if (!busy) break;
        await sleep(1000);
      }
      let jobId = null, startErr = '';
      for (let attempt = 1; attempt <= 3 && !jobId; attempt++) {
        try {
          jobId = await ev(`(async()=>{
            const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(ctx.bookId)});
            const job=await tbStartJob(b, ${JSON.stringify(chunk)}, {provider:${JSON.stringify(PROVIDER)}, batchSize:20, force:${process.env.FORCE === '1' ? 'true' : 'false'}});
            return job.id;
          })()`);
        } catch (e) {
          startErr = e.message || String(e);
          if (!/已有识别任务/.test(startErr)) break;
          await sleep(5000);
        }
      }
      if (!jobId) { console.log('job start failed:', startErr); writeStatus({ startError: startErr }); break; }
      let j = null;
      for (let k = 0; k < 7200; k++) {
        j = await ev(`(async()=>{const j=await DB.get('bookjobs',${JSON.stringify(jobId)});return j?{status:j.status,processed:j.processed,total:j.total,success:j.success,failed:j.failed,errors:(j.errors||[]).slice(-8)}:null;})()`);
        if (!j || j.status !== 'running') break;
        await sleep(2000);
      }
      const line = { chunk: [chunk[0], chunk[chunk.length - 1]], job: j, ms: Date.now() - t0 };
      console.log('OCR chunk', line.chunk.join('-'), j && j.status, 'ok', j && j.success, 'fail', j && j.failed, (Date.now() - t0) + 'ms');
      if (j && j.errors && j.errors.length) console.log('errors:', JSON.stringify(j.errors.slice(-3)));
      const budget = await ev(`(()=>{try{return OcrBudget.status();}catch(e){return null;}})()`);
      /* 正文页却几乎没词条 = 可能模型格式跑偏（8B 就出现过释义写错字段）。
         只标记，不自动重跑，避免把正常页反复烧钱。 */
      const suspicious = await ev(`(async()=>{
        const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(ctx.bookId)});
        const ps=await TB.pages(b.id,true);
        return ps.filter(p=>p.ocrStatus==='done'&&p.pageType==='vocabulary_lesson'&&(p.entriesCount||0)<3).map(p=>({n:p.pageNo,c:p.entriesCount||0}));
      })()`);
      writeStatus({ ocr: line, budget, suspicious });
      if (budget && !budget.ok) { console.log('已达预算上限，停止。', JSON.stringify(budget)); break; }
      /* 单块失败过半通常意味着配置或额度出了问题，继续跑只会烧钱 */
      /* 网络抖动（如 DNS ENOTFOUND）会让一整块全失败。等 90 秒重试同一块，
         连续两次都过半失败才停——不能因为一次抖动结束整夜的跑批。 */
      if (j && j.total >= 4 && j.failed / j.total > 0.6) {
        badStreak++;
        if (badStreak >= 2) { console.log('连续两块失败率过高，停止并等待排查'); break; }
        console.log('本块失败率过高，90 秒后重试同一块');
        await sleep(90000);
        i -= OCR_CHUNK;   // 回退，让 for 的 i += 仍停在同一块
        continue;
      }
      badStreak = 0;
      if (!j || j.status === 'failed') { console.log('job failed; stop to inspect'); break; }
    }

    const st = await ev(`(async()=>{
      const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(ctx.bookId)});
      const ps=await TB.pages(b.id,true); const es=await TB.entries(b.id,true);
      const by={}; ps.forEach(p=>{by[p.ocrStatus]=(by[p.ocrStatus]||0)+1});
      return {pages:ps.length,entries:es.length,byStatus:by,confirmed:es.filter(e=>e.confirmed).length};
    })()`);
    console.log('OCR DONE', JSON.stringify(st));
    writeStatus({ ocrResult: st });
    try { await send('Browser.close'); } catch (e) { }
    chrome.kill(); process.exit(0);
  }

  console.error('unknown PHASE', PHASE);
  chrome.kill();
  process.exit(1);
})().catch((e) => { console.error(e); writeStatus({ fatal: String(e && e.message || e) }); chrome.kill(); process.exit(1); });
