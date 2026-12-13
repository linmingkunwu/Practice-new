import fs from 'fs';
const PORT = process.env.CDP_PORT || '9291';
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
const ev = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL }); await sleep(2600);
const results = [];
const check = (n, ok, d = '') => { results.push({ n, ok, d: String(d).slice(0, 300) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? '  — ' + String(d).slice(0, 170) : ''}`); };
const click = s => ev(`(()=>{const x=document.querySelector(${JSON.stringify(s)}); if(!x) return false; x.click(); return true})()`);
const b64 = fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/text-book.pdf').toString('base64');
const imgB64 = fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/image-book.pdf').toString('base64');

// open create modal
await ev(`location.hash='#/textbooks'`); await sleep(500);
await click('[data-tb-new="pdf"]'); await sleep(400);
check('从 PDF 新建弹窗', await ev("!!document.querySelector('#tb-title') && !!document.querySelector('#tb-new-pdf')"));
await ev(`document.querySelector('#tb-title').value='UI 导入专四教材'; document.querySelector('#tb-publisher').value='华研外语'; document.querySelector('#tb-edition').value=''; document.querySelector('#tb-isbn').value='';`);
// set file via DataTransfer
await ev(`(()=>{
  const bin=atob(${JSON.stringify(b64)});const arr=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  const f=new File([arr],'text-book.pdf',{type:'application/pdf'});
  const dt=new DataTransfer();dt.items.add(f);const input=document.querySelector('#tb-new-pdf');input.files=dt.files;
  return input.files.length;
})()`);
await click('#tb-save-book');
let pdfReady = false;
for (let i = 0; i < 60; i++) { await sleep(500); pdfReady = await ev("!!document.querySelector('#tb-pdf-start') && !document.querySelector('#tb-pdf-start').disabled"); if (pdfReady) break; }
check('保存后弹出页数/范围确认', pdfReady, await ev("document.querySelector('#modal-host')?.innerText.slice(0,80)"));
const fromTo = await ev(`({from:document.querySelector('#tb-pdf-from')?.value,to:document.querySelector('#tb-pdf-to')?.value})`);
check('读取 PDF 页数 4', fromTo.to === '4', JSON.stringify(fromTo));
await click('#tb-pdf-start');
// wait for import completion
let importedBook = null;
for (let i = 0; i < 40; i++) {
  await sleep(500);
  importedBook = await ev(`(()=>{const b=STATE.textbooks.find(x=>x.title==='UI 导入专四教材');return b?{id:b.id,pages:b.stats.pages,entries:b.stats.entries,toc:b.toc.length}:null})()`);
  if (importedBook && importedBook.pages >= 4) break;
}
check('UI 导入 PDF 完成', importedBook && importedBook.pages === 4 && importedBook.entries === 15, JSON.stringify(importedBook));
const bookId = importedBook?.id;
if (!bookId) { console.log('ABORT no book'); process.exit(2); }
await ev(`(async()=>{const b=TB.getBook('${bookId}');const es=await TB.entries(b.id,true);await TB.confirmEntries(es,b);await TB.recount(b);return true})()`);
check('导入自动提取封面元信息', await ev(`(()=>{const b=TB.getBook('${bookId}');return b.publisher==='华研外语'&&b.edition.includes('2024')})()`), await ev(`(()=>{const b=TB.getBook('${bookId}');return JSON.stringify({p:b.publisher,e:b.edition,isbn:b.isbn})})()`));

// TOC edit UI
await ev(`location.hash='#/textbooks/${bookId}?tab=toc'`); await sleep(700);
await click('[data-toc-edit]'); await sleep(400);
const tocOpen = await ev("!!document.querySelector('#toc-title')");
check('目录项编辑弹窗', tocOpen);
if (tocOpen) {
  await ev(`document.querySelector('#toc-title').value='Part I 基础词汇（已校对）'`);
  await click('#toc-save'); await sleep(500);
  check('目录标题保存', await ev(`TB.getBook('${bookId}').toc.some(t=>t.title.includes('已校对'))`));
}

// CSV mapping UI
const csv = 'word,phonetic,pos,meaning,lesson,order,page\nzzcsv,/z/,n.,CSV导入测试词,Lesson 1 核心动词,99,3\n';
await ev(`tbOpenCsvMapping(TB.getBook('${bookId}'), ${JSON.stringify(csv)}, 'test.csv')`);
await sleep(400);
check('教材 CSV 字段匹配弹窗', await ev("document.querySelectorAll('[data-tbmap]').length >= 10"));
await click('#tbmap-do'); await sleep(1000);
const csvEntry = await ev(`(async()=>{const es=await TB.entries('${bookId}',true);const e=es.find(x=>x.word==='zzcsv');return e?{word:e.word,lesson:e.lessonTitle,confirmed:e.confirmed,master:e.masterWordId}:null})()`);
check('教材 CSV 导入并合并', csvEntry?.confirmed && csvEntry?.master && csvEntry?.lesson, JSON.stringify(csvEntry));

// append a second PDF to the same textbook
const appended = await ev(`(async()=>{
  const bin=atob(${JSON.stringify(b64)});const arr=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  const f=new File([arr],'text-book-part2.pdf',{type:'application/pdf'});
  const b=TB.getBook('${bookId}');
  const r=await tbImportPdf(b,f,{from:3,to:3,onProgress:()=>{}});
  const ps=await TB.pages(b.id,true);
  return {r,pages:ps.length,last:{no:ps[ps.length-1].pageNo,source:ps[ps.length-1].sourcePageNo,file:ps[ps.length-1].fileName},toc:b.toc.length,files:b.files.length};
})()`);
check('追加第二个 PDF 页码连续', appended.pages === 5 && appended.last.no === 5 && appended.last.source === 3, JSON.stringify(appended));
check('追加 PDF 不覆盖目录', appended.toc === 5 && appended.files === 2, JSON.stringify(appended));

// image book create + manual bridge OCR
const imgBook = await ev(`(async()=>{
  const bin=atob(${JSON.stringify(imgB64)});const arr=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  const f=new File([arr],'image-book.pdf',{type:'application/pdf'});
  const b=await TB.createBook({title:'UI 扫描件教材',publisher:'华研外语',level:'专八'});
  await tbImportPdf(b,f,{from:1,to:2,onProgress:()=>{}});
  return {id:b.id,stats:b.stats};
})()`);
check('扫描件教材页面待识别', imgBook.stats.pages === 2 && imgBook.stats.entries === 0, JSON.stringify(imgBook.stats));
await ev(`tbOpenPageOcr(TB.getBook('${imgBook.id}'), 1)`); await sleep(600);
check('单页桥接弹窗', await ev("!!document.querySelector('#po-json')"));
await ev(`(()=>{document.querySelector('#po-json').value=JSON.stringify({pageNumber:1,printedPage:1,entries:[{word:'scanned',phonetic:'/skænd/',pos:'adj.',meaning:'扫描的',order:1,confidence:0.91},{word:'manual',phonetic:'/ˈmænjuəl/',pos:'adj.',meaning:'手工的',order:2,confidence:0.88}]});return true})()`);
await click('[data-po-parse]'); await sleep(1200);
const bridge = await ev(`(async()=>{const ps=await TB.pages('${imgBook.id}',true);const es=await TB.entries('${imgBook.id}',true);return {status:ps[0].ocrStatus,count:es.length,words:es.map(e=>e.word)}})()`);
check('桥接 JSON 解析保存本页', bridge.status === 'done' && bridge.count === 2, JSON.stringify(bridge));

// multi-book dedupe: import same text into another book, confirm abandon, check sources=2 then delete
const dedupe = await ev(`(async()=>{
  const bin=atob(${JSON.stringify(b64)});const arr=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  const f=new File([arr],'text-book.pdf',{type:'application/pdf'});
  const b=await TB.createBook({title:'临时第二本',publisher:'华研外语',level:'专四'});
  await tbImportPdf(b,f,{from:3,to:3,onProgress:()=>{}});
  const es=await TB.entries(b.id,true);const e=es.find(x=>x.word==='abandon');
  await TB.mergeEntryToMaster(e,b); await TB.recount(b);
  const w=STATE.words.find(x=>x.word==='abandon');
  const before=w.sources.length;
  await TB.deleteBook(b.id,{keepMaster:true});
  const w2=STATE.words.find(x=>x.word==='abandon');
  return {before,after:w2?w2.sources.length:0,exists:!!w2};
})()`);
check('跨教材去重保留两个来源', dedupe.before === 2, JSON.stringify(dedupe));
check('删除教材只移除本书来源', dedupe.exists && dedupe.after === 1, JSON.stringify(dedupe));

// backup includes textbook structure/entries
const backupTest = await ev(`(async()=>{
  window.__bk={app:'English Vocabulary Lab',version:2,settings:{...SETTINGS},words:STATE.words,phrases:STATE.phrases,groups:STATE.groups,
    mistakes:STATE.mistakes,assignments:STATE.assignments,homework:STATE.homework,sessions:STATE.sessions,
    textbooks:JSON.parse(JSON.stringify(STATE.textbooks)),bookpages:await DB.all('bookpages'),bookentries:await DB.all('bookentries'),bookjobs:STATE.bookjobs,bookimages:await DB.all('bookimages')};
  const before={books:STATE.textbooks.length,entries:(await DB.all('bookentries')).length,words:STATE.words.length};
  const b=TB.getBook('${bookId}'); b.title='被修改的标题'; await TB.saveBook(b);
  importBackup(window.__bk).then(()=>window.__tbImportDone=true).catch(e=>window.__tbImportErr=e.message);
  return before;
})()`);
await sleep(400);
const bkConfirm = await ev("!!document.querySelector('#cf-ok')");
check('完整备份导入前确认', bkConfirm);
if (bkConfirm) { await click('#cf-ok'); await sleep(1800); }
const backupAfter = await ev(`(async()=>{const ps=await DB.all('bookpages');const im=ps[0]?await DB.get('bookimages',ps[0].id):null;return {done:window.__tbImportDone,err:window.__tbImportErr||'',books:STATE.textbooks.length,title:TB.getBook('${bookId}')?.title,entries:(await DB.all('bookentries')).length,pages:ps.length,image:!!im?.dataUrl}})()`);
check('备份恢复教材结构/词条/页面与原图', backupAfter.done && backupAfter.books === backupTest.books && backupAfter.entries === backupTest.entries && backupAfter.pages > 0 && backupAfter.image, JSON.stringify(backupAfter));
check('备份恢复覆盖被修改的教材信息', backupAfter.title && !backupAfter.title.includes('被修改'), backupAfter.title);

check('教材 UI 测试无未捕获异常', errs.filter(e => !/ERR_CONNECTION_REFUSED|ERR_CONNECTION_CLOSED/.test(e)).length === 0, errs.slice(0, 3).join(' | '));
console.log('\n===== TEXTBOOK UI SUMMARY =====');
const failed = results.filter(r => !r.ok);
console.log(`${results.length - failed.length} / ${results.length} passed`);
failed.forEach(f => console.log(' - ' + f.n + ' :: ' + f.d));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/tb-ui-results.json', JSON.stringify({ results, errs }, null, 2));
try { await send('Browser.close'); } catch (e) { }
ws.close();
process.exit(failed.length ? 2 : 0);
