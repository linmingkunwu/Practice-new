import fs from 'fs';
const PORT = process.env.CDP_PORT || '9287';
const BASE = `http://127.0.0.1:${PORT}`;
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errs = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errs.push(m.params.entry.text);
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expression => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL }); await sleep(2600);

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail: String(detail).slice(0, 300) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  — ' + String(detail).slice(0, 180) : ''}`); };
const go = async (h, ms = 600) => { await ev(`location.hash=${JSON.stringify(h)}`); await sleep(ms); };
const click = s => ev(`(()=>{const x=document.querySelector(${JSON.stringify(s)}); if(!x) return false; x.click(); return true})()`);

const textB64 = fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/text-book.pdf').toString('base64');
const imageB64 = fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/image-book.pdf').toString('base64');

// ---- text PDF import ----
const imported = await ev(`(async()=>{
  const toFile = (b64,name)=>{const bin=atob(b64);const arr=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);return new File([arr],name,{type:'application/pdf'})};
  const book=await TB.createBook({title:'专四词汇突破 8000 乱序版',publisher:'华研外语',edition:'2024 版',isbn:'978-7-0000-0000-0',level:'专四'});
  const r=await tbImportPdf(book,toFile(${JSON.stringify(textB64)},'text-book.pdf'),{from:1,to:4,onProgress:()=>{}});
  const pages=await TB.pages(book.id,true); const entries=await TB.entries(book.id,true);
  return {bookId:book.id,result:r,pages:pages.map(p=>({no:p.pageNo,hasText:p.hasText,isToc:p.isToc,printed:p.printedPage,img:!!p.thumb})),
    toc:book.toc,lessons:TB.lessons(book).map(l=>({id:l.id,title:l.title,start:l.startPage,end:l.endPage})),
    entries:entries.map(e=>({word:e.word,order:e.order,page:e.pageNo,ipa:e.phonetic,pos:e.pos,meaning:e.meaning,lesson:e.lessonTitle,conf:e.confidence}))};
})()`);
const bookId = imported.bookId;
check('文字型 PDF 4 页', imported.result.pages === 4, imported.result.pages);
check('文字层页面识别', imported.pages.every(p => p.hasText), JSON.stringify(imported.pages));
check('目录页不当作正文词条', imported.pages[1].isToc && imported.pages[1].no === 2, imported.pages[1]);
check('双栏提取 15 词条', imported.result.entries === 15 && imported.entries.length === 15, imported.entries.length);
check('原书顺序保留（左栏→右栏）', imported.entries.slice(0, 8).map(e => e.word).join(',') === 'abandon,ability,account for,adapt,achieve,acquire,anticipate,approach', imported.entries.slice(0, 8).map(e => e.word).join(','));
check('音标/词性/释义匹配', imported.entries[0].ipa === '/əˈbændən/' && imported.entries[0].pos === 'v.' && imported.entries[0].meaning === '放弃；抛弃', JSON.stringify(imported.entries[0]));
check('Lesson 页码归属', imported.lessons.length === 3 && imported.lessons[0].start === 3 && imported.lessons[0].end === 3 && imported.lessons[1].start === 4, JSON.stringify(imported.lessons));
check('目录 Part/Lesson 解析', imported.toc.length === 5, imported.toc.length);
check('封面不出词条', imported.pages[0].no === 1 && imported.entries.every(e => e.page > 1));

// ---- confirm / global master ----
const confirmed = await ev(`(async()=>{
  const book=TB.getBook(${JSON.stringify(bookId)}); const es=await TB.entries(book.id);
  const r=await TB.confirmEntries(es,book); await TB.recount(book);
  const a=STATE.words.find(w=>w.word==='abandon'); const i=STATE.words.find(w=>w.word==='important');
  return {r,stats:book.stats, abandon:a?{origin:a.origin,sources:a.sources.length,lesson:a.sources[0]?.lessonTitle}:null,
    important:i?{origin:i.origin,meaning:i.meaning,sources:i.sources?.length}:null};
})()`);
check('确认 15 个词条', confirmed.r.merged === 15, JSON.stringify(confirmed.r));
check('全局主档新建教材词', confirmed.abandon?.origin === 'textbook' && confirmed.abandon.sources === 1, JSON.stringify(confirmed.abandon));
check('已有主档合并来源而不覆盖释义', confirmed.important?.origin === 'seed' && confirmed.important.sources === 1, JSON.stringify(confirmed.important));
check('教材统计已确认=15', confirmed.stats.confirmed === 15 && confirmed.stats.entries === 15, JSON.stringify(confirmed.stats));

