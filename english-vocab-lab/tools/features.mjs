import fs from 'fs';
const PORT = process.env.CDP_PORT || '9236';
const BASE = `http://127.0.0.1:${PORT}`;
const FILE_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errs = []; const netErrs = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') { const t = m.params.entry.text || ''; if (/Failed to load resource/.test(t)) netErrs.push(t); else errs.push(t); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expression => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Page.navigate', { url: FILE_URL }); await sleep(2500);
const results = [];
const check = (n, ok, d = '') => { results.push({ n, ok, d: String(d).slice(0, 240) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? ' — ' + String(d).slice(0, 140) : ''}`); };
const go = async (h, ms = 500) => { await ev(`location.hash=${JSON.stringify(h)}`); await sleep(ms); };
const click = s => ev(`(()=>{const x=document.querySelector(${JSON.stringify(s)}); if(!x) return false; x.click(); return true})()`);

// myvocab filters + bulk add
await go('#/myvocab');
check('词性筛选存在', await ev("!!document.querySelector('#mv-pos')"));
check('难度筛选存在', await ev("!!document.querySelector('#mv-diff')"));
await click('#mv-bulk-add'); await sleep(400);
check('批量添加弹窗', await ev("!!document.querySelector('#ba-text')"));
await ev(`(()=>{const t=document.querySelector('#ba-text'); t.value='zbulkone | 批量测试一 | adj.\\nzbulktwo | 批量测试二 | v.'; return true})()`);
await click('#ba-do'); await sleep(700);
check('批量添加两个词', (await ev("STATE.words.filter(w=>w.word.startsWith('zbulk')).length")) === 2, await ev("STATE.words.filter(w=>w.word.startsWith('zbulk')).length"));

// topic from selection
await go('#/myvocab');
await ev(`(()=>{const cbs=[...document.querySelectorAll('[data-mv-check]')].slice(0,2); cbs.forEach(c=>{c.checked=true;c.dispatchEvent(new Event('change'))}); return MYV.selected.size})()`);
check('批量选择词条', (await ev('MYV.selected.size')) === 2, await ev('MYV.selected.size'));
await click('#mv-topic'); await sleep(400);
check('创建专题弹窗', await ev("!!document.querySelector('#tp-name')"));
await ev(`document.querySelector('#tp-name').value='自动化专题'`);
await click('#tp-create'); await sleep(700);
const topicCat = await ev("STATE.words.some(w=>(w.category||[]).includes('专题：自动化专题'))");
check('专题写入词条分类', topicCat);
check('专题进入筛选', (await ev("allCategories().includes('专题：自动化专题')")) === true);
check('专题筛选已切换', (await ev('MYV.cat')) === '专题：自动化专题', await ev('MYV.cat'));

// pos filter
await go('#/myvocab');
await ev(`MYV.cat='全部'; renderRoute()`);
await sleep(300);
await ev(`(()=>{const s=document.querySelector('#mv-pos'); s.value='n.'; s.dispatchEvent(new Event('change')); return true})()`);
await sleep(500);
const posOk = await ev(`(()=>{const rows=[...document.querySelectorAll('tbody tr')]; return rows.length>0 && rows.every(r=>r.textContent.includes('n.'))})()`);
check('按词性筛选生效', posOk);
await ev(`MYV.pos='全部'; MYV.cat='全部'; renderRoute()`); await sleep(300);

// cleanup bulk words
await ev(`(async()=>{for(const w of STATE.words.filter(x=>x.word.startsWith('zbulk'))) await removeWord(w.id); return true})()`);
// cleanup topic category
await ev(`(async()=>{for(const w of STATE.words){if((w.category||[]).includes('专题：自动化专题')){w.category=w.category.filter(c=>c!=='专题：自动化专题'); await DB.put('words',w)}} MYV.cat='全部'; return true})()`);

// image zoom
await go('#/ocr');
await ev(`(async()=>{const c=document.createElement('canvas'); c.width=400;c.height=500; const x=c.getContext('2d'); x.fillStyle='#fff';x.fillRect(0,0,400,500);x.fillStyle='#000';x.font='30px serif';x.fillText('1. test',40,80); const b=await new Promise(r=>c.toBlob(r,'image/png')); await handleOcrFiles([new File([b],'z.png',{type:'image/png'})]); return true})()`);
await sleep(700);
check('缩放控件存在', await ev("!!document.querySelector('[data-imgtool=\"zoomIn\"]')"));
await click('[data-imgtool="zoomIn"]'); await sleep(400);
check('放大后比例为 125%', (await ev('OCRV.zoom')) === 1.25, await ev('OCRV.zoom'));

// PDF upload
const pdfB64 = fs.readFileSync('E:/Git/english-vocab-lab/test-shots/paper-print.pdf').toString('base64');
await ev('OCRV.pages=[]; OCRV.active=0');
console.log('  loading PDF via pdf.js CDN…');
const pdfPages = await ev(`(async()=>{
  const bin=atob(${JSON.stringify(pdfB64)}); const arr=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
  const f=new File([arr],'paper-print.pdf',{type:'application/pdf'});
  await handleOcrFiles([f]);
  return OCRV.pages.length;
})()`);
check('PDF 多页解析', pdfPages >= 3, pdfPages + ' pages');
check('PDF 页预览可显示', await ev("!!document.querySelector('#ocr-preview-img')"));

// backup restore
await go('#/settings');
await ev(`(()=>{
  window.__bk={app:'English Vocabulary Lab',version:1,settings:{...SETTINGS},words:JSON.parse(JSON.stringify(STATE.words)),phrases:STATE.phrases,groups:STATE.groups,mistakes:STATE.mistakes,assignments:STATE.assignments,homework:STATE.homework,sessions:STATE.sessions};
  STATE.words[0].meaning='MUTATED_VALUE';
  importBackup(window.__bk).then(()=>{window.__importDone=true}).catch(e=>{window.__importErr=e.message});
  return true;
})()`);
await sleep(400);
const hasConfirm = await ev("!!document.querySelector('#cf-ok')");
check('恢复备份前二次确认', hasConfirm);
if (hasConfirm) { await click('#cf-ok'); await sleep(1400); }
check('备份恢复完成', (await ev('window.__importDone')) === true, await ev('window.__importErr || ""'));
check('恢复后数据一致', (await ev("STATE.words[0].meaning !== 'MUTATED_VALUE'")) === true, await ev('STATE.words[0].meaning'));

check('功能测试无未捕获异常', errs.filter(e => !/ERR_CONNECTION_REFUSED|ERR_UNSAFE_PORT/.test(e)).length === 0, errs.slice(0, 2).join(' | '));
console.log('\n===== FEATURE SUMMARY =====');
const failed = results.filter(r => !r.ok);
console.log(`${results.length - failed.length} / ${results.length} passed`);
failed.forEach(f => console.log(' - ' + f.n + ' :: ' + f.d));
try { await send('Browser.close'); } catch (e) { }
ws.close();
process.exit(failed.length ? 2 : 0);
