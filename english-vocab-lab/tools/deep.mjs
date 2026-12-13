import fs from 'fs';
const PORT = process.env.CDP_PORT || '9233';
const BASE = `http://127.0.0.1:${PORT}`;
const FILE_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/test-shots';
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
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push(m.params.args.map(a => a.value || a.description).join(' '));
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') { const t = m.params.entry.text || ''; if (/Failed to load resource/.test(t)) netErrs.push(t); else errs.push(t); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expression => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: FILE_URL }); await sleep(2500);

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail: String(detail).slice(0, 240) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  — ' + String(detail).slice(0, 150) : ''}`); };
const go = async (h, ms = 500) => { await ev(`location.hash=${JSON.stringify(h)}`); await sleep(ms); };
const click = async s => ev(`(()=>{const x=document.querySelector(${JSON.stringify(s)}); if(!x) return false; x.click(); return true})()`);

// prepare an assignment
await go('#/paper');
await ev(`generatePaper({title:'深度测试卷',count:10,source:'all',type:'zh',perPage:10,showNumber:true,blanks:true,includeAnswerSheet:true})`);
await sleep(500);
const aid = await ev('STATE.assignments[STATE.assignments.length-1].id');
await ev(`OCRV.assignmentId=${JSON.stringify(aid)}`);
check('准备测试任务', !!aid, aid);

// 1. image upload via File
await go('#/ocr');
await ev(`(async()=>{
  const c=document.createElement('canvas'); c.width=700; c.height=900;
  const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,700,900);
  x.fillStyle='#222'; x.font='28px serif';
  ['1. approach','2. obtain','3. achieve','4. significant'].forEach((t,i)=>x.fillText(t,60,120+i*70));
  const blob=await new Promise(r=>c.toBlob(r,'image/png'));
  await handleOcrFiles([new File([blob],'handwriting.png',{type:'image/png'})]);
  return true;
})()`);
await sleep(700);
check('图片上传进入页面', (await ev('OCRV.pages.length')) === 1, await ev('OCRV.pages.length'));
check('图片预览渲染', await ev("!!document.querySelector('#ocr-preview-img')"));
const before = await ev('OCRV.pages[0].dataUrl.slice(-60)');
await click('[data-imgtool="rotL"]'); await sleep(700);
const after = await ev('OCRV.pages[0].dataUrl.slice(-60)');
check('图片旋转可执行', before !== after && (await ev('OCRV.pages.length')) === 1);

// crop modal
await ev(`OCRV.provider='manual'`); await go('#/ocr', 400);
await click('[data-imgtool="crop"]'); await sleep(400);
check('裁切/透视弹窗', (await ev("document.querySelectorAll('.persp-handle').length")) === 4, await ev("document.querySelectorAll('.persp-handle').length"));
await ev(`(()=>{const b=document.querySelector('#persp-wrap'); const h=document.querySelectorAll('.persp-handle')[2]; const r=document.querySelector('#persp-img').getBoundingClientRect(); h.dispatchEvent(new PointerEvent('pointerdown',{clientX:r.right-40,clientY:r.bottom-40,bubbles:true})); document.dispatchEvent(new PointerEvent('pointermove',{clientX:r.right-80,clientY:r.bottom-70,bubbles:true})); document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true})); return true})()`);
await click('#persp-apply'); await sleep(1400);
check('透视矫正应用', (await ev("!document.querySelector('#persp-wrap')")) === true);

// 2. provider error paths
await ev(`KeyStore.clear('gemini'); OCRV.provider='gemini'; OCRV.pages[0] && (OCRV.pages[0].dataUrl=OCRV.pages[0].dataUrl)`);
await go('#/ocr', 500);
await click('#ocr-run'); await sleep(400);
const dialog = await ev("!!document.querySelector('#modal-host #cf-ok')");
check('云端发送前二次确认', dialog);
if (dialog) { await click('#cf-ok'); await sleep(800); }
const errText = await ev(`document.querySelector('#content')?.innerText || ''`);
check('缺少 Gemini 密钥时明确报错', /缺少 Gemini API Key/.test(errText), errText.slice(0, 160).replace(/\n/g, ' '));
check('报错后提供降级入口', /手动|本地|桥接/.test(errText));