// ---- dictation by lesson ----
const lesson1 = imported.lessons[0].id;
const dictItems = await ev(`(async()=>{
  const items=await buildDictItems({source:'textbook',textbookId:${JSON.stringify(bookId)},tbPart:'',tbLessonIds:[${JSON.stringify(lesson1)}],tbOrder:'original',mode:'en',count:10,shuffle:false});
  return items.map(i=>({answer:i.answer,bookId:i.bookId,lessonId:i.lessonId,entryId:i.entryId,label:i.sourceLabel}));
})()`);
check('按 Lesson 生成听写题', dictItems.length === 8, dictItems.length);
check('听写题携带教材/课程/词条', dictItems[0]?.bookId === bookId && dictItems[0]?.lessonId === lesson1 && !!dictItems[0]?.entryId, JSON.stringify(dictItems[0]));
const levelFilter = await ev(`(async()=>{const b=TB.getBook('${bookId}');const a=await TB.studyEntries(b.id,{level:'专四'});const z=await TB.studyEntries(b.id,{level:'专八'});return {a:a.length,z:z.length}})()`);
check('按词汇等级筛选', levelFilter.a === 15 && levelFilter.z === 0, JSON.stringify(levelFilter));

// ---- paper by textbook ----
await ev(`generatePaper({title:'专四 Lesson 1 听写',count:10,source:'textbook',textbookId:${JSON.stringify(bookId)},tbLessonIds:[${JSON.stringify(lesson1)}],tbPart:'',tbOrder:'original',type:'zh',perPage:10,showNumber:true,blanks:true,includeAnswerSheet:true})`);
await sleep(700);
const asg = await ev(`(()=>{const a=STATE.assignments[STATE.assignments.length-1];return {id:a.id,count:a.items.length,bookId:a.bookId,title:a.bookTitle,items:a.items.map(i=>({no:i.no,answer:i.answer,bookId:i.bookId,lessonId:i.lessonId,entryId:i.entryId,refId:i.refId}))}})()`);
check('教材试卷 8 题', asg.count === 8 && asg.bookId === bookId, JSON.stringify({ count: asg.count, bookId: asg.bookId }));
check('试卷题保存 lessonId/wordId', asg.items.every(i => i.bookId === bookId && i.lessonId === lesson1 && i.refId), JSON.stringify(asg.items[0]));

// grade one wrong
const graded = await ev(`(async()=>{
  const a=STATE.assignments.find(x=>x.id===${JSON.stringify(asg.id)});
  const ocr=[{qno:1,text:'zzzz',confidence:.99,confirmed:true,page:1},{qno:2,text:a.items[1].answer,confidence:.99,confirmed:true,page:1}];
  const rep=gradeHomework(a,ocr); await syncHomeworkMistakes(rep);
  const m=STATE.mistakes.find(x=>x.bookId===${JSON.stringify(bookId)});
  return {wrong:rep.wrong,row0:rep.rows[0],mistake:m?{bookId:m.bookId,lessonId:m.lessonId,bookTitle:m.bookTitle}:null};
})()`);
check('批改行携带教材来源', graded.row0.bookId === bookId && graded.row0.lessonId === lesson1, JSON.stringify(graded.row0));
check('错题同步教材与 Lesson', graded.mistake?.bookId === bookId && graded.mistake?.lessonId === lesson1, JSON.stringify(graded.mistake));

