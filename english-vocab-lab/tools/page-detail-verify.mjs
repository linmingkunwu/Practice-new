import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

/* 页面详情弹窗：识别结果必须给中文摘要，原始 JSON 只能折叠展示。
 * 复现用户截图：Preface 页 pageType=cover_frontmatter、entries=[] 时显示「一串代码」。 */

const ROOT = 'E:/Git/english-vocab-lab';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9496);
const PROFILE = process.env.PROFILE || 'E:/Git/english-vocab-lab/p-page-detail';
const APP_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = process.env.OUT || 'test-shots/sf/page-detail-checks.json';
const RERUN = 'CDP_PORT=9496 node tools/page-detail-verify.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHECKS = [];
const ck = (name, ok, detail) => { CHECKS.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 320)); };

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--window-size=1400,1000', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP_URL], { stdio: 'ignore' });

(async () => {
  let ready = false;
  for (let i = 0; i < 90; i++) {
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
  await sleep(3600);

  const setup = await ev(`(async()=>{
    const book=await TB.createBook({title:'页面详情验证（临时）'});
    const mk=async(n,pageType,raw,entries)=>{
      const p={id:TB.newId('page'),bookId:book.id,pageNo:n,printedPage:n,width:1200,height:1600,hasText:false,hasImage:true,
        ocrStatus:'done',ocrMethod:'gemini',ocrRaw:raw,pageType,entriesCount:entries.length,createdAt:Date.now(),updatedAt:Date.now()};
      p.geminiMeta={engine:'gemini',model:'gemini-3.5-flash-lite',usage:{totalTokenCount:5316},elapsedMs:5800,pageType};
      p.continuationFragments=[];
      await TB.savePage(p);
      if(entries.length) await tbSavePageEntries(book,p,entries,'gemini',0.9);
      return p;
    };
    const vocabRaw=JSON.stringify({pageNumber:1,pageType:'vocabulary_lesson',entries:[
      {word:'accomplish',phonetic:'/əˈkʌmplɪʃ/',pos:'vt.',meaning:'完成',sourceText:'accomplish'},
      {word:'entail',phonetic:'/ɪnˈteɪl/',pos:'vt.',meaning:'需要',sourceText:'entail'}]});
    await mk(1,'vocabulary_lesson',vocabRaw,[
      {word:'accomplish',phonetic:'/əˈkʌmplɪʃ/',pos:'vt.',meaning:'完成',confidence:0.9},
      {word:'entail',phonetic:'/ɪnˈteɪl/',pos:'vt.',meaning:'需要',confidence:0.9}]);
    const coverRaw=JSON.stringify({pageNumber:2,printedPageNumber:null,pageType:'cover_frontmatter',layout:'single',
      headings:['Preface','前言'],pageTopText:'Preface 前言',pageBottomText:'参加考试。',unmatchedEdgeText:[],entries:[],toc:[],
      continuation:{firstEntryContinuesFromPrevious:false}});
    await mk(2,'cover_frontmatter',coverRaw,[]);
    const coverWithEntries=JSON.stringify({pageNumber:3,pageType:'cover_frontmatter',entries:[
      {word:'allergy',phonetic:'/ˈælədʒi/',pos:'n.',meaning:'过敏'},{word:'infect',phonetic:'/ɪnˈfekt/',pos:'vt.',meaning:'感染'}]});
    await mk(3,'cover_frontmatter',coverWithEntries,[]);
    return {bookId:book.id};
  })()`);

  const open1 = await ev(`(async()=>{
    const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(setup.bookId)});
    await tbOpenPage(b,1);
    await new Promise(r=>setTimeout(r,300));
    const host=document.getElementById('modal-host');
    const d=host?host.querySelector('details'):null;
    return {text:host?host.textContent.replace(/\\s+/g,' ').trim():'', hasDetails:!!d, detailsOpen:d?!!d.open:null,
      preVisible:host?[...host.querySelectorAll('pre')].some(p=>{const r=p.getBoundingClientRect();return r.height>0&&r.width>0&&!p.closest('details[open]')&&!p.closest('details')}):false};
  })()`);
  ck('1. 词汇正文页摘要显示中文类型与词条数',
    /词汇正文页/.test(open1.text) && /2 个词条/.test(open1.text) && !/预期行为/.test(open1.text), open1.text.slice(0, 160));
  ck('2. 原始 JSON 被收进折叠区（默认不展开），不再直接摊开',
    open1.hasDetails === true && open1.detailsOpen === false, { hasDetails: open1.hasDetails, open: open1.detailsOpen });

  const open2 = await ev(`(async()=>{
    if(document.getElementById('modal-host')) closeModal();
    const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(setup.bookId)});
    await tbOpenPage(b,2);
    await new Promise(r=>setTimeout(r,300));
    const host=document.getElementById('modal-host');
    const d=host?host.querySelector('details'):null;
    return {text:host?host.textContent.replace(/\\s+/g,' ').trim():'', summary:d&&d.querySelector('summary')?d.querySelector('summary').textContent:''};
  })()`);
  ck('3. 前言页显示中文类型「封面 / 前言 / 使用说明」而不是英文枚举',
    /封面 \/ 前言 \/ 使用说明/.test(open2.text) && !/cover_frontmatter/.test(open2.text.split('原始模型返回')[0]), open2.text.slice(0, 180));
  ck('4. 明确写出 0 词条是预期行为，不是识别失败',
    /预期行为/.test(open2.text) && /不是识别失败/.test(open2.text), open2.text.slice(0, 220));
  ck('5. 折叠区标题标明是原始 JSON 并给出字符数',
    /原始模型返回（JSON/.test(open2.summary) && /字符/.test(open2.summary), open2.summary);

  const open3 = await ev(`(async()=>{
    if(document.getElementById('modal-host')) closeModal();
    const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(setup.bookId)});
    await tbOpenPage(b,3);
    await new Promise(r=>setTimeout(r,300));
    const host=document.getElementById('modal-host');
    return {text:host?host.textContent.replace(/\\s+/g,' ').trim():''};
  })()`);
  /* 截图：前言页详情（用户反馈的那一屏） */
  try {
    const box = await ev(`(()=>{const h=document.getElementById('modal-host'); if(!h) return null; const m=h.querySelector('.modal'); const r=m.getBoundingClientRect();
      return {x:r.x+window.scrollX,y:r.y+window.scrollY,width:r.width,height:r.height};})()`);
    if (box) {
      const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 }, captureBeyondViewport: true });
      fs.mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
      fs.writeFileSync(path.join(ROOT, 'test-shots/sf/page-detail-cover.png'), Buffer.from(shot.data, 'base64'));
    }
  } catch (e) { }

  ck('6. 非词汇页却返回了词条时，说明「返回 N 个但未写入」，不假装模型没识别',
    /模型实际返回了 2 个词条/.test(open3.text) && /没有写入/.test(open3.text), open3.text.slice(0, 260));

  const closed = await ev(`(async()=>{closeModal();await new Promise(r=>setTimeout(r,200));return !document.getElementById('modal-host');})()`);
  ck('7. 关闭弹窗正常', closed === true, { closed });

  const cleanup = await ev(`(async()=>{const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(setup.bookId)}); if(b) await TB.deleteBook(b.id,{keepMaster:true}); return true;})()`);
  ck('8. 全程无运行时异常', errors.length === 0 && cleanup === true, errors.slice(0, 3));

  const pass = CHECKS.filter((c) => c.ok).length;
  console.log(`\nPAGE-DETAIL SUMMARY passed ${pass} failed ${CHECKS.length - pass} total ${CHECKS.length}`);
  fs.mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, OUT), JSON.stringify({
    at: new Date().toISOString(), rerun: RERUN,
    note: '复现用户截图：cover_frontmatter + entries=[] 时不应把原始 JSON 当识别文本直接展示。',
    checks: CHECKS, pass, total: CHECKS.length, errors: errors.slice(0, 5), samples: { open1: open1.text.slice(0, 400), open2: open2.text.slice(0, 400), open3: open3.text.slice(0, 400) }
  }, null, 1));

  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(pass === CHECKS.length ? 0 : 1);
})().catch((e) => { console.error(e); chrome.kill(); process.exit(1); });