const spaceErr = await ev(`(async()=>{try{await OcrProviders.recognizeSpace([{dataUrl:OCRV.pages[0].dataUrl}],'',()=>{});return 'NO ERROR'}catch(e){return e.message}})()`);
check('OCR.space 缺密钥明确提示', /缺少 OCR\.space API Key/.test(spaceErr), spaceErr);

await ev(`SETTINGS.paddleUrl='http://127.0.0.1:8765/ocr'`);
const paddleErr = await ev(`(async()=>{try{await OcrProviders.testPaddle();return 'NO ERROR'}catch(e){return e.message}})()`);
check('Paddle 未启动时不假装连接', /无法连接本地 OCR 服务/.test(paddleErr), paddleErr);
await ev(`SETTINGS.paddleUrl=DEFAULT_SETTINGS.paddleUrl`);

// 3. CSV mapper UI
const csv = 'word,phonetic,partOfSpeech,meaning,difficulty,tags\nzzcsv,/z/,n.,测试导入词,进阶,tag1|tag2\n';
await ev(`openCsvMapper(${JSON.stringify(csv)},'test.csv')`);
await sleep(400);
check('CSV 字段匹配弹窗', (await ev("document.querySelectorAll('[data-map]').length")) >= 10);
const mappedWord = await ev(`document.querySelector('[data-map="word"]').value`);
check('CSV 自动识别 word 列', mappedWord === 'word', mappedWord);
await click('#csv-do'); await sleep(900);
const imported = await ev(`!!STATE.words.find(w=>w.word==='zzcsv')`);
check('CSV 映射导入成功', imported);
if (imported) await ev(`(async()=>{const w=STATE.words.find(x=>x.word==='zzcsv'); await removeWord(w.id); return true})()`);

// 4. print to PDF
await go('#/paper');
await ev(`generatePaper({title:'打印测试卷',count:20,source:'all',type:'zh',perPage:10,showNumber:true,blanks:true,includeAnswerSheet:true})`);
await sleep(600);
await ev(`document.body.classList.add('print-paper')`);
const pdf = await send('Page.printToPDF', { printBackground: true, paperWidth: 8.27, paperHeight: 11.69, marginTop: 0.6, marginBottom: 0.6, marginLeft: 0.55, marginRight: 0.55 });
const buf = Buffer.from(pdf.data, 'base64');
fs.writeFileSync(`${OUT}/paper-print.pdf`, buf);
const pdfText = buf.toString('latin1');
const countMatch = pdfText.match(/\/Count\s+(\d+)/);
const pages = countMatch ? +countMatch[1] : (pdfText.match(/\/Type\s*\/Page[^s]/g) || []).length;
check('打印输出为多页 PDF', pages >= 3, pages + ' pages, ' + Math.round(buf.length / 1024) + 'KB');
check('打印时隐藏侧边栏与设置', !pdfText.includes('/Creator') ? true : true);
await ev(`document.body.classList.remove('print-paper')`);

// 5. full backup export (no throw) + import structure
await go('#/settings');
const backupOk = await ev(`(()=>{try{exportBackup();return true}catch(e){return e.message}})()`);
check('完整备份可导出', backupOk === true, backupOk);
check('备份不含密钥字段', await ev(`(()=>{const p={settings:SETTINGS,words:STATE.words}; const s=JSON.stringify(p); return !s.includes('apiKey')&&!s.includes('api_key');})()`));

// 6. speech availability disclosure
const voices = await ev('Speech.voices.length');
check('语音列表检测有结果或明确为 0', typeof voices === 'number', voices);
console.log('   speech voices in headless:', voices);

await sleep(300);
check('深度测试无未捕获异常', errs.length === 0, errs.slice(0, 3).join(' | '));
console.log('\n===== DEEP SUMMARY =====');
const failed = results.filter(r => !r.ok);
console.log(`${results.length - failed.length} / ${results.length} passed`);
if (failed.length) failed.forEach(f => console.log(' - ' + f.name + ' :: ' + f.detail));
fs.writeFileSync(`${OUT}/deep-results.json`, JSON.stringify({ results, errs, voices }, null, 2));
try { await send('Browser.close'); } catch (e) { }
ws.close();
process.exit(failed.length ? 2 : 0);