// ---- proofread UI ----
await go('#/textbooks/' + bookId + '?tab=proofread', 900);
const pf = await ev(`({title:document.querySelector('.page-title')?.textContent,rows:document.querySelectorAll('[data-proof-row]').length,tabs:document.querySelectorAll('[data-tb-tab]').length,tabKeys:[...document.querySelectorAll('[data-tb-tab]')].map(b=>b.dataset.tbTab)})`);
check('校对页渲染 15 行', pf.rows === 15 && pf.tabs === 8, JSON.stringify(pf));
check('新增「跨页与未分配校对」tab 存在', (pf.tabKeys || []).includes('review'), JSON.stringify(pf.tabKeys));
check('新增「人工校对队列」tab 存在', (pf.tabKeys || []).includes('queue'), JSON.stringify(pf.tabKeys));
check('新增「校对总览与正式词库」tab 存在', (pf.tabKeys || []).includes('progress'), JSON.stringify(pf.tabKeys));
await click('[data-proof-edit]'); await sleep(500);
const editor = await ev(`({open:!!document.querySelector('#modal-host'), word:document.querySelector('#ee-word')?.value, hasImage:!!document.querySelector('#entry-page-img')})`);
check('词条编辑器与原页缩略图', editor.open && editor.word && editor.hasImage, JSON.stringify(editor));
await ev(`document.querySelector('#ee-meaning').value='放弃；抛弃（人工校对）'`);
await click('#ee-save'); await sleep(800);
const edited = await ev(`(async()=>{const es=await TB.entries('${bookId}',true);const e=es.find(x=>x.word==='abandon');const w=STATE.words.find(x=>x.word==='abandon');return {entry:e?.meaning,master:w?.meaning,confirmed:e?.confirmed}})()`);
check('校对保存并更新主档基础释义', edited.entry.includes('人工校对') && edited.master.includes('人工校对') && edited.confirmed, JSON.stringify(edited));

// ---- image PDF import ----
const imgBook = await ev(`(async()=>{
  const toFile=(b64,name)=>{const bin=atob(b64);const arr=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);return new File([arr],name,{type:'application/pdf'})};
  const book=await TB.createBook({title:'专八词汇突破 13000 扫描件',publisher:'华研外语',edition:'扫描测试',level:'专八'});
  const r=await tbImportPdf(book,toFile(${JSON.stringify(imageB64)},'image-book.pdf'),{from:1,to:4,onProgress:()=>{}});
  const pages=await TB.pages(book.id,true);
  return {bookId:book.id,result:r,stats:book.stats,pages:pages.map(p=>({no:p.pageNo,hasText:p.hasText,status:p.ocrStatus,chars:p.chars,thumb:!!p.thumb}))};
})()`);
check('图片型 PDF 4 页', imgBook.result.pages === 4 && imgBook.pages.length === 4, JSON.stringify(imgBook.pages));
check('图片型 PDF 不误判文字层', imgBook.pages.every(p => !p.hasText && p.status === 'pending'), JSON.stringify(imgBook.pages));
check('图片型 PDF 不产生伪词条', imgBook.stats.entries === 0 && imgBook.stats.pending === 4, JSON.stringify(imgBook.stats));
const imgPage = await ev(`(async()=>{const ps=await TB.pages(${JSON.stringify(imgBook.bookId)},true);const im=await TB.pageImage(ps[0].id);return im.slice(0,30)})()`);
check('页面原图已保存 IndexedDB', imgPage.startsWith('data:image/'), imgPage);

