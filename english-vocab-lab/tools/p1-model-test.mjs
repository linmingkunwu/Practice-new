import { spawn } from 'child_process';
import fs from 'fs';

/* P1 兼容性原型测试：只在 p-restore-test 的“恢复验证”书上追加字段并验证，
 * 不接触正式配置 p-full-import，不迁移 4,156 条正式数据。 */

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9522);
const PROFILE = 'E:/Git/english-vocab-lab/p-restore-test';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT = 'E:/Git/english-vocab-lab/backup/p1-model-test-2026-11-26.json';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });

(async () => {
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || list.find(x => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr, timeout = 120000) => {
    const r = await Promise.race([
      send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))
    ]);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Page.navigate', { url: APP });
  await sleep(4000);
  for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`, 5000); if (ok) break; await sleep(500); }

  const res = await ev(`(async()=>{
    const out={};
    const b=STATE.textbooks.filter(x=>(x.title||'').includes('恢复验证')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
    const ps=await TB.pages(b.id,true); const es=await TB.entries(b.id,true);
    out.baseline={pages:ps.length,entries:es.length,confirmed:es.filter(e=>e.confirmed).length,repairs:es.filter(e=>e.originalFields&&e.originalFields.definition).length};

    /* 取 p6 accomplish 做原型条目，测试结束后按备份恢复 */
    const e=es.find(x=>x.pageNo===6&&x.word==='accomplish');
    out.pick={id:e.id,page:e.pageNo,word:e.word};
    const keep={word:e.word,phonetic:e.phonetic,pos:e.pos,meaning:e.meaning,definition:e.definition,example:e.example,
      confirmed:e.confirmed,needsReview:e.needsReview,reviewAction:e.reviewAction||null,originalFields:e.originalFields||null,
      phoneticOriginalBook:e.phoneticOriginalBook||'',phoneticIPA:e.phoneticIPA||''};

    /* 预复位：用备份 JSON 的原始值还原该条，保证脚本可重复运行 */
    const bk=await (await fetch('file:///E:/Git/english-vocab-lab/backup/2026-11-26/data.json')).json();
    const orig=bk.entries.find(x=>x.pageNo===6&&x.word==='accomplish');
    if(orig){
      ['word','phonetic','pos','meaning','definition','example','confirmed','needsReview','reviewAction','originalFields'].forEach(k=>{
        if(orig[k]===undefined) delete e[k]; else e[k]=JSON.parse(JSON.stringify(orig[k]));
      });
      ['reviewStatus','contentCompleteness','issues','fieldSources','phoneticOriginalBook','phoneticIPA'].forEach(k=>delete e[k]);
      e.updatedAt=Date.now(); await DB.put('bookentries',e);
    }

    /* A. 追加原型字段，验证旧字段与计数不变 */
    e.reviewStatus='in_review';
    e.contentCompleteness={word:{state:'complete',by:'design-test',at:Date.now()},meaning:{state:'incomplete',note:'多义词只取首义',by:'design-test',at:Date.now()},
      phonetic:{state:'complete'},pos:{state:'incomplete'},definition:{state:'not_applicable'},examples:{state:'not_applicable'}};
    e.issues=[{type:'meaning_incomplete',field:'meaning',severity:'medium',status:'open',note:'测试',at:Date.now()}];
    e.fieldSources={word:'textbook',phonetic:'textbook',meaning:'textbook',definition:'textbook'};
    await DB.put('bookentries',e);
    const afterAdd=(await TB.entries(b.id,true)).find(x=>x.id===e.id);
    out.additive={oldFieldsIntact:['word','phonetic','pos','meaning','definition'].every(k=>afterAdd[k]===keep[k]),
      confirmedStillFalse:afterAdd.confirmed===false, reviewStatus:afterAdd.reviewStatus,
      counts:{pages:(await TB.pages(b.id,true)).length,entries:(await TB.entries(b.id,true)).length}};

    /* B. AI 补充不覆盖教材原文 */
    afterAdd.ai={...(afterAdd.ai||{}),meaning:'AI 建议释义（测试）'};
    await DB.put('bookentries',afterAdd);
    const afterAI=(await TB.entries(b.id,true)).find(x=>x.id===e.id);
    out.aiIsolation={baseUnchanged:afterAI.meaning===keep.meaning,aiStored:!!(afterAI.ai&&afterAI.ai.meaning)};

    /* C. 音标双轨：原书标音与规范 IPA 分开 */
    const logPh=await tbReviewActionApply(b,afterAI,'edit',{patch:{phoneticOriginalBook:'/əˈkʌmplɪʃ/',phoneticIPA:'/əˈkʌmplɪʃ/'},note:'P1 双轨测试'});
    const afterPh=(await TB.entries(b.id,true)).find(x=>x.id===e.id);
    out.phoneticDual={basePhoneticUnchanged:afterPh.phonetic===keep.phonetic,
      originalBook:afterPh.phoneticOriginalBook||'',ipa:afterPh.phoneticIPA||'',
      hasSource:!!afterPh.phoneticOriginalBookSource,ipaStatus:afterPh.phoneticIPAStatus||''};

    /* D. 撤销是否覆盖新增字段（预期：当前快照键未包含它们 → 不会恢复，需在实现时补键） */
    const beforeUndo={reviewStatus:afterPh.reviewStatus,meaning:afterPh.meaning};
    const undo=await tbReviewActionUndo(logPh.actionId);
    const afterUndo=(await TB.entries(b.id,true)).find(x=>x.id===e.id);
    out.undo={ok:!!undo.ok,meaningRestored:afterUndo.meaning===beforeUndo.meaning,
      newFieldsCarriedOver:{reviewStatus:afterUndo.reviewStatus||null,contentCompleteness:!!afterUndo.contentCompleteness,issues:Array.isArray(afterUndo.issues)},
      snapshotKeys:Object.keys(logPh.before||{}).filter(k=>['reviewStatus','contentCompleteness','issues','fieldSources'].includes(k))};

    /* E. 旧功能不受影响 */
    const st=await TB.recount(b); out.legacy={studyEntries:(await TB.studyEntries(b.id)).length, statsConfirmed:st&&st.confirmed,
      words:(STATE.words||[]).length};

    /* 还原测试条目（按备份原始值），保持测试书干净 */
    const cur=(await TB.entries(b.id,true)).find(x=>x.id===e.id);
    ['word','phonetic','pos','meaning','definition','example'].forEach(k=>cur[k]=keep[k]);
    cur.confirmed=keep.confirmed; cur.needsReview=keep.needsReview;
    if(keep.reviewAction)cur.reviewAction=keep.reviewAction; else delete cur.reviewAction;
    if(keep.originalFields)cur.originalFields=keep.originalFields;
    delete cur.reviewStatus; delete cur.contentCompleteness; delete cur.issues; delete cur.fieldSources;
    delete cur.phoneticOriginalBook; delete cur.phoneticIPA;
    cur.updatedAt=Date.now(); await DB.put('bookentries',cur);
    out.restored=true;
    return out;
  })()`, 300000);

  console.log(JSON.stringify(res, null, 1));
  fs.writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), profile: PROFILE, result: res }, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(0);
})().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