// mock OCR provider and batch job with pause
await ev(`(()=>{
  window.__mockCalls=0;
  tbRecognizePage=async(book,page,provider)=>{
    window.__mockCalls++;
    await new Promise(r=>setTimeout(r,160));
    return {raw:'mock-json',method:'gemini',parsed:{entries:[
      {word:'scan'+page.pageNo,phonetic:'/skæn/',pos:'n.',meaning:'扫描页'+page.pageNo+'词条',order:1,confidence:.93},
      {word:'pageword'+page.pageNo,phonetic:'/peɪdʒ/',pos:'v.',meaning:'页面'+page.pageNo,order:2,confidence:.88}
    ],printedPage:page.pageNo,headings:[],toc:[]}};
  };
  return true;
})()`);
const jobStart = await ev(`(async()=>{const b=TB.getBook(${JSON.stringify(imgBook.bookId)});const j=await tbStartJob(b,[1,2,3,4],{provider:'gemini',batchSize:2});return j.id})()`);
await sleep(90);
await ev(`(()=>{const j=STATE.bookjobs.find(x=>x.id===${JSON.stringify(jobStart)}); if(j) tbPauseJob(j); return true})()`);
await sleep(600);
const paused = await ev(`(()=>{const j=STATE.bookjobs.find(x=>x.id===${JSON.stringify(jobStart)});const b=TB.getBook(${JSON.stringify(imgBook.bookId)});return {status:j.status,processed:j.processed,success:j.success,stats:b.stats,entries:b.stats.entries}})()`);
check('OCR 任务可暂停并保存检查点', paused.status === 'paused' && paused.processed >= 1 && paused.processed < 4, JSON.stringify(paused));
check('暂停前词条已写入', paused.stats.entries >= 2, JSON.stringify(paused.stats));

// reload to prove checkpoint survives
await ev('location.reload()'); await sleep(2800);
const afterReload = await ev(`(async()=>{const j=STATE.bookjobs.find(x=>x.id===${JSON.stringify(jobStart)});const b=TB.getBook(${JSON.stringify(imgBook.bookId)});const ps=await TB.pages(b.id,true);return {job:j?{status:j.status,processed:j.processed}:null,pages:ps.map(p=>p.ocrStatus),entries:(await TB.entries(b.id,true)).length}})()`);
check('刷新后任务/页面/词条仍在', afterReload.job?.status === 'paused' && afterReload.entries >= 2, JSON.stringify(afterReload));

// resume with mock after reload
await ev(`(()=>{window.__mockCalls=0;tbRecognizePage=async(book,page,provider)=>{await new Promise(r=>setTimeout(r,40));return {raw:'mock',method:'gemini',parsed:{entries:[{word:'scan'+page.pageNo,phonetic:'/skæn/',pos:'n.',meaning:'扫描页'+page.pageNo,order:1,confidence:.93},{word:'pageword'+page.pageNo,phonetic:'/peɪdʒ/',pos:'v.',meaning:'页面'+page.pageNo,order:2,confidence:.88}],printedPage:page.pageNo,headings:[],toc:[]}}};return true})()`);
const resumed = await ev(`(async()=>{const j=STATE.bookjobs.find(x=>x.id===${JSON.stringify(jobStart)});await tbResumeJob(j);return true})()`);
await sleep(2200);
const done = await ev(`(async()=>{const j=STATE.bookjobs.find(x=>x.id===${JSON.stringify(jobStart)});const b=TB.getBook(${JSON.stringify(imgBook.bookId)});const ps=await TB.pages(b.id,true);const es=await TB.entries(b.id,true);return {status:j.status,processed:j.processed,success:j.success,pages:ps.map(p=>({no:p.pageNo,status:p.ocrStatus,count:p.entriesCount})),entries:es.length,stats:b.stats}})()`);
check('断点续传完成 4 页', done.status === 'done' && done.pages.every(p => p.status === 'done'), JSON.stringify(done.pages));
check('续传后词条全部落盘', done.entries === 8, done.entries);

// ---- center UI ----
await go('#/textbooks', 800);
const center = await ev(`({cards:document.querySelectorAll('[data-tb-menu]').length,text:document.querySelector('#content')?.innerText.slice(0,300)})`);
check('教材中心显示两本教材', center.cards === 2, JSON.stringify(center));

check('教材全流程无未捕获异常', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log('\n===== TEXTBOOK SUMMARY =====');
const failed = results.filter(r => !r.ok);
console.log(`${results.length - failed.length} / ${results.length} passed`);
if (failed.length) failed.forEach(f => console.log(' - ' + f.name + ' :: ' + f.detail));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/tb-e2e-results.json', JSON.stringify({ results, errs }, null, 2));
try { await send('Browser.close'); } catch (e) { }
ws.close();
process.exit(failed.length ? 2 : 0);
